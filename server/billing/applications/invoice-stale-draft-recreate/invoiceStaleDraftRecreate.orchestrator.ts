import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {InvoiceStaleDraftCheck} from "@/server/billing/applications/invoice-stale-draft-check/invoiceStaleDraftCheck.service";
import {InvoiceNotDraftError} from "@/server/billing/domain/errors/billing.error";

export interface InvoiceStaleDraftRecreateCommand {
    workSpaceId: string;
    cycleMonth: number;
    cycleYear: number;
}

// "สร้างบิลร่างใหม่" — หาบิลเก่าใหม่ที่ server (ไม่รับรายการจาก browser) แล้วแทนเฉพาะบิลนั้น (docs/fix/billing/rate-change-flow.md Rule H)
export class InvoiceStaleDraftRecreateOrchestrator {
    constructor(
        private readonly staleDraftCheck: Pick<InvoiceStaleDraftCheck, 'findStale'>,
        private readonly billingCycleRepository: Pick<IBillingCycleRepository, 'replaceDraftInvoices'>,
    ) {
    }

    async execute(command: InvoiceStaleDraftRecreateCommand, actorId: string): Promise<{ recreatedCount: number }> {
        const stale = await this.staleDraftCheck.findStale(command.workSpaceId, command.cycleMonth, command.cycleYear);
        if (stale.length === 0) return {recreatedCount: 0};

        const updated = await this.billingCycleRepository.replaceDraftInvoices(
            stale[0].billingCycleId,
            command.workSpaceId,
            stale.map(({invoiceId, expected}) => ({invoiceId, expected})),
            actorId,
        );
        if (!updated) throw new InvoiceNotDraftError();
        return {recreatedCount: stale.length};
    }
}
