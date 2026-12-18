import {BillingConfig, ITransactionClient, Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {BillingConfigEntity, InvoiceOrientationType} from "@/server/billing/domain/entities/billingConfig.entity";
import {IBillingConfigRepository} from "@/server/billing/domain/repositories/billingConfig.repository";
import {
    IResponseListBillingConfig,
    RequestListBillingConfigCommand
} from "@/server/billing/applications/dto/billingConfig.dto";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class BillingConfigPrismaRepository implements IBillingConfigRepository {
    // ใช้สำหรับเชื่อมกับ Prisma Client
    constructor(private readonly client: PrismaClientLike) {
    }

    public async list(request: RequestListBillingConfigCommand): Promise<IResponseListBillingConfig> {
        const {filter, skip, take} = request;
        const whereCondition: Prisma.BillingConfigWhereInput = {
            workspaceId: filter.workSpaceId,
            deletedAt: null,
        };
        const total = await this.client.billingConfig.count({
            where: whereCondition,
        })
        const data = await this.client.billingConfig.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {createdAt: 'desc'},
        })
        const resEntity = data.map(this.toDomain);
        return {total, data: resEntity}
    }

    public async create(data: BillingConfigEntity): Promise<BillingConfigEntity | null> {
        const dataToSave = this.toPersistence(data);
        const created = await this.client.billingConfig.create({
            data: dataToSave,
        });
        return this.toDomain(created);
    }

    public async update(command: BillingConfigEntity): Promise<BillingConfigEntity | null> {
        // เช็คว่า config นี้เป็นของ workSpaceId เดียวกันจริงก่อน — ป้องกัน tenant หนึ่งแก้ไข/ย้าย
        // BillingConfig ของอีก tenant ได้ด้วยการเดา id
        const existing = await this.client.billingConfig.findFirst({
            where: {id: command.id, workspaceId: command.workSpaceId, deletedAt: null},
        });
        if (!existing) {
            return null;
        }
        const prismaData = this.toPersistence(command);
        const updated = await this.client.billingConfig.update({
            where: {id: prismaData.id},
            data: prismaData,
        });
        return this.toDomain(updated);
    }

    public async softDelete(id: string, workSpaceId: string): Promise<BillingConfigEntity | null> {
        const existing = await this.client.billingConfig.findFirst({
            where: {id, workspaceId: workSpaceId, deletedAt: null},
        });
        if (!existing) {
            return null;
        }
        const deleted = await this.client.billingConfig.update({
            where: {id},
            data: {deletedAt: new Date()},
        });
        return deleted ? this.toDomain(deleted) : null;
    }

    public async findByWorkSpaceId(workSpaceId: string): Promise<{ cutOffDay: number; invoiceOrientation: InvoiceOrientationType }> {
        const result = await this.client.billingConfig.findFirst({
            where: {workspaceId: workSpaceId, deletedAt: null},
        });
        return result
            ? {cutOffDay: result.cutoffDay, invoiceOrientation: result.invoiceOrientation}
            : {cutOffDay: 0, invoiceOrientation: 'PORTRAIT'};
    }

    public async findWorkSpaceExist(workSpaceId: string): Promise<boolean> {
        const result = await this.client.billingConfig.count({
            where: {workspaceId: workSpaceId, deletedAt: null},
        });
        return result > 0;
    }

    /**
     * แปลงข้อมูลจาก Prisma Model (Persistence Layer) เป็น BillingConfig Entity (Domain Layer)
     */
    private toDomain(prismaData: BillingConfig): BillingConfigEntity {
        return BillingConfigEntity.create({
            id: prismaData.id,
            workSpaceId: prismaData.workspaceId,
            cutoffDay: prismaData.cutoffDay,
            invoiceOrientation: prismaData.invoiceOrientation,
        });
    }

    /**
     * แปลงข้อมูลจาก BillingConfig Entity (Domain Layer) เป็น Prisma Model (Persistence Layer)
     */
    private toPersistence(entity: BillingConfigEntity): Prisma.BillingConfigUncheckedCreateInput {
        const data = entity.toJSON()
        return {
            id: data.id as string,
            cutoffDay: data.cutoffDay,
            // undefined = ไม่ได้ส่ง invoiceOrientation มา (create: ปล่อยให้ DB default เป็น PORTRAIT,
            // update: Prisma มองว่า "ไม่แก้ค่าเดิม" — ดู docs/feature/billing/config-invoice.md)
            invoiceOrientation: data.invoiceOrientation,
            // scalar ไม่ใช่ connect — ไม่ผ่าน relation ข้าม domain (phase 5a)
            workspaceId: data.workSpaceId as string
        };
    }
}
