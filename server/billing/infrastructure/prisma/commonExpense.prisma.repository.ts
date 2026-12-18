import {CommonExpense, ExpenseMethod, Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {CommonExpenseEntity} from "@/server/billing/domain/entities/commonExpense.entity";
import {ICommonExpenseRepository} from "@/server/billing/domain/repositories/commonExpense.repository";
import {
    IResponseListCommonExpense,
    RequestListCommonExpenseCommand
} from "@/server/billing/applications/dto/commonExpense.dto";
import {REASON_CORRECTION} from "@/server/billing/domain/constants/auditReason.constant";

export class CommonExpensePrismaRepository implements ICommonExpenseRepository {
    // update() เปิด/ปิด $transaction ของตัวเอง (soft-replace) จึงรับ PrismaClient top-level แทน PrismaClient | ITransactionClient
    constructor(private readonly client: PrismaClient) {
    }

    /**
     * บันทึกข้อมูล Tenant (Upsert หากมีอยู่แล้ว หรือสร้างใหม่หากยังไม่มี)
     */
    public async create(data: CommonExpenseEntity): Promise<CommonExpenseEntity | null> {
        const dataToSave = this.toPersistence(data);
        const createProfile = await this.client.commonExpense.create({
            data: dataToSave,
        });
        return this.toDomain(createProfile);
    }

    public async findByName(name: string, workSpaceId: string, excludeId?: string): Promise<CommonExpenseEntity | null> {
        const referencedIds = await this.client.commonExpense.findMany({
            where: {workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const found = await this.client.commonExpense.findFirst({
            where: {
                name, workSpaceId,
                id: {
                    notIn: excludeId ? [...referencedIds, excludeId] : referencedIds,
                },
                deletedAt: null,
            },
        });
        return found ? this.toDomain(found) : null;
    }

    public async list(request: RequestListCommonExpenseCommand): Promise<IResponseListCommonExpense> {
        const {filter, skip, take, search} = request;
        const searchAsMethod = Object.values(ExpenseMethod).includes(search as any)
            ? (search as ExpenseMethod)
            : undefined;

        // ตัดแถวประวัติเก่าที่ถูกแทนที่แล้วออก (แถวที่มีแถวอื่นอ้าง referenceId มาที่ตัวเอง) เหลือแค่หัวของ chain
        const referencedIds = await this.client.commonExpense.findMany({
            where: {workSpaceId: filter.workSpaceId, referenceId: {not: null}, deletedAt: null},
            select: {referenceId: true},
        }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

        const whereCondition: Prisma.CommonExpenseWhereInput = {
            ...filter,
            id: referencedIds.length ? {notIn: referencedIds} : undefined,
            OR: search
                ? [
                    {method: {equals: searchAsMethod}},
                    {name: {contains: search}},
                ]
                : undefined,
            deletedAt: null,
        };
        const total = await this.client.commonExpense.count({
            where: whereCondition,
        })
        const data = await this.client.commonExpense.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {createdAt: 'desc'},
        })
        const resEntity = data.map(this.toDomain);
        return {total, data: resEntity}
    }

    async update(command: CommonExpenseEntity): Promise<CommonExpenseEntity | null> {
        const data = command.toJSON();
        const existing = await this.client.commonExpense.findFirst({
            where: {id: data.id, workSpaceId: data.workSpaceId, deletedAt: null},
        });
        if (!existing) {
            return null;
        }
        // กัน edit แถวที่ถูกแทนที่ไปแล้ว (มีแถวใหม่กว่าอ้าง referenceId มาที่แถวนี้แล้ว) — ไม่ใช้ isActive:true
        // เพราะ "isActive:false แต่ยังเป็นหัวของ chain" เป็นสถานะที่ถูกต้องได้ (เช่น ผู้ใช้ toggle ปิดไว้)
        const supersededBy = await this.client.commonExpense.findFirst({
            where: {referenceId: existing.id, workSpaceId: data.workSpaceId, deletedAt: null},
        });
        if (supersededBy) {
            return null;
        }

        const created = await this.client.$transaction(async (tx) => {
            // 1. deactivate แถวเก่า (ไม่แก้ reason/referenceId เดิม)
            await tx.commonExpense.update({
                where: {id: existing.id},
                data: {isActive: false},
            });
            // 2. สร้างแถวใหม่ — referenceId ชี้ไปยังแถวเก่า
            // isActive ใช้ค่าจาก command (business toggle ที่ผู้ใช้เลือก) ไม่บังคับ true
            return tx.commonExpense.create({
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

    async softDelete(id: string, workSpaceId: string): Promise<CommonExpenseEntity | null> {
        const existing = await this.client.commonExpense.findFirst({
            where: {id, workSpaceId, deletedAt: null},
        });
        if (!existing) {
            return null;
        }
        // ลบทั้ง chain ประวัติ (แถวหัว + แถวเก่าที่ถูกแทนที่ผ่าน referenceId) — ถ้าลบแค่หัว แถวเก่า (isActive:false)
        // จะกลับมาเป็นหัวของ chain และโผล่ในรายการอีก (docs/feature/launch/phase1-sales-launch.md § 7)
        // อ่านแถว live ของ workspace ครั้งเดียวแล้วเดิน chain ในหน่วยความจำ (ไม่ query ต่อแถว)
        const liveRows = await this.client.commonExpense.findMany({
            where: {workSpaceId, deletedAt: null},
            select: {id: true, referenceId: true},
        });
        // กันลบแถวเก่าที่ถูกแทนที่แล้วแยกเดี่ยว (เหมือน update) — ลบได้จากแถวหัวเท่านั้น
        if (liveRows.some((row) => row.referenceId === id)) {
            return null;
        }
        const referenceById = new Map(liveRows.map((row) => [row.id, row.referenceId]));
        const chainIds: string[] = [];
        let currentId: string | null | undefined = id;
        while (currentId && referenceById.has(currentId) && !chainIds.includes(currentId)) {
            chainIds.push(currentId);
            currentId = referenceById.get(currentId);
        }
        const deletedAt = new Date();
        await this.client.commonExpense.updateMany({
            where: {id: {in: chainIds}, workSpaceId, deletedAt: null},
            data: {deletedAt},
        });
        return this.toDomain({...existing, deletedAt});
    }

    public async existsByWorkSpaceId(workSpaceId: string): Promise<boolean> {
        const count = await this.client.commonExpense.count({
            where: {workSpaceId, deletedAt: null},
        });
        return count > 0;
    }

    /**
     * แปลงข้อมูลจาก Prisma Model (Persistence Layer) เป็น CommonExpense Entity (Domain Layer)
     */
    private toDomain(prismaData: CommonExpense): CommonExpenseEntity {
        return CommonExpenseEntity.create({...prismaData, amount: prismaData.amount.toNumber()});
    }

    /**
     * แปลงข้อมูลจาก CommonExpense Entity (Domain Layer) เป็น Prisma Model (Persistence Layer)
     */
    private toPersistence(entity: CommonExpenseEntity): Prisma.CommonExpenseUncheckedCreateInput {
        const data = entity.toJSON()
        return {
            id: data.id as string,
            name: data.name,
            amount: data.amount,
            method: data.method,
            isActive: data.isActive,
            reason: data.reason,
            referenceId: data.referenceId,
            // scalar ไม่ใช่ connect — ไม่ผ่าน relation ข้าม domain (phase 5a)
            workSpaceId: data.workSpaceId as string
        };
    }
}
