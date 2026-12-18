import {DomainError} from "@/server/share/domain/errors/domain.error";

export class CreateProfileError extends DomainError {
    readonly code = 'error.users.createProfile';

    constructor() {
        super('error.users.createProfile', 500);
    }
}

export class ProfileNotFoundError extends DomainError {
    readonly code = 'error.users.userNotFound';

    constructor() {
        super('error.users.userNotFound', 404);
    }
}

export class ProfileUpdateError extends DomainError {
    readonly code = 'error.users.profileUpdateError';

    constructor() {
        super('error.users.profileUpdateError', 500);
    }
}

export class UserLimitExceededError extends DomainError {
    readonly code = 'error.users.limitExceeded';

    constructor() {
        super('error.users.limitExceeded', 400);
    }
}

export class UserPlanExpiredError extends DomainError {
    readonly code = 'error.users.planExpired';

    constructor() {
        super('error.users.planExpired', 402);
    }
}

export class LastOwnerError extends DomainError {
    readonly code = 'error.users.lastOwner';

    constructor() {
        super('error.users.lastOwner', 400);
    }
}

export class CannotRemoveSelfError extends DomainError {
    readonly code = 'error.users.cannotRemoveSelf';

    constructor() {
        super('error.users.cannotRemoveSelf', 400);
    }
}

export class MembershipNotFoundError extends DomainError {
    readonly code = 'error.users.membershipNotFound';

    constructor() {
        super('error.users.membershipNotFound', 404);
    }
}

export class UserAccountProvisionError extends DomainError {
    readonly code = 'error.users.accountProvision';

    constructor() {
        super('error.users.accountProvision', 500);
    }
}

// avatarPath ที่ส่งมาไม่ได้อยู่ใน namespace ของผู้ใช้เอง (`avatars/<profileId>/...`) — กันบันทึก path ของคนอื่น
// ดู docs/fix/storage/storage-path-ownership.md
export class ProfileAvatarInvalidError extends DomainError {
    readonly code = 'error.users.avatarInvalid';

    constructor() {
        super('error.users.avatarInvalid', 400);
    }
}

// เป็นสมาชิก live ของ workspace นี้อยู่แล้ว
// ดู docs/feature/users/add-existing-member-to-workspace.md
export class MemberAlreadyInWorkspaceError extends DomainError {
    readonly code = 'error.users.alreadyInWorkspace';

    constructor() {
        super('error.users.alreadyInWorkspace', 400);
    }
}
