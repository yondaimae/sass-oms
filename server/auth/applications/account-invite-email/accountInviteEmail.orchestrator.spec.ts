import {describe, it, expect, vi, beforeEach} from 'vitest';
import {AccountInviteEmailOrchestrator} from './accountInviteEmail.orchestrator';
import {IPasswordResetTokenRepository} from '@/server/auth/domain/repositories/passwordResetToken.repository';
import {PasswordResetTokenService} from '@/server/auth/domain/services/passwordResetToken.service';
import {IEmailServiceRepository} from '@/server/share/email/domain/repositories/email.service.repository';
import {IEmailRepository} from '@/server/share/email/domain/repositories/email.repository';
import {EmailService} from '@/server/share/email/domain/services/email.service';

const makeTokenRepo = (): IPasswordResetTokenRepository => ({
    create: vi.fn(),
    claim: vi.fn(),
    release: vi.fn(), deleteExpiredBefore: vi.fn(),
});

const makeEmailServiceRepo = (): IEmailServiceRepository => ({
    getEmailPasswordReset: vi.fn(),
    getEmailUserInvite: vi.fn(),
});

const makeEmailRepo = (): IEmailRepository => ({
    sendEmail: vi.fn(),
});

describe('AccountInviteEmailOrchestrator', () => {
    let tokenRepository: IPasswordResetTokenRepository;
    let emailServiceRepository: IEmailServiceRepository;
    let emailRepository: IEmailRepository;
    let tokenService: PasswordResetTokenService;
    let orchestrator: AccountInviteEmailOrchestrator;

    beforeEach(() => {
        tokenRepository = makeTokenRepo();
        emailServiceRepository = makeEmailServiceRepo();
        emailRepository = makeEmailRepo();
        tokenService = new PasswordResetTokenService();
        orchestrator = new AccountInviteEmailOrchestrator(
            tokenRepository, emailServiceRepository, emailRepository, tokenService,
        );
    });

    it('issues a password-reset token for the given userId and emails the raw token via getEmailUserInvite', async () => {
        const fakeEmail = {to: ['newmember@example.com']} as any;
        vi.mocked(emailServiceRepository.getEmailUserInvite).mockReturnValueOnce(fakeEmail);

        await orchestrator.execute({userId: 'user-1', email: 'newmember@example.com'});

        expect(tokenRepository.create).toHaveBeenCalledTimes(1);
        const [userId, tokenHash] = vi.mocked(tokenRepository.create).mock.calls[0];
        expect(userId).toBe('user-1');
        expect(typeof tokenHash).toBe('string');

        expect(emailServiceRepository.getEmailUserInvite).toHaveBeenCalledWith(
            expect.any(String), ['newmember@example.com'], expect.any(String),
        );
        expect(emailRepository.sendEmail).toHaveBeenCalledWith(fakeEmail);
    });

    it('never sends the raw token that was hashed and stored (only the token itself, hashed differently in storage)', async () => {
        vi.mocked(emailServiceRepository.getEmailUserInvite).mockReturnValueOnce({} as any);
        await orchestrator.execute({userId: 'user-1', email: 'newmember@example.com'});

        const [, storedHash] = vi.mocked(tokenRepository.create).mock.calls[0];
        const [, , sentToken] = vi.mocked(emailServiceRepository.getEmailUserInvite).mock.calls[0];
        expect(sentToken).not.toBe(storedHash);
    });

    // docs/fix/users/invite-plus-address-email-invalid.md — EmailService/EmailEntity จริง ไม่ mock
    it('sends the invite to an address with plus addressing', async () => {
        const realOrchestrator = new AccountInviteEmailOrchestrator(
            tokenRepository, new EmailService('Dorm', 'no-reply@codenormal.com', 'https://dorm.example'), emailRepository, tokenService,
        );

        await realOrchestrator.execute({userId: 'user-1', email: 'staff.demo+1794810215687@example.com'});

        expect(emailRepository.sendEmail).toHaveBeenCalledWith(
            expect.objectContaining({to: ['staff.demo+1794810215687@example.com']}),
        );
    });
});
