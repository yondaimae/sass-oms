import {IAuthAttemptRepository} from "@/server/auth/domain/repositories/authAttempt.repository";
import {IPasswordResetAttemptRepository} from "@/server/auth/domain/repositories/passwordResetAttempt.repository";
import {IPasswordResetTokenRepository} from "@/server/auth/domain/repositories/passwordResetToken.repository";
import {
    AUTH_ATTEMPT_RETENTION_HOURS,
    hoursBefore,
    RESET_TOKEN_GRACE_HOURS,
} from "@/server/auth/domain/services/authRetention.policy";

export interface AuthRetentionRunResult {
    authAttempt: number;
    passwordResetAttempt: number;
    passwordResetToken: number;
}

// job รายวัน (B6): ลบข้อมูลชั่วคราวของ auth ที่หมดหน้าที่แล้ว — ตารางเล็ก (โตตามจำนวนครั้งที่ login/ลืมรหัสในไม่กี่วัน) ลบครั้งเดียวได้
// ดู docs/feature/logger/b6-data-retention.md
export class AuthRetentionRunOrchestrator {
    constructor(
        private readonly authAttempts: Pick<IAuthAttemptRepository, 'deleteOlderThan'>,
        private readonly resetAttempts: Pick<IPasswordResetAttemptRepository, 'deleteOlderThan'>,
        private readonly resetTokens: Pick<IPasswordResetTokenRepository, 'deleteExpiredBefore'>,
    ) {
    }

    async execute(now: Date): Promise<AuthRetentionRunResult> {
        const attemptCutoff = hoursBefore(now, AUTH_ATTEMPT_RETENTION_HOURS);
        return {
            authAttempt: await this.authAttempts.deleteOlderThan(attemptCutoff),
            passwordResetAttempt: await this.resetAttempts.deleteOlderThan(attemptCutoff),
            passwordResetToken: await this.resetTokens.deleteExpiredBefore(hoursBefore(now, RESET_TOKEN_GRACE_HOURS)),
        };
    }
}
