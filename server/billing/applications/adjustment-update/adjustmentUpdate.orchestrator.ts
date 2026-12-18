import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {assertLiveRooms} from "@/server/billing/domain/services/billingRoomGuard.service";
import {IAdjustmentRepository} from "@/server/billing/domain/repositories/adjustment.repository";
import {AdjustmentEntity} from "@/server/billing/domain/entities/adjustment.entity";
import {AdjustmentCommand} from "@/server/billing/applications/dto/adjustment.dto";
import {AdjustmentNotFoundError, AdjustmentPeriodOverlapError} from "@/server/billing/domain/errors/billing.error";
import {AdjustmentEditableGuardService} from "@/server/billing/domain/services/adjustmentEditableGuard.service";

export class AdjustmentUpdateOrchestrator {
    constructor(
        private readonly adjustmentRepository: IAdjustmentRepository,
        private readonly adjustmentEditableGuard: AdjustmentEditableGuardService,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: AdjustmentCommand): Promise<AdjustmentEntity> {
        // ห้องต้องเป็นห้องที่ live ของ workspace (phase 5b) — เดิม repository อ่าน client.room แล้วคืน null → 500
        await assertLiveRooms(this.roomRepository, [command.roomId], command.workSpaceId as string);
        const workSpaceId = command.workSpaceId as string;
        const existing = await this.adjustmentRepository.findById(command.id as string, workSpaceId);
        if (!existing) {
            throw new AdjustmentNotFoundError();
        }

        await this.adjustmentEditableGuard.assertUpdatable(
            workSpaceId,
            {
                startMonth: existing.startMonth,
                endMonth: existing.endMonth,
                name: existing.name,
                amount: existing.amount,
                type: existing.type,
            },
            {
                startMonth: command.startMonth,
                endMonth: command.endMonth,
                name: command.name,
                amount: command.amount,
                type: command.type,
            },
        );

        const overlapping = await this.adjustmentRepository.findOverlapping(
            command.name, command.roomId, workSpaceId, command.startMonth, command.endMonth, command.id,
        );
        if (overlapping) {
            throw new AdjustmentPeriodOverlapError();
        }

        const entity = AdjustmentEntity.create(command);
        const result = await this.adjustmentRepository.update(entity);
        if (!result) {
            throw new Error('Failed to update adjustment');
        }
        return result;
    }
}
