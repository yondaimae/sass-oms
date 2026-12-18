import {DomainError} from "@/server/share/domain/errors/domain.error";

export class CreateWorkSpaceError extends DomainError {
    readonly code = 'error.workSpace.create';

    constructor() {
        super('error.workSpace.create', 500);
    }
}

export class WorkSpaceNotFoundError extends DomainError {
    readonly code = 'error.workSpace.notFound';

    constructor() {
        super('error.workSpace.notFound', 404);
    }
}

export class WorkSpaceProfileUpdateError extends DomainError {
    readonly code = 'error.workSpace.profileUpdate';

    constructor() {
        super('error.workSpace.profileUpdate', 500);
    }
}

export class WorkSpaceSetupCompleteError extends DomainError {
    readonly code = 'error.workSpace.setupComplete';

    constructor() {
        super('error.workSpace.setupComplete', 500);
    }
}

export class WorkSpaceTourCompleteError extends DomainError {
    readonly code = 'error.workSpace.tourComplete';

    constructor() {
        super('error.workSpace.tourComplete', 500);
    }
}

export class WorkSpaceLimitExceededError extends DomainError {
    readonly code = 'error.workSpace.limitExceeded';

    constructor() {
        super('error.workSpace.limitExceeded', 400);
    }
}

export class WorkSpacePlanExpiredError extends DomainError {
    readonly code = 'error.workSpace.planExpired';

    constructor() {
        super('error.workSpace.planExpired', 402);
    }
}

export class WorkSpaceCannotDeleteActiveError extends DomainError {
    readonly code = 'error.workSpace.cannotDeleteActive';

    constructor() {
        super('error.workSpace.cannotDeleteActive', 400);
    }
}

// logoPath ที่ส่งมาไม่ได้อยู่ใน namespace ของ workspace เอง (`logos/<workSpaceId>/...`) ดู
// docs/fix/storage/storage-path-ownership.md
export class WorkSpaceLogoInvalidError extends DomainError {
    readonly code = 'error.workSpace.logoInvalid';

    constructor() {
        super('error.workSpace.logoInvalid', 400);
    }
}
