import {Prisma, PrismaClient, Product, ProductAttribute} from "@/server/share/libs/prisma";
import {ProductEntity} from "@/server/catalog/domain/entities/product.entity";
import {ProductAttributeEntity, ProductAttributeProps} from "@/server/catalog/domain/entities/productAttribute.entity";
import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {SortOrderChange} from "@/server/catalog/domain/services/catalogSortOrder.service";
import {ProductAttributeNameExistError, ProductNameExistError} from "@/server/catalog/domain/errors/catalog.error";

// B2 — docs/feature/bakery/B2-products-attributes.md
// - ทุก query scope ด้วย workSpaceId และแตะเฉพาะแถวที่ไม่ถูกลบ · เขียนด้วย updateMany({id, workSpaceId, deletedAt: null}) — 0 แถว = ไม่พบ
//   (ของร้านอื่น/ถูกลบ) ไม่บอกความต่าง
// - repository เปิด $transaction เอง (ลบแป้ง+ไส้ · เขียนลำดับใหม่) จึงรับ PrismaClient ตามกติกา "repository owns transaction" ใน CLAUDE.md
// - ชื่อซ้ำ: orchestrator เช็คก่อน (ไม่สนตัวพิมพ์) · ชนกันพร้อมกันจริง partial unique index ใน DB โยน P2002 → แปลงเป็น error ชื่อซ้ำ
const ORDER_BY = [{sortOrder: 'asc'}, {createdAt: 'asc'}, {id: 'asc'}] satisfies Prisma.ProductOrderByWithRelationInput[];
const ATTRIBUTE_ORDER_BY = [{sortOrder: 'asc'}, {createdAt: 'asc'}, {id: 'asc'}] satisfies Prisma.ProductAttributeOrderByWithRelationInput[];
const LIVE_ATTRIBUTES = {where: {deletedAt: null}, orderBy: ATTRIBUTE_ORDER_BY} satisfies Prisma.Product$attributesArgs;
// B3 (ส่งต่อ B2 L1) — ไส้ที่อ่าน/แก้ตรงต้องอยู่ใต้แป้งที่ยังไม่ถูกลบด้วย: เพิ่มไส้แข่งกับลบแป้ง (2 แท็บ) อาจทิ้งไส้ที่ไม่ถูกลบไว้ใต้แป้งที่ลบแล้ว
// — ไส้แบบนั้นต้องไม่ถูกนับว่ามีอยู่ (list/findById ซ้อนไส้ใต้แป้งที่ไม่ถูกลบอยู่แล้ว)
const LIVE_ATTRIBUTE = {deletedAt: null, product: {deletedAt: null}} satisfies Prisma.ProductAttributeWhereInput;

const isUniqueViolation = (error: unknown) =>
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

// review N1 — mode:'insensitive' อาจถูกแปลงเป็น ILIKE ที่ถือ _ และ % เป็น wildcard → เทียบชื่อตรงตัว (ไม่สนตัวพิมพ์) อีกชั้น
// ให้ตรงกับ partial unique index lower(name) — แถวที่ได้มาเป็นแค่ชื่อในร้านเดียว (จำนวนน้อย)
const hasSameName = (rows: { name: string }[], name: string) => rows.some((row) => row.name.toLowerCase() === name.toLowerCase());

export class ProductPrismaRepository implements IProductRepository {
    constructor(private readonly client: PrismaClient) {
    }

    async list(workSpaceId: string): Promise<ProductEntity[]> {
        const rows = await this.client.product.findMany({
            where: {workSpaceId, deletedAt: null},
            include: {attributes: LIVE_ATTRIBUTES},
            orderBy: ORDER_BY,
        });
        return rows.map((row) => this.toDomain(row, row.attributes));
    }

    async findById(id: string, workSpaceId: string): Promise<ProductEntity | null> {
        const row = await this.client.product.findFirst({
            where: {id, workSpaceId, deletedAt: null},
            include: {attributes: LIVE_ATTRIBUTES},
        });
        return row ? this.toDomain(row, row.attributes) : null;
    }

    async existsByName(workSpaceId: string, name: string, excludeId?: string): Promise<boolean> {
        const rows = await this.client.product.findMany({
            where: {workSpaceId, deletedAt: null, name: {equals: name, mode: 'insensitive'}, ...(excludeId ? {id: {not: excludeId}} : {})},
            select: {name: true},
        });
        return hasSameName(rows, name);
    }

    async maxSortOrder(workSpaceId: string): Promise<number | null> {
        const result = await this.client.product.aggregate({where: {workSpaceId, deletedAt: null}, _max: {sortOrder: true}});
        return result?._max?.sortOrder ?? null;
    }

    async create(entity: ProductEntity): Promise<ProductEntity> {
        try {
            const row = await this.client.product.create({data: this.toPersistence(entity)});
            return this.toDomain(row, []);
        } catch (error) {
            if (isUniqueViolation(error)) throw new ProductNameExistError();
            throw error;
        }
    }

    async update(id: string, workSpaceId: string, data: { name?: string; price?: number | null; isActive?: boolean }): Promise<ProductEntity | null> {
        try {
            const result = await this.client.product.updateMany({where: {id, workSpaceId, deletedAt: null}, data});
            if (result.count === 0) return null;
        } catch (error) {
            if (isUniqueViolation(error)) throw new ProductNameExistError();
            throw error;
        }
        return this.findById(id, workSpaceId);
    }

    async softDeleteWithAttributes(id: string, workSpaceId: string): Promise<boolean> {
        const deletedAt = new Date();
        // ไส้ของแป้งนี้ถูก soft delete ตาม — batch เดียว (ไม่วนทีละไส้) · ไส้ผูก workSpaceId เดียวกัน จึงไม่แตะของร้านอื่นแม้ id ไม่ใช่ของร้านนี้
        const [product] = await this.client.$transaction([
            this.client.product.updateMany({where: {id, workSpaceId, deletedAt: null}, data: {deletedAt}}),
            this.client.productAttribute.updateMany({where: {productId: id, workSpaceId, deletedAt: null}, data: {deletedAt}}),
        ]);
        return product.count > 0;
    }

    async reorder(workSpaceId: string, changes: SortOrderChange[]): Promise<void> {
        // loop bound = แถวที่ลำดับเปลี่ยน (ปกติ 2 · มากสุด = จำนวนแป้งของร้าน) — ธุรกรรมเดียว
        await this.client.$transaction(changes.map(({id, sortOrder}) =>
            this.client.product.updateMany({where: {id, workSpaceId, deletedAt: null}, data: {sortOrder}})));
    }

    async countActive(workSpaceId: string): Promise<number> {
        return this.client.product.count({where: {workSpaceId, isActive: true, deletedAt: null}});
    }

    async findAttributeById(id: string, workSpaceId: string): Promise<ProductAttributeEntity | null> {
        const row = await this.client.productAttribute.findFirst({where: {id, workSpaceId, ...LIVE_ATTRIBUTE}});
        return row ? this.toAttributeDomain(row) : null;
    }

    async listAttributes(productId: string, workSpaceId: string): Promise<ProductAttributeEntity[]> {
        const rows = await this.client.productAttribute.findMany({
            where: {productId, workSpaceId, ...LIVE_ATTRIBUTE},
            orderBy: ATTRIBUTE_ORDER_BY,
        });
        return rows.map((row) => this.toAttributeDomain(row));
    }

    async existsAttributeByName(productId: string, workSpaceId: string, groupName: string, name: string, excludeId?: string): Promise<boolean> {
        const rows = await this.client.productAttribute.findMany({
            where: {
                productId, workSpaceId, groupName, deletedAt: null,
                name: {equals: name, mode: 'insensitive'},
                ...(excludeId ? {id: {not: excludeId}} : {}),
            },
            select: {name: true},
        });
        return hasSameName(rows, name);
    }

    async maxAttributeSortOrder(productId: string, workSpaceId: string): Promise<number | null> {
        const result = await this.client.productAttribute.aggregate({
            where: {productId, workSpaceId, deletedAt: null},
            _max: {sortOrder: true},
        });
        return result?._max?.sortOrder ?? null;
    }

    async createAttribute(entity: ProductAttributeEntity): Promise<ProductAttributeEntity> {
        try {
            const row = await this.client.productAttribute.create({data: this.toAttributePersistence(entity)});
            return this.toAttributeDomain(row);
        } catch (error) {
            if (isUniqueViolation(error)) throw new ProductAttributeNameExistError();
            throw error;
        }
    }

    async updateAttribute(id: string, workSpaceId: string, data: { name?: string; isActive?: boolean }): Promise<ProductAttributeEntity | null> {
        try {
            const result = await this.client.productAttribute.updateMany({where: {id, workSpaceId, ...LIVE_ATTRIBUTE}, data});
            if (result.count === 0) return null;
        } catch (error) {
            if (isUniqueViolation(error)) throw new ProductAttributeNameExistError();
            throw error;
        }
        return this.findAttributeById(id, workSpaceId);
    }

    async softDeleteAttribute(id: string, workSpaceId: string): Promise<boolean> {
        const result = await this.client.productAttribute.updateMany({
            where: {id, workSpaceId, ...LIVE_ATTRIBUTE},
            data: {deletedAt: new Date()},
        });
        return result.count > 0;
    }

    async reorderAttributes(workSpaceId: string, changes: SortOrderChange[]): Promise<void> {
        await this.client.$transaction(changes.map(({id, sortOrder}) =>
            this.client.productAttribute.updateMany({where: {id, workSpaceId, deletedAt: null}, data: {sortOrder}})));
    }

    private toDomain(row: Product, attributes: ProductAttribute[]): ProductEntity {
        return ProductEntity.create({
            id: row.id,
            workSpaceId: row.workSpaceId,
            name: row.name,
            price: row.price === null ? null : row.price.toNumber(),
            isActive: row.isActive,
            sortOrder: row.sortOrder,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            deletedAt: row.deletedAt,
            attributes: attributes.map((attribute) => this.toAttributeDomain(attribute).toJSON()),
        });
    }

    private toPersistence(entity: ProductEntity): Prisma.ProductUncheckedCreateInput {
        const data = entity.toJSON();
        return {
            workSpaceId: data.workSpaceId,
            name: data.name,
            price: data.price,
            isActive: data.isActive,
            sortOrder: data.sortOrder,
        };
    }

    private toAttributeDomain(row: ProductAttribute): ProductAttributeEntity {
        const props: ProductAttributeProps = {
            id: row.id,
            workSpaceId: row.workSpaceId,
            productId: row.productId,
            groupName: row.groupName,
            name: row.name,
            isActive: row.isActive,
            sortOrder: row.sortOrder,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            deletedAt: row.deletedAt,
        };
        return ProductAttributeEntity.create(props);
    }

    private toAttributePersistence(entity: ProductAttributeEntity): Prisma.ProductAttributeUncheckedCreateInput {
        const data = entity.toJSON();
        return {
            workSpaceId: data.workSpaceId,
            productId: data.productId,
            groupName: data.groupName,
            name: data.name,
            isActive: data.isActive,
            sortOrder: data.sortOrder,
        };
    }
}
