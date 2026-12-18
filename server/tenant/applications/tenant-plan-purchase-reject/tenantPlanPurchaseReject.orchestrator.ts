import {ITenantRepository, PlanPurchaseRecord} from "@/server/tenant/domain/repositories/tenant.repository";
import {IEventBus} from "@/server/share/events/domain/eventBus.interface";
import {publishSafely} from "@/server/share/events/publishSafely";
import {PlanPurchaseReviewedEvent} from "@/server/tenant/domain/events/planPurchaseReviewed.event";
import {
    TenantPlanPurchaseNotFoundError,
    TenantPlanPurchaseNotPendingError,
    TenantPlanPurchaseRejectReasonRequiredError,
} from "@/server/tenant/domain/errors/tenant.error";
import {extendOnReject} from "@/server/tenant/domain/services/planPurchaseOrder.service";

export interface TenantPlanPurchaseRejectCommand {
    purchaseId: string;
    reviewerId: string;
    reason: string;
}

export interface TenantPlanPurchaseRejectResult {
    purchase: PlanPurchaseRecord;
    reason: string;
}

// ไม่ยุ่งกับ Tenant และไม่ลบไฟล์สลิป (เก็บเป็นหลักฐาน) — จึงไม่มี storage dependency ที่นี่
// APP-18: ใบกลับเป็น "รอชำระ" ให้ลูกค้าแนบสลิปใหม่ได้ พร้อมขยายวันหมดอายุ (D3) docs/feature/launch/phase1-sales-launch.md § 3
export class TenantPlanPurchaseRejectOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly eventBus: IEventBus,
    ) {
    }

    async execute(command: TenantPlanPurchaseRejectCommand): Promise<TenantPlanPurchaseRejectResult> {
        const reason = command.reason.trim();
        if (!reason) {
            throw new TenantPlanPurchaseRejectReasonRequiredError();
        }

        const purchase = await this.tenantRepository.findPlanPurchaseById(command.purchaseId);
        if (!purchase) {
            throw new TenantPlanPurchaseNotFoundError();
        }
        if (purchase.status !== 'PENDING') {
            throw new TenantPlanPurchaseNotPendingError();
        }

        const rejected = await this.tenantRepository.rejectPlanPurchase(
            command.purchaseId, command.reviewerId, reason, extendOnReject(purchase.expiresAt, new Date()),
        );
        if (!rejected) {
            throw new TenantPlanPurchaseNotPendingError();
        }

        await publishSafely(this.eventBus, new PlanPurchaseReviewedEvent(
            purchase.id, purchase.tenantId, purchase.tenantName, 'REJECTED', purchase.planName,
            null, reason, purchase.submitterProfileId,
        ));
        return {purchase, reason};
    }
}
