import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {assertLiveRooms} from "@/server/billing/domain/services/billingRoomGuard.service";
import {ISpecialChargeRepository} from "@/server/billing/domain/repositories/specialCharge.repository";
import {SpecialChargeEntity} from "@/server/billing/domain/entities/specialCharge.entity";
import {SpecialChargeCommand} from "@/server/billing/applications/dto/specialCharge.dto";
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";
import {SpecialChargeEditableGuardService} from "@/server/billing/domain/services/specialChargeEditableGuard.service";

export class SpecialChargeCreateOrchestrator {
    constructor(
        private readonly specialChargeRepository: ISpecialChargeRepository,
        private readonly specialChargeEditableGuard: SpecialChargeEditableGuardService,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: SpecialChargeCommand): Promise<SpecialChargeEntity> {
        // ห้องต้องเป็นห้องที่ live ของ workspace (phase 5b) — เดิม repository อ่าน client.room แล้วคืน null → 500
        await assertLiveRooms(this.roomRepository, [command.roomId], command.workSpaceId as string);
        const workSpaceId = command.workSpaceId as string;
        const occurredAt = command.occurredAt ?? new Date();
        await this.specialChargeEditableGuard.assertCreatable(workSpaceId, occurredAt);

        const entity = SpecialChargeEntity.create({
            ...command,
            isActive: true,
            reason: REASON_INITIAL,
            referenceId: null,
        });
        const result = await this.specialChargeRepository.create(entity);
        if (!result) {
            throw new Error('Failed to create special charge');
        }
        return result;
    }
}
