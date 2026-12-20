import {DomainError} from "@/server/share/domain/errors/domain.error";

export class SignUpEmailError extends DomainError {
    readonly code = 'error.auth.signupEmail';

    constructor() {
        super('error.auth.signupEmail', 500);
    }
}

// B1 — product ปิดการสมัครเอง (PRODUCT.signupEnabled = false) ดู docs/feature/bakery/B1-skeleton-login-shop-settings.md
export class SignUpDisabledError extends DomainError {
    readonly code = 'error.auth.signUpDisabled';

    constructor() {
        super('error.auth.signUpDisabled', 403);
    }
}

export class GetSignUpLinkError extends DomainError {
    readonly code = 'error.auth.getSignUpLink';

    constructor() {
        super('error.auth.getSignUpLink', 500);
    }
}

export class UnauthorizedError extends DomainError {
    readonly code = 'error.auth.unauthorized';

    constructor() {
        super('error.auth.unauthorized', 401);
    }
}

export class PermissionDeniedError extends DomainError {
    readonly code = 'error.auth.forbidden';

    constructor() {
        super('error.auth.forbidden', 403);
    }
}

export class SignUpEmailAlreadyExistsError extends DomainError {
    readonly code = 'error.auth.signUpEmailAlreadyExists';

    constructor() {
        super('error.auth.signUpEmailAlreadyExists', 400);
    }
}

export class SignUpTenantProvisionError extends DomainError {
    readonly code = 'error.auth.signUpTenantProvision';

    constructor() {
        super('error.auth.signUpTenantProvision', 500);
    }
}

export class SignUpWorkSpaceProvisionError extends DomainError {
    readonly code = 'error.auth.signUpWorkSpaceProvision';

    constructor() {
        super('error.auth.signUpWorkSpaceProvision', 500);
    }
}

export class SignUpProfileProvisionError extends DomainError {
    readonly code = 'error.auth.signUpProfileProvision';

    constructor() {
        super('error.auth.signUpProfileProvision', 500);
    }
}

export class InvalidCurrentPasswordError extends DomainError {
    readonly code = 'error.auth.invalidCurrentPassword';

    constructor() {
        super('error.auth.invalidCurrentPassword', 400);
    }
}

export class PasswordUpdateError extends DomainError {
    readonly code = 'error.auth.passwordUpdateError';

    constructor() {
        super('error.auth.passwordUpdateError', 500);
    }
}

// รหัสเปลี่ยนแล้วแต่ revoke session อื่นไม่สำเร็จ — ไม่รายงานว่าสำเร็จ (ผู้ใช้ต้องรู้ว่าเครื่องอื่นยังไม่หลุด) ดู
// docs/fix/auth/password-change-revoke-sessions.md
export class SessionRevokeError extends DomainError {
    readonly code = 'error.auth.sessionRevokeError';

    constructor() {
        super('error.auth.sessionRevokeError', 500);
    }
}

export class SignOutError extends DomainError {
    readonly code = 'error.auth.signOutError';

    constructor() {
        super('error.auth.signOutError', 500);
    }
}

// request ที่ไม่มี session ใช้ได้ (หมดอายุ/ออกจากระบบแล้ว) — สถานการณ์ปกติ ไม่ใช่ bug จึงต้องเป็น DomainError (อีเมลสรุป error นับเป็น "ที่คาดไว้แล้ว")
// ดู docs/fix/logger/digest-noise-not-signed-in-and-e2e-payment.md
export class NotSignedInError extends DomainError {
    readonly code = 'error.auth.notSignedIn';

    constructor() {
        super('error.auth.notSignedIn', 401);
    }
}

export class MemberShipNotFound extends DomainError {
    readonly code = 'error.auth.memberShipNotFound';

    constructor() {
        super('error.auth.memberShipNotFound', 401);
    }
}

// รหัสผ่านถูกแต่ไม่เหลือ membership ที่ใช้งานได้ (ถูกลบออกจากทุกหอพัก) — สถานการณ์ที่คาดไว้ ต่างจาก MemberShipNotFound ("ไม่ใช่สมาชิกของหอพักนี้")
// ดู docs/fix/auth/removed-member-signin.md
export class NoWorkspaceMembershipError extends DomainError {
    readonly code = 'error.auth.noWorkspaceMembership';

    constructor() {
        super('error.auth.noWorkspaceMembership', 403);
    }
}

export class InvalidOrExpiredResetTokenError extends DomainError {
    readonly code = 'error.auth.invalidOrExpiredResetToken';

    constructor() {
        super('error.auth.invalidOrExpiredResetToken', 400);
    }
}

export class TooManyResetRequestsError extends DomainError {
    readonly code = 'error.auth.tooManyResetRequests';

    constructor() {
        super('error.auth.tooManyResetRequests', 429);
    }
}

export class SamePasswordError extends DomainError {
    readonly code = 'error.auth.samePassword';

    constructor() {
        super('error.auth.samePassword', 400);
    }
}

export class AccountCreateError extends DomainError {
    readonly code = 'error.auth.accountCreate';

    constructor() {
        super('error.auth.accountCreate', 500);
    }
}

export class TooManyAuthAttemptsError extends DomainError {
    readonly code = 'error.auth.tooManyAttempts';

    constructor() {
        super('error.auth.tooManyAttempts', 429);
    }
}

export class TenantExpiredError extends DomainError {
    readonly code = 'error.auth.tenantExpired';

    constructor() {
        super('error.auth.tenantExpired', 402);
    }
}

// C1 — login ก่อนยืนยันอีเมล (Supabase "Confirm email" เปิด) — ไม่ใช่รหัสผิด จึงไม่นับเป็น attempt ล้มเหลว
// ดู docs/feature/auth/email-confirmation-and-trial-block.md
export class EmailNotConfirmedError extends DomainError {
    readonly code = 'error.auth.emailNotConfirmed';

    constructor() {
        super('error.auth.emailNotConfirmed', 403);
    }
}

// C1 — ลิงก์ยืนยันอีเมลผิด/หมดอายุ/ใช้ไปแล้ว
export class VerifyEmailInvalidError extends DomainError {
    readonly code = 'error.auth.verifyEmailInvalid';

    constructor() {
        super('error.auth.verifyEmailInvalid', 400);
    }
}

// C2 — กล่องจดหมายนี้เคยรับ Free Trial แล้ว (เทียบด้วย alias ที่ normalize) ดู docs/feature/auth/email-confirmation-and-trial-block.md
export class TrialAlreadyUsedError extends DomainError {
    readonly code = 'error.auth.trialAlreadyUsed';

    constructor() {
        super('error.auth.trialAlreadyUsed', 409);
    }
}
