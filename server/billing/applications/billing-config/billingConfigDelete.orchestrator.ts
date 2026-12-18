import {IBillingConfigRepository} from "@/server/billing/domain/repositories/billingConfig.repository";
import {BillingConfigEntity} from "@/server/billing/domain/entities/billingConfig.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class BillingConfigDeleteOrchestrator {
    constructor(
        private readonly billingConfigRepository: IBillingConfigRepository,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string): Promise<BillingConfigEntity> {
        const result = await this.billingConfigRepository.softDelete(command, workSpaceId);
        if (!result) {
            throw new Error('Failed to delete billing config');
        }
        return result;
    }
}
