import {ITransactionClient, Prisma, PrismaClient, UtilitySetting, UtilityType} from "@/server/share/libs/prisma";
import {UtilitySettingEntity, UtilitySettingType} from "@/server/billing/domain/entities/utilitySetting.entity";
import {IUtilitySettingRepository} from "@/server/billing/domain/repositories/utilitySetting.repository";
import {
    IResponseListUtilitySetting,
    RequestListUtilitySettingCommand
} from "@/server/billing/applications/dto/utilitySetting.dto";
import {REASON_CORRECTION} from "@/server/billing/domain/constants/auditReason.constant";

export class UtilitySettingPrismaRepository implements IUtilitySettingRepository {
    // ทุก method เขียนครั้งเดียว (ไม่เปิด $transaction เอง) — ผู้เรียกที่ต้องเปลี่ยนอัตราพร้อมเลขมิเตอร์ส่ง tx ของตัวเองเข้ามา
    // ดู docs/fix/billing/rate-change-flow.md
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    public async findForCycle(workSpaceId: string, type: UtilitySettingType, cycleMonth: number, cycleYear: number): Promise<UtilitySettingEntity | null> {
        // การตัดสินใจครั้งหลังชนะเสมอ: แถวที่สร้างล่าสุดในบรรดาแถวที่เริ่มมีผลไม่เกินเดือนนั้น (null = ตั้งแต่ต้น)
        const row = await this.client.utilitySetting.findFirst({
            where: {
                workSpaceId,
                type,
                deletedAt: null,
                OR: [{effectiveFromCycle: null}, {effectiveFromCycle: {lte: cycleYear * 100 + cycleMonth}}],
            },
            orderBy: {createdAt: 'desc'},
        });
        // ปิดใช้งาน = ยังไม่ตั้งอัตรา (BR-51 จดไม่ได้)
        return row && row.isActive ? this.toDomain(row) : null;
    }

    public async findChainHead(workSpaceId: string, type: UtilitySettingType): Promise<UtilitySettingEntity | null> {
        // chain ต่อท้ายตามเวลาเสมอ (แต่ละแถวถูกแทนที่ได้ครั้งเดียว — unique index) แถวล่าสุดจึงเป็นหัว chain
        const row = await this.client.utilitySetting.findFirst({
            where: {workSpaceId, type, deletedAt: null},
            orderBy: {createdAt: 'desc'},
        });
        return row ? this.toDomain(row) : null;
    }

    public async create(data: UtilitySettingEntity): Promise<UtilitySettingEntity | null> {
        const created = await this.client.utilitySetting.create({
            data: this.toPersistence(data),
        });
        return this.toDomain(created);
    }

    public async list(request: RequestListUtilitySettingCommand): Promise<IResponseListUtilitySetting> {
        const {filter, skip, take, search} = request;
        const searchAsType = Object.values(UtilityType).includes(search as any)
            ? (search as UtilityType)
            : undefined;

        const referencedIds = await this.client.utilitySetting.findMany({
            where: {workSpaceId: filter.workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const whereCondition: Prisma.UtilitySettingWhereInput = {
            workSpaceId: filter.workSpaceId,
            type: filter.type,
            isActive: filter.isActive,
            id: referencedIds.length ? {notIn: referencedIds} : undefined,
            deletedAt: null,
            OR: search
                ? [
                    {type: {equals: searchAsType}},
                ]
                : undefined,
        };
        const total = await this.client.utilitySetting.count({
            where: whereCondition,
        });
        const data = await this.client.utilitySetting.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {createdAt: 'desc'},
        });
        return {total, data: data.map((item) => this.toDomain(item))};
    }

    public async update(command: UtilitySettingEntity): Promise<UtilitySettingEntity | null> {
        const data = command.toJSON();
        const existing = await this.client.utilitySetting.findFirst({
            where: {
                id: data.id,
                workSpaceId: data.workSpaceId,
                deletedAt: null,
            },
        });
        if (!existing) {
            return null;
        }
        // กัน edit แถวที่ถูกแทนที่ไปแล้ว — ไม่ใช้ isActive เพราะ isActive คือสวิตช์เปิด/ปิดของเจ้าของเท่านั้น
        const supersededBy = await this.client.utilitySetting.findFirst({
            where: {referenceId: existing.id, workSpaceId: data.workSpaceId, deletedAt: null},
        });
        if (supersededBy) {
            return null;
        }

        // แถวเดิมไม่ถูกแตะ — ยังเป็นอัตราของเดือนก่อนที่แถวใหม่เริ่มมีผล (Rule B)
        try {
            const created = await this.client.utilitySetting.create({
                data: {
                    ...this.toPersistence(command),
                    id: undefined,
                    reason: data.reason ?? REASON_CORRECTION,
                    referenceId: existing.id,
                },
            });
            return this.toDomain(created);
        } catch (error) {
            // UtilitySetting_one_successor_key — อีกคนแก้แถวเดียวกันไปก่อนระหว่างเช็คกับเขียน
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
                return null;
            }
            throw error;
        }
    }

    public async softDelete(id: string, workSpaceId: string): Promise<UtilitySettingEntity | null> {
        const existing = await this.client.utilitySetting.findFirst({
            where: {
                id,
                workSpaceId,
                deletedAt: null,
            },
        });
        if (!existing) {
            return null;
        }

        // ลบทั้ง chain — ถ้าลบแค่หัว แถวก่อนหน้าจะกลับมาเป็นอัตราของเดือนเก่า (findForCycle) ดู docs/fix/billing/rate-change-flow.md
        const deletedAt = new Date();
        await this.client.utilitySetting.updateMany({
            where: {workSpaceId, type: existing.type, deletedAt: null},
            data: {deletedAt},
        });
        return this.toDomain({...existing, deletedAt});
    }

    public async existsByWorkSpaceId(workSpaceId: string): Promise<boolean> {
        const count = await this.client.utilitySetting.count({
            where: {workSpaceId, deletedAt: null},
        });
        return count > 0;
    }

    private toDomain(prismaData: UtilitySetting): UtilitySettingEntity {
        return UtilitySettingEntity.create({
            ...prismaData,
            unitPrice: prismaData.unitPrice.toNumber(),
        });
    }

    private toPersistence(entity: UtilitySettingEntity): Prisma.UtilitySettingUncheckedCreateInput {
        const data = entity.toJSON();
        return {
            id: data.id,
            type: data.type,
            unitPrice: data.unitPrice,
            isActive: data.isActive,
            reason: data.reason,
            referenceId: data.referenceId,
            effectiveFromCycle: data.effectiveFromCycle ?? null,
            actorId: data.actorId ?? null,
            // scalar ไม่ใช่ connect — ไม่ผ่าน relation ข้าม domain (phase 5a)
            workSpaceId: data.workSpaceId as string,
        };
    }
}
