import {DomainEvent} from "@/server/share/events/domain/domainEvent";

export const PLAN_PURCHASE_REVIEWED_EVENT = 'tenant.planPurchase.reviewed';

// platform admin approve/reject รายการซื้อแล้ว — ใช้แจ้ง owner ผู้ส่งสลิป
export class PlanPurchaseReviewedEvent extends DomainEvent {
    readonly eventName = PLAN_PURCHASE_REVIEWED_EVENT;

    constructor(
        readonly purchaseId: string,
        readonly tenantId: string,
        readonly tenantName: string,
        readonly decision: 'APPROVED' | 'REJECTED',
        readonly planName: string,
        readonly currentPeriodEnd: Date | null,
        readonly rejectReason: string | null,
        readonly submitterProfileId: string,
    ) {
        super();
    }
}
