import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {BillingRoomNotFoundError} from "@/server/billing/domain/errors/billing.error";

// ทุกห้องต้องเป็นห้องที่ live ของ workspace — แทนการอ่าน client.room ใน repository และ FK ไป Room ที่ถูกถอด (phase 5b)
// ดู docs/fix/architecture/phase5b-billing-room-boundary.md
export async function assertLiveRooms(roomRepository: IRoomRepository, roomIds: string[], workSpaceId: string): Promise<void> {
    const unique = [...new Set(roomIds)];
    if (unique.length === 0) return;
    const live = await roomRepository.findExistByIds(unique, workSpaceId);
    if (live.length !== unique.length) {
        throw new BillingRoomNotFoundError();
    }
}
