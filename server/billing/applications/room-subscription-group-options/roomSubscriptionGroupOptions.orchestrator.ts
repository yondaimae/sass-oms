import {IRoomSubscriptionRepository} from "@/server/billing/domain/repositories/roomSubscription.repository";
import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {RoomSubscriptionGroupOption} from "@/server/billing/applications/dto/roomSubscription.dto";

export type RoomSubscriptionGroupOptionsCommand = { workSpaceId: string };

// ตัวเลือก "เลือกกลุ่มที่มีอยู่" ใน modal แก้ไขบิล — จัดกลุ่มตามชื่อแบบเดียวกับหน้า Settings (1 ชื่อ = 1 กลุ่ม, ราคา =
// แถวล่าสุดเหมือน members[0]) ดู docs/fix/billing/edit-invoice-subscription-mechanic.md
export class RoomSubscriptionGroupOptionsOrchestrator {
    constructor(
        private readonly repository: IRoomSubscriptionRepository,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    async execute(command: RoomSubscriptionGroupOptionsCommand): Promise<RoomSubscriptionGroupOption[]> {
        const liveRoomIds = await this.roomRepository.findLiveIdsByWorkSpaceId(command.workSpaceId);
        const rows = await this.repository.findCurrentActive(command.workSpaceId, liveRoomIds);
        const options = new Map<string, RoomSubscriptionGroupOption>();
        for (const row of rows) {
            if (!options.has(row.name)) options.set(row.name, {name: row.name, amount: row.amount});
        }
        return Array.from(options.values()).sort((a, b) => a.name.localeCompare(b.name, 'th'));
    }
}
