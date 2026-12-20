import {PresetEntity, PresetItemProps} from "@/server/catalog/domain/entities/preset.entity";
import {SortOrderChange} from "@/server/catalog/domain/services/catalogSortOrder.service";

export type PresetItemInput = Pick<PresetItemProps, 'productId' | 'productAttributeId' | 'ballCount' | 'sortOrder'>;

// B3 — สูตรของร้าน — ทุก method scope ด้วย workSpaceId และแตะเฉพาะสูตรที่ไม่ถูกลบ
// repository เปิด $transaction เอง (สร้างสูตร+รายการ · แทนรายการทั้งชุด) จึงรับ PrismaClient
export interface IPresetRepository {
    // สูตรที่ไม่ถูกลบ พร้อมรายการ (มีชื่อแป้ง/ไส้/แพ็กจาก relation แม้ถูกลบแล้ว — ใช้แสดงเหตุผล "ต้องแก้") เรียงตาม sortOrder
    list(workSpaceId: string): Promise<PresetEntity[]>;

    findById(id: string, workSpaceId: string): Promise<PresetEntity | null>;

    existsByName(workSpaceId: string, name: string, excludeId?: string): Promise<boolean>;

    maxSortOrder(workSpaceId: string): Promise<number | null>;

    // สร้างสูตร + รายการในคำสั่งเดียว (atomic)
    create(entity: PresetEntity): Promise<PresetEntity>;

    // แก้ชื่อ/แพ็ก/เปิด-ปิด · items = แทนรายการทั้งชุด (ลบชุดเดิม + เขียนชุดใหม่) ในธุรกรรมเดียว · null = ไม่พบในร้านนี้
    update(id: string, workSpaceId: string, data: {
        name?: string;
        packTypeId?: string;
        isActive?: boolean;
        items?: PresetItemInput[]
    }): Promise<PresetEntity | null>;

    softDelete(id: string, workSpaceId: string): Promise<boolean>;

    reorder(workSpaceId: string, changes: SortOrderChange[]): Promise<void>;
}
