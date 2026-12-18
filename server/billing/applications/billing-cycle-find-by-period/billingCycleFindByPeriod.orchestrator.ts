import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {
    BillingCycleFindByPeriodCommand,
    IResponseBillingCycle
} from "@/server/billing/applications/dto/billingCycle.dto";

export class BillingCycleFindByPeriodOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
    ) {
    }

    public async execute(command: BillingCycleFindByPeriodCommand): Promise<IResponseBillingCycle | null> {
        const result = await this.billingCycleRepository.findByMonth(
            command.workSpaceId!,
            command.month,
            command.year,
        );
        return result ? result.toJSON() : null;
    }
}
