import {unstable_cache} from "next/cache";
import {ITransactionClient, Prisma, PrismaClient, WorkSpaces} from "@/server/share/libs/prisma";
import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";
import {WorkSpaceEntity} from "@/server/tenant/domain/entities/workSpace.entity";

// 1 วัน — ค่าไม่เปลี่ยนจริง ตั้งไว้เป็น safety net เท่านั้น
const WORKSPACE_TENANT_CACHE_SECONDS = 86400;

import {readPII, writePII} from "@/server/share/libs/crypto/piiField";

type PrismaClientLike = PrismaClient | ITransactionClient;
// F5 — ที่อยู่/เบอร์ของหอเข้ารหัสใน DB, entity ถือ plaintext ดู docs/fix/security/encrypt-remaining-pii-f5.md
const TABLE = 'WorkSpaces';

export class WorkSpacePrismaRepository implements IWorkSpaceRepository {
    // ใช้สำหรับเชื่อมกับ Prisma Client
    constructor(private readonly client: PrismaClientLike) {
    }

    /**
     * บันทึกข้อมูล WorkSpace ใหม่ — สร้าง Entity ภายในเพื่อรัน business validation ก่อนบันทึก
     * แล้วคืนเฉพาะ shape ที่ผู้เรียกใช้ (ไม่คืน Entity ออกไปข้ามขอบเขต domain)
     */
    public async create(props: { name: string; description?: string | null; tenantId: string }): Promise<{ id: string } | null> {
        const workSpace = WorkSpaceEntity.create(props);
        const dataToSave = this.toPersistence(workSpace);
        const created = await this.client.workSpaces.create({
            data: dataToSave,
        });
        if (!created) return null;
        return {id: created.id};
    }

    public async findByTenantId(id: string): Promise<WorkSpaceEntity | null> {
        const data = await this.client.workSpaces.findFirst({
            where: {tenantId: id, deletedAt: null},
        });
        return data ? this.toDomain(data) : null;
    }

    public async findManyByIds(ids: string[]): Promise<WorkSpaceEntity[]> {
        if (ids.length === 0) return [];
        const rows = await this.client.workSpaces.findMany({where: {id: {in: ids}, deletedAt: null}});
        return rows.map((row) => this.toDomain(row));
    }

    public async findById(id: string): Promise<WorkSpaceEntity | null> {
        const data = await this.client.workSpaces.findFirst({
            where: {id, deletedAt: null},
        });
        return data ? this.toDomain(data) : null;
    }

    // workspace ไม่เคยย้าย tenant จึง cache ได้ยาว (key/tag ต่อ workspace) — cache อยู่ใน infrastructure ไม่ใช่ application
    // layer ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md
    public async findTenantIdById(id: string): Promise<string | null> {
        const load = unstable_cache(
            async (workSpaceId: string) => {
                const data = await this.client.workSpaces.findUnique({where: {id: workSpaceId}, select: {tenantId: true}});
                return data?.tenantId ?? null;
            },
            [`workspace-tenant-${id}`],
            {tags: [`workspace-tenant:${id}`], revalidate: WORKSPACE_TENANT_CACHE_SECONDS},
        );
        return load(id);
    }

    public async update(workSpace: WorkSpaceEntity): Promise<WorkSpaceEntity | null> {
        const dataToSave = this.toPersistence(workSpace);
        const updated = await this.client.workSpaces.update({
            where: {id: workSpace.id},
            data: dataToSave,
        });
        return updated ? this.toDomain(updated) : null;
    }

    public async listByTenantId(tenantId: string): Promise<WorkSpaceEntity[]> {
        const data = await this.client.workSpaces.findMany({
            where: {tenantId, deletedAt: null},
            orderBy: {createdAt: 'asc'},
        });
        return data.map((workSpace) => this.toDomain(workSpace));
    }

    public async countByTenantId(tenantId: string): Promise<number> {
        return this.client.workSpaces.count({
            where: {tenantId, deletedAt: null},
        });
    }

    public async softDelete(id: string): Promise<void> {
        await this.client.workSpaces.update({
            where: {id},
            data: {deletedAt: new Date()},
        });
    }

    /**
     * แปลงข้อมูลจาก Prisma Model (Persistence Layer) เป็น WorkSpace Entity (Domain Layer)
     */
    private toDomain(prismaTenant: WorkSpaces): WorkSpaceEntity {
        return WorkSpaceEntity.create({
            id: prismaTenant.id,
            name: prismaTenant.name,
            description: prismaTenant.description,
            logoUrl: prismaTenant.logoUrl,
            logoPath: prismaTenant.logoPath,
            logoBucket: prismaTenant.logoBucket,
            address: readPII(prismaTenant.address, {table: TABLE, field: 'address'}),
            mobile: readPII(prismaTenant.mobile, {table: TABLE, field: 'mobile'}),
            phone: readPII(prismaTenant.phone, {table: TABLE, field: 'phone'}),
            tenantId: prismaTenant.tenantId,
            createdAt: prismaTenant.createdAt,
            updatedAt: prismaTenant.updatedAt,
            deletedAt: prismaTenant.deletedAt,
            setupCompletedAt: prismaTenant.setupCompletedAt,
            tourCompletedAt: prismaTenant.tourCompletedAt,
        });
    }

    /**
     * แปลงข้อมูลจาก WorkSpace Entity (Domain Layer) เป็น Prisma Model (Persistence Layer)
     */
    private toPersistence(tenantEntity: WorkSpaceEntity): Prisma.WorkSpacesCreateInput {
        return {
            id: tenantEntity.id,
            name: tenantEntity.name,
            description: tenantEntity.description,
            logoUrl: tenantEntity.logoUrl,
            logoPath: tenantEntity.logoPath,
            logoBucket: tenantEntity.logoBucket,
            address: writePII(tenantEntity.address),
            mobile: writePII(tenantEntity.mobile),
            phone: writePII(tenantEntity.phone),
            tenant: {
                connect: {id: tenantEntity.tenantId}, // relationship with Plan
            },
            createdAt: tenantEntity.createdAt,
            updatedAt: tenantEntity.updatedAt,
            deletedAt: tenantEntity.deletedAt,
            setupCompletedAt: tenantEntity.setupCompletedAt,
            tourCompletedAt: tenantEntity.tourCompletedAt,
        };
    }
}
