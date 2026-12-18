import {describe, it, expect, vi, beforeEach} from 'vitest';
import {AccountDeleteOrchestrator} from './accountDelete.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';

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

describe('AccountDeleteOrchestrator', () => {
    let authRepository: IAuthRepository;
    let orchestrator: AccountDeleteOrchestrator;

    beforeEach(() => {
        authRepository = makeAuthRepo();
        orchestrator = new AccountDeleteOrchestrator(authRepository);
    });

    it('hard-deletes the Supabase account by id (used for rollback, not soft delete)', async () => {
        await orchestrator.execute({id: 'user-1'});
        expect(authRepository.deleteUser).toHaveBeenCalledWith('user-1', false);
    });
});
