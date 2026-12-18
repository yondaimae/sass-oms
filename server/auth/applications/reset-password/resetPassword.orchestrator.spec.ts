import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ResetPasswordOrchestrator} from './resetPassword.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {IPasswordResetTokenRepository} from '@/server/auth/domain/repositories/passwordResetToken.repository';
import {PasswordResetTokenService} from '@/server/auth/domain/services/passwordResetToken.service';
import {InvalidOrExpiredResetTokenError, PasswordUpdateError, SamePasswordError, SessionRevokeError} from '@/server/auth/domain/errors/auth.error';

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

const makeTokenRepo = (): IPasswordResetTokenRepository => ({
    create: vi.fn(),
    claim: vi.fn(),
    release: vi.fn().mockResolvedValue(undefined), deleteExpiredBefore: vi.fn(),
});

const makeCommand = (overrides: Record<string, unknown> = {}) => ({
    token: 'raw_tok_abc',
    newPassword: 'newPassword1',
    confirmPassword: 'newPassword1',
    ...overrides,
});

describe('ResetPasswordOrchestrator', () => {
    let authRepository: IAuthRepository;
    let passwordResetTokenRepository: IPasswordResetTokenRepository;
    let passwordResetTokenService: PasswordResetTokenService;
    let orchestrator: ResetPasswordOrchestrator;

    beforeEach(() => {
        authRepository = makeAuthRepo();
        passwordResetTokenRepository = makeTokenRepo();
        passwordResetTokenService = new PasswordResetTokenService();
        orchestrator = new ResetPasswordOrchestrator(authRepository, passwordResetTokenRepository, passwordResetTokenService);
    });

    it('throws InvalidOrExpiredResetTokenError and never calls updatePasswordForUser when the token is not found/expired/used', async () => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(InvalidOrExpiredResetTokenError);
        expect(authRepository.updatePasswordForUser).not.toHaveBeenCalled();
    });

    it('Rule C (S4): releases the claimed token on SamePasswordError, so the same link can be retried', async () => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce({userId: 'user-1'});
        vi.mocked(authRepository.updatePasswordForUser).mockResolvedValueOnce('same_password');
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SamePasswordError);
        expect(passwordResetTokenRepository.release).toHaveBeenCalledWith(passwordResetTokenService.hash('raw_tok_abc'));
    });

    it('Rule C (S4): releases the claimed token on PasswordUpdateError when the update fails for another reason', async () => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce({userId: 'user-1'});
        vi.mocked(authRepository.updatePasswordForUser).mockResolvedValueOnce('failed');
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(PasswordUpdateError);
        expect(passwordResetTokenRepository.release).toHaveBeenCalledWith(passwordResetTokenService.hash('raw_tok_abc'));
    });

    it("claims the token, then calls updatePasswordForUser with the claimed userId and keeps the token used on success", async () => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce({userId: 'user-1'});
        vi.mocked(authRepository.updatePasswordForUser).mockResolvedValueOnce('success');
        vi.mocked(authRepository.revokeAllSessions).mockResolvedValueOnce(true);
        await expect(orchestrator.execute(makeCommand())).resolves.toBeUndefined();
        expect(passwordResetTokenRepository.claim).toHaveBeenCalledWith(passwordResetTokenService.hash('raw_tok_abc'));
        expect(authRepository.updatePasswordForUser).toHaveBeenCalledWith('user-1', 'newPassword1');
        expect(passwordResetTokenRepository.release).not.toHaveBeenCalled();
    });

    it('allows retrying with the same token after a same_password failure, without it appearing expired', async () => {
        // First attempt: same password — the claim is released, so the next claim succeeds again
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce({userId: 'user-1'});
        vi.mocked(authRepository.updatePasswordForUser).mockResolvedValueOnce('same_password');
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SamePasswordError);

        // Second attempt with a genuinely different password, same token — must succeed, not "expired"
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce({userId: 'user-1'});
        vi.mocked(authRepository.updatePasswordForUser).mockResolvedValueOnce('success');
        vi.mocked(authRepository.revokeAllSessions).mockResolvedValueOnce(true);
        await expect(orchestrator.execute(makeCommand({newPassword: 'aGenuinelyDifferentPw1', confirmPassword: 'aGenuinelyDifferentPw1'})))
            .resolves.toBeUndefined();
    });

    // รีเซ็ตรหัส = ทุก session ของบัญชีต้องหลุด (ไม่มี session ในมือ) ดู docs/fix/auth/password-change-revoke-sessions.md
    it('Rule B: revokes every session of the user after a reset', async () => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce({userId: 'user-1'});
        vi.mocked(authRepository.updatePasswordForUser).mockResolvedValueOnce('success');
        vi.mocked(authRepository.revokeAllSessions).mockResolvedValueOnce(true);

        await orchestrator.execute(makeCommand());

        expect(authRepository.revokeAllSessions).toHaveBeenCalledWith('user-1', 'newPassword1');
        expect(vi.mocked(authRepository.updatePasswordForUser).mock.invocationCallOrder[0])
            .toBeLessThan(vi.mocked(authRepository.revokeAllSessions).mock.invocationCallOrder[0]);
    });

    it('Rule C: does not revoke sessions when the reset token is invalid', async () => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(InvalidOrExpiredResetTokenError);
        expect(authRepository.revokeAllSessions).not.toHaveBeenCalled();
    });

    it.each(['same_password', 'failed'] as const)('Rule C: does not revoke sessions when the update returns %s', async (result) => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce({userId: 'user-1'});
        vi.mocked(authRepository.updatePasswordForUser).mockResolvedValueOnce(result);
        await expect(orchestrator.execute(makeCommand())).rejects.toThrow();
        expect(authRepository.revokeAllSessions).not.toHaveBeenCalled();
    });

    it('Rule D: throws SessionRevokeError after a reset whose session revoke failed, with the token already used', async () => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce({userId: 'user-1'});
        vi.mocked(authRepository.updatePasswordForUser).mockResolvedValueOnce('success');
        vi.mocked(authRepository.revokeAllSessions).mockResolvedValueOnce(false);

        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SessionRevokeError);
        expect(passwordResetTokenRepository.release).not.toHaveBeenCalled();
    });

    // S4 — ลิงก์เดียวตั้งรหัสได้ครั้งเดียว แม้ยิงพร้อมกัน ดู docs/fix/security/audit-small-items.md
    it('Rule B (S4): rejects the reset when the token cannot be claimed (already used by a concurrent request)', async () => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce(null);

        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(InvalidOrExpiredResetTokenError);

        expect(authRepository.updatePasswordForUser).not.toHaveBeenCalled();
        expect(passwordResetTokenRepository.release).not.toHaveBeenCalled();
    });

    it('Rule C (S4): a failing release still surfaces the original update error', async () => {
        vi.mocked(passwordResetTokenRepository.claim).mockResolvedValueOnce({userId: 'user-1'});
        vi.mocked(authRepository.updatePasswordForUser).mockResolvedValueOnce('same_password');
        vi.mocked(passwordResetTokenRepository.release).mockRejectedValueOnce(new Error('db down'));

        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SamePasswordError);
    });
});
