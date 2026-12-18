import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {
    IResponseListBillingCycle,
    RequestListBillingCycleCommand
} from "@/server/billing/applications/dto/billingCycle.dto";

export class BillingCycleListOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
    ) {
    }

    public async execute(command: RequestListBillingCycleCommand): Promise<IResponseListBillingCycle> {
        const list = await this.billingCycleRepository.list(command);
        if (!list) {
            return {
                data: [],
                total: 0,
            };
        }
        return list;
    }
}
