import {ITransactionClient, Prisma, PrismaClient, SpecialCharge} from "@/server/share/libs/prisma";
import {SpecialChargeEntity} from "@/server/billing/domain/entities/specialCharge.entity";
import {ISpecialChargeRepository} from "@/server/billing/domain/repositories/specialCharge.repository";
import {
    IResponseListSpecialCharge,
    RequestListSpecialChargeCommand
} from "@/server/billing/applications/dto/specialCharge.dto";
import {
    REASON_ADDED,
    REASON_CORRECTION,
    REASON_DEFERRED,
    REASON_WAIVED,
} from "@/server/billing/domain/constants/auditReason.constant";
import {SpecialChargeNotFoundError} from "@/server/billing/domain/errors/billing.error";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class SpecialChargePrismaRepository implements ISpecialChargeRepository {
    // update() เปิด/ปิด $transaction ของตัวเอง (soft-replace) เมื่อถูกเรียกผ่าน instance ที่ผูกกับ prisma
    // singleton จาก specialCharge.container.ts — reviseCorrection()/createForInvoice()/deactivateSource() (ใช้
    // เฉพาะผ่าน InvoiceItemReviseOrchestrator) ไม่เปิด $transaction เอง เพราะรับ tx จาก UoW ของ caller แทน —
    // รับ PrismaClientLike เพื่อรองรับทั้งสองกรณี (ดู docs/feature/billing/edit-invoice-special-charge.md ข้อ P1.2)
    constructor(private readonly client: PrismaClientLike) {
    }

    public async findById(id: string, workSpaceId: string): Promise<SpecialChargeEntity | null> {
        const found = await this.client.specialCharge.findFirst({
            where: {id, workSpaceId, deletedAt: null},
        });
        return found ? this.toDomain(found) : null;
    }

    public async create(data: SpecialChargeEntity): Promise<SpecialChargeEntity | null> {
        // ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แล้ว (phase 5b)
        const created = await this.client.specialCharge.create({
            data: this.toPersistence(data),
        });
        return this.toDomain(created);
    }

    public async list(request: RequestListSpecialChargeCommand, roomIds: string[]): Promise<IResponseListSpecialCharge> {
        const {filter, skip, take, search} = request;

        const referencedIds = await this.client.specialCharge.findMany({
            where: {workSpaceId: filter.workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const whereCondition: Prisma.SpecialChargeWhereInput = {
            // ห้องที่ live จาก RoomPublicService แทน join room (phase 5b, docs/fix/architecture/phase5b-billing-room-boundary.md)
            roomId: {in: filter.roomId ? roomIds.filter((id) => id === filter.roomId) : roomIds},
            workSpaceId: filter.workSpaceId,
            isPaid: filter.isPaid,
            id: referencedIds.length ? {notIn: referencedIds} : undefined,
            deletedAt: null,
            OR: search
                ? [
                    {description: {contains: search}},
                ]
                : undefined,
        };
        const total = await this.client.specialCharge.count({
            where: whereCondition,
        });
        const data = await this.client.specialCharge.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {createdAt: 'desc'},
        });
        return {total, data: data.map((item) => this.toDomain(item))};
    }

    public async update(command: SpecialChargeEntity): Promise<SpecialChargeEntity | null> {
        const data = command.toJSON();
        const existing = await this.client.specialCharge.findFirst({
            where: {
                id: data.id,
                workSpaceId: data.workSpaceId,
                deletedAt: null,
            },
        });
        if (!existing) {
            return null;
        }
        // กัน edit แถวที่ถูกแทนที่ไปแล้ว (มีแถวใหม่กว่าอ้าง referenceId มาที่แถวนี้แล้ว)
        const supersededBy = await this.client.specialCharge.findFirst({
            where: {referenceId: existing.id, workSpaceId: data.workSpaceId, deletedAt: null},
        });
        if (supersededBy) {
            return null;
        }

        const created = await this.client.$transaction(async (tx) => {
            await tx.specialCharge.update({
                where: {id: existing.id},
                data: {isActive: false},
            });
            return tx.specialCharge.create({
                data: {
                    ...this.toPersistence(command),
                    id: undefined,
                    isActive: true,
                    reason: REASON_CORRECTION,
                    referenceId: existing.id,
                },
            });
        });
        return this.toDomain(created);
    }

    public async softDelete(id: string, workSpaceId: string): Promise<SpecialChargeEntity | null> {
        const existing = await this.client.specialCharge.findFirst({
            where: {
                id,
                workSpaceId,
                deletedAt: null,
            },
        });
        if (!existing) {
            return null;
        }

        const deleted = await this.client.specialCharge.update({
            where: {id},
            data: {deletedAt: new Date()},
        });
        return this.toDomain(deleted);
    }

    public async reviseCorrection(command: {
        previousSourceId: string;
        description: string;
        amount: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }> {
        const existing = await this.client.specialCharge.findFirst({
            where: {
                id: command.previousSourceId,
                deletedAt: null,
                workSpaceId: command.workSpaceId,
            },
        });
        if (!existing) {
            throw new SpecialChargeNotFoundError();
        }

        await this.client.specialCharge.update({
            where: {id: existing.id},
            data: {isActive: false},
        });
        const revised = await this.client.specialCharge.create({
            data: {
                description: command.description,
                amount: command.amount,
                isPaid: existing.isPaid,
                occurredAt: existing.occurredAt,
                isActive: true,
                reason: REASON_CORRECTION,
                referenceId: existing.id,
                roomId: existing.roomId,
                workSpaceId: command.workSpaceId,
            },
        });

        return {sourceId: revised.id, amount: command.amount};
    }

    public async createForInvoice(command: {
        roomId: string;
        description: string;
        amount: number;
        occurredAt: Date;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }> {
        const created = await this.client.specialCharge.create({
            data: {
                description: command.description,
                amount: command.amount,
                isPaid: false,
                occurredAt: command.occurredAt,
                isActive: true,
                reason: REASON_ADDED,
                referenceId: null,
                roomId: command.roomId,
                workSpaceId: command.workSpaceId,
            },
        });

        return {sourceId: created.id, amount: command.amount};
    }

    public async deactivateSource(sourceId: string, workSpaceId: string, intent?: 'waive' | 'defer'): Promise<void> {
        const existing = await this.client.specialCharge.findFirst({
            where: {
                id: sourceId,
                deletedAt: null,
                workSpaceId,
            },
        });
        if (!existing) {
            return;
        }
        await this.client.specialCharge.update({
            where: {id: existing.id},
            data: {isActive: false, reason: intent === 'defer' ? REASON_DEFERRED : REASON_WAIVED},
        });
    }

    private toDomain(prismaData: SpecialCharge): SpecialChargeEntity {
        return SpecialChargeEntity.create({
            ...prismaData,
            amount: prismaData.amount.toNumber(),
        });
    }

    private toPersistence(entity: SpecialChargeEntity): Prisma.SpecialChargeUncheckedCreateInput {
        const data = entity.toJSON();
        return {
            id: data.id,
            description: data.description,
            amount: data.amount,
            isPaid: data.isPaid,
            isActive: data.isActive,
            reason: data.reason,
            referenceId: data.referenceId,
            occurredAt: data.occurredAt,
            // scalar ไม่ใช่ connect — ไม่ผ่าน relation ข้าม domain (phase 5a, docs/fix/architecture/phase5a-billing-workspace-boundary.md)
            workSpaceId: data.workSpaceId as string,
            roomId: data.roomId,
        };
    }
}
