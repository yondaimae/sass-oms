import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {IAuthAttemptRepository} from "@/server/auth/domain/repositories/authAttempt.repository";
import {AuthRateLimitPolicy} from "@/server/auth/domain/services/authRateLimit.service";
import {TooManyAuthAttemptsError} from "@/server/auth/domain/errors/auth.error";

export interface VerificationEmailResendCommand {
    email: string;
}

// C1 — ส่งอีเมลยืนยันการสมัครอีกครั้ง — จำกัดต่ออีเมล/IP และตอบเหมือนกันเสมอ (ไม่เปิดเผยว่ามีบัญชีหรือยืนยันแล้ว)
// ดู docs/feature/auth/email-confirmation-and-trial-block.md
export class VerificationEmailResendOrchestrator {
    constructor(
        private readonly authRepository: Pick<IAuthRepository, 'resendSignupEmail'>,
        private readonly authAttemptRepository: IAuthAttemptRepository,
        private readonly rateLimitPolicy: AuthRateLimitPolicy,
    ) {
    }

    async execute(command: VerificationEmailResendCommand, meta: { ip?: string } = {}): Promise<void> {
        const limits = this.rateLimitPolicy.verifyResendLimits({email: command.email, ip: meta.ip});
        const counts = await Promise.all(limits.map((l) => this.authAttemptRepository.count(l.scope, l.key, l.windowMinutes)));
        if (this.rateLimitPolicy.isExceeded(limits, counts)) throw new TooManyAuthAttemptsError();
        await Promise.all(limits.map((l) => this.authAttemptRepository.record(l.scope, l.key)));

        await this.authRepository.resendSignupEmail(this.rateLimitPolicy.normalizedEmail(command.email));
    }
}
