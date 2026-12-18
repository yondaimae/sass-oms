import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {IBillingCycleEventRepository} from "@/server/billing/domain/repositories/billingCycleEvent.repository";
import {
    BillingCycleAuditReportCommand,
    IResponseBillingCycleAuditReport
} from "@/server/billing/applications/dto/billingCycleAuditReport.dto";

export class BillingCycleAuditReportOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
        private readonly billingCycleEventRepository: IBillingCycleEventRepository,
    ) {
    }

    public async execute(command: BillingCycleAuditReportCommand): Promise<IResponseBillingCycleAuditReport> {
        const cycle = await this.billingCycleRepository.findByMonth(command.workSpaceId, command.month, command.year);
        if (!cycle) {
            return {cycle: null, events: []};
        }

        const cycleJson = cycle.toJSON();
        const events = await this.billingCycleEventRepository.listByCycle(cycleJson.id!, command.workSpaceId);
        return {cycle: cycleJson, events};
    }
}
