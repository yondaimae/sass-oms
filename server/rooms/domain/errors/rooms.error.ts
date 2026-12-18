import {DomainError} from "@/server/share/domain/errors/domain.error";

export class RoomSaveError extends DomainError {
    readonly code = 'error.common.create';

    constructor() {
        super('error.common.create', 500);
    }
}

export class RoomNameExistError extends DomainError {
    readonly code = 'error.room.nameExist';

    constructor() {
        super('error.room.nameExist', 400);
    }
}

export class RoomBatchNameExistError extends DomainError {
    readonly code = 'error.room.batchNameExist';

    constructor(public readonly names: string[] = []) {
        super('error.room.batchNameExist', 400);
    }
}

export class RoomBatchUnassignedError extends DomainError {
    readonly code = 'error.room.batchUnassigned';

    constructor(public readonly names: string[] = []) {
        super('error.room.batchUnassigned', 400);
    }
}

export class RoomBatchUnknownRoomNumberError extends DomainError {
    readonly code = 'error.room.batchUnknownRoomNumber';

    constructor(public readonly names: string[] = []) {
        super('error.room.batchUnknownRoomNumber', 400);
    }
}

export class RoomBatchLimitExceededError extends DomainError {
    readonly code = 'error.room.batchLimitExceeded';

    constructor() {
        super('error.room.batchLimitExceeded', 400);
    }
}

export class RoomLimitExceededError extends DomainError {
    readonly code = 'error.room.limitExceeded';

    constructor() {
        super('error.room.limitExceeded', 400);
    }
}

export class RoomPlanExpiredError extends DomainError {
    readonly code = 'error.room.planExpired';

    constructor() {
        super('error.room.planExpired', 402);
    }
}

// APP-20 — วิซาร์ดสร้างหลายห้องใช้ได้เฉพาะหอที่ยังไม่มีห้อง (ตั้งค่าครั้งแรก) หลังจากนั้นเพิ่มทีละห้องที่ /rooms
export class RoomBatchAfterSetupError extends DomainError {
    readonly code = 'error.room.batchAfterSetup';

    constructor() {
        super('error.room.batchAfterSetup', 409);
    }
}
