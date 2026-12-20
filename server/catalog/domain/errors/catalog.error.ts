import {DomainError} from "@/server/share/domain/errors/domain.error";

// B2 — ไม่พบ = ไม่มี / ถูกลบแล้ว / เป็นของร้านอื่น (ไม่บอกความต่าง กันเดา id ของร้านอื่น)
export class ProductNotFoundError extends DomainError {
    readonly code = 'error.catalog.productNotFound';

    constructor() {
        super('error.catalog.productNotFound', 404);
    }
}

// ชื่อแป้งซ้ำกับแป้งที่ยังไม่ถูกลบในร้านเดียวกัน (ไม่สนตัวพิมพ์)
export class ProductNameExistError extends DomainError {
    readonly code = 'error.catalog.productNameExist';

    constructor() {
        super('error.catalog.productNameExist', 400);
    }
}

export class ProductAttributeNotFoundError extends DomainError {
    readonly code = 'error.catalog.productAttributeNotFound';

    constructor() {
        super('error.catalog.productAttributeNotFound', 404);
    }
}

// ชื่อไส้ซ้ำในกลุ่มเดียวกันของแป้งเดียวกัน (ซ้ำข้ามแป้งได้)
export class ProductAttributeNameExistError extends DomainError {
    readonly code = 'error.catalog.productAttributeNameExist';

    constructor() {
        super('error.catalog.productAttributeNameExist', 400);
    }
}
