import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SignInEmailOrchestrator} from './signInEmail.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {IAuthAttemptRepository} from '@/server/auth/domain/repositories/authAttempt.repository';
import {AuthRateLimitPolicy} from '@/server/auth/domain/services/authRateLimit.service';
import {IMemberShipRepository} from '@/server/auth/domain/contracts/memberShip.repository';
import {
    EmailNotConfirmedError,
    NoWorkspaceMembershipError,
    TooManyAuthAttemptsError,
    UnauthorizedError,
} from '@/server/auth/domain/errors/auth.error';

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

const makeAttemptRepo = (): IAuthAttemptRepository => ({
    count: vi.fn().mockResolvedValue(0),
    record: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn().mockResolvedValue(undefined),
    deleteOlderThan: vi.fn(),
});

// default: ยังเป็นสมาชิกอย่างน้อย 1 หอ (ข้อเดิมทั้งหมดเป็นผู้ใช้ปกติ)
const makeMemberShipRepo = (): Pick<IMemberShipRepository, 'findFirst'> => ({
    findFirst: vi.fn().mockResolvedValue({workspaceId: 'ws-1', roleId: 'OPERATOR'}),
});

const makeCommand = () => ({email: 'user@example.com', password: 'password123'});
const META = {ip: '1.1.1.1'};
const PAIR_KEY = 'email+ip:user@example.com|1.1.1.1';
const IP_KEY = 'ip:1.1.1.1';

// count() answers per (scope,key) so a test can saturate exactly one limit
const stubCounts = (repo: IAuthAttemptRepository, counts: Record<string, number>) => {
    vi.mocked(repo.count).mockImplementation(async (scope, key) => counts[`${scope}|${key}`] ?? 0);
};

describe('SignInEmailOrchestrator', () => {
    let authRepository: IAuthRepository;
    let attemptRepository: IAuthAttemptRepository;
    let memberShipRepository: Pick<IMemberShipRepository, 'findFirst'>;
    let orchestrator: SignInEmailOrchestrator;

    beforeEach(() => {
        authRepository = makeAuthRepo();
        attemptRepository = makeAttemptRepo();
        memberShipRepository = makeMemberShipRepo();
        orchestrator = new SignInEmailOrchestrator(authRepository, attemptRepository, new AuthRateLimitPolicy(), memberShipRepository);
    });

    // ผู้ใช้ที่ถูกลบออกจากหอพัก — docs/fix/auth/removed-member-signin.md
    describe('workspace membership', () => {
        beforeEach(() => {
            vi.mocked(authRepository.signInByEmail).mockResolvedValue({id: 'user-1'});
            vi.mocked(authRepository.signOut).mockResolvedValue(true);
        });

        it('Rule A: rejects sign-in for a user with no remaining workspace membership', async () => {
            vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce(null);
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(NoWorkspaceMembershipError);
        });

        it('Rule A: revokes the new session when the user has no workspace left', async () => {
            vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce(null);
            await orchestrator.execute(makeCommand(), META).catch(() => undefined);
            expect(authRepository.signOut).toHaveBeenCalledTimes(1);
        });

        it('Rule A: still rejects when revoking the session fails', async () => {
            vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce(null);
            vi.mocked(authRepository.signOut).mockRejectedValueOnce(new Error('network down'));
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(NoWorkspaceMembershipError);
        });

        it('Rule A: does not count a no-workspace rejection as a failed password attempt', async () => {
            vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce(null);
            await orchestrator.execute(makeCommand(), META).catch(() => undefined);
            expect(attemptRepository.record).not.toHaveBeenCalled();
        });

        it('Rule B: signs in a user who was removed from one workspace but still belongs to another', async () => {
            vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-2', roleId: 'OPERATOR'});
            await expect(orchestrator.execute(makeCommand(), META)).resolves.toBeUndefined();
            expect(authRepository.signOut).not.toHaveBeenCalled();
        });

        it('Rule D: signs in a removed user again once an owner has invited them back', async () => {
            // re-invite restore แถวเดิม (UserInviteOrchestrator.addExistingPerson) → findFirst เห็น membership อีกครั้ง
            vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'OPERATOR'});
            await expect(orchestrator.execute(makeCommand(), META)).resolves.toBeUndefined();
            expect(authRepository.signOut).not.toHaveBeenCalled();
        });

        it('looks up memberships of the signed-in account id', async () => {
            await orchestrator.execute(makeCommand(), META);
            expect(memberShipRepository.findFirst).toHaveBeenCalledWith('user-1');
        });

        it('does not look up memberships when the password is wrong', async () => {
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce(null);
            await orchestrator.execute(makeCommand(), META).catch(() => undefined);
            expect(memberShipRepository.findFirst).not.toHaveBeenCalled();
        });
    });

    // C1 — docs/feature/auth/email-confirmation-and-trial-block.md
    describe('unconfirmed email', () => {
        it('Rule A: tells an unconfirmed user to confirm their email instead of saying the password is wrong', async () => {
            vi.mocked(authRepository.signInByEmail).mockRejectedValueOnce(new EmailNotConfirmedError());
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(EmailNotConfirmedError);
        });

        it('Rule A: does not count an unconfirmed sign-in as a failed attempt', async () => {
            vi.mocked(authRepository.signInByEmail).mockRejectedValueOnce(new EmailNotConfirmedError());
            await orchestrator.execute(makeCommand(), META).catch(() => undefined);
            expect(attemptRepository.record).not.toHaveBeenCalled();
        });
    });

    describe('authentication', () => {
        it('throws UnauthorizedError when signInByEmail returns null', async () => {
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce(null);
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(UnauthorizedError);
        });

        it('resolves without error when signInByEmail succeeds', async () => {
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
            await expect(orchestrator.execute(makeCommand(), META)).resolves.toBeUndefined();
        });

        it('calls signInByEmail with the command email and password', async () => {
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
            await orchestrator.execute(makeCommand(), META);
            expect(authRepository.signInByEmail).toHaveBeenCalledWith('user@example.com', 'password123');
        });
    });

    describe('rate limiting', () => {
        it('Rule D: blocks the 6th failed sign-in for the same email+IP without calling Supabase', async () => {
            stubCounts(attemptRepository, {[`SIGN_IN_FAIL|${PAIR_KEY}`]: 5});
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
            expect(authRepository.signInByEmail).not.toHaveBeenCalled();
        });

        it('Rule D: still allows the 5th attempt (4 failures so far)', async () => {
            stubCounts(attemptRepository, {[`SIGN_IN_FAIL|${PAIR_KEY}`]: 4});
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
            await expect(orchestrator.execute(makeCommand(), META)).resolves.toBeUndefined();
        });

        it('Rule D: does not block the same email from a different IP (no lockout-DoS on the victim)', async () => {
            // the pair key of the attacker's IP is saturated; the victim signs in from another IP
            stubCounts(attemptRepository, {'SIGN_IN_FAIL|email+ip:user@example.com|9.9.9.9': 50});
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
            await expect(orchestrator.execute(makeCommand(), META)).resolves.toBeUndefined();
        });

        it('Rule E: blocks the 21st failed sign-in from one IP across different emails', async () => {
            stubCounts(attemptRepository, {[`SIGN_IN_FAIL|${IP_KEY}`]: 20});
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
            expect(authRepository.signInByEmail).not.toHaveBeenCalled();
        });

        it('Rule F: does not record anything when the request is blocked', async () => {
            stubCounts(attemptRepository, {[`SIGN_IN_FAIL|${PAIR_KEY}`]: 5});
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
            expect(attemptRepository.record).not.toHaveBeenCalled();
        });

        it('records a failure against both the email+IP pair and the IP when credentials are wrong', async () => {
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce(null);
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(UnauthorizedError);
            expect(attemptRepository.record).toHaveBeenCalledWith('SIGN_IN_FAIL', PAIR_KEY);
            expect(attemptRepository.record).toHaveBeenCalledWith('SIGN_IN_FAIL', IP_KEY);
        });

        it('Rule G: clears the email+IP failures on success but leaves the IP counter untouched', async () => {
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
            await orchestrator.execute(makeCommand(), META);
            expect(attemptRepository.clear).toHaveBeenCalledTimes(1);
            expect(attemptRepository.clear).toHaveBeenCalledWith('SIGN_IN_FAIL', PAIR_KEY);
            expect(attemptRepository.clear).not.toHaveBeenCalledWith('SIGN_IN_FAIL', IP_KEY);
        });

        it('does not record a failure on success', async () => {
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
            await orchestrator.execute(makeCommand(), META);
            expect(attemptRepository.record).not.toHaveBeenCalled();
        });

        it('Rule H: does not record a failure when signInByEmail throws a non-credential error', async () => {
            vi.mocked(authRepository.signInByEmail).mockRejectedValueOnce(new Error('network down'));
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toThrow('network down');
            expect(attemptRepository.record).not.toHaveBeenCalled();
        });

        it('normalizes the email so USER@Example.com shares the counter of user@example.com', async () => {
            stubCounts(attemptRepository, {[`SIGN_IN_FAIL|${PAIR_KEY}`]: 5});
            await expect(orchestrator.execute({email: ' USER@Example.com ', password: 'x'}, META))
                .rejects.toBeInstanceOf(TooManyAuthAttemptsError);
        });

        it('Rule J: still enforces a per-email limit when the IP is unknown', async () => {
            stubCounts(attemptRepository, {'SIGN_IN_FAIL|email:user@example.com': 5});
            await expect(orchestrator.execute(makeCommand(), {ip: undefined}))
                .rejects.toBeInstanceOf(TooManyAuthAttemptsError);
            expect(authRepository.signInByEmail).not.toHaveBeenCalled();
        });

        it('Rule J: works with no meta argument at all', async () => {
            vi.mocked(authRepository.signInByEmail).mockResolvedValueOnce({id: 'user-1'});
            await expect(orchestrator.execute(makeCommand())).resolves.toBeUndefined();
        });
    });
});
