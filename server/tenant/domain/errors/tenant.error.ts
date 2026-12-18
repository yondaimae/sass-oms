import {QuotaOverage} from "@/server/tenant/domain/services/planQuotaFit.service";
import {DomainError} from "@/server/share/domain/errors/domain.error";

export class CreateTenantError extends DomainError {
    readonly code = 'error.tenant.create';

    constructor() {
        super('error.tenant.create', 500);
    }
}

export class TenantNotFoundError extends DomainError {
    readonly code = 'error.tenant.notFound';

    constructor() {
        super('error.tenant.notFound', 404);
    }
}

export class TenantUpdatePlanError extends DomainError {
    readonly code = 'error.tenant.updatePlan';

    constructor() {
        super('error.tenant.updatePlan', 500);
    }
}

export class TenantPlanNotFoundError extends DomainError {
    readonly code = 'error.tenant.planNotFound';

    constructor() {
        super('error.tenant.planNotFound', 404);
    }
}

export class TenantPlanNotPurchasableError extends DomainError {
    readonly code = 'error.tenant.planNotPurchasable';

    constructor() {
        super('error.tenant.planNotPurchasable', 400);
    }
}

export class TenantPlanPurchasePendingExistsError extends DomainError {
    readonly code = 'error.tenant.planPurchasePendingExists';

    constructor() {
        super('error.tenant.planPurchasePendingExists', 400);
    }
}

export class TenantPlanPurchaseSlipInvalidError extends DomainError {
    readonly code = 'error.tenant.planPurchaseSlipInvalid';

    constructor() {
        super('error.tenant.planPurchaseSlipInvalid', 400);
    }
}

export class TenantPlanPurchaseNotFoundError extends DomainError {
    readonly code = 'error.tenant.planPurchaseNotFound';

    constructor() {
        super('error.tenant.planPurchaseNotFound', 404);
    }
}

export class TenantPlanPurchaseNotPendingError extends DomainError {
    readonly code = 'error.tenant.planPurchaseNotPending';

    constructor() {
        super('error.tenant.planPurchaseNotPending', 409);
    }
}

export class TenantPlanPurchaseRejectReasonRequiredError extends DomainError {
    readonly code = 'error.tenant.planPurchaseRejectReasonRequired';

    constructor() {
        super('error.tenant.planPurchaseRejectReasonRequired', 400);
    }
}

export class PlanRenewalTooEarlyError extends DomainError {
    readonly code = 'error.tenant.planRenewalTooEarly';

    constructor() {
        super('error.tenant.planRenewalTooEarly', 400);
    }
}

export class PlanDowngradeNotAllowedError extends DomainError {
    readonly code = 'error.tenant.planDowngradeNotAllowed';

    constructor() {
        super('error.tenant.planDowngradeNotAllowed', 400);
    }
}

// BR-80 — มีหอใช้แผน Reference ครบเพดานแล้ว
export class ReferencePlanCapReachedError extends DomainError {
    readonly code = 'error.tenant.referencePlanCapReached';

    constructor() {
        super('error.tenant.referencePlanCapReached', 409);
    }
}

// BR-37 — overages บอกว่าใช้อะไรเกินโควตาแผนใหม่ (UI อ่านจาก quote ก่อนกดซื้อ; error นี้เป็นด่านจริงตอนออกใบ)
export class PlanQuotaExceededError extends DomainError {
    readonly code = 'error.tenant.planQuotaExceeded';

    constructor(readonly overages: QuotaOverage[]) {
        super('error.tenant.planQuotaExceeded', 400);
    }
}

export class PlanChangeNotPayableError extends DomainError {
    readonly code = 'error.tenant.planChangeNotPayable';

    constructor() {
        super('error.tenant.planChangeNotPayable', 400);
    }
}

// สร้าง signed URL ของสลิปไม่สำเร็จ (storage ล่ม/ไฟล์หาย) — owner ลองใหม่ได้ ไม่ใช่ความผิดของ input
export class TenantPlanPurchaseSlipUnavailableError extends DomainError {
    readonly code = 'error.tenant.planPurchaseSlipUnavailable';

    constructor() {
        super('error.tenant.planPurchaseSlipUnavailable', 502);
    }
}

// tenant เปลี่ยนแผนไปแล้ว (อีกรายการถูก approve ก่อน) ระหว่างที่รายการนี้ยังรอตรวจสอบ — ยอด/เครดิตที่ snapshot ไว้ตอน submit
// ไม่ตรงกับสถานะปัจจุบันแล้ว ต้องให้ admin ปฏิเสธแล้วให้ owner ส่งใหม่ แทนการ approve ทับ
export class PlanChangedSincePurchaseError extends DomainError {
    readonly code = 'error.tenant.planChangedSincePurchase';

    constructor() {
        super('error.tenant.planChangedSincePurchase', 409);
    }
}

// APP-18 — ใบสั่งซื้อที่ยังไม่แนบสลิปหมดอายุแล้ว ต้องออกใบใหม่ (ราคาคิดใหม่จากวันนี้) docs/feature/launch/phase1-sales-launch.md § 3
export class PlanOrderExpiredError extends DomainError {
    readonly code = 'error.tenant.planOrderExpired';

    constructor() {
        super('error.tenant.planOrderExpired', 409);
    }
}

// APP-18 — แนบสลิปได้เฉพาะใบที่ "รอชำระ" (แนบไปแล้ว/ยกเลิก/อนุมัติแล้ว แนบซ้ำไม่ได้)
export class PlanOrderNotAwaitingPaymentError extends DomainError {
    readonly code = 'error.tenant.planOrderNotAwaitingPayment';

    constructor() {
        super('error.tenant.planOrderNotAwaitingPayment', 409);
    }
}

// ใบเสร็จรับเงินค่าแผน — docs/feature/tenant/plan-purchase-receipt.md
// D5 — ข้อมูลผู้ขายยังไม่ครบ (ชื่อแบรนด์/ชื่อผู้ขาย/ที่อยู่ และช่องทางติดต่ออย่างน้อย 1 ทาง) อนุมัติไม่ได้จนกว่าแอดมินจะกรอก
export class SellerProfileIncompleteError extends DomainError {
    readonly code = 'error.tenant.sellerProfileIncomplete';

    constructor() {
        super('error.tenant.sellerProfileIncomplete', 409);
    }
}

export class PlanReceiptNotFoundError extends DomainError {
    readonly code = 'error.tenant.planReceiptNotFound';

    constructor() {
        super('error.tenant.planReceiptNotFound', 404);
    }
}

export class PlanReceiptAlreadyVoidError extends DomainError {
    readonly code = 'error.tenant.planReceiptAlreadyVoid';

    constructor() {
        super('error.tenant.planReceiptAlreadyVoid', 409);
    }
}

// ใบสั่งซื้อมีใบเสร็จที่ยังใช้ได้อยู่แล้ว — ต้อง void ใบเดิมก่อนออกใบใหม่
export class PlanReceiptActiveExistsError extends DomainError {
    readonly code = 'error.tenant.planReceiptActiveExists';

    constructor() {
        super('error.tenant.planReceiptActiveExists', 409);
    }
}

// ออกใบใหม่ได้เฉพาะใบสั่งซื้อที่อนุมัติแล้วและเคยมีใบเสร็จที่ถูก void (D2 — ไม่ออกย้อนหลังให้ใบที่อนุมัติก่อนมีใบเสร็จ)
export class PlanReceiptReissueNotAllowedError extends DomainError {
    readonly code = 'error.tenant.planReceiptReissueNotAllowed';

    constructor() {
        super('error.tenant.planReceiptReissueNotAllowed', 409);
    }
}
