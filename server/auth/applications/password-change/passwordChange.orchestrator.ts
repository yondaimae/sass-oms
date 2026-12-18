import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {PasswordChangeCommand} from "@/server/auth/applications/dto/passwordChange.dto";
import {
    InvalidCurrentPasswordError,
    PasswordUpdateError,
    SamePasswordError,
    SessionRevokeError,
    TooManyAuthAttemptsError,
} from "@/server/auth/domain/errors/auth.error";
import {IAuthAttemptRepository} from "@/server/auth/domain/repositories/authAttempt.repository";
import {AuthRateLimitPolicy} from "@/server/auth/domain/services/authRateLimit.service";

export class PasswordChangeOrchestrator {
    constructor(
        private readonly authRepository: IAuthRepository,
        private readonly authAttemptRepository: IAuthAttemptRepository,
        private readonly rateLimitPolicy: AuthRateLimitPolicy,
    ) {
    }

    async execute(command: PasswordChangeCommand & { email: string }): Promise<void> {
        // S3 — เดารหัสเดิมได้จำกัด: เช็คก่อนแตะ Supabase และไม่ record ถ้าโดนบล็อก (แบบเดียวกับ sign-in) ดู
        // docs/fix/security/audit-small-items.md
        const limit = this.rateLimitPolicy.passwordChangeLimit(command.email);
        const count = await this.authAttemptRepository.count(limit.scope, limit.key, limit.windowMinutes);
        if (this.rateLimitPolicy.isExceeded([limit], [count])) throw new TooManyAuthAttemptsError();

        const verified = await this.authRepository.signInByEmail(command.email, command.currentPassword);
        if (!verified) {
            await this.authAttemptRepository.record(limit.scope, limit.key);
            throw new InvalidCurrentPasswordError();
        }
        // ล้าง counter แบบ best-effort — ยืนยันรหัสผ่านแล้ว การล้างพังไม่ควรทำให้เปลี่ยนรหัสล้ม (counter หมดอายุเองตาม window)
        await this.authAttemptRepository.clear(limit.scope, limit.key).catch(() => undefined);

        const result = await this.authRepository.updatePassword(command.newPassword);
        if (result === 'same_password') throw new SamePasswordError();
        if (result === 'failed') throw new PasswordUpdateError();

        // session อื่น (ที่อาจถูกขโมย) ต้องหลุด — เครื่องนี้อยู่ต่อด้วย session ที่ได้จากขั้นยืนยันรหัสเดิม ต้องทำหลังเปลี่ยนรหัสเสมอ
        // ดู docs/fix/auth/password-change-revoke-sessions.md
        if (!(await this.authRepository.signOutOtherSessions())) throw new SessionRevokeError();
    }
}
