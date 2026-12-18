import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SignOutOrchestrator} from './signOut.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {SignOutError} from '@/server/auth/domain/errors/auth.error';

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

describe('SignOutOrchestrator', () => {
    let authRepository: IAuthRepository;
    let orchestrator: SignOutOrchestrator;

    beforeEach(() => {
        authRepository = makeAuthRepo();
        orchestrator = new SignOutOrchestrator(authRepository);
    });

    it('throws SignOutError when authRepository.signOut fails', async () => {
        vi.mocked(authRepository.signOut).mockResolvedValueOnce(false);
        await expect(orchestrator.execute()).rejects.toBeInstanceOf(SignOutError);
    });

    it('returns the signed-out account id when sign out succeeds (for the audit log)', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.signOut).mockResolvedValueOnce(true);
        await expect(orchestrator.execute()).resolves.toBe('user-1');
    });

    // docs/fix/auth/removed-member-signin.md — ออกจากระบบต้องไม่ขึ้นกับ membership/สิทธิ์ใดๆ
    it('Rule E: signs out with only a session — still signs out when the account id cannot be read', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce(null);
        vi.mocked(authRepository.signOut).mockResolvedValueOnce(true);
        await expect(orchestrator.execute()).resolves.toBeNull();
        expect(authRepository.signOut).toHaveBeenCalledTimes(1);
    });

    it('reads the account id before the session is revoked', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(authRepository.signOut).mockResolvedValueOnce(true);
        await orchestrator.execute();
        expect(vi.mocked(authRepository.getUser).mock.invocationCallOrder[0])
            .toBeLessThan(vi.mocked(authRepository.signOut).mock.invocationCallOrder[0]);
    });
});
