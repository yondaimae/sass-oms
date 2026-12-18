import {ITransactionClient, Prisma, PrismaClient, RoomSubscription} from "@/server/share/libs/prisma";
import {RoomSubscriptionEntity, RoomSubscriptionProps} from "@/server/billing/domain/entities/roomSubscription.entity";
import {IRoomSubscriptionRepository} from "@/server/billing/domain/repositories/roomSubscription.repository";
import {
    IResponseListRoomSubscription,
    RequestListRoomSubscriptionCommand
} from "@/server/billing/applications/dto/roomSubscription.dto";
import {
    REASON_ADDED,
    REASON_CORRECTION,
    REASON_REMOVED_FROM_INVOICE,
    REASON_SUBSCRIPTION_CANCELLED,
} from "@/server/billing/domain/constants/auditReason.constant";
import {RoomSubscriptionNotFoundError} from "@/server/billing/domain/errors/billing.error";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class RoomSubscriptionPrismaRepository implements IRoomSubscriptionRepository {
    // update() เปิด/ปิด $transaction ของตัวเอง (soft-replace) เมื่อถูกเรียกผ่าน instance ที่ผูกกับ prisma
    // singleton จาก roomSubscription.container.ts — reviseCorrection()/createForInvoice()/deactivateSource()
    // (ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator) ไม่เปิด $transaction เอง เพราะรับ tx จาก UoW ของ caller แทน —
    // รับ PrismaClientLike เพื่อรองรับทั้งสองกรณี (ดู docs/feature/billing/edit-invoice-room-subscription.md ข้อ 4.3)
    constructor(private readonly client: PrismaClientLike) {
    }

    public async findById(id: string, workSpaceId: string): Promise<RoomSubscriptionEntity | null> {
        const found = await this.client.roomSubscription.findFirst({
            where: {id, workSpaceId, deletedAt: null},
        });
        return found ? this.toDomain(found) : null;
    }

    public async create(data: RoomSubscriptionEntity): Promise<RoomSubscriptionEntity | null> {
        // ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แล้ว (phase 5b)
        const created = await this.client.roomSubscription.create({
            data: this.toPersistence(data),
        });
        return this.toDomain(created);
    }

    public async createMany(data: RoomSubscriptionEntity[]): Promise<RoomSubscriptionEntity[] | null> {
        if (data.length === 0) {
            return [];
        }
        // ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แล้ว (phase 5b)
        const commands = data.map((entity) => entity.toJSON());

        // createManyAndReturn = 1 คำสั่ง SQL (INSERT ... RETURNING) เดียว — createMany*ต้องการ createManyInput แบบ scalar
        // (roomId/workSpaceId) จึงมี toPersistenceMany() แยกจาก toPersistence() ของ create() เดี่ยว
        const dataToCreate = this.toPersistenceMany(commands);
        const created = await this.client.roomSubscription.createManyAndReturn({data: dataToCreate});
        return created.map((row) => this.toDomain(row));
    }

    public async findByName(name: string, roomId: string, workSpaceId: string, excludeId?: string): Promise<RoomSubscriptionEntity | null> {
        const referencedIds = await this.client.roomSubscription.findMany({
            where: {workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const found = await this.client.roomSubscription.findFirst({
            where: {
                name, roomId, workSpaceId,
                id: {
                    notIn: excludeId ? [...referencedIds, excludeId] : referencedIds,
                },
                deletedAt: null,
            },
        });
        return found ? this.toDomain(found) : null;
    }

    public async findByNameAcrossRooms(name: string, workSpaceId: string): Promise<RoomSubscriptionEntity[]> {
        const referencedIds = await this.client.roomSubscription.findMany({
            where: {workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const rows = await this.client.roomSubscription.findMany({
            where: {
                name,
                workSpaceId,
                deletedAt: null,
                id: {notIn: referencedIds},
            },
        });
        return rows.map((row) => this.toDomain(row));
    }

    public async list(request: RequestListRoomSubscriptionCommand, roomIds: string[]): Promise<IResponseListRoomSubscription> {
        const {filter, skip, take, search} = request;

        const referencedIds = await this.client.roomSubscription.findMany({
            where: {workSpaceId: filter.workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const whereCondition: Prisma.RoomSubscriptionWhereInput = {
            // ห้องที่ live จาก RoomPublicService แทน join room (phase 5b, docs/fix/architecture/phase5b-billing-room-boundary.md)
            roomId: {in: filter.roomId ? roomIds.filter((id) => id === filter.roomId) : roomIds},
            workSpaceId: filter.workSpaceId,
            name: filter.name,
            isActive: filter.isActive,
            id: referencedIds.length ? {notIn: referencedIds} : undefined,
            deletedAt: null,
            OR: search
                ? [
                    {name: {contains: search}},
                ]
                : undefined,
        };
        const total = await this.client.roomSubscription.count({
            where: whereCondition,
        });
        const data = await this.client.roomSubscription.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {createdAt: 'desc'},
        });
        const resEntity = data.map((item) => this.toDomain(item));
        return {total, data: resEntity};
    }

    public async update(command: RoomSubscriptionEntity): Promise<RoomSubscriptionEntity | null> {
        const data = command.toJSON();
        const existing = await this.client.roomSubscription.findFirst({
            where: {
                id: data.id,
                workSpaceId: data.workSpaceId,
                deletedAt: null,
            },
        });
        if (!existing) {
            return null;
        }
        // กัน edit แถวที่ถูกแทนที่ไปแล้ว — ไม่ใช้ isActive:true เพราะ "isActive:false แต่ยังเป็นหัวของ chain"
        // เป็นสถานะที่ถูกต้องได้ (เช่น ผู้ใช้ toggle ปิดไว้)
        const supersededBy = await this.client.roomSubscription.findFirst({
            where: {referenceId: existing.id, workSpaceId: data.workSpaceId, deletedAt: null},
        });
        if (supersededBy) {
            return null;
        }

        const created = await this.client.$transaction(async (tx) => {
            await tx.roomSubscription.update({
                where: {id: existing.id},
                data: {isActive: false},
            });
            // isActive ใช้ค่าจาก command (business toggle ที่ผู้ใช้เลือก) ไม่บังคับ true
            return tx.roomSubscription.create({
                data: {
                    ...this.toPersistence(command),
                    id: undefined,
                    reason: REASON_CORRECTION,
                    referenceId: existing.id,
                },
            });
        });
        return this.toDomain(created);
    }

    public async softDelete(id: string, workSpaceId: string): Promise<RoomSubscriptionEntity | null> {
        const existing = await this.client.roomSubscription.findFirst({
            where: {
                id,
                workSpaceId,
                deletedAt: null,
            },
        });
        if (!existing) {
            return null;
        }

        const deleted = await this.client.roomSubscription.update({
            where: {id},
            data: {deletedAt: new Date(), isActive: false, reason: REASON_REMOVED_FROM_INVOICE},
        });
        return this.toDomain(deleted);
    }

    // แทนการวนเรียก findByName() ทีละห้อง — scan referencedIds ครั้งเดียวแล้ว findMany ข้าม roomIds ทั้งหมด
    // ในคำสั่งเดียว ดู docs/fix/billing/room-subscription-group-batch-writes.md
    public async findExistingNamesAcrossRooms(name: string, roomIds: string[], workSpaceId: string): Promise<string[]> {
        if (roomIds.length === 0) {
            return [];
        }
        const referencedIds = await this.client.roomSubscription.findMany({
            where: {workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const rows = await this.client.roomSubscription.findMany({
            where: {name, roomId: {in: roomIds}, workSpaceId, id: {notIn: referencedIds}, deletedAt: null},
            select: {roomId: true},
        });
        return [...new Set(rows.map((r) => r.roomId))];
    }

    public async findCurrentActive(workSpaceId: string, roomIds: string[]): Promise<RoomSubscriptionEntity[]> {
        if (roomIds.length === 0) {
            return [];
        }
        const referencedIds = await this.client.roomSubscription.findMany({
            where: {workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const rows = await this.client.roomSubscription.findMany({
            where: {
                workSpaceId,
                roomId: {in: roomIds},
                isActive: true,
                deletedAt: null,
                id: {notIn: referencedIds},
            },
            orderBy: {createdAt: 'desc'},
        });
        return rows.map((row) => this.toDomain(row));
    }

    public async softDeleteMany(ids: string[], workSpaceId: string): Promise<number> {
        if (ids.length === 0) {
            return 0;
        }
        const result = await this.client.roomSubscription.updateMany({
            where: {id: {in: ids}, workSpaceId, deletedAt: null},
            data: {deletedAt: new Date(), isActive: false, reason: REASON_REMOVED_FROM_INVOICE},
        });
        return result.count;
    }

    // deactivate เดิม + create ใหม่เป็น 1 $transaction สำหรับหลายแถวพร้อมกัน — correlate ด้วย referenceId
    // (natural key) ไม่อิง order ที่ createManyAndReturn คืนมา ดู
    // docs/fix/billing/room-subscription-group-batch-writes.md
    public async replaceMany(changes: {
        itemId: string;
        roomId: string;
        name: string;
        amount: number;
        isActive: boolean;
    }[], workSpaceId: string): Promise<RoomSubscriptionEntity[] | null> {
        if (changes.length === 0) {
            return [];
        }
        const itemIds = changes.map((c) => c.itemId);
        // supersededBy guard แบบ batched — เทียบเท่า per-row check เดิมใน update() แต่เป็น 1 query แทน N
        // (ไม่เช็ค targetRoom ซ้ำ เพราะ roomId ของ toKeep ไม่เปลี่ยนจากแถวที่เพิ่ง findByNameAcrossRooms()
        // มาหมาดๆ ในคำขอเดียวกัน — ห้องนั้นมีอยู่จริงแน่นอนอยู่แล้ว)
        const superseded = await this.client.roomSubscription.findMany({
            where: {referenceId: {in: itemIds}, workSpaceId, deletedAt: null},
            select: {referenceId: true},
        });
        if (superseded.length > 0) {
            return null;
        }

        const created = await this.client.$transaction(async (tx) => {
            await tx.roomSubscription.updateMany({
                where: {id: {in: itemIds}, workSpaceId, deletedAt: null},
                data: {isActive: false},
            });
            return tx.roomSubscription.createManyAndReturn({
                data: changes.map((c) => ({
                    roomId: c.roomId,
                    workSpaceId,
                    name: c.name,
                    amount: c.amount,
                    isActive: c.isActive,
                    reason: REASON_CORRECTION,
                    referenceId: c.itemId,
                })),
            });
        });
        return created.map((row) => this.toDomain(row));
    }

    public async reviseCorrection(command: {
        previousSourceId: string;
        amount: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }> {
        const existing = await this.client.roomSubscription.findFirst({
            where: {
                id: command.previousSourceId,
                deletedAt: null,
                workSpaceId: command.workSpaceId,
            },
        });
        if (!existing) {
            throw new RoomSubscriptionNotFoundError();
        }

        await this.client.roomSubscription.update({
            where: {id: existing.id},
            data: {isActive: false},
        });
        const revised = await this.client.roomSubscription.create({
            data: {
                name: existing.name,
                amount: command.amount,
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
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }> {
        const created = await this.client.roomSubscription.create({
            data: {
                name: command.name,
                amount: command.amount,
                isActive: true,
                reason: REASON_ADDED,
                referenceId: null,
                roomId: command.roomId,
                workSpaceId: command.workSpaceId,
            },
        });

        return {sourceId: created.id, amount: command.amount};
    }

    // 'removeFromBill' (default/ไม่ส่งมา) — ไม่แตะ source เลย (เดือนหน้ายังเก็บต่อ) — เป็น no-op ตั้งใจ ดู
    // docs/feature/billing/edit-invoice-room-subscription.md ข้อ 4.3
    public async deactivateSource(sourceId: string, workSpaceId: string, intent?: 'removeFromBill' | 'cancelSubscription'): Promise<void> {
        if (intent !== 'cancelSubscription') {
            return;
        }
        const existing = await this.client.roomSubscription.findFirst({
            where: {
                id: sourceId,
                deletedAt: null,
                workSpaceId,
            },
        });
        if (!existing) {
            return;
        }
        await this.client.roomSubscription.update({
            where: {id: existing.id},
            data: {isActive: false, reason: REASON_SUBSCRIPTION_CANCELLED},
        });
    }

    private toDomain(prismaData: RoomSubscription): RoomSubscriptionEntity {
        return RoomSubscriptionEntity.create({
            ...prismaData,
            amount: prismaData.amount.toNumber(),
        });
    }

    // createMany*() ต้องการ createManyInput แบบ scalar FK ตรงๆ (roomId/workSpaceId) เท่านั้น — ไม่รองรับ
    // nested "connect" relation syntax แบบที่ toPersistence() ใช้กับ create() เดี่ยว จึงแยก mapping ไว้ต่างหาก
    private toPersistenceMany(commands: RoomSubscriptionProps[]): Prisma.RoomSubscriptionCreateManyInput[] {
        return commands.map((command) => ({
            id: command.id,
            roomId: command.roomId,
            workSpaceId: command.workSpaceId as string,
            name: command.name,
            amount: command.amount,
            isActive: command.isActive,
            reason: command.reason,
            referenceId: command.referenceId,
        }));
    }

    private toPersistence(entity: RoomSubscriptionEntity): Prisma.RoomSubscriptionUncheckedCreateInput {
        const data = entity.toJSON();
        return {
            id: data.id,
            name: data.name,
            amount: data.amount,
            isActive: data.isActive,
            reason: data.reason,
            referenceId: data.referenceId,
            // scalar ไม่ใช่ connect — ไม่ผ่าน relation ข้าม domain (phase 5a, docs/fix/architecture/phase5a-billing-workspace-boundary.md)
            workSpaceId: data.workSpaceId as string,
            roomId: data.roomId,
        };
    }
}
