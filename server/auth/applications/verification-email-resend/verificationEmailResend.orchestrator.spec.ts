import {describe, it, expect, vi, beforeEach} from 'vitest';
import {VerificationEmailResendOrchestrator} from './verificationEmailResend.orchestrator';
import {IAuthAttemptRepository} from '@/server/auth/domain/repositories/authAttempt.repository';
import {AuthRateLimitPolicy} from '@/server/auth/domain/services/authRateLimit.service';
import {TooManyAuthAttemptsError} from '@/server/auth/domain/errors/auth.error';

// C1 — docs/feature/auth/email-confirmation-and-trial-block.md
const META = {ip: '1.1.1.1'};

describe('VerificationEmailResendOrchestrator', () => {
    let attempts: IAuthAttemptRepository;
    let auth: { resendSignupEmail: ReturnType<typeof vi.fn<(email: string) => Promise<void>>> };
    let orchestrator: VerificationEmailResendOrchestrator;

    beforeEach(() => {
        attempts = {count: vi.fn().mockResolvedValue(0), record: vi.fn(), clear: vi.fn(), deleteOlderThan: vi.fn()};
        auth = {resendSignupEmail: vi.fn<(email: string) => Promise<void>>().mockResolvedValue(undefined)};
        orchestrator = new VerificationEmailResendOrchestrator(auth, attempts, new AuthRateLimitPolicy());
    });

    it('Rule C: resends the confirmation email and counts the request', async () => {
        await orchestrator.execute({email: ' A@Example.com '}, META);
        expect(auth.resendSignupEmail).toHaveBeenCalledWith('a@example.com');
        expect(attempts.record).toHaveBeenCalledWith('VERIFY_RESEND', 'email:a@example.com');
        expect(attempts.record).toHaveBeenCalledWith('VERIFY_RESEND', 'ip:1.1.1.1');
    });

    it('Rule C: rejects after 3 resends per email within an hour, without sending', async () => {
        vi.mocked(attempts.count).mockImplementation(async (_scope, key) => (key === 'email:a@example.com' ? 3 : 0));
        await expect(orchestrator.execute({email: 'a@example.com'}, META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
        expect(auth.resendSignupEmail).not.toHaveBeenCalled();
        expect(attempts.count).toHaveBeenCalledWith('VERIFY_RESEND', 'email:a@example.com', 60);
    });

    it('Rule C: rejects after 10 resends per IP within an hour', async () => {
        vi.mocked(attempts.count).mockImplementation(async (_scope, key) => (key === 'ip:1.1.1.1' ? 10 : 0));
        await expect(orchestrator.execute({email: 'b@example.com'}, META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
        expect(auth.resendSignupEmail).not.toHaveBeenCalled();
    });

    it('Rule C: answers the same whether or not the account exists or is already confirmed', async () => {
        // repository กลืนการปฏิเสธของ Supabase แล้ว — orchestrator ต้องสำเร็จเงียบๆ เสมอ
        await expect(orchestrator.execute({email: 'nobody@example.com'}, META)).resolves.toBeUndefined();
    });
});
