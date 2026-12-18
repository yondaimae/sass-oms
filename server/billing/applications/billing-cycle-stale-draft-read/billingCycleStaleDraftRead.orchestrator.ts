import {InvoiceStaleDraftCheck} from "@/server/billing/applications/invoice-stale-draft-check/invoiceStaleDraftCheck.service";

export interface BillingCycleStaleDraftReadCommand {
    workSpaceId: string;
    cycleMonth: number;
    cycleYear: number;
}

// บิลร่างของเดือนที่ใช้ข้อมูลเก่า — หน้า billing แสดงแถบเตือน + ปิดปุ่มเผยแพร่ (docs/fix/billing/rate-change-flow.md Rule E)
export class BillingCycleStaleDraftReadOrchestrator {
    constructor(private readonly staleDraftCheck: Pick<InvoiceStaleDraftCheck, 'findStale'>) {
    }

    async execute(command: BillingCycleStaleDraftReadCommand): Promise<{ staleInvoiceIds: string[] }> {
        const stale = await this.staleDraftCheck.findStale(command.workSpaceId, command.cycleMonth, command.cycleYear);
        return {staleInvoiceIds: stale.map((draft) => draft.invoiceId)};
    }
}
