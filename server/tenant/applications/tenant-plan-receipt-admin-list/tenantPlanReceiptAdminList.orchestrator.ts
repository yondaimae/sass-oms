import {IPlanReceiptRepository, PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";

export interface TenantPlanReceiptAdminListCommand {
    purchaseId: string;
}

// platform admin — ทุกใบเสร็จของใบสั่งซื้อ (รวมใบที่ void) ใบล่าสุดก่อน docs/feature/tenant/plan-purchase-receipt.md
export class TenantPlanReceiptAdminListOrchestrator {
    constructor(private readonly planReceiptRepository: IPlanReceiptRepository) {
    }

    async execute(command: TenantPlanReceiptAdminListCommand): Promise<{ receipts: PlanReceipt[] }> {
        return {receipts: await this.planReceiptRepository.listByPurchase(command.purchaseId)};
    }
}
