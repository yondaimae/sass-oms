import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {IPasswordResetAttemptRepository} from "@/server/auth/domain/repositories/passwordResetAttempt.repository";
import {IPasswordResetTokenRepository} from "@/server/auth/domain/repositories/passwordResetToken.repository";
import {PasswordResetTokenService} from "@/server/auth/domain/services/passwordResetToken.service";
import {ForgotPasswordCommand} from "@/server/auth/applications/dto/forgotPassword.dto";
import {TooManyResetRequestsError} from "@/server/auth/domain/errors/auth.error";
import {IEmailServiceRepository} from "@/server/share/email/domain/repositories/email.service.repository";
import {IEmailRepository} from "@/server/share/email/domain/repositories/email.repository";
import {getEmailTemplateHTML} from "@/server/share/email/email.helper";

const MAX_RESET_ATTEMPTS = 3;
export const RESET_ATTEMPT_WINDOW_MINUTES = 15;
const TOKEN_EXPIRY_MINUTES = 60;

export class ForgotPasswordOrchestrator {
    constructor(
        private readonly authRepository: IAuthRepository,
        private readonly emailServiceRepository: IEmailServiceRepository,
        private readonly emailRepository: IEmailRepository,
        private readonly passwordResetAttemptRepository: IPasswordResetAttemptRepository,
        private readonly passwordResetTokenRepository: IPasswordResetTokenRepository,
        private readonly passwordResetTokenService: PasswordResetTokenService,
    ) {
    }

    async execute(command: ForgotPasswordCommand): Promise<void> {
        const email = command.email.toLowerCase();

        const attempts = await this.passwordResetAttemptRepository.countRecentAttempts(
            email, RESET_ATTEMPT_WINDOW_MINUTES,
        );
        if (attempts >= MAX_RESET_ATTEMPTS) throw new TooManyResetRequestsError();
        await this.passwordResetAttemptRepository.recordAttempt(email);

        // password ตรงนี้เป็นค่า throwaway — generateLink ใช้แค่ resolve email → Supabase userId เท่านั้น
        // ทิ้ง link.token ของ Supabase ไปเลย ไม่ใช้ verifyOtp/session-based recovery อีกต่อไป (ดู
        // docs/feature/auth/forgot-password.md หัวข้อ "ทำไม pivot")
        const link = await this.authRepository.generateLink(email, crypto.randomUUID(), 'recovery');
        if (!link) return; // ตั้งใจ no-op เงียบๆ — ป้องกัน user enumeration

        const {rawToken, tokenHash} = this.passwordResetTokenService.generate();
        const expiresAt = new Date(Date.now() + TOKEN_EXPIRY_MINUTES * 60 * 1000);
        await this.passwordResetTokenRepository.create(link.id, tokenHash, expiresAt);

        const template = getEmailTemplateHTML();
        const emailEntity = this.emailServiceRepository.getEmailPasswordReset(template, [email], rawToken);
        this.emailRepository.sendEmail(emailEntity);
    }
}
