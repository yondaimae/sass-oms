import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {assertLiveRooms} from "@/server/billing/domain/services/billingRoomGuard.service";
import {ISpecialChargeRepository} from "@/server/billing/domain/repositories/specialCharge.repository";
import {SpecialChargeEntity} from "@/server/billing/domain/entities/specialCharge.entity";
import {SpecialChargeCommand} from "@/server/billing/applications/dto/specialCharge.dto";
import {SpecialChargeNotFoundError} from "@/server/billing/domain/errors/billing.error";
import {SpecialChargeEditableGuardService} from "@/server/billing/domain/services/specialChargeEditableGuard.service";

export class SpecialChargeUpdateOrchestrator {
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
        const existing = await this.specialChargeRepository.findById(command.id as string, workSpaceId);
        if (!existing) {
            throw new SpecialChargeNotFoundError();
        }
        await this.specialChargeEditableGuard.assertUpdatable(workSpaceId, existing.occurredAt as Date);

        const entity = SpecialChargeEntity.create(command);
        const result = await this.specialChargeRepository.update(entity);
        if (!result) {
            throw new Error('Failed to update special charge');
        }
        return result;
    }
}
