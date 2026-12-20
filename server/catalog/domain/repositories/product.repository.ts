import {ProductEntity} from "@/server/catalog/domain/entities/product.entity";
import {ProductAttributeEntity} from "@/server/catalog/domain/entities/productAttribute.entity";
import {SortOrderChange} from "@/server/catalog/domain/services/catalogSortOrder.service";

// B2 — repository ของ aggregate แป้ง (รวมไส้ — ทุกการแก้ไส้ต้องรู้ว่าแป้งเป็นของร้านไหน)
// ทุก method scope ด้วย workSpaceId (ค่าจาก getAuthorizedActionContext()) และอ่าน/แก้เฉพาะแถวที่ไม่ถูกลบ
export interface IProductRepository {
    // แป้งที่ไม่ถูกลบของร้าน พร้อมไส้ที่ไม่ถูกลบ เรียงตาม sortOrder
    list(workSpaceId: string): Promise<ProductEntity[]>;

    findById(id: string, workSpaceId: string): Promise<ProductEntity | null>;

    // มีแป้งที่ไม่ถูกลบชื่อนี้ในร้านแล้วหรือไม่ (ไม่สนตัวพิมพ์) — excludeId = ตัวที่กำลังแก้ชื่อ
    existsByName(workSpaceId: string, name: string, excludeId?: string): Promise<boolean>;

    maxSortOrder(workSpaceId: string): Promise<number | null>;

    create(entity: ProductEntity): Promise<ProductEntity>;

    // แก้ชื่อ/ราคา/เปิด-ปิด — null = ไม่พบในร้านนี้
    update(id: string, workSpaceId: string, data: { name?: string; price?: number | null; isActive?: boolean }): Promise<ProductEntity | null>;

    // soft delete แป้ง + ไส้ทั้งหมดของแป้งนั้นในธุรกรรมเดียว — false = ไม่พบในร้านนี้
    softDeleteWithAttributes(id: string, workSpaceId: string): Promise<boolean>;

    // เขียนลำดับใหม่ (เฉพาะแถวที่เปลี่ยน) ในธุรกรรมเดียว
    reorder(workSpaceId: string, changes: SortOrderChange[]): Promise<void>;

    // แป้งที่เปิดอยู่และไม่ถูกลบ — onboarding (hasProduct)
    countActive(workSpaceId: string): Promise<number>;

    findAttributeById(id: string, workSpaceId: string): Promise<ProductAttributeEntity | null>;

    // ไส้ที่ไม่ถูกลบของแป้ง เรียงตาม sortOrder
    listAttributes(productId: string, workSpaceId: string): Promise<ProductAttributeEntity[]>;

    // ซ้ำเฉพาะในกลุ่มเดียวกันของแป้งเดียวกัน (ไม่สนตัวพิมพ์ · ที่ถูกลบไม่นับ)
    existsAttributeByName(productId: string, workSpaceId: string, groupName: string, name: string, excludeId?: string): Promise<boolean>;

    maxAttributeSortOrder(productId: string, workSpaceId: string): Promise<number | null>;

    createAttribute(entity: ProductAttributeEntity): Promise<ProductAttributeEntity>;

    updateAttribute(id: string, workSpaceId: string, data: { name?: string; isActive?: boolean }): Promise<ProductAttributeEntity | null>;

    softDeleteAttribute(id: string, workSpaceId: string): Promise<boolean>;

    reorderAttributes(workSpaceId: string, changes: SortOrderChange[]): Promise<void>;
}
