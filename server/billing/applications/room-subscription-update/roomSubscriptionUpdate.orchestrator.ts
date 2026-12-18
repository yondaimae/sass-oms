import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {assertLiveRooms} from "@/server/billing/domain/services/billingRoomGuard.service";
import {IRoomSubscriptionRepository} from "@/server/billing/domain/repositories/roomSubscription.repository";
import {RoomSubscriptionEntity} from "@/server/billing/domain/entities/roomSubscription.entity";
import {RoomSubscriptionCommand} from "@/server/billing/applications/dto/roomSubscription.dto";
import {RoomSubscriptionNameExistError, RoomSubscriptionNotFoundError} from "@/server/billing/domain/errors/billing.error";
import {RoomSubscriptionEditableGuardService} from "@/server/billing/domain/services/roomSubscriptionEditableGuard.service";

export class RoomSubscriptionUpdateOrchestrator {
    constructor(
        private readonly roomSubscriptionRepository: IRoomSubscriptionRepository,
        private readonly roomSubscriptionEditableGuard: RoomSubscriptionEditableGuardService,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: RoomSubscriptionCommand): Promise<RoomSubscriptionEntity | null> {
        // ห้องต้องเป็นห้องที่ live ของ workspace (phase 5b) — เดิม repository อ่าน client.room แล้วคืน null → 500
        await assertLiveRooms(this.roomRepository, [command.roomId], command.workSpaceId as string);
        const workSpaceId = command.workSpaceId as string;
        const existing = await this.roomSubscriptionRepository.findById(command.id as string, workSpaceId);
        if (!existing) {
            throw new RoomSubscriptionNotFoundError();
        }
        await this.roomSubscriptionEditableGuard.assertUpdatable(workSpaceId, existing.createdAt as Date);

        const nameExist = await this.roomSubscriptionRepository.findByName(
            command.name, command.roomId, workSpaceId, command.id,
        );
        if (nameExist) {
            throw new RoomSubscriptionNameExistError();
        }

        const entity = RoomSubscriptionEntity.create(command);
        const result = await this.roomSubscriptionRepository.update(entity);
        if (!result) {
            throw new Error('Failed to update room subscription');
        }
        return result;
    }
}
