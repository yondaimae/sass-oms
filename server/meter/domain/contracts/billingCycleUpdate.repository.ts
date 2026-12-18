export interface IBillingCycleUpdateRepository {
    // ห้องที่ยังมีบิล live ในรอบของเดือนนั้น — ห้องเหล่านี้จดมิเตอร์ไม่ได้ (แก้ผ่าน Edit Invoice) ห้องที่ไม่มีบิล / บิลถูกลบ / รอบถูกลบ จดได้
    // ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule G
    findRoomIdsWithLiveInvoice(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<string[]>;
}
