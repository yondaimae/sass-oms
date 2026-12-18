import {ISpecialChargeRepository} from "@/server/billing/domain/repositories/specialCharge.repository";
import {SpecialChargeEntity} from "@/server/billing/domain/entities/specialCharge.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {SpecialChargeNotFoundError} from "@/server/billing/domain/errors/billing.error";
import {SpecialChargeEditableGuardService} from "@/server/billing/domain/services/specialChargeEditableGuard.service";

export class SpecialChargeDeleteOrchestrator {
    constructor(
        private readonly specialChargeRepository: ISpecialChargeRepository,
        private readonly specialChargeEditableGuard: SpecialChargeEditableGuardService,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string): Promise<SpecialChargeEntity> {
        const existing = await this.specialChargeRepository.findById(command, workSpaceId);
        if (!existing) {
            throw new SpecialChargeNotFoundError();
        }
        await this.specialChargeEditableGuard.assertDeletable(workSpaceId, existing.occurredAt as Date);

        const result = await this.specialChargeRepository.softDelete(command, workSpaceId);
        if (!result) {
            throw new Error('Failed to delete special charge');
        }
        return result;
    }
}
