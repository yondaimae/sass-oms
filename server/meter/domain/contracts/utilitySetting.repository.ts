export interface IUtilitySettingRepository {
    // อัตราของเดือนนั้น (อัตรามีเดือนที่เริ่มมีผล) — null = ยังไม่ตั้งหรือปิดใช้งาน ดู docs/fix/billing/rate-change-flow.md
    findForCycle(workSpaceId: string, type: 'ELECTRIC' | 'WATER', cycleMonth: number, cycleYear: number): Promise<{ unitPrice: number } | null>;
}
