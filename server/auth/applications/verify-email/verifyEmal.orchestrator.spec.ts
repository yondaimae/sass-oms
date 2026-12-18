import {describe, it, expect, vi, beforeEach} from 'vitest';
import {VerifyEmailInvalidError} from '@/server/auth/domain/errors/auth.error';
import {VerifyEmailOrchestrator} from './verifyEmal.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {ITrialClaimRepository} from '@/server/auth/domain/repositories/trialClaim.repository';
import {IMemberShipRepository} from '@/server/auth/domain/contracts/memberShip.repository';
import {ITenantTrialRepository} from '@/server/auth/domain/contracts/tenantTrial.repository';
import {TrialIdentityService} from '@/server/auth/domain/services/trialIdentity.service';
import {randomBytes} from 'crypto';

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

const trialIdentity = new TrialIdentityService(randomBytes(32));

describe('VerifyEmailOrchestrator', () => {
    let authRepository: IAuthRepository;
    let orchestrator: VerifyEmailOrchestrator;
    let trialClaimRepository: ITrialClaimRepository;
    let memberShipRepository: Pick<IMemberShipRepository, 'findFirst'>;
    let tenantTrialRepository: ITenantTrialRepository;

    beforeEach(() => {
        authRepository = makeAuthRepo();
        trialClaimRepository = {exists: vi.fn(), claim: vi.fn().mockResolvedValue(true)};
        memberShipRepository = {findFirst: vi.fn().mockResolvedValue({workspaceId: 'ws-1', roleId: 'OWNER'})};
        tenantTrialRepository = {endTrialIfTrialing: vi.fn().mockResolvedValue({ended: true})};
        orchestrator = new VerifyEmailOrchestrator(authRepository, trialClaimRepository, trialIdentity, memberShipRepository, tenantTrialRepository);
    });

    // C1 — ลิงก์ผิด/หมดอายุ/ใช้ไปแล้ว ต้องได้ error ที่หน้าเว็บแปลเป็นข้อความไทยได้ ไม่ใช่ Error ทั่วไป (500)
    it('rejects an invalid or expired link with VerifyEmailInvalidError', async () => {
        vi.mocked(authRepository.verifyEmail).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('token-hash')).rejects.toBeInstanceOf(VerifyEmailInvalidError);
    });

    it('returns the verified user id on success', async () => {
        vi.mocked(authRepository.verifyEmail).mockResolvedValueOnce({id: 'user-1', email: 'a@example.com'});
        await expect(orchestrator.execute('token-hash')).resolves.toBe('user-1');
    });

    it('calls verifyEmail with the given token hash', async () => {
        vi.mocked(authRepository.verifyEmail).mockResolvedValueOnce({id: 'user-1', email: 'a@example.com'});
        await orchestrator.execute('token-hash');
        expect(authRepository.verifyEmail).toHaveBeenCalledWith('token-hash');
    });

    // C2 — docs/feature/auth/email-confirmation-and-trial-block.md
    describe('trial claim', () => {
        it('Rule J: claims the mailbox only after the token is verified', async () => {
            vi.mocked(authRepository.verifyEmail).mockResolvedValueOnce({id: 'user-1', email: 'O.wner+2@gmail.com'});
            await orchestrator.execute('token-hash');
            expect(trialClaimRepository.claim).toHaveBeenCalledWith(trialIdentity.hashOf('owner@gmail.com'));
        });

        it('Rule J: does not claim when the link is invalid', async () => {
            vi.mocked(authRepository.verifyEmail).mockResolvedValueOnce(null);
            await orchestrator.execute('token-hash').catch(() => undefined);
            expect(trialClaimRepository.claim).not.toHaveBeenCalled();
        });

        it('Rule J: ends the trial of a later alias of the same mailbox', async () => {
            vi.mocked(authRepository.verifyEmail).mockResolvedValueOnce({id: 'user-2', email: 'owner+2@gmail.com'});
            vi.mocked(trialClaimRepository.claim).mockResolvedValueOnce(false);
            await orchestrator.execute('token-hash');
            expect(memberShipRepository.findFirst).toHaveBeenCalledWith('user-2');
            expect(tenantTrialRepository.endTrialIfTrialing).toHaveBeenCalledWith('ws-1');
        });

        it('Rule J: does not end the trial of the first verifier', async () => {
            vi.mocked(authRepository.verifyEmail).mockResolvedValueOnce({id: 'user-1', email: 'owner@gmail.com'});
            await orchestrator.execute('token-hash');
            expect(tenantTrialRepository.endTrialIfTrialing).not.toHaveBeenCalled();
        });

        it('Rule J: still confirms the email when the trial is ended, so the user can buy a plan', async () => {
            vi.mocked(authRepository.verifyEmail).mockResolvedValueOnce({id: 'user-2', email: 'owner+2@gmail.com'});
            vi.mocked(trialClaimRepository.claim).mockResolvedValueOnce(false);
            await expect(orchestrator.execute('token-hash')).resolves.toBe('user-2');
        });
    });
});
