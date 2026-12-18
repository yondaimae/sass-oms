// สิ่งที่ billing ต้องการจาก meter ตอนเปลี่ยนอัตราค่าน้ำ/ไฟ (docs/fix/billing/rate-change-flow.md)
export interface MeterRepriceScope {
    workSpaceId: string;
    type: 'ELECTRIC' | 'WATER';
    cycleMonth: number;
    cycleYear: number;
    newPrice: number;
    // ห้องที่บิลของเดือนนั้นเผยแพร่แล้ว — เลขของห้องเหล่านี้ไม่ถูกแตะ (บิลที่ส่งถึงผู้เช่าแล้วไม่เปลี่ยน)
    excludeRoomIds: string[];
}

export interface IMeterRateChangeRepository {
    // "เดือนนี้" = เดือนล่าสุดที่มีเลขมิเตอร์ของประเภทนั้น — null = ยังไม่เคยจด
    findLatestReadingCycle(workSpaceId: string, type: 'ELECTRIC' | 'WATER'): Promise<{ cycleMonth: number; cycleYear: number } | null>;

    countRepriceable(scope: MeterRepriceScope): Promise<{ readingCount: number; roomCount: number }>;

    // ต้องเรียกผ่าน meterReadingPublicService(tx) ให้อยู่ใน transaction เดียวกับการเปลี่ยนอัตรา
    repriceReadings(scope: MeterRepriceScope & { reason: string; actorId: string }): Promise<{ repricedCount: number }>;
}
