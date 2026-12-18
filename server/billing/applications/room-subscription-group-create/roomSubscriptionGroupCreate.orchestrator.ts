import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {assertLiveRooms} from "@/server/billing/domain/services/billingRoomGuard.service";
import {IRoomSubscriptionRepository} from "@/server/billing/domain/repositories/roomSubscription.repository";
import {RoomSubscriptionEntity} from "@/server/billing/domain/entities/roomSubscription.entity";
import {RoomSubscriptionGroupCommand} from "@/server/billing/applications/dto/roomSubscription.dto";
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";
import {RoomSubscriptionNameExistError} from "@/server/billing/domain/errors/billing.error";

export class RoomSubscriptionGroupCreateOrchestrator {
    constructor(
        private readonly roomSubscriptionRepository: IRoomSubscriptionRepository,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: RoomSubscriptionGroupCommand): Promise<RoomSubscriptionEntity[]> {
        // ห้องต้องเป็นห้องที่ live ของ workspace (phase 5b)
        await assertLiveRooms(this.roomRepository, command.roomIds, command.workSpaceId as string);
        const workSpaceId = command.workSpaceId as string;

        // validate ทุกห้องก่อน แล้วค่อยสร้าง — กัน batch สร้างบางส่วนเมื่อมีห้องใดห้องหนึ่งชนชื่อ (Rule 3)
        // เดิมวนเรียก findByName() ทีละห้อง (N×2 query) — เปลี่ยนเป็น query เดียวข้ามทุกห้อง ดู
        // docs/fix/billing/room-subscription-group-batch-writes.md
        const collisions = await this.roomSubscriptionRepository.findExistingNamesAcrossRooms(command.name, command.roomIds, workSpaceId);
        if (collisions.length > 0) {
            throw new RoomSubscriptionNameExistError();
        }

        const entities = command.roomIds.map((roomId) => RoomSubscriptionEntity.create({
            roomId,
            workSpaceId,
            name: command.name,
            amount: command.amount,
            isActive: command.isActive,
            reason: REASON_INITIAL,
            referenceId: null,
        }));

        const created = await this.roomSubscriptionRepository.createMany(entities);
        if (!created) {
            throw new Error('Failed to create room subscription');
        }
        return created;
    }
}
