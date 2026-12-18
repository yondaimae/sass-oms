import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SignupEmailOrchestrator} from './signupEmail.orchestrator';
import {ITenantRepository} from '@/server/auth/domain/contracts/tenant.repository';
import {IWorkSpaceRepository} from '@/server/auth/domain/contracts/workSpace.repository';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {IProfileRepository} from '@/server/auth/domain/contracts/profile.repository';
import {IAuthAttemptRepository} from '@/server/auth/domain/repositories/authAttempt.repository';
import {AuthRateLimitPolicy} from '@/server/auth/domain/services/authRateLimit.service';
import {ITrialClaimRepository} from '@/server/auth/domain/repositories/trialClaim.repository';
import {TrialIdentityService} from '@/server/auth/domain/services/trialIdentity.service';
import {randomBytes} from 'crypto';
import {
    SignUpEmailAlreadyExistsError,
    TooManyAuthAttemptsError,
    SignUpEmailError,
    SignUpProfileProvisionError,
    SignUpTenantProvisionError,
    SignUpWorkSpaceProvisionError,
    TrialAlreadyUsedError,
} from '@/server/auth/domain/errors/auth.error';

const makeTenantRepo = (): ITenantRepository => ({
    create: vi.fn(),
});

const makeWorkSpaceRepo = (): IWorkSpaceRepository => ({
    create: vi.fn(),
    findTenantIdByWorkSpaceId: vi.fn(),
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

const makeProfileRepo = (): IProfileRepository => ({
    create: vi.fn(),
    findByEmail: vi.fn(),
    findById: vi.fn(),
    assignOwner: vi.fn(),
});

const makeAttemptRepo = (): IAuthAttemptRepository => ({
    count: vi.fn().mockResolvedValue(0),
    record: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn().mockResolvedValue(undefined),
    deleteOlderThan: vi.fn(),
});

// count() answers per (scope,key) so a test can saturate exactly one limit
const stubCounts = (repo: IAuthAttemptRepository, counts: Record<string, number>) => {
    vi.mocked(repo.count).mockImplementation(async (scope, key) => counts[`${scope}|${key}`] ?? 0);
};

const META = {ip: '1.1.1.1'};
const trialIdentity = new TrialIdentityService(randomBytes(32));
const makeTrialClaimRepo = (): ITrialClaimRepository => ({exists: vi.fn().mockResolvedValue(false), claim: vi.fn()});

const makeCommand = (overrides: Record<string, unknown> = {}) => ({
    email: 'user@example.com',
    password: 'Passw0rd!',
    firstName: 'John',
    lastName: 'Doe',
    ...overrides,
});

// Happy-path stubs shared by most tests — overridden per-test as needed.
const stubHappyPath = (
    tenantRepository: ITenantRepository,
    workSpaceRepository: IWorkSpaceRepository,
    authRepository: IAuthRepository,
    profileRepository: IProfileRepository,
) => {
    vi.mocked(profileRepository.findByEmail).mockResolvedValue(null);
    vi.mocked(authRepository.signUpWithEmail).mockResolvedValue({id: 'user-1'});
    vi.mocked(tenantRepository.create).mockResolvedValue({id: 'tenant-1'});
    vi.mocked(workSpaceRepository.create).mockResolvedValue({id: 'ws-1'});
    vi.mocked(profileRepository.create).mockResolvedValue({id: 'user-1', fullName: 'John Doe'});
    vi.mocked(profileRepository.assignOwner).mockResolvedValue(undefined);
};

describe('SignupEmailOrchestrator', () => {
    let tenantRepository: ITenantRepository;
    let workSpaceRepository: IWorkSpaceRepository;
    let authRepository: IAuthRepository;
    let profileRepository: IProfileRepository;
    let attemptRepository: IAuthAttemptRepository;
    let trialClaimRepository: ITrialClaimRepository;
    let orchestrator: SignupEmailOrchestrator;

    beforeEach(() => {
        tenantRepository = makeTenantRepo();
        workSpaceRepository = makeWorkSpaceRepo();
        authRepository = makeAuthRepo();
        profileRepository = makeProfileRepo();
        attemptRepository = makeAttemptRepo();
        trialClaimRepository = makeTrialClaimRepo();
        orchestrator = new SignupEmailOrchestrator(
            tenantRepository, workSpaceRepository, authRepository, profileRepository,
            attemptRepository, new AuthRateLimitPolicy(), trialClaimRepository, trialIdentity,
        );
        stubHappyPath(tenantRepository, workSpaceRepository, authRepository, profileRepository);
    });

    // C2 — docs/feature/auth/email-confirmation-and-trial-block.md
    describe('repeat free trial', () => {
        it('Rule H: rejects sign-up when the mailbox already claimed a trial, even through an alias', async () => {
            vi.mocked(trialClaimRepository.exists).mockImplementation(async (hash) => hash === trialIdentity.hashOf('owner@gmail.com'));
            await expect(orchestrator.execute(makeCommand({email: 'o.wner+2@gmail.com'}), META)).rejects.toBeInstanceOf(TrialAlreadyUsedError);
        });

        it('Rule H: rejects even after the old account was deleted (no profile left for that email)', async () => {
            vi.mocked(profileRepository.findByEmail).mockResolvedValueOnce(null);
            vi.mocked(trialClaimRepository.exists).mockResolvedValueOnce(true);
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(TrialAlreadyUsedError);
        });

        it('Rule H: checks before creating anything in Supabase or the database', async () => {
            vi.mocked(trialClaimRepository.exists).mockResolvedValueOnce(true);
            await orchestrator.execute(makeCommand(), META).catch(() => undefined);
            expect(authRepository.signUpWithEmail).not.toHaveBeenCalled();
            expect(tenantRepository.create).not.toHaveBeenCalled();
        });

        it('Rule H: still counts the attempt for rate limiting', async () => {
            vi.mocked(trialClaimRepository.exists).mockResolvedValueOnce(true);
            await orchestrator.execute(makeCommand(), META).catch(() => undefined);
            expect(attemptRepository.record).toHaveBeenCalled();
        });

        it('keeps SignUpEmailAlreadyExistsError for an exact existing email', async () => {
            vi.mocked(profileRepository.findByEmail).mockResolvedValueOnce({id: 'existing-1'});
            vi.mocked(trialClaimRepository.exists).mockResolvedValueOnce(true);
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(SignUpEmailAlreadyExistsError);
        });

        it('Rule I: never writes a claim during sign-up (an unverified sign-up cannot burn anyone\'s trial)', async () => {
            await orchestrator.execute(makeCommand(), META);
            expect(trialClaimRepository.claim).not.toHaveBeenCalled();
        });
    });

    it('throws SignUpEmailAlreadyExistsError when a profile already exists for the email', async () => {
        vi.mocked(profileRepository.findByEmail).mockResolvedValueOnce({id: 'existing-1'});
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SignUpEmailAlreadyExistsError);
        expect(authRepository.signUpWithEmail).not.toHaveBeenCalled();
    });

    it('throws SignUpEmailError when supabase signUpWithEmail fails', async () => {
        vi.mocked(authRepository.signUpWithEmail).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SignUpEmailError);
        expect(tenantRepository.create).not.toHaveBeenCalled();
    });

    it('throws SignUpTenantProvisionError and rolls back the auth user when tenant creation fails', async () => {
        vi.mocked(tenantRepository.create).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SignUpTenantProvisionError);
        expect(authRepository.deleteUser).toHaveBeenCalledWith('user-1', false);
        expect(workSpaceRepository.create).not.toHaveBeenCalled();
    });

    it('throws SignUpWorkSpaceProvisionError and rolls back the auth user when workspace creation fails', async () => {
        vi.mocked(workSpaceRepository.create).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SignUpWorkSpaceProvisionError);
        expect(authRepository.deleteUser).toHaveBeenCalledWith('user-1', false);
        expect(profileRepository.create).not.toHaveBeenCalled();
    });

    it('throws SignUpProfileProvisionError and rolls back the auth user when profile creation fails', async () => {
        vi.mocked(profileRepository.create).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(SignUpProfileProvisionError);
        expect(authRepository.deleteUser).toHaveBeenCalledWith('user-1', false);
        expect(profileRepository.assignOwner).not.toHaveBeenCalled();
    });

    it('creates the tenant with a Default name, FreeTrial plan, TRIALING status, and a 30-day trialEndsAt', async () => {
        const before = Date.now();
        await orchestrator.execute(makeCommand());
        const after = Date.now();

        expect(tenantRepository.create).toHaveBeenCalledTimes(1);
        const arg = vi.mocked(tenantRepository.create).mock.calls[0][0];
        expect(arg.name).toBe('Default');
        expect(arg.planId).toBe('FreeTrial');
        expect(arg.status).toBe('TRIALING');

        const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
        expect(arg.trialEndsAt).toBeInstanceOf(Date);
        const trialEndsAtMs = (arg.trialEndsAt as Date).getTime();
        expect(trialEndsAtMs).toBeGreaterThanOrEqual(before + THIRTY_DAYS_MS);
        expect(trialEndsAtMs).toBeLessThanOrEqual(after + THIRTY_DAYS_MS);
    });

    it('creates the workspace scoped to the newly created tenant', async () => {
        await orchestrator.execute(makeCommand());
        expect(workSpaceRepository.create).toHaveBeenCalledWith({
            name: 'Default',
            description: 'Default',
            tenantId: 'tenant-1',
        });
    });

    it('creates the profile with the command email/firstName/lastName and the supabase user id', async () => {
        await orchestrator.execute(makeCommand({email: 'a@b.com', firstName: 'A', lastName: 'B'}));
        expect(profileRepository.create).toHaveBeenCalledWith({
            id: 'user-1',
            email: 'a@b.com',
            firstName: 'A',
            lastName: 'B',
        });
    });

    it('assigns the new profile as OWNER of the new workspace', async () => {
        await orchestrator.execute(makeCommand());
        // Rule B (phase 2) — membership ของเจ้าของมี tenantId ของ tenant ที่เพิ่งสร้าง
        expect(profileRepository.assignOwner).toHaveBeenCalledWith({profileId: 'user-1', workspaceId: 'ws-1', tenantId: 'tenant-1'});
    });

    it('returns the user id and full name on success', async () => {
        const result = await orchestrator.execute(makeCommand());
        expect(result).toEqual({id: 'user-1', fullName: 'John Doe'});
    });
    describe('rate limiting', () => {
        it('Rule A: blocks the 6th sign-up attempt from the same IP within an hour', async () => {
            stubCounts(attemptRepository, {'SIGN_UP|ip:1.1.1.1': 5});
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
            expect(authRepository.signUpWithEmail).not.toHaveBeenCalled();
        });

        it('Rule A: still allows the 5th attempt (4 so far)', async () => {
            stubCounts(attemptRepository, {'SIGN_UP|ip:1.1.1.1': 4});
            await expect(orchestrator.execute(makeCommand(), META)).resolves.toEqual({id: 'user-1', fullName: 'John Doe'});
        });

        it('Rule B: blocks the 4th sign-up attempt for the same email before calling Supabase', async () => {
            stubCounts(attemptRepository, {'SIGN_UP|email:user@example.com': 3});
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
            expect(authRepository.signUpWithEmail).not.toHaveBeenCalled();
        });

        it('Rule B: shares one email counter across casing and whitespace variants', async () => {
            stubCounts(attemptRepository, {'SIGN_UP|email:user@example.com': 3});
            await expect(orchestrator.execute(makeCommand({email: ' USER@Example.com '}), META))
                .rejects.toBeInstanceOf(TooManyAuthAttemptsError);
        });

        it('Rule C: blocks a 4th successful trial from one IP within 24h even when hourly limits are clear', async () => {
            stubCounts(attemptRepository, {'SIGN_UP_SUCCESS|ip:1.1.1.1': 3});
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
            expect(tenantRepository.create).not.toHaveBeenCalled();
        });

        it('Rule F: does not record an attempt when the request is blocked', async () => {
            stubCounts(attemptRepository, {'SIGN_UP|ip:1.1.1.1': 5});
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
            expect(attemptRepository.record).not.toHaveBeenCalled();
        });

        it('Rule F: checks limits before profileRepository.findByEmail so blocked requests cannot probe emails', async () => {
            stubCounts(attemptRepository, {'SIGN_UP|ip:1.1.1.1': 5});
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(TooManyAuthAttemptsError);
            expect(profileRepository.findByEmail).not.toHaveBeenCalled();
        });

        it('records a SIGN_UP attempt against both the IP and the email on every allowed request', async () => {
            await orchestrator.execute(makeCommand(), META);
            expect(attemptRepository.record).toHaveBeenCalledWith('SIGN_UP', 'ip:1.1.1.1');
            expect(attemptRepository.record).toHaveBeenCalledWith('SIGN_UP', 'email:user@example.com');
        });

        it('Rule I: records the attempt before provisioning so a failed sign-up still counts', async () => {
            vi.mocked(tenantRepository.create).mockResolvedValueOnce(null);
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(SignUpTenantProvisionError);
            expect(attemptRepository.record).toHaveBeenCalledWith('SIGN_UP', 'ip:1.1.1.1');
            expect(attemptRepository.record).not.toHaveBeenCalledWith('SIGN_UP_SUCCESS', expect.anything());
        });

        it('Rule I: an already-registered email still consumes an attempt', async () => {
            vi.mocked(profileRepository.findByEmail).mockResolvedValueOnce({id: 'existing-1'});
            await expect(orchestrator.execute(makeCommand(), META)).rejects.toBeInstanceOf(SignUpEmailAlreadyExistsError);
            expect(attemptRepository.record).toHaveBeenCalledWith('SIGN_UP', 'ip:1.1.1.1');
        });

        it('records SIGN_UP_SUCCESS against the IP only after tenant, workspace and profile are all created', async () => {
            const order: string[] = [];
            vi.mocked(profileRepository.assignOwner).mockImplementation(async () => {
                order.push('assign');
            });
            vi.mocked(attemptRepository.record).mockImplementation(async (scope) => {
                order.push(scope);
            });
            await orchestrator.execute(makeCommand(), META);
            expect(attemptRepository.record).toHaveBeenCalledWith('SIGN_UP_SUCCESS', 'ip:1.1.1.1');
            expect(order.indexOf('SIGN_UP_SUCCESS')).toBeGreaterThan(order.indexOf('assign'));
        });

        it('Rule J: still enforces the per-email limit when the IP is unknown', async () => {
            stubCounts(attemptRepository, {'SIGN_UP|email:user@example.com': 3});
            await expect(orchestrator.execute(makeCommand(), {ip: undefined}))
                .rejects.toBeInstanceOf(TooManyAuthAttemptsError);
        });

        it('Rule J: records no IP-keyed rows when the IP is unknown', async () => {
            await orchestrator.execute(makeCommand(), {ip: undefined});
            expect(attemptRepository.record).toHaveBeenCalledWith('SIGN_UP', 'email:user@example.com');
            expect(attemptRepository.record).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('ip:'));
        });
    });
});
