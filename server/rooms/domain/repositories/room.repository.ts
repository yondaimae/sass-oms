import {RoomEntity} from "@/server/rooms/domain/entities/room.entity";
import {RequestListRoomCommand} from "@/server/rooms/applications/dto/room.dto";

export interface IRoomRepository {
    create(data: RoomEntity): Promise<RoomEntity | null>

    list(request: RequestListRoomCommand): Promise<{ data: RoomEntity[], total: number }>

    update(room: RoomEntity): Promise<RoomEntity | null>

    softDelete(id: string, workSpaceId: string): Promise<RoomEntity | null>

    findByName(name: string, workSpaceId: string): Promise<RoomEntity | null>

    findExistByNames(names: string[], workSpaceId: string): Promise<string[]>

    findExistById(id: string, workSpaceId: string): Promise<boolean>

    findExistByIds(ids: string[], workSpaceId: string): Promise<string[]>

    // id ของห้องที่ยังไม่ถูกลบใน workspace — meter ใช้กรองมิเตอร์ของห้องที่ถูกลบออก (phase 4) แทนการ join room
    findLiveIdsByWorkSpaceId(workSpaceId: string): Promise<string[]>

    // ห้องที่ live (ทุกสถานะ) + ค่าเช่า — billing ใช้ generate บิล, ids ไม่ส่ง = ทั้ง workspace (phase 5b)
    findLiveRents(query: { workSpaceId: string; ids?: string[] }): Promise<{ id: string; baseRent: number }[]>

    // ชื่อห้องรวมห้องที่ถูกลบแล้ว — billing ใช้แสดงประวัติ (timeline ของรอบบิล) (phase 5b)
    findNamesByIds(query: { ids: string[]; workSpaceId: string }): Promise<{ id: string; name: string }[]>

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

    existsByWorkSpaceId(workSpaceId: string): Promise<boolean>

    // นับห้องรวมทุก workspace ของ tenant เดียวกัน (Room.tenantId ที่ denormalize ไว้ ไม่ join workspace) — ใช้เฉพาะตอนเช็ค
    // plan limit ("global ต่อ tenant" — docs/fix/rooms/room-limit-tenant-wide.md,
    // docs/fix/architecture/phase2-tenant-context-rooms-users.md) ไม่ใช่ "จำนวนห้องใน workspace นี้"
    countByTenantId(tenantId: string): Promise<number>

    createMany(rooms: RoomEntity[]): Promise<RoomEntity[]>
}
