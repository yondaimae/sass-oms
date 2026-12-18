import {DomainEvent} from "@/server/share/events/domain/domainEvent";

export const PLAN_PURCHASE_SUBMITTED_EVENT = 'tenant.planPurchase.submitted';

// owner ส่งสลิปซื้อแผนแล้ว (สถานะ PENDING) — ใช้แจ้ง platform admin ให้เข้ามาตรวจ
export class PlanPurchaseSubmittedEvent extends DomainEvent {
    readonly eventName = PLAN_PURCHASE_SUBMITTED_EVENT;

    constructor(
        readonly purchaseId: string,
        readonly tenantId: string,
        readonly tenantName: string,
        readonly workSpaceId: string | null,
        readonly workSpaceNames: string[],
        readonly planName: string,
        readonly amount: number,
        readonly submitterProfileId: string, // ผู้ส่งสลิป — อีเมลถึง admin ระบุตัวลูกค้าด้วยคนนี้ (ชื่อ tenant เป็น 'Default')
    ) {
        super();
    }
}
