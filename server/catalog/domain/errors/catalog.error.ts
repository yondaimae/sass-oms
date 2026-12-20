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

// B3 — แพ็ก (docs/feature/bakery/B3-pack-types-presets.md)
export class PackTypeNotFoundError extends DomainError {
    readonly code = 'error.catalog.packTypeNotFound';

    constructor() {
        super('error.catalog.packTypeNotFound', 404);
    }
}

export class PackTypeNameExistError extends DomainError {
    readonly code = 'error.catalog.packTypeNameExist';

    constructor() {
        super('error.catalog.packTypeNameExist', 400);
    }
}

// B3 — สูตร
export class PresetNotFoundError extends DomainError {
    readonly code = 'error.catalog.presetNotFound';

    constructor() {
        super('error.catalog.presetNotFound', 404);
    }
}

export class PresetNameExistError extends DomainError {
    readonly code = 'error.catalog.presetNameExist';

    constructor() {
        super('error.catalog.presetNameExist', 400);
    }
}

// แพ็กที่เลือกถูกลบ/ปิด/เป็นของร้านอื่น
export class PresetPackTypeUnavailableError extends DomainError {
    readonly code = 'error.catalog.presetPackTypeUnavailable';

    constructor() {
        super('error.catalog.presetPackTypeUnavailable', 400);
    }
}

// แป้งหรือไส้ในรายการถูกลบ/ปิด/เป็นของร้านอื่น หรือไส้ไม่ใช่ของแป้งในแถวนั้น
export class PresetItemUnavailableError extends DomainError {
    readonly code = 'error.catalog.presetItemUnavailable';

    constructor() {
        super('error.catalog.presetItemUnavailable', 400);
    }
}

// แป้งที่มีไส้ ต้องเลือกไส้
export class PresetAttributeRequiredError extends DomainError {
    readonly code = 'error.catalog.presetAttributeRequired';

    constructor() {
        super('error.catalog.presetAttributeRequired', 400);
    }
}

// คู่ (แป้ง, ไส้) ซ้ำในสูตรเดียว
export class PresetDuplicateItemError extends DomainError {
    readonly code = 'error.catalog.presetDuplicateItem';

    constructor() {
        super('error.catalog.presetDuplicateItem', 400);
    }
}

// ⭐ จำนวนลูกรวมไม่เท่าขนาดแพ็ก
export class PresetBallCountMismatchError extends DomainError {
    readonly code = 'error.catalog.presetBallCountMismatch';

    constructor() {
        super('error.catalog.presetBallCountMismatch', 400);
    }
}
