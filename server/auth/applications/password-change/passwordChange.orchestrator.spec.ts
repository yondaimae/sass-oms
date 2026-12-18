import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PasswordChangeOrchestrator} from './passwordChange.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {InvalidCurrentPasswordError, PasswordUpdateError, SamePasswordError, SessionRevokeError, TooManyAuthAttemptsError} from '@/server/auth/domain/errors/auth.error';
import {IAuthAttemptRepository} from '@/server/auth/domain/repositories/authAttempt.repository';
import {AuthRateLimitPolicy} from '@/server/auth/domain/services/authRateLimit.service';

const makeAttemptRepo = (): IAuthAttemptRepository => ({
    count: vi.fn().mockResolvedValue(0),
    record: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn().mockResolvedValue(undefined),
    deleteOlderThan: vi.fn(),
});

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

const makeCommand = (overrides: Record<string, unknown> = {}) => ({
    email: 'user@example.com',
    currentPassword: 'oldPassword1',
    newPassword: 'newPassword1',
    confirmPassword: 'newPassword1',
    ...overrides,
});

describe('PasswordChangeOrchestrator', () => {
    let authRepository: IAuthRepository;
    let attempts: IAuthAttemptRepository;
    let orchestrator: PasswordChangeOrchestrator;

    beforeEach(() => {
        authRepository = makeAuthRepo();
        attempts = makeAttemptRepo();
        orchestrator = new PasswordChangeOrchestrator(authRepository, attempts, new AuthRateLimitPolicy());
    });

    // S3 — คนที่ได้ session ไปเดารหัสเดิมได้จำกัด ดู docs/fix/security/audit-small-items.md
    it('Rule A: blocks the current-password check after 5 wrong attempts in 15 minutes, before touching Supabase', async () => {
        vi.mocked(attempts.count).mockResolvedValueOnce(5);

        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(TooManyAuthAttemptsError);

        expect(attempts.count).toHaveBeenCalledWith('PASSWORD_CHANGE_FAIL', 'email:user@example.com', 15);
        expect(authRepository.signInByEmail).not.toHaveBeenCalled();
        expect(attempts.record).not.toHaveBeenCalled();
    });

    it('Rule A: counts only a wrong current password', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce(null);

        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(InvalidCurrentPasswordError);

        expect(attempts.record).toHaveBeenCalledWith('PASSWORD_CHANGE_FAIL', 'email:user@example.com');
        expect(attempts.clear).not.toHaveBeenCalled();
    });

    it('Rule A: clears the counter after the current password is verified', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.updatePassword).mockResolvedValueOnce('success');
        vi.mocked(authRepository.signOutOtherSessions).mockResolvedValueOnce(true);

        await orchestrator.execute(makeCommand());

        expect(attempts.record).not.toHaveBeenCalled();
        expect(attempts.clear).toHaveBeenCalledWith('PASSWORD_CHANGE_FAIL', 'email:user@example.com');
    });

    it('Rule A: a failing counter clear does not fail the password change', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.updatePassword).mockResolvedValueOnce('success');
        vi.mocked(authRepository.signOutOtherSessions).mockResolvedValueOnce(true);
        vi.mocked(attempts.clear).mockRejectedValueOnce(new Error('db down'));

        await expect(orchestrator.execute(makeCommand())).resolves.toBeUndefined();
    });

    it('throws InvalidCurrentPasswordError when current password does not match', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(InvalidCurrentPasswordError);
        expect(authRepository.updatePassword).not.toHaveBeenCalled();
    });

    it('throws PasswordUpdateError when updatePassword fails', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.updatePassword).mockResolvedValueOnce('failed');
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(PasswordUpdateError);
    });

    it('throws SamePasswordError when the new password is the same as the current one', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.updatePassword).mockResolvedValueOnce('same_password');
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SamePasswordError);
    });

    it('resolves without error when the password is updated successfully', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.updatePassword).mockResolvedValueOnce('success');
        vi.mocked(authRepository.signOutOtherSessions).mockResolvedValueOnce(true);
        await expect(orchestrator.execute(makeCommand())).resolves.toBeUndefined();
        expect(authRepository.updatePassword).toHaveBeenCalledWith('newPassword1');
    });

    // session ที่ถูกขโมยต้องหลุดเมื่อเจ้าของเปลี่ยนรหัส — เครื่องที่เปลี่ยนยังอยู่ ดู docs/fix/auth/password-change-revoke-sessions.md
    it('Rule A: signs out every other session after the password changes', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.updatePassword).mockResolvedValueOnce('success');
        vi.mocked(authRepository.signOutOtherSessions).mockResolvedValueOnce(true);

        await orchestrator.execute(makeCommand());

        expect(authRepository.signOutOtherSessions).toHaveBeenCalledTimes(1);
        expect(vi.mocked(authRepository.updatePassword).mock.invocationCallOrder[0])
            .toBeLessThan(vi.mocked(authRepository.signOutOtherSessions).mock.invocationCallOrder[0]);
        expect(authRepository.signOut).not.toHaveBeenCalled();
    });

    it('Rule C: does not sign out other sessions when the current password is wrong', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(InvalidCurrentPasswordError);
        expect(authRepository.signOutOtherSessions).not.toHaveBeenCalled();
    });

    it.each(['same_password', 'failed'] as const)('Rule C: does not sign out other sessions when the update returns %s', async (result) => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.updatePassword).mockResolvedValueOnce(result);
        await expect(orchestrator.execute(makeCommand())).rejects.toThrow();
        expect(authRepository.signOutOtherSessions).not.toHaveBeenCalled();
    });

    it('Rule D: throws SessionRevokeError when other sessions could not be signed out', async () => {
        vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.updatePassword).mockResolvedValueOnce('success');
        vi.mocked(authRepository.signOutOtherSessions).mockResolvedValueOnce(false);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SessionRevokeError);
    });
});
