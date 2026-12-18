import {IPlanReceiptRepository, PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {PlanReceiptNotFoundError} from "@/server/tenant/domain/errors/tenant.error";

export interface TenantPlanReceiptReadCommand {
    workSpaceId: string;
    purchaseId: string;
}

export interface TenantPlanReceiptReadResult {
    // ใบที่ยังใช้ได้ หรือใบล่าสุดที่ถูก void (แสดงพร้อมตรา "ยกเลิก") ถ้าไม่มีใบที่ใช้ได้
    receipt: PlanReceipt;
    // เลขใบที่ถูกแทนที่ (ใบนี้ออกใหม่แทนใบที่ void) — null = ไม่ได้แทนใบไหน
    replacedReceiptNo: string | null;
}

// owner เปิดใบเสร็จรับเงินของใบสั่งซื้อ — tenant-scoped ผ่าน workSpaceId ของ session docs/feature/tenant/plan-purchase-receipt.md
export class TenantPlanReceiptReadOrchestrator {
    constructor(private readonly planReceiptRepository: IPlanReceiptRepository) {
    }

    async execute(command: TenantPlanReceiptReadCommand): Promise<TenantPlanReceiptReadResult> {
        const receipts = await this.planReceiptRepository.listByPurchaseForWorkSpace(command.workSpaceId, command.purchaseId);
        const receipt = receipts.find((item) => item.voidedAt === null) ?? receipts[0];
        if (!receipt) {
            throw new PlanReceiptNotFoundError();
        }
        const replaced = receipt.replacesReceiptId ? receipts.find((item) => item.id === receipt.replacesReceiptId) : undefined;
        return {receipt, replacedReceiptNo: replaced?.receiptNo ?? null};
    }
}
