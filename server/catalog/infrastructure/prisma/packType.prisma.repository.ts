import {PackType, Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {PackTypeEntity} from "@/server/catalog/domain/entities/packType.entity";
import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {SortOrderChange} from "@/server/catalog/domain/services/catalogSortOrder.service";
import {PackTypeNameExistError} from "@/server/catalog/domain/errors/catalog.error";

// B3 — docs/feature/bakery/B3-pack-types-presets.md — กติกาเดียวกับ ProductPrismaRepository (B2):
// ทุก query scope workSpaceId + deletedAt: null · เขียนด้วย updateMany (0 แถว = ไม่พบ) · ชื่อซ้ำชนพร้อมกัน → P2002 → error ชื่อซ้ำ
const ORDER_BY = [{sortOrder: 'asc'}, {createdAt: 'asc'}, {id: 'asc'}] satisfies Prisma.PackTypeOrderByWithRelationInput[];

const isUniqueViolation = (error: unknown) =>
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
// เทียบชื่อตรงตัว (ไม่สนตัวพิมพ์) อีกชั้น — mode:'insensitive' อาจถือ _ % เป็น wildcard (B2 review N1)
const hasSameName = (rows: { name: string }[], name: string) => rows.some((row) => row.name.toLowerCase() === name.toLowerCase());

export class PackTypePrismaRepository implements IPackTypeRepository {
    constructor(private readonly client: PrismaClient) {
    }

    async list(workSpaceId: string): Promise<PackTypeEntity[]> {
        const rows = await this.client.packType.findMany({where: {workSpaceId, deletedAt: null}, orderBy: ORDER_BY});
        return rows.map((row) => this.toDomain(row));
    }

    async findById(id: string, workSpaceId: string): Promise<PackTypeEntity | null> {
        const row = await this.client.packType.findFirst({where: {id, workSpaceId, deletedAt: null}});
        return row ? this.toDomain(row) : null;
    }

    async existsByName(workSpaceId: string, name: string, excludeId?: string): Promise<boolean> {
        const rows = await this.client.packType.findMany({
            where: {workSpaceId, deletedAt: null, name: {equals: name, mode: 'insensitive'}, ...(excludeId ? {id: {not: excludeId}} : {})},
            select: {name: true},
        });
        return hasSameName(rows, name);
    }

    async maxSortOrder(workSpaceId: string): Promise<number | null> {
        const result = await this.client.packType.aggregate({where: {workSpaceId, deletedAt: null}, _max: {sortOrder: true}});
        return result?._max?.sortOrder ?? null;
    }

    async create(entity: PackTypeEntity): Promise<PackTypeEntity> {
        try {
            return this.toDomain(await this.client.packType.create({data: this.toPersistence(entity)}));
        } catch (error) {
            if (isUniqueViolation(error)) throw new PackTypeNameExistError();
            throw error;
        }
    }

    async update(id: string, workSpaceId: string, data: {
        name?: string;
        ballCount?: number;
        price?: number | null;
        isActive?: boolean
    }): Promise<PackTypeEntity | null> {
        try {
            const result = await this.client.packType.updateMany({where: {id, workSpaceId, deletedAt: null}, data});
            if (result.count === 0) return null;
        } catch (error) {
            if (isUniqueViolation(error)) throw new PackTypeNameExistError();
            throw error;
        }
        return this.findById(id, workSpaceId);
    }

    async softDelete(id: string, workSpaceId: string): Promise<boolean> {
        // ไม่แตะสูตรที่ใช้แพ็กนี้ — สูตรขึ้น "ต้องแก้" ตอนอ่าน (กติกา 4)
        const result = await this.client.packType.updateMany({where: {id, workSpaceId, deletedAt: null}, data: {deletedAt: new Date()}});
        return result.count > 0;
    }

    async reorder(workSpaceId: string, changes: SortOrderChange[]): Promise<void> {
        // loop bound = แถวที่ลำดับเปลี่ยน (ปกติ 2 · มากสุด = จำนวนแพ็กของร้าน) — ธุรกรรมเดียว
        await this.client.$transaction(changes.map(({id, sortOrder}) =>
            this.client.packType.updateMany({where: {id, workSpaceId, deletedAt: null}, data: {sortOrder}})));
    }

    async countActive(workSpaceId: string): Promise<number> {
        return this.client.packType.count({where: {workSpaceId, isActive: true, deletedAt: null}});
    }

    private toDomain(row: PackType): PackTypeEntity {
        return PackTypeEntity.create({
            id: row.id,
            workSpaceId: row.workSpaceId,
            name: row.name,
            ballCount: row.ballCount,
            price: row.price === null ? null : row.price.toNumber(),
            isActive: row.isActive,
            sortOrder: row.sortOrder,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            deletedAt: row.deletedAt,
        });
    }

    private toPersistence(entity: PackTypeEntity): Prisma.PackTypeUncheckedCreateInput {
        const data = entity.toJSON();
        return {
            workSpaceId: data.workSpaceId,
            name: data.name,
            ballCount: data.ballCount,
            price: data.price,
            isActive: data.isActive,
            sortOrder: data.sortOrder,
        };
    }
}
