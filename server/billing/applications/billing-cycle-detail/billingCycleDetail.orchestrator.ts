import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class BillingCycleDetailOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string): Promise<IResponseBillingCycle> {
        const result = await this.billingCycleRepository.detail(command, workSpaceId);
        if (!result) {
            throw new Error('Billing cycle not found');
        }
        return result.toJSON();
    }
}
