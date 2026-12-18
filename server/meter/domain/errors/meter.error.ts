import {DomainError} from "@/server/share/domain/errors/domain.error";

export class MeterRecordCutOffDayError extends DomainError {
    readonly code = 'error.meter.cutOffDayNotReached';

    constructor() {
        super('error.meter.cutOffDayNotReached', 400);
    }
}

export class MeterRecordEmptyCommandError extends DomainError {
    readonly code = 'error.meter.emptyCommand';

    constructor() {
        super('error.meter.emptyCommand', 400);
    }
}

export class MeterRecordBatchCreatedError extends DomainError {
    readonly code = 'error.meter.batchCreated';

    constructor() {
        super('error.meter.batchCreated', 500);
    }
}

export class MeterRecordBillingCycleLockedError extends DomainError {
    readonly code = 'error.meter.billingCycleLocked';

    constructor() {
        super('error.meter.billingCycleLocked', 400);
    }
}

export class MeterRecordNotFoundError extends DomainError {
    readonly code = 'error.meter.notFound';

    constructor() {
        super('error.meter.notFound', 404);
    }
}

export class MeterRecordAlreadyExistError extends DomainError {
    readonly code = 'error.meter.alreadyExist';

    constructor() {
        super('error.meter.alreadyExist', 400);
    }
}

// BR-40 — ตั้งค่าครั้งแรกยังไม่ครบ (กันที่ server ไม่ใช่แค่ redirect ของหน้า)
export class MeterSetupIncompleteError extends DomainError {
    readonly code = 'error.meter.setupIncomplete';

    constructor() {
        super('error.meter.setupIncomplete', 403);
    }
}

export class MeterUtilityRateNotConfiguredError extends DomainError {
    readonly code = 'error.meter.utilityRateNotConfigured';

    constructor() {
        super('error.meter.utilityRateNotConfigured', 400);
    }
}

// batch บันทึกมิเตอร์ต้องเป็น cycle เดียว — guard/หาแถวเดิมทำต่อ cycle ถ้าปนกัน command หลังตัวแรกจะข้าม billing lock
// และไม่ปิดแถวเดิม ดู docs/fix/meter/meter-record-write-integrity.md
export class MeterRecordMixedCycleError extends DomainError {
    readonly code = 'error.meter.mixedCycle';

    constructor() {
        super('error.meter.mixedCycle', 400);
    }
}

// ห้องต้องอยู่ใน workspace เดียวกัน — แทน FK MeterReading → Room ที่ถูกถอดใน phase 4
// ดู docs/fix/architecture/phase4-meter-boundary.md
export class MeterRecordRoomNotFoundError extends DomainError {
    readonly code = 'error.meter.roomNotFound';

    constructor() {
        super('error.meter.roomNotFound', 404);
    }
}

// ห่วงโซ่เลขมิเตอร์เป็นของ server — docs/fix/meter/meter-reading-correction.md
// เลขครั้งก่อนจากหน้าเว็บไม่ตรงกับเลขก่อนหน้าในระบบ (หน้าเว็บเก่า/แก้จากที่อื่น) — ไม่เขียนทับเงียบๆ ให้โหลดหน้าใหม่
export class MeterPrevReadingMismatchError extends DomainError {
    readonly code = 'error.meter.prevReadingMismatch';

    constructor() {
        super('error.meter.prevReadingMismatch', 409);
    }
}

// เลขครั้งก่อนของเลขที่ไม่ใช่เลขแรก = เลขของเดือนก่อน แก้ตรงๆ ไม่ได้ (Rule D)
export class MeterPrevReadingLockedError extends DomainError {
    readonly code = 'error.meter.prevReadingLocked';

    constructor() {
        super('error.meter.prevReadingLocked', 400);
    }
}

// แก้เลขเดือนนี้แล้วเลขครั้งก่อนของเลขถัดไปต้องเลื่อนตาม แต่เดือนนั้นมีบิล live แล้ว (BR-58)
export class MeterLaterMonthBilledError extends DomainError {
    readonly code = 'error.meter.laterMonthBilled';

    constructor() {
        super('error.meter.laterMonthBilled', 400);
    }
}

// เลขเดือนนี้ที่แก้ใหม่มากกว่าเลขที่จดไว้ของเลขถัดไป — เลื่อนเลขครั้งก่อนไม่ได้
export class MeterNextReadingBelowError extends DomainError {
    readonly code = 'error.meter.nextReadingBelow';

    constructor() {
        super('error.meter.nextReadingBelow', 400);
    }
}
