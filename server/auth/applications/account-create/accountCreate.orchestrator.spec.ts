import {describe, it, expect, vi, beforeEach} from 'vitest';
import {AccountCreateOrchestrator} from './accountCreate.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {AccountCreateError} from '@/server/auth/domain/errors/auth.error';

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

describe('AccountCreateOrchestrator', () => {
    let authRepository: IAuthRepository;
    let orchestrator: AccountCreateOrchestrator;

    beforeEach(() => {
        authRepository = makeAuthRepo();
        orchestrator = new AccountCreateOrchestrator(authRepository);
    });

    // C1 — Supabase "Confirm email" เปิด: ผู้ถูกเชิญต้องไม่ได้เมล "Confirm signup" ของ Supabase และต้อง login ได้หลังตั้งรหัสผ่านจากลิงก์เชิญ
    // ดู docs/feature/auth/email-confirmation-and-trial-block.md
    it('Rule D: creates an invited account already confirmed, without a Supabase confirmation email', async () => {
        vi.mocked(authRepository.createConfirmedUser).mockResolvedValueOnce({id: 'user-1'});
        const result = await orchestrator.execute({email: 'new@example.com'});
        expect(result).toEqual({id: 'user-1'});
        expect(authRepository.createConfirmedUser).toHaveBeenCalledWith('new@example.com');
        expect(authRepository.signUpWithEmail).not.toHaveBeenCalled();
    });

    it('throws AccountCreateError when Supabase account creation fails', async () => {
        vi.mocked(authRepository.createConfirmedUser).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({email: 'new@example.com'}))
            .rejects.toBeInstanceOf(AccountCreateError);
    });
});
