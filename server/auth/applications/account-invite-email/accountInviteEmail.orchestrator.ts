import {IPasswordResetTokenRepository} from "@/server/auth/domain/repositories/passwordResetToken.repository";
import {PasswordResetTokenService} from "@/server/auth/domain/services/passwordResetToken.service";
import {IEmailServiceRepository} from "@/server/share/email/domain/repositories/email.service.repository";
import {IEmailRepository} from "@/server/share/email/domain/repositories/email.repository";
import {getEmailTemplateHTML} from "@/server/share/email/email.helper";

const TOKEN_EXPIRY_MINUTES = 60;

export interface AccountInviteEmailCommand {
    userId: string;
    email: string;
}

// ใช้ token/email infra เดียวกับ forgot-password ทั้งชุด (ForgotPasswordOrchestrator) — สมาชิกใหม่ที่ถูกเชิญ
// ตั้งรหัสผ่านผ่านหน้า /reset-password/[token] เดิม ไม่ต้องสร้าง flow ใหม่
export class AccountInviteEmailOrchestrator {
    constructor(
        private readonly passwordResetTokenRepository: IPasswordResetTokenRepository,
        private readonly emailServiceRepository: IEmailServiceRepository,
        private readonly emailRepository: IEmailRepository,
        private readonly passwordResetTokenService: PasswordResetTokenService,
    ) {
    }

    async execute(command: AccountInviteEmailCommand): Promise<void> {
        const {rawToken, tokenHash} = this.passwordResetTokenService.generate();
        const expiresAt = new Date(Date.now() + TOKEN_EXPIRY_MINUTES * 60 * 1000);
        await this.passwordResetTokenRepository.create(command.userId, tokenHash, expiresAt);

        const template = getEmailTemplateHTML();
        const emailEntity = this.emailServiceRepository.getEmailUserInvite(template, [command.email], rawToken);
        this.emailRepository.sendEmail(emailEntity);
    }
}
