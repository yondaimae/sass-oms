import {UtilitySettingEntity, UtilitySettingType} from "@/server/billing/domain/entities/utilitySetting.entity";
import {
    IResponseListUtilitySetting,
    RequestListUtilitySettingCommand
} from "@/server/billing/applications/dto/utilitySetting.dto";

export interface IUtilitySettingRepository {
    // อัตราของเดือนนั้น: แถวที่สร้างล่าสุดที่เริ่มมีผลไม่เกินเดือนนั้น — ปิดใช้งาน = null ดู docs/fix/billing/rate-change-flow.md
    findForCycle(workSpaceId: string, type: UtilitySettingType, cycleMonth: number, cycleYear: number): Promise<UtilitySettingEntity | null>;

    // แถวล่าสุดของ chain (ที่หน้าตั้งค่าแสดง/แก้) ไม่สนสวิตช์เปิดปิด
    findChainHead(workSpaceId: string, type: UtilitySettingType): Promise<UtilitySettingEntity | null>;

    create(data: UtilitySettingEntity): Promise<UtilitySettingEntity | null>;

    list(request: RequestListUtilitySettingCommand): Promise<IResponseListUtilitySetting>;

    // แถวใหม่ต่อจาก command.id (แถวเดิมยังเป็นอัตราของเดือนก่อนแถวใหม่เริ่ม) — null = ไม่เจอ/ถูกแทนที่ไปแล้ว
    update(command: UtilitySettingEntity): Promise<UtilitySettingEntity | null>;

    // ลบทั้ง chain ของประเภทนั้น
    softDelete(id: string, workSpaceId: string): Promise<UtilitySettingEntity | null>;

    existsByWorkSpaceId(workSpaceId: string): Promise<boolean>;
}
