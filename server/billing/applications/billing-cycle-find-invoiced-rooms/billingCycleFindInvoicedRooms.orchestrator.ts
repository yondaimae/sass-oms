import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";

export interface BillingCycleFindInvoicedRoomsCommand {
    workSpaceId: string;
    cycleMonth: number;
    cycleYear: number;
}

// meter ล็อกการจดมิเตอร์ต่อห้อง: ห้องที่ยังมีบิล live ในรอบของเดือนนั้น (findByMonth กรองบิลที่ลบแล้ว)
// ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule G
export class BillingCycleFindInvoicedRoomsOrchestrator {
    constructor(private readonly repository: IBillingCycleRepository) {
    }

    async execute(command: BillingCycleFindInvoicedRoomsCommand): Promise<string[]> {
        const cycle = await this.repository.findByMonth(command.workSpaceId, command.cycleMonth, command.cycleYear);
        return cycle?.invoices?.map((invoice) => invoice.roomId) ?? [];
    }
}
