import {beforeEach, describe, expect, it, vi} from 'vitest';
import {AuthorizeOrchestrator} from './authorize.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {IProfileRepository} from '@/server/auth/domain/contracts/profile.repository';
import {IMemberShipRepository} from '@/server/auth/domain/contracts/memberShip.repository';
import {ITenantExpiryRepository} from '@/server/auth/domain/contracts/tenantExpiry.repository';
import {MemberShipNotFound, NotSignedInError, PermissionDeniedError, TenantExpiredError} from '@/server/auth/domain/errors/auth.error';
import {DomainError} from '@/server/share/domain/errors/domain.error';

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

const makeMemberShipRepo = (): IMemberShipRepository => ({
    findFirst: vi.fn(),
    hasPermission: vi.fn(),
    findByProfileAndWorkspace: vi.fn(),
    findPermissionFeatureKey: vi.fn(),
});

const makeTenantExpiryRepo = (): ITenantExpiryRepository => ({
    checkExpired: vi.fn(),
});

describe('AuthorizeOrchestrator', () => {
    let authRepository: IAuthRepository;
    let profileRepository: IProfileRepository;
    let memberShipRepository: IMemberShipRepository;
    let tenantExpiryRepository: ITenantExpiryRepository;
    let workSpaceRepository: {findTenantIdByWorkSpaceId: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>};
    let orchestrator: AuthorizeOrchestrator;

    beforeEach(() => {
        authRepository = makeAuthRepo();
        profileRepository = makeProfileRepo();
        memberShipRepository = makeMemberShipRepo();
        tenantExpiryRepository = makeTenantExpiryRepo();
        workSpaceRepository = {findTenantIdByWorkSpaceId: vi.fn().mockResolvedValue('tenant-1'), create: vi.fn()};
        orchestrator = new AuthorizeOrchestrator(authRepository, profileRepository, memberShipRepository, tenantExpiryRepository, workSpaceRepository as never);
    });

    // docs/fix/logger/digest-noise-not-signed-in-and-e2e-payment.md
    it('Rule A: rejects a request without a session as not signed in (an expected 401)', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce(null);
        const error = await orchestrator.execute().catch((e: unknown) => e);
        expect(error).toBeInstanceOf(NotSignedInError);
        expect(error).toMatchObject({code: 'error.auth.notSignedIn', statusCode: 401});
        expect(profileRepository.findById).not.toHaveBeenCalled();
    });

    it('Rule B: still treats a signed-in user without a profile as an unexpected error', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce(null);
        const error = await orchestrator.execute().catch((e: unknown) => e);
        expect(error).toBeInstanceOf(Error);
        expect(error).not.toBeInstanceOf(DomainError);
        expect((error as Error).message).toBe('Profile not found');
        expect(memberShipRepository.findFirst).not.toHaveBeenCalled();
    });

    it('throws MemberShipNotFound when memberShipRepository.findFirst returns null', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce(null);
        await expect(orchestrator.execute()).rejects.toBeInstanceOf(MemberShipNotFound);
    });

    it('looks up profile by the authenticated user id', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        await orchestrator.execute();
        expect(profileRepository.findById).toHaveBeenCalledWith('user-1');
    });

    it('looks up membership by profile id', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        await orchestrator.execute();
        expect(memberShipRepository.findFirst).toHaveBeenCalledWith('profile-1');
    });

    it('returns the user id, resolved workSpaceId, and roleId on success', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        const result = await orchestrator.execute();
        expect(result).toEqual({id: 'user-1', workSpaceId: 'ws-1', roleId: 'role-1', tenantId: 'tenant-1'});
    });

    it('Rule B: skips the permission check entirely when no requiredPermission is given', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        await orchestrator.execute();
        expect(memberShipRepository.hasPermission).not.toHaveBeenCalled();
    });

    it('Rule C: allows the call through when the caller role has the required permission', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        vi.mocked(memberShipRepository.hasPermission).mockResolvedValueOnce(true);
        const result = await orchestrator.execute('purchase_plan');
        expect(memberShipRepository.hasPermission).toHaveBeenCalledWith('role-1', 'purchase_plan');
        expect(result).toEqual({id: 'user-1', workSpaceId: 'ws-1', roleId: 'role-1', tenantId: 'tenant-1'});
    });

    it('Rule A: throws PermissionDeniedError when the caller role lacks the required permission', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        vi.mocked(memberShipRepository.hasPermission).mockResolvedValueOnce(false);
        await expect(orchestrator.execute('purchase_plan')).rejects.toBeInstanceOf(PermissionDeniedError);
    });

    it('Rule A (workspace switcher): resolves using the active workspace cookie when a valid membership exists for it', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findByProfileAndWorkspace).mockResolvedValueOnce({workspaceId: 'ws-2', roleId: 'role-2'});
        const result = await orchestrator.execute(undefined, 'ws-2');
        expect(memberShipRepository.findByProfileAndWorkspace).toHaveBeenCalledWith('profile-1', 'ws-2');
        expect(memberShipRepository.findFirst).not.toHaveBeenCalled();
        expect(result).toEqual({id: 'user-1', workSpaceId: 'ws-2', roleId: 'role-2', tenantId: 'tenant-1'});
    });

    it('Rule B (workspace switcher): falls back to findFirst when the active workspace cookie points to a membership that no longer exists', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findByProfileAndWorkspace).mockResolvedValueOnce(null);
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        const result = await orchestrator.execute(undefined, 'ws-stale');
        expect(memberShipRepository.findFirst).toHaveBeenCalledWith('profile-1');
        expect(result).toEqual({id: 'user-1', workSpaceId: 'ws-1', roleId: 'role-1', tenantId: 'tenant-1'});
    });

    it('Rule C (workspace switcher, regression): skips findByProfileAndWorkspace entirely when no active workspace id is given', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        await orchestrator.execute();
        expect(memberShipRepository.findByProfileAndWorkspace).not.toHaveBeenCalled();
    });

    it('Rule D (tenant expiry): throws TenantExpiredError when a feature-gated mutation permission is granted but the tenant is expired', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        vi.mocked(memberShipRepository.hasPermission).mockResolvedValueOnce(true);
        vi.mocked(memberShipRepository.findPermissionFeatureKey).mockResolvedValueOnce('billing_management');
        vi.mocked(tenantExpiryRepository.checkExpired).mockResolvedValueOnce({expired: true});
        await expect(orchestrator.execute('add_billing')).rejects.toBeInstanceOf(TenantExpiredError);
        expect(tenantExpiryRepository.checkExpired).toHaveBeenCalledWith('ws-1');
    });

    it('Rule E (tenant expiry): allows the call through when the tenant is not expired', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        vi.mocked(memberShipRepository.hasPermission).mockResolvedValueOnce(true);
        vi.mocked(memberShipRepository.findPermissionFeatureKey).mockResolvedValueOnce('billing_management');
        vi.mocked(tenantExpiryRepository.checkExpired).mockResolvedValueOnce({expired: false});
        const result = await orchestrator.execute('change_billing');
        expect(result).toEqual({id: 'user-1', workSpaceId: 'ws-1', roleId: 'role-1', tenantId: 'tenant-1'});
    });

    it('Rule F (tenant expiry): does not check tenant expiry for a read permission (view_*)', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        vi.mocked(memberShipRepository.hasPermission).mockResolvedValueOnce(true);
        await orchestrator.execute('view_billing');
        expect(memberShipRepository.findPermissionFeatureKey).not.toHaveBeenCalled();
        expect(tenantExpiryRepository.checkExpired).not.toHaveBeenCalled();
    });

    it('Rule G (tenant expiry): does not block a permission with no featureKey even if it looks like a mutation (e.g. change_profile, purchase_plan)', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        vi.mocked(memberShipRepository.hasPermission).mockResolvedValueOnce(true);
        vi.mocked(memberShipRepository.findPermissionFeatureKey).mockResolvedValueOnce(null);
        const result = await orchestrator.execute('change_profile');
        expect(tenantExpiryRepository.checkExpired).not.toHaveBeenCalled();
        expect(result).toEqual({id: 'user-1', workSpaceId: 'ws-1', roleId: 'role-1', tenantId: 'tenant-1'});
    });

    it('Rule H (tenant expiry): does not check tenant expiry when no requiredPermission is given', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'profile-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'role-1'});
        await orchestrator.execute();
        expect(memberShipRepository.findPermissionFeatureKey).not.toHaveBeenCalled();
        expect(tenantExpiryRepository.checkExpired).not.toHaveBeenCalled();
    });

    // K13 — docs/fix/tenant/k13-renew-over-quota.md
    describe('K13: an expired tenant over a plan quota can still reduce usage', () => {
        const FEATURE_OF: Record<string, string> = {
            delete_room: 'room_management', delete_workspace: 'workspace_management', delete_user: 'user_management',
            add_workspace: 'workspace_management',
            change_user: 'user_management', add_billing: 'billing_management', delete_billing: 'billing_management',
            delete_setting: 'setting_management',
        };

        const signInExpiredTenant = (hasPermission = true) => {
            vi.mocked(authRepository.getUser).mockResolvedValue({id: 'user-1'});
            vi.mocked(profileRepository.findById).mockResolvedValue({id: 'profile-1'});
            vi.mocked(memberShipRepository.findFirst).mockResolvedValue({workspaceId: 'ws-1', roleId: 'role-1'});
            vi.mocked(memberShipRepository.hasPermission).mockResolvedValue(hasPermission);
            vi.mocked(memberShipRepository.findPermissionFeatureKey).mockImplementation(async (permission: string) => FEATURE_OF[permission] ?? null);
            vi.mocked(tenantExpiryRepository.checkExpired).mockResolvedValue({expired: true});
        };

        // S2a — โควตาห้องถูกลบ: เหลือการลดหอและผู้ใช้
        it.each(['delete_workspace', 'delete_user'])(
            'K13 Rule A: an expired tenant can delete workspaces and members its role has permission for (%s)',
            async (permission) => {
                signInExpiredTenant();

                const result = await orchestrator.execute(permission);

                expect(result).toEqual({id: 'user-1', workSpaceId: 'ws-1', roleId: 'role-1', tenantId: 'tenant-1'});
                expect(memberShipRepository.hasPermission).toHaveBeenCalledWith('role-1', permission);
            },
        );

        it.each(['delete_workspace', 'delete_user'])(
            'K13 Rule A: RBAC still applies — an expired tenant without the delete permission is denied (%s)',
            async (permission) => {
                signInExpiredTenant(false);

                await expect(orchestrator.execute(permission)).rejects.toBeInstanceOf(PermissionDeniedError);
            },
        );

        // S2a — delete_room ไม่อยู่ใน allowlist แล้ว จึงถูกบล็อกเหมือน delete อื่น
        it.each(['delete_room', 'add_workspace', 'change_user', 'add_billing', 'delete_billing', 'delete_setting'])(
            'K13 Rule B: an expired tenant is still blocked from adding or changing feature data, and from other deletes (%s)',
            async (permission) => {
                signInExpiredTenant();

                await expect(orchestrator.execute(permission)).rejects.toBeInstanceOf(TenantExpiredError);
            },
        );

        it('K13: the reduction allowlist skips the feature-key lookup and the expiry check', async () => {
            signInExpiredTenant();

            await orchestrator.execute('delete_workspace');

            expect(memberShipRepository.findPermissionFeatureKey).not.toHaveBeenCalled();
            expect(tenantExpiryRepository.checkExpired).not.toHaveBeenCalled();
        });
    });

    // phase 2 — docs/fix/architecture/phase2-tenant-context-rooms-users.md
    it('Rule E: returns the tenantId of the resolved workspace', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'} as never);
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-7', roleId: 'role-1'});
        workSpaceRepository.findTenantIdByWorkSpaceId.mockResolvedValueOnce('tenant-9');

        const result = await orchestrator.execute();

        expect(workSpaceRepository.findTenantIdByWorkSpaceId).toHaveBeenCalledWith('ws-7');
        expect(result.tenantId).toBe('tenant-9');
    });

    it('Rule E: rejects when the resolved workspace has no tenant', async () => {
        vi.mocked(authRepository.getUser).mockResolvedValueOnce({id: 'user-1'} as never);
        vi.mocked(profileRepository.findById).mockResolvedValueOnce({id: 'user-1'});
        vi.mocked(memberShipRepository.findFirst).mockResolvedValueOnce({workspaceId: 'ws-7', roleId: 'role-1'});
        workSpaceRepository.findTenantIdByWorkSpaceId.mockResolvedValueOnce(null);

        await expect(orchestrator.execute()).rejects.toBeInstanceOf(MemberShipNotFound);
    });
});
