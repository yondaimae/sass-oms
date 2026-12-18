import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {IPasswordResetTokenRepository} from "@/server/auth/domain/repositories/passwordResetToken.repository";
import {PasswordResetTokenService} from "@/server/auth/domain/services/passwordResetToken.service";
import {ResetPasswordCommand} from "@/server/auth/applications/dto/resetPassword.dto";
import {InvalidOrExpiredResetTokenError, PasswordUpdateError, SamePasswordError, SessionRevokeError} from "@/server/auth/domain/errors/auth.error";

export class ResetPasswordOrchestrator {
    constructor(
        private readonly authRepository: IAuthRepository,
        private readonly passwordResetTokenRepository: IPasswordResetTokenRepository,
        private readonly passwordResetTokenService: PasswordResetTokenService,
    ) {
    }

    async execute(command: ResetPasswordCommand): Promise<void> {
        const tokenHash = this.passwordResetTokenService.hash(command.token);
        // S4 — claim แบบ atomic ก่อนเปลี่ยนรหัส: 2 request ที่ยิงพร้อมกันได้แค่ตัวเดียว ดู docs/fix/security/audit-small-items.md
        const tokenRecord = await this.passwordResetTokenRepository.claim(tokenHash);
        if (!tokenRecord) throw new InvalidOrExpiredResetTokenError();

        const result = await this.authRepository.updatePasswordForUser(tokenRecord.userId, command.newPassword);
        if (result !== 'success') {
            // เปลี่ยนรหัสไม่สำเร็จ — คืน token ให้ลิงก์เดิมลองใหม่ได้ (release พัง = ขอลิงก์ใหม่ ไม่กลบ error เดิม)
            await this.passwordResetTokenRepository.release(tokenHash).catch(() => undefined);
            if (result === 'same_password') throw new SamePasswordError();
            throw new PasswordUpdateError();
        }

        // ทุก session ของบัญชีต้องหลุด — token ถูก claim แล้วจึงใช้ซ้ำไม่ได้แม้ revoke ล้ม (รหัสเปลี่ยนไปแล้ว)
        // ดู docs/fix/auth/password-change-revoke-sessions.md
        if (!(await this.authRepository.revokeAllSessions(tokenRecord.userId, command.newPassword))) throw new SessionRevokeError();
    }
}
