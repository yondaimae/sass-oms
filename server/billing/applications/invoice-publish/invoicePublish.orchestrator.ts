import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {InvoiceEntity} from "@/server/billing/domain/entities/invoice.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {InvoiceNotDraftError} from "@/server/billing/domain/errors/billing.error";
import {InvoiceStaleDraftCheck} from "@/server/billing/applications/invoice-stale-draft-check/invoiceStaleDraftCheck.service";

export class InvoicePublishOrchestrator {
    constructor(
        private readonly invoiceRepository: IInvoiceRepository,
        private readonly billingCycleRepository: Pick<IBillingCycleRepository, 'findCycleInfoByInvoiceId'>,
        private readonly staleDraftCheck: Pick<InvoiceStaleDraftCheck, 'assertFresh'>,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string, actorId: string): Promise<InvoiceEntity> {
        const cycleInfo = await this.billingCycleRepository.findCycleInfoByInvoiceId(command, workSpaceId);
        if (!cycleInfo) {
            throw new InvoiceNotDraftError();
        }
        // บิลร่างที่ใช้ข้อมูลเก่าไปถึงผู้เช่าไม่ได้ — docs/fix/billing/rate-change-flow.md Rule E (cycleMonth = "YYYY-MM")
        const [cycleYear, cycleMonth] = cycleInfo.cycleMonth.split('-').map(Number);
        await this.staleDraftCheck.assertFresh(workSpaceId, cycleMonth, cycleYear, [command]);

        const result = await this.invoiceRepository.publishSingle(command, workSpaceId, actorId);
        if (!result) {
            throw new InvoiceNotDraftError();
        }
        return result;
    }
}
