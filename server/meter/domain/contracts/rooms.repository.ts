export interface IRoomRepository {
    findExistByIds(ids: string[], workSpaceId: string): Promise<string[]>;

    // id ของห้องที่ยังไม่ถูกลบ — ใช้ซ่อนมิเตอร์ของห้องที่ถูกลบแทนการ join room (phase 4)
    findLiveIdsByWorkSpaceId(workSpaceId: string): Promise<string[]>;
}
