import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {
    TenantPlanPurchaseNotFoundError,
    TenantPlanPurchaseNotPendingError,
} from "@/server/tenant/domain/errors/tenant.error";

export interface TenantPlanPurchaseCancelCommand {
    workSpaceId: string;
    purchaseId: string;
    actorId: string;
}

export interface TenantPlanPurchaseCancelResult {
    id: string;
    planName: string;
}

// owner ยกเลิกใบสั่งซื้อที่ยังไม่แนบสลิป — ไม่แตะ Tenant
// BR-25: แนบสลิปแล้ว (PENDING) ยกเลิกเองไม่ได้ ต้องรอแอดมินตรวจ ดู docs/fix/business-rules/phase1-br-fixes.md
export class TenantPlanPurchaseCancelOrchestrator {
    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    async execute(command: TenantPlanPurchaseCancelCommand): Promise<TenantPlanPurchaseCancelResult> {
        // tenant-scoped — รายการของ tenant อื่นตอบเหมือนไม่มีอยู่ ไม่บอกว่ามีจริง
        const purchase = await this.tenantRepository.findPlanPurchaseByWorkSpaceId(command.workSpaceId, command.purchaseId);
        if (!purchase) {
            throw new TenantPlanPurchaseNotFoundError();
        }
        if (purchase.status !== 'AWAITING_PAYMENT') {
            throw new TenantPlanPurchaseNotPendingError();
        }

        // conditional บน AWAITING_PAYMENT — ถ้าแนบสลิป/หมดอายุแทรกเข้ามาหลังอ่าน การยกเลิกแพ้
        const canceled = await this.tenantRepository.cancelPlanPurchase(command.purchaseId, command.actorId);
        if (!canceled) {
            throw new TenantPlanPurchaseNotPendingError();
        }
        return {id: purchase.id, planName: purchase.planName};
    }
}
