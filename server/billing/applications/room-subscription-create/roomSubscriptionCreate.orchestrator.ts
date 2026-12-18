import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {assertLiveRooms} from "@/server/billing/domain/services/billingRoomGuard.service";
import {IRoomSubscriptionRepository} from "@/server/billing/domain/repositories/roomSubscription.repository";
import {RoomSubscriptionEntity} from "@/server/billing/domain/entities/roomSubscription.entity";
import {RoomSubscriptionCommand} from "@/server/billing/applications/dto/roomSubscription.dto";
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";
import {RoomSubscriptionNameExistError} from "@/server/billing/domain/errors/billing.error";

export class RoomSubscriptionCreateOrchestrator {
    constructor(
        private readonly roomSubscriptionRepository: IRoomSubscriptionRepository,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: RoomSubscriptionCommand): Promise<RoomSubscriptionEntity | null> {
        // ห้องต้องเป็นห้องที่ live ของ workspace (phase 5b) — เดิม repository อ่าน client.room แล้วคืน null → 500
        await assertLiveRooms(this.roomRepository, [command.roomId], command.workSpaceId as string);
        const nameExist = await this.roomSubscriptionRepository.findByName(command.name, command.roomId, command.workSpaceId as string);
        if (nameExist) {
            throw new RoomSubscriptionNameExistError();
        }

        // isActive ใช้ค่าที่ผู้ใช้เลือกในฟอร์ม (business toggle) ไม่บังคับ true — reason/referenceId เท่านั้นที่ระบบตั้งเอง
        const entity = RoomSubscriptionEntity.create({
            ...command,
            reason: REASON_INITIAL,
            referenceId: null,
        });
        const result = await this.roomSubscriptionRepository.create(entity);
        if (!result) {
            throw new Error('Failed to create room subscription');
        }
        return result;
    }
}
