export interface IRoomRepository {
    // phase 5b — billing ไม่อ่าน client.room เอง ทุกอย่างเรื่องห้องผ่าน RoomPublicService
    // (docs/fix/architecture/phase5b-billing-room-boundary.md)
    findExistByIds(ids: string[], workSpaceId: string): Promise<string[]>;

    findLiveIdsByWorkSpaceId(workSpaceId: string): Promise<string[]>;

    findLiveRentsByWorkSpaceId(workSpaceId: string, ids?: string[]): Promise<{ id: string; baseRent: number }[]>;

    // รวมห้องที่ถูกลบแล้ว — ใช้แสดงประวัติ
    findNamesByIds(ids: string[], workSpaceId: string): Promise<{ id: string; name: string }[]>;

    existsByWorkSpaceId(workSpaceId: string): Promise<boolean>;

    findOccupiedByIds(ids: string[], workSpaceId: string): Promise<{
        id?: string;
        name: string;
        baseRent: number;
        workSpaceId?: string;
        roomTypeId: number;
        status: "VACANT" | "OCCUPIED";
        description?: string | null;
        createdAt?: Date;
        updatedAt?: Date;
        DeletedAt?: Date | null;
    }[]>
}
