import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ForgotPasswordOrchestrator} from './forgotPassword.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {IEmailServiceRepository} from '@/server/share/email/domain/repositories/email.service.repository';
import {IEmailRepository} from '@/server/share/email/domain/repositories/email.repository';
import {IPasswordResetAttemptRepository} from '@/server/auth/domain/repositories/passwordResetAttempt.repository';
import {IPasswordResetTokenRepository} from '@/server/auth/domain/repositories/passwordResetToken.repository';
import {PasswordResetTokenService} from '@/server/auth/domain/services/passwordResetToken.service';
import {TooManyResetRequestsError} from '@/server/auth/domain/errors/auth.error';
import {EmailEntity} from '@/server/share/email/domain/entities/email.entity';

const makeAuthRepo = (): IAuthRepository => ({
    signUpWithEmail: vi.fn(),
    generateLink: vi.fn(),
    verifyEmail: vi.fn(),
    deleteUser: vi.fn(),
    signInByEmail: vi.fn(),
    getUser: vi.fn(),
    updatePassword: vi.fn(),
    updatePasswordForUser: vi.fn(),
    signOutOtherSessions: vi.fn(),
    revokeAllSessions: vi.fn(),
    signOut: vi.fn(), resendSignupEmail: vi.fn(), createConfirmedUser: vi.fn(),
});

const makeEmailServiceRepo = (): IEmailServiceRepository => ({
    getEmailPasswordReset: vi.fn(),
    getEmailUserInvite: vi.fn(),
});

const makeEmailRepo = (): IEmailRepository => ({
    sendEmail: vi.fn(),
});

const makeAttemptRepo = (): IPasswordResetAttemptRepository => ({
    countRecentAttempts: vi.fn(),
    recordAttempt: vi.fn(), deleteOlderThan: vi.fn(),
});

const makeTokenRepo = (): IPasswordResetTokenRepository => ({
    create: vi.fn(),
    claim: vi.fn(),
    release: vi.fn(), deleteExpiredBefore: vi.fn(),
});

describe('ForgotPasswordOrchestrator', () => {
    let authRepository: IAuthRepository;
    let emailServiceRepository: IEmailServiceRepository;
    let emailRepository: IEmailRepository;
    let passwordResetAttemptRepository: IPasswordResetAttemptRepository;
    let passwordResetTokenRepository: IPasswordResetTokenRepository;
    let passwordResetTokenService: PasswordResetTokenService;
    let orchestrator: ForgotPasswordOrchestrator;

    beforeEach(() => {
        authRepository = makeAuthRepo();
        emailServiceRepository = makeEmailServiceRepo();
        emailRepository = makeEmailRepo();
        passwordResetAttemptRepository = makeAttemptRepo();
        passwordResetTokenRepository = makeTokenRepo();
        passwordResetTokenService = new PasswordResetTokenService();
        orchestrator = new ForgotPasswordOrchestrator(
            authRepository, emailServiceRepository, emailRepository,
            passwordResetAttemptRepository, passwordResetTokenRepository, passwordResetTokenService,
        );
        vi.mocked(passwordResetAttemptRepository.countRecentAttempts).mockResolvedValue(0);
    });

    it('does not throw and does not send an email when the account does not exist', async () => {
        vi.mocked(authRepository.generateLink).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({email: 'ghost@example.com'})).resolves.toBeUndefined();
        expect(emailRepository.sendEmail).not.toHaveBeenCalled();
        expect(passwordResetTokenRepository.create).not.toHaveBeenCalled();
    });

    it('sends exactly one password-reset email containing a raw token when the account exists', async () => {
        vi.mocked(authRepository.generateLink).mockResolvedValueOnce({id: 'user-1', token: 'supabase_tok_ignored'});
        const email = EmailEntity.create({
            to: ['user@example.com'], fromName: 'CodeNormal Dorm', fromEmail: 'no-reply@dormhub.test',
            subject: 'รีเซ็ตรหัสผ่าน', content: 'body',
        });
        vi.mocked(emailServiceRepository.getEmailPasswordReset).mockReturnValueOnce(email);

        await orchestrator.execute({email: 'user@example.com'});

        expect(emailServiceRepository.getEmailPasswordReset).toHaveBeenCalledWith(
            expect.any(String), ['user@example.com'], expect.any(String),
        );
        const sentRawToken = vi.mocked(emailServiceRepository.getEmailPasswordReset).mock.calls[0][2];
        expect(sentRawToken).not.toBe('supabase_tok_ignored');
        expect(emailRepository.sendEmail).toHaveBeenCalledTimes(1);
        expect(emailRepository.sendEmail).toHaveBeenCalledWith(email);
    });

    it('stores a PasswordResetToken with the resolved userId, generated tokenHash, and a future expiry', async () => {
        vi.mocked(authRepository.generateLink).mockResolvedValueOnce({id: 'user-1', token: 'ignored'});
        vi.mocked(emailServiceRepository.getEmailPasswordReset).mockReturnValueOnce(
            EmailEntity.create({to: ['user@example.com'], fromName: 'CodeNormal Dorm', fromEmail: 'no-reply@dormhub.test', subject: 's', content: 'c'}),
        );

        const beforeCall = Date.now();
        await orchestrator.execute({email: 'user@example.com'});

        expect(passwordResetTokenRepository.create).toHaveBeenCalledTimes(1);
        const [userId, tokenHash, expiresAt] = vi.mocked(passwordResetTokenRepository.create).mock.calls[0];
        expect(userId).toBe('user-1');
        expect(tokenHash).toMatch(/^[a-f0-9]{64}$/); // sha256 hex
        expect(expiresAt.getTime()).toBeGreaterThan(beforeCall);

        // tokenHash stored must match hash of the raw token actually emailed
        const sentRawToken = vi.mocked(emailServiceRepository.getEmailPasswordReset).mock.calls[0][2];
        expect(tokenHash).toBe(passwordResetTokenService.hash(sentRawToken));
    });

    it('throws TooManyResetRequestsError and skips generateLink/email/recordAttempt once the limit is reached', async () => {
        vi.mocked(passwordResetAttemptRepository.countRecentAttempts).mockResolvedValueOnce(3);

        await expect(orchestrator.execute({email: 'user@example.com'}))
            .rejects.toBeInstanceOf(TooManyResetRequestsError);
        expect(authRepository.generateLink).not.toHaveBeenCalled();
        expect(emailRepository.sendEmail).not.toHaveBeenCalled();
        expect(passwordResetAttemptRepository.recordAttempt).not.toHaveBeenCalled();
    });

    it('records an attempt for a non-existent email too, not only for real accounts', async () => {
        vi.mocked(authRepository.generateLink).mockResolvedValueOnce(null);
        await orchestrator.execute({email: 'ghost@example.com'});
        expect(passwordResetAttemptRepository.recordAttempt).toHaveBeenCalledWith('ghost@example.com');
    });

    it('treats emails as case-insensitive when counting and recording attempts', async () => {
        vi.mocked(authRepository.generateLink).mockResolvedValueOnce(null);
        await orchestrator.execute({email: 'User@Example.com'});
        expect(passwordResetAttemptRepository.countRecentAttempts).toHaveBeenCalledWith(
            'user@example.com', expect.any(Number),
        );
        expect(passwordResetAttemptRepository.recordAttempt).toHaveBeenCalledWith('user@example.com');
    });
});
