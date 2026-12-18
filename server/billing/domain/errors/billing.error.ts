import {DomainError} from "@/server/share/domain/errors/domain.error";

export class BillingCycleExistError extends DomainError {
    readonly code = 'error.billing.billingCycleExist';

    constructor() {
        super('error.billing.billingCycleExist', 400);
    }
}

export class BillingCycleEmptyError extends DomainError {
    readonly code = 'error.billing.billingCycleEmpty';

    constructor() {
        super('error.billing.billingCycleEmpty', 400);
    }
}

export class BillingCycleTooManyRoomsError extends DomainError {
    readonly code = 'error.billing.billingCycleTooManyRooms';

    constructor() {
        super('error.billing.billingCycleTooManyRooms', 400);
    }
}

export class BillingCycleNotDraftError extends DomainError {
    readonly code = 'error.billing.billingCycleNotDraft';

    constructor() {
        super('error.billing.billingCycleNotDraft', 400);
    }
}

export class InvoiceNotPublishedError extends DomainError {
    readonly code = 'error.billing.invoiceNotPublished';

    constructor() {
        super('error.billing.invoiceNotPublished', 400);
    }
}

// รอบเป็น DRAFT แต่มีบิลที่เผยแพร่ทีละห้องไปแล้ว — ลบทั้งรอบไม่ได้ (ผู้เช่าอาจเห็นบิลแล้ว)
// ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule A
export class BillingCycleHasPublishedInvoiceError extends DomainError {
    readonly code = 'error.billing.billingCycleHasPublishedInvoice';

    constructor() {
        super('error.billing.billingCycleHasPublishedInvoice', 409);
    }
}

export class InvoiceNotDraftError extends DomainError {
    readonly code = 'error.billing.invoiceNotDraft';

    constructor() {
        super('error.billing.invoiceNotDraft', 400);
    }
}

// BR-40 — ตั้งค่าครั้งแรกยังไม่ครบ (กันที่ server ไม่ใช่แค่ redirect ของหน้า)
export class BillingSetupIncompleteError extends DomainError {
    readonly code = 'error.billing.setupIncomplete';

    constructor() {
        super('error.billing.setupIncomplete', 403);
    }
}

export class BillingWindowNotOpenError extends DomainError {
    readonly code = 'error.billing.billingWindowNotOpen';

    constructor() {
        super('error.billing.billingWindowNotOpen', 400);
    }
}

export class InvoiceAlreadyExistError extends DomainError {
    readonly code = 'error.billing.invoiceAlreadyExist';

    constructor() {
        super('error.billing.invoiceAlreadyExist', 400);
    }
}

export class InvoiceNotFoundError extends DomainError {
    readonly code = 'error.billing.invoiceNotFound';

    constructor() {
        super('error.billing.invoiceNotFound', 404);
    }
}

// รอบที่เผยแพร่แล้วยังมีบิลร่างได้ (บิลห้องตกหล่นที่เพิ่มทีหลัง) — ชำระทั้งรอบจะพาบิลร่างข้ามการเผยแพร่ไปเป็น "ชำระแล้ว"
// ดู docs/fix/billing/rate-change-flow.md Rule F
export class BillingCycleHasDraftError extends DomainError {
    readonly code = 'error.billing.billingCycleHasDraft';

    constructor() {
        super('error.billing.billingCycleHasDraft', 409);
    }
}

export class BillingCycleNotPublishedError extends DomainError {
    readonly code = 'error.billing.billingCycleNotPublished';

    constructor() {
        super('error.billing.billingCycleNotPublished', 400);
    }
}

export class BillingCycleNotFoundError extends DomainError {
    readonly code = 'error.billing.billingCycleNotFound';

    constructor() {
        super('error.billing.billingCycleNotFound', 404);
    }
}

export class BillingCycleCannotUpdateStatusError extends DomainError {
    readonly code = 'error.billing.billingCycleCannotUpdateStatus';

    constructor() {
        super('error.billing.billingCycleCannotUpdateStatus', 500);
    }
}

export class SlipNotFoundError extends DomainError {
    readonly code = 'error.billing.slipNotFound';

    constructor() {
        super('error.billing.slipNotFound', 404);
    }
}

export class SlipInvoiceNotPayableError extends DomainError {
    readonly code = 'error.billing.slipInvoiceNotPayable';

    constructor() {
        super('error.billing.slipInvoiceNotPayable', 400);
    }
}

export class PaymentMethodNotFoundError extends DomainError {
    readonly code = 'error.billing.paymentMethodNotFound';

    constructor() {
        super('error.billing.paymentMethodNotFound', 404);
    }
}

export class PaymentMethodSaveError extends DomainError {
    readonly code = 'error.billing.paymentMethodSave';

    constructor() {
        super('error.billing.paymentMethodSave', 500);
    }
}

export class PaymentMethodLimitExceededError extends DomainError {
    readonly code = 'error.billing.paymentMethodLimitExceeded';

    constructor() {
        super('error.billing.paymentMethodLimitExceeded', 400);
    }
}

export class CommonExpenseNameExistError extends DomainError {
    readonly code = 'error.billing.commonExpenseNameExist';

    constructor() {
        super('error.billing.commonExpenseNameExist', 400);
    }
}

// APP-04a — เลือก "ไม่เก็บค่าส่วนกลาง" ได้เฉพาะหอที่ไม่มีรายการค่าส่วนกลางเหลืออยู่
export class CommonExpenseNotCollectedConflictError extends DomainError {
    readonly code = 'error.billing.commonExpenseNotCollectedConflict';

    constructor() {
        super('error.billing.commonExpenseNotCollectedConflict', 409);
    }
}

export class RoomSubscriptionNameExistError extends DomainError {
    readonly code = 'error.billing.roomSubscriptionNameExist';

    constructor() {
        super('error.billing.roomSubscriptionNameExist', 400);
    }
}

export class AdjustmentNameExistError extends DomainError {
    readonly code = 'error.billing.adjustmentNameExist';

    constructor() {
        super('error.billing.adjustmentNameExist', 400);
    }
}

export class InvoiceRevisionLockedError extends DomainError {
    readonly code = 'error.billing.invoiceRevisionLocked';

    constructor() {
        super('error.billing.invoiceRevisionLocked', 400);
    }
}

// ก่อนเผยแพร่แก้ที่ต้นทางแล้วสร้างบิลใหม่ — บิลร่างต้องเท่ากับการคำนวณใหม่จากต้นทางเสมอ (docs/fix/billing/draft-removals-and-charge-month.md)
export class InvoiceDraftRevisionNotAllowedError extends DomainError {
    readonly code = 'error.billing.invoiceDraftRevisionNotAllowed';

    constructor() {
        super('error.billing.invoiceDraftRevisionNotAllowed', 400);
    }
}

export class InvoiceItemNotFoundError extends DomainError {
    readonly code = 'error.billing.invoiceItemNotFound';

    constructor() {
        super('error.billing.invoiceItemNotFound', 404);
    }
}

export class InvoiceItemReviseUnsupportedCategoryError extends DomainError {
    readonly code = 'error.billing.invoiceItemReviseUnsupportedCategory';

    constructor() {
        super('error.billing.invoiceItemReviseUnsupportedCategory', 400);
    }
}

export class AdjustmentPeriodOverlapError extends DomainError {
    readonly code = 'error.billing.adjustmentPeriodOverlap';

    constructor() {
        super('error.billing.adjustmentPeriodOverlap', 400);
    }
}

export class AdjustmentBillingCycleLockedError extends DomainError {
    readonly code = 'error.billing.adjustmentBillingCycleLocked';

    constructor() {
        super('error.billing.adjustmentBillingCycleLocked', 400);
    }
}

export class AdjustmentNotFoundError extends DomainError {
    readonly code = 'error.billing.adjustmentNotFound';

    constructor() {
        super('error.billing.adjustmentNotFound', 404);
    }
}

export class SpecialChargeBillingCycleLockedError extends DomainError {
    readonly code = 'error.billing.specialChargeBillingCycleLocked';

    constructor() {
        super('error.billing.specialChargeBillingCycleLocked', 400);
    }
}

export class SpecialChargeNotFoundError extends DomainError {
    readonly code = 'error.billing.specialChargeNotFound';

    constructor() {
        super('error.billing.specialChargeNotFound', 404);
    }
}

export class RoomSubscriptionBillingCycleLockedError extends DomainError {
    readonly code = 'error.billing.roomSubscriptionBillingCycleLocked';

    constructor() {
        super('error.billing.roomSubscriptionBillingCycleLocked', 400);
    }
}

export class RoomSubscriptionNotFoundError extends DomainError {
    readonly code = 'error.billing.roomSubscriptionNotFound';

    constructor() {
        super('error.billing.roomSubscriptionNotFound', 404);
    }
}

// slipPath ที่ส่งมาไม่ได้อยู่ใน namespace ของ workspace เอง (`payments/<workSpaceId>/...`) ดู
// docs/fix/storage/storage-path-ownership.md
export class SlipPathInvalidError extends DomainError {
    readonly code = 'error.billing.slipPathInvalid';

    constructor() {
        super('error.billing.slipPathInvalid', 400);
    }
}

// ยอดสลิปต่ำกว่ายอดบิล — Phase 1 ไม่รับชำระบางส่วน (ตกลงผ่อนชำระ: ได้รับครบแล้วใช้ "ทำเครื่องหมายว่าชำระแล้ว (ไม่มีสลิป)")
// ดู docs/fix/billing/confirm-payment-full-amount.md
export class PaymentAmountBelowTotalError extends DomainError {
    readonly code = 'error.billing.paymentAmountBelowTotal';

    constructor() {
        super('error.billing.paymentAmountBelowTotal', 400);
    }
}

// ห้องไม่ใช่ห้องที่ live ของ workspace — เช็คที่ orchestrator ผ่าน RoomPublicService แทน FK/การอ่าน client.room ที่ถูกถอด (phase 5b)
// ดู docs/fix/architecture/phase5b-billing-room-boundary.md
export class BillingRoomNotFoundError extends DomainError {
    readonly code = 'error.billing.roomNotFound';

    constructor() {
        super('error.billing.roomNotFound', 404);
    }
}

// แก้บิลของห้องที่ถูกลบไม่ได้ ทุกประเภทรายการเหมือนกัน (phase 5b — ผู้ใช้ยืนยัน)
export class InvoiceRoomDeletedError extends DomainError {
    readonly code = 'error.billing.invoiceRoomDeleted';

    constructor() {
        super('error.billing.invoiceRoomDeleted', 409);
    }
}

// บิลร่างที่คำนวณใหม่แล้วไม่ตรง (อัตรา/ค่าตั้งเปลี่ยนหลังสร้าง) เผยแพร่ไม่ได้ — docs/fix/billing/rate-change-flow.md Rule E
export class InvoiceDraftStaleError extends DomainError {
    readonly code = 'error.billing.draftStale';

    constructor() {
        super('error.billing.draftStale', 409);
    }
}
