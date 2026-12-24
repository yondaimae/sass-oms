import {DomainError} from "@/server/share/domain/errors/domain.error";

// B4 — ออเดอร์ (docs/feature/bakery/B4-order-entry.md)
// ไม่พบ = ไม่มี / ถูกลบแล้ว / เป็นของร้านอื่น (ไม่บอกความต่าง กันเดา id ของร้านอื่น)
export class OrderNotFoundError extends DomainError {
    readonly code = 'error.order.orderNotFound';

    constructor() {
        super('error.order.orderNotFound', 404);
    }
}

// กติกา 8–9 — แก้/ยกเลิกได้เฉพาะออเดอร์ค้าง (PENDING)
export class OrderNotEditableError extends DomainError {
    readonly code = 'error.order.orderNotEditable';

    constructor() {
        super('error.order.orderNotEditable', 400);
    }
}

// กติกา 9b — ลบถาวรได้เฉพาะออเดอร์ที่ยกเลิกแล้ว
export class OrderNotDeletableError extends DomainError {
    readonly code = 'error.order.orderNotDeletable';

    constructor() {
        super('error.order.orderNotDeletable', 400);
    }
}

// กติกา 3 — แป้ง/ไส้ที่ปิด ถูกลบ หรือไม่ใช่ของแป้งนั้น
export class OrderItemUnavailableError extends DomainError {
    readonly code = 'error.order.orderItemUnavailable';

    constructor() {
        super('error.order.orderItemUnavailable', 400);
    }
}

export class OrderAttributeRequiredError extends DomainError {
    readonly code = 'error.order.orderAttributeRequired';

    constructor() {
        super('error.order.orderAttributeRequired', 400);
    }
}

export class OrderPackTypeUnavailableError extends DomainError {
    readonly code = 'error.order.orderPackTypeUnavailable';

    constructor() {
        super('error.order.orderPackTypeUnavailable', 400);
    }
}

// กติกา 4 — สูตรถูกปิด/แก้จนใช้ไม่ได้ระหว่างกรอก
export class OrderPresetUnavailableError extends DomainError {
    readonly code = 'error.order.orderPresetUnavailable';

    constructor() {
        super('error.order.orderPresetUnavailable', 400);
    }
}

// B6 Rule E — "เสร็จแล้ว" ได้เฉพาะออเดอร์ค้าง (ยกเลิกแล้ว/เสร็จไปแล้ว/สถานะเปลี่ยนพร้อมกัน)
export class OrderNotCompletableError extends DomainError {
    readonly code = 'error.order.orderNotCompletable';

    constructor() {
        super('error.order.orderNotCompletable', 400);
    }
}

// B6b — ย้อนเป็นค้างได้เฉพาะออเดอร์ที่เสร็จแล้ว (DONE) (ค้าง/ยกเลิกแล้ว/สถานะเปลี่ยนพร้อมกัน)
export class OrderNotReopenableError extends DomainError {
    readonly code = 'error.order.orderNotReopenable';

    constructor() {
        super('error.order.orderNotReopenable', 400);
    }
}

// B8 R2 — ช่วงวันส่งของ "คำนวณยอดที่ต้องทำ" ผิด (วันที่ไม่มีจริง/นอก 2000–2099/สิ้นสุดก่อนเริ่มต้น) — ไม่ fallback วันนี้
export class ProductionRangeInvalidError extends DomainError {
    readonly code = 'error.order.productionRangeInvalid';

    constructor() {
        super('error.order.productionRangeInvalid', 400);
    }
}
