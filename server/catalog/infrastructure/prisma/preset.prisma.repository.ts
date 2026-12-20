import {Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {PresetEntity} from "@/server/catalog/domain/entities/preset.entity";
import {IPresetRepository, PresetItemInput} from "@/server/catalog/domain/repositories/preset.repository";
import {SortOrderChange} from "@/server/catalog/domain/services/catalogSortOrder.service";
import {PresetDuplicateItemError, PresetNameExistError} from "@/server/catalog/domain/errors/catalog.error";

// B3 — docs/feature/bakery/B3-pack-types-presets.md
// - สูตร scope workSpaceId + deletedAt: null · รายการ (PresetItem) ไม่มี soft delete — แก้สูตร = ลบชุดเดิม + เขียนชุดใหม่
// - repository เปิด $transaction เอง จึงรับ PrismaClient: แก้สูตรใช้ interactive transaction — ถ้า updateMany ไม่เจอสูตร (ของร้านอื่น/ถูกลบ)
//   หยุดก่อนแตะรายการ (array transaction จะยังรัน createMany ต่อ = เขียนรายการของร้านนี้ใต้ presetId ของคนอื่น)
// - relation ภายใน domain (แพ็ก/แป้ง/ไส้) ใช้แค่อ่านชื่อ — แม้ถูกลบแล้วก็ยังอ่านได้ ใช้แสดงเหตุผล "ต้องแก้"
const ORDER_BY = [{sortOrder: 'asc'}, {createdAt: 'asc'}, {id: 'asc'}] satisfies Prisma.PresetOrderByWithRelationInput[];
const INCLUDE = {
    packType: {select: {name: true}},
    items: {
        include: {product: {select: {name: true}}, productAttribute: {select: {name: true}}},
        orderBy: [{sortOrder: 'asc'}, {id: 'asc'}],
    },
} satisfies Prisma.PresetInclude;
type PresetRow = Prisma.PresetGetPayload<{ include: typeof INCLUDE }>;

const uniqueViolationTarget = (error: unknown): string | null => {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return null;
    return `${error.message} ${JSON.stringify(error.meta ?? {})}`;
};
// P2002 มาจาก index ชื่อสูตร หรือ index คู่ (แป้ง, ไส้) ของรายการ — orchestrator ตรวจทั้งสองก่อนแล้ว ที่นี่คือกันชนพร้อมกัน/หลุด
const mapUniqueViolation = (error: unknown) => {
    const target = uniqueViolationTarget(error);
    if (target === null) return error;
    return target.includes('PresetItem') ? new PresetDuplicateItemError() : new PresetNameExistError();
};
const hasSameName = (rows: { name: string }[], name: string) => rows.some((row) => row.name.toLowerCase() === name.toLowerCase());

export class PresetPrismaRepository implements IPresetRepository {
    constructor(private readonly client: PrismaClient) {
    }

    async list(workSpaceId: string): Promise<PresetEntity[]> {
        const rows = await this.client.preset.findMany({where: {workSpaceId, deletedAt: null}, include: INCLUDE, orderBy: ORDER_BY});
        return rows.map((row) => this.toDomain(row));
    }

    async findById(id: string, workSpaceId: string): Promise<PresetEntity | null> {
        const row = await this.client.preset.findFirst({where: {id, workSpaceId, deletedAt: null}, include: INCLUDE});
        return row ? this.toDomain(row) : null;
    }

    async existsByName(workSpaceId: string, name: string, excludeId?: string): Promise<boolean> {
        const rows = await this.client.preset.findMany({
            where: {workSpaceId, deletedAt: null, name: {equals: name, mode: 'insensitive'}, ...(excludeId ? {id: {not: excludeId}} : {})},
            select: {name: true},
        });
        return hasSameName(rows, name);
    }

    async maxSortOrder(workSpaceId: string): Promise<number | null> {
        const result = await this.client.preset.aggregate({where: {workSpaceId, deletedAt: null}, _max: {sortOrder: true}});
        return result?._max?.sortOrder ?? null;
    }

    async create(entity: PresetEntity): Promise<PresetEntity> {
        const data = entity.toJSON();
        try {
            // สูตร + รายการในคำสั่งเดียว (nested createMany = atomic)
            const row = await this.client.preset.create({
                data: {
                    workSpaceId: data.workSpaceId,
                    name: data.name,
                    packTypeId: data.packTypeId,
                    isActive: data.isActive,
                    sortOrder: data.sortOrder,
                    items: {createMany: {data: data.items.map((item) => this.toItemPersistence(item, data.workSpaceId))}},
                },
                include: INCLUDE,
            });
            return this.toDomain(row);
        } catch (error) {
            throw mapUniqueViolation(error);
        }
    }

    async update(id: string, workSpaceId: string, data: {
        name?: string;
        packTypeId?: string;
        isActive?: boolean;
        items?: PresetItemInput[]
    }): Promise<PresetEntity | null> {
        const {items, ...fields} = data;
        try {
            const found = await this.client.$transaction(async (tx) => {
                const result = await tx.preset.updateMany({where: {id, workSpaceId, deletedAt: null}, data: fields});
                if (result.count === 0) return false;
                if (items) {
                    await tx.presetItem.deleteMany({where: {presetId: id, workSpaceId}});
                    await tx.presetItem.createMany({data: items.map((item) => ({...this.toItemPersistence(item, workSpaceId), presetId: id}))});
                }
                return true;
            });
            if (!found) return null;
        } catch (error) {
            throw mapUniqueViolation(error);
        }
        return this.findById(id, workSpaceId);
    }

    async softDelete(id: string, workSpaceId: string): Promise<boolean> {
        const result = await this.client.preset.updateMany({where: {id, workSpaceId, deletedAt: null}, data: {deletedAt: new Date()}});
        return result.count > 0;
    }

    async reorder(workSpaceId: string, changes: SortOrderChange[]): Promise<void> {
        await this.client.$transaction(changes.map(({id, sortOrder}) =>
            this.client.preset.updateMany({where: {id, workSpaceId, deletedAt: null}, data: {sortOrder}})));
    }

    private toItemPersistence(item: PresetItemInput, workSpaceId: string) {
        return {
            productId: item.productId,
            productAttributeId: item.productAttributeId,
            ballCount: item.ballCount,
            sortOrder: item.sortOrder,
            workSpaceId,
        };
    }

    private toDomain(row: PresetRow): PresetEntity {
        return PresetEntity.create({
            id: row.id,
            workSpaceId: row.workSpaceId,
            name: row.name,
            packTypeId: row.packTypeId,
            packTypeName: row.packType.name,
            isActive: row.isActive,
            sortOrder: row.sortOrder,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            deletedAt: row.deletedAt,
            items: row.items.map((item) => ({
                id: item.id,
                productId: item.productId,
                productAttributeId: item.productAttributeId,
                ballCount: item.ballCount,
                sortOrder: item.sortOrder,
                productName: item.product.name,
                attributeName: item.productAttribute?.name ?? null,
            })),
        });
    }
}
