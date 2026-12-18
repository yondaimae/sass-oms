import {Adjustment, ITransactionClient, Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {AdjustmentEntity, AdjustmentType} from "@/server/billing/domain/entities/adjustment.entity";
import {IAdjustmentRepository} from "@/server/billing/domain/repositories/adjustment.repository";
import {
    IResponseListAdjustment,
    RequestListAdjustmentCommand
} from "@/server/billing/applications/dto/adjustment.dto";
import {
    REASON_ADDED,
    REASON_CORRECTION,
    REASON_REMOVED_FROM_INVOICE
} from "@/server/billing/domain/constants/auditReason.constant";
import {AdjustmentNotFoundError} from "@/server/billing/domain/errors/billing.error";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class AdjustmentPrismaRepository implements IAdjustmentRepository {
    // update() เปิด/ปิด $transaction ของตัวเอง (soft-replace) เมื่อถูกเรียกผ่าน instance ที่ผูกกับ prisma
    // singleton จาก adjustment.container.ts — reviseCorrection()/createForInvoice()/deactivateSource() (ใช้
    // เฉพาะผ่าน InvoiceItemReviseOrchestrator) ไม่เปิด $transaction เอง เพราะรับ tx จาก UoW ของ caller แทน —
    // รับ PrismaClientLike เพื่อรองรับทั้งสองกรณี (ดู docs/feature/billing/edit-invoice-adjustment.md ข้อ 7.6)
    constructor(private readonly client: PrismaClientLike) {
    }

    public async create(data: AdjustmentEntity): Promise<AdjustmentEntity | null> {
        // ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แล้ว (phase 5b)
        const created = await this.client.adjustment.create({
            data: this.toPersistence(data),
        });
        return this.toDomain(created);
    }

    public async findById(id: string, workSpaceId: string): Promise<AdjustmentEntity | null> {
        const found = await this.client.adjustment.findFirst({
            where: {id, workSpaceId, deletedAt: null},
        });
        return found ? this.toDomain(found) : null;
    }

    public async findOverlapping(name: string, roomId: string, workSpaceId: string, startMonth: string, endMonth: string, excludeId?: string): Promise<AdjustmentEntity | null> {
        const referencedIds = await this.client.adjustment.findMany({
            where: {workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const found = await this.client.adjustment.findFirst({
            where: {
                name, roomId, workSpaceId,
                id: {
                    notIn: excludeId ? [...referencedIds, excludeId] : referencedIds,
                },
                deletedAt: null,
                NOT: {
                    OR: [
                        {endMonth: {lt: startMonth}},
                        {startMonth: {gt: endMonth}},
                    ],
                },
            },
        });
        return found ? this.toDomain(found) : null;
    }

    public async list(request: RequestListAdjustmentCommand, roomIds: string[]): Promise<IResponseListAdjustment> {
        const {filter, skip, take, search} = request;

        const referencedIds = await this.client.adjustment.findMany({
            where: {workSpaceId: filter.workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const whereCondition: Prisma.AdjustmentWhereInput = {
            // ห้องที่ live จาก RoomPublicService แทน join room (phase 5b, docs/fix/architecture/phase5b-billing-room-boundary.md)
            roomId: {in: filter.roomId ? roomIds.filter((id) => id === filter.roomId) : roomIds},
            workSpaceId: filter.workSpaceId,
            type: filter.type,
            id: referencedIds.length ? {notIn: referencedIds} : undefined,
            deletedAt: null,
            OR: search
                ? [
                    {name: {contains: search}},
                ]
                : undefined,
        };
        const total = await this.client.adjustment.count({
            where: whereCondition,
        });
        const data = await this.client.adjustment.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {createdAt: 'desc'},
        });
        return {total, data: data.map((item) => this.toDomain(item))};
    }

    public async update(command: AdjustmentEntity): Promise<AdjustmentEntity | null> {
        const data = command.toJSON();
        const existing = await this.client.adjustment.findFirst({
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
        const supersededBy = await this.client.adjustment.findFirst({
            where: {referenceId: existing.id, workSpaceId: data.workSpaceId, deletedAt: null},
        });
        if (supersededBy) {
            return null;
        }

        const created = await this.client.$transaction(async (tx) => {
            await tx.adjustment.update({
                where: {id: existing.id},
                data: {isActive: false},
            });
            return tx.adjustment.create({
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

    public async softDelete(id: string, workSpaceId: string): Promise<AdjustmentEntity | null> {
        const existing = await this.client.adjustment.findFirst({
            where: {
                id,
                workSpaceId,
                deletedAt: null,
            },
        });
        if (!existing) {
            return null;
        }

        const deleted = await this.client.adjustment.update({
            where: {id},
            data: {deletedAt: new Date()},
        });
        return this.toDomain(deleted);
    }

    public async reviseCorrection(command: {
        previousSourceId: string;
        name: string;
        amount: number;
        type: AdjustmentType;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }> {
        const existing = await this.client.adjustment.findFirst({
            where: {
                id: command.previousSourceId,
                deletedAt: null,
                workSpaceId: command.workSpaceId,
            },
        });
        if (!existing) {
            throw new AdjustmentNotFoundError();
        }

        await this.client.adjustment.update({
            where: {id: existing.id},
            data: {isActive: false},
        });
        const revised = await this.client.adjustment.create({
            data: {
                name: command.name,
                amount: command.amount < 0 ? -command.amount : command.amount,
                type: command.type,
                startMonth: existing.startMonth,
                endMonth: existing.endMonth,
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
        name: string;
        amount: number;
        type: AdjustmentType;
        cycleMonth: string;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }> {
        const created = await this.client.adjustment.create({
            data: {
                name: command.name,
                amount: command.amount < 0 ? -command.amount : command.amount,
                type: command.type,
                startMonth: command.cycleMonth,
                endMonth: command.cycleMonth,
                isActive: true,
                reason: REASON_ADDED,
                referenceId: null,
                roomId: command.roomId,
                workSpaceId: command.workSpaceId,
            },
        });

        return {sourceId: created.id, amount: command.amount};
    }

    public async deactivateSource(sourceId: string, workSpaceId: string): Promise<void> {
        const existing = await this.client.adjustment.findFirst({
            where: {
                id: sourceId,
                deletedAt: null,
                workSpaceId,
            },
        });
        if (!existing) {
            return;
        }
        await this.client.adjustment.update({
            where: {id: existing.id},
            data: {isActive: false, reason: REASON_REMOVED_FROM_INVOICE},
        });
    }

    private toDomain(prismaData: Adjustment): AdjustmentEntity {
        return AdjustmentEntity.create({
            ...prismaData,
            amount: prismaData.amount.toNumber(),
        });
    }

    private toPersistence(entity: AdjustmentEntity): Prisma.AdjustmentUncheckedCreateInput {
        const data = entity.toJSON();
        return {
            id: data.id,
            name: data.name,
            amount: data.amount,
            type: data.type,
            startMonth: data.startMonth,
            endMonth: data.endMonth,
            isActive: data.isActive,
            reason: data.reason,
            referenceId: data.referenceId,
            // scalar ไม่ใช่ connect — ไม่ผ่าน relation ข้าม domain (phase 5a, docs/fix/architecture/phase5a-billing-workspace-boundary.md)
            workSpaceId: data.workSpaceId as string,
            roomId: data.roomId,
        };
    }
}
