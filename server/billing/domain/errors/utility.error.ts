import {DomainError} from "@/server/share/domain/errors/domain.error";

export class UtilitySettingExistError extends DomainError {
    readonly code = 'error.billing.utilitySettingExist';

    constructor() {
        super('error.billing.utilitySettingExist', 400);
    }
}

// อัตราถูกแก้/ลบไปก่อนหน้า (unique index ของ chain) — docs/fix/billing/rate-change-flow.md
export class UtilitySettingChangedError extends DomainError {
    readonly code = 'error.billing.utilitySettingChanged';

    constructor() {
        super('error.billing.utilitySettingChanged', 409);
    }
}

// มีเลขมิเตอร์ของประเภทนี้แล้วแต่ไม่ได้เลือกเดือนที่เริ่มใช้ (Rule C)
export class UtilityRateEffectiveMonthRequiredError extends DomainError {
    readonly code = 'error.billing.utilityRateEffectiveMonthRequired';

    constructor() {
        super('error.billing.utilityRateEffectiveMonthRequired', 400);
    }
}
