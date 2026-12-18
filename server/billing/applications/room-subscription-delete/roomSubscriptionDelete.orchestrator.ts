import {IRoomSubscriptionRepository} from "@/server/billing/domain/repositories/roomSubscription.repository";
import {RoomSubscriptionEntity} from "@/server/billing/domain/entities/roomSubscription.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {RoomSubscriptionNotFoundError} from "@/server/billing/domain/errors/billing.error";
import {RoomSubscriptionEditableGuardService} from "@/server/billing/domain/services/roomSubscriptionEditableGuard.service";

export class RoomSubscriptionDeleteOrchestrator {
    constructor(
        private readonly roomSubscriptionRepository: IRoomSubscriptionRepository,
        private readonly roomSubscriptionEditableGuard: RoomSubscriptionEditableGuardService,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string): Promise<RoomSubscriptionEntity | null> {
        const existing = await this.roomSubscriptionRepository.findById(command, workSpaceId);
        if (!existing) {
            throw new RoomSubscriptionNotFoundError();
        }
        await this.roomSubscriptionEditableGuard.assertDeletable(workSpaceId, existing.createdAt as Date);

        const result = await this.roomSubscriptionRepository.softDelete(command, workSpaceId);
        if (!result) {
            throw new Error('Failed to delete room subscription');
        }
        return result;
    }
}
