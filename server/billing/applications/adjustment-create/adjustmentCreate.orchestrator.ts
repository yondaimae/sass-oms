import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {assertLiveRooms} from "@/server/billing/domain/services/billingRoomGuard.service";
import {IAdjustmentRepository} from "@/server/billing/domain/repositories/adjustment.repository";
import {AdjustmentEntity} from "@/server/billing/domain/entities/adjustment.entity";
import {AdjustmentCommand} from "@/server/billing/applications/dto/adjustment.dto";
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";
import {AdjustmentPeriodOverlapError} from "@/server/billing/domain/errors/billing.error";
import {AdjustmentEditableGuardService} from "@/server/billing/domain/services/adjustmentEditableGuard.service";

export class AdjustmentCreateOrchestrator {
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
        await this.adjustmentEditableGuard.assertCreatable(workSpaceId, command.startMonth, command.endMonth);

        const overlapping = await this.adjustmentRepository.findOverlapping(
            command.name, command.roomId, workSpaceId, command.startMonth, command.endMonth,
        );
        if (overlapping) {
            throw new AdjustmentPeriodOverlapError();
        }

        // สร้างผ่าน Settings ไม่มี lineage เสมอ — ห้ามรับ referenceId จาก client (ดู
        // docs/fix/billing/adjustment-previous-id-unvalidated.md)
        const entity = AdjustmentEntity.create({
            ...command,
            isActive: true,
            reason: REASON_INITIAL,
            referenceId: null,
        });
        const result = await this.adjustmentRepository.create(entity);
        if (!result) {
            throw new Error('Failed to create adjustment');
        }
        return result;
    }
}
