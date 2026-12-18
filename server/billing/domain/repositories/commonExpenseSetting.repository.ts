// APP-04a — สถานะ "หอนี้ไม่เก็บค่าส่วนกลาง" ต่อ workspace (ไม่มีแถว = เก็บตามปกติ)
// ดู docs/feature/launch/phase1-sales-launch.md § 7
export interface ICommonExpenseSettingRepository {
    isNotCollected(workSpaceId: string): Promise<boolean>;

    setNotCollected(workSpaceId: string, notCollected: boolean, actorId?: string): Promise<void>;
}
