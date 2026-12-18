import {IAdjustmentRepository} from "@/server/billing/domain/repositories/adjustment.repository";
import {AdjustmentEntity} from "@/server/billing/domain/entities/adjustment.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {AdjustmentNotFoundError} from "@/server/billing/domain/errors/billing.error";
import {AdjustmentEditableGuardService} from "@/server/billing/domain/services/adjustmentEditableGuard.service";

export class AdjustmentDeleteOrchestrator {
    constructor(
        private readonly adjustmentRepository: IAdjustmentRepository,
        private readonly adjustmentEditableGuard: AdjustmentEditableGuardService,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string): Promise<AdjustmentEntity> {
        const existing = await this.adjustmentRepository.findById(command, workSpaceId);
        if (!existing) {
            throw new AdjustmentNotFoundError();
        }
        await this.adjustmentEditableGuard.assertDeletable(workSpaceId, existing.startMonth, existing.endMonth);

        const result = await this.adjustmentRepository.softDelete(command, workSpaceId);
        if (!result) {
            throw new Error('Failed to delete adjustment');
        }
        return result;
    }
}
