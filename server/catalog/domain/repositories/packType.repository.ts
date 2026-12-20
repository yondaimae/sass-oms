import {PackTypeEntity} from "@/server/catalog/domain/entities/packType.entity";
import {SortOrderChange} from "@/server/catalog/domain/services/catalogSortOrder.service";

// B3 — แพ็กของร้าน — ทุก method scope ด้วย workSpaceId (ค่าจาก getAuthorizedActionContext()) และแตะเฉพาะแถวที่ไม่ถูกลบ
export interface IPackTypeRepository {
    // แพ็กที่ไม่ถูกลบของร้าน (ทั้งเปิดและปิด) เรียงตาม sortOrder
    list(workSpaceId: string): Promise<PackTypeEntity[]>;

    findById(id: string, workSpaceId: string): Promise<PackTypeEntity | null>;

    // มีแพ็กที่ไม่ถูกลบชื่อนี้ในร้านแล้วหรือไม่ (ไม่สนตัวพิมพ์ · เทียบตรงตัวอีกชั้นกัน _ %) — excludeId = ตัวที่กำลังแก้
    existsByName(workSpaceId: string, name: string, excludeId?: string): Promise<boolean>;

    maxSortOrder(workSpaceId: string): Promise<number | null>;

    create(entity: PackTypeEntity): Promise<PackTypeEntity>;

    // null = ไม่พบในร้านนี้ — เปลี่ยน ballCount/ปิดได้เสมอ (สูตรที่ใช้อยู่ขึ้น "ต้องแก้" เอง)
    update(id: string, workSpaceId: string, data: {
        name?: string;
        ballCount?: number;
        price?: number | null;
        isActive?: boolean
    }): Promise<PackTypeEntity | null>;

    // soft delete — ไม่บล็อกแม้สูตรใช้อยู่ · false = ไม่พบในร้านนี้
    softDelete(id: string, workSpaceId: string): Promise<boolean>;

    reorder(workSpaceId: string, changes: SortOrderChange[]): Promise<void>;

    // แพ็กที่เปิดอยู่และไม่ถูกลบ — onboarding (hasPackType)
    countActive(workSpaceId: string): Promise<number>;
}
