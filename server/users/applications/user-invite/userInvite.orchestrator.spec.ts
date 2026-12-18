import {describe, it, expect, vi, beforeEach} from 'vitest';
import {UserInviteOrchestrator} from './userInvite.orchestrator';
import {IMemberShipRepository} from '@/server/users/domain/repositories/memberShip.repository';
import {IProfileRepository} from '@/server/users/domain/repositories/profile.repository';
import {ITenantLimitRepository} from '@/server/users/domain/contracts/tenantLimit.repository';
import {IAuthAccountRepository} from '@/server/users/domain/contracts/authAccount.repository';
import {MemberAlreadyInWorkspaceError} from '@/server/users/domain/errors/user.error';
import {IEventBus} from '@/server/share/events/domain/eventBus.interface';
import {MemberAddedToWorkspaceEvent} from '@/server/users/domain/events/memberAddedToWorkspace.event';
import {UserLimitExceededError, UserPlanExpiredError, UserAccountProvisionError} from '@/server/users/domain/errors/user.error';

const makeMemberShipRepo = (): IMemberShipRepository => ({
    findFirst: vi.fn(),
    hasPermission: vi.fn(),
    findByProfileAndWorkspace: vi.fn(),
    findPermissionFeatureKey: vi.fn(),
    countDistinctProfilesByTenantId: vi.fn(),
    softDeleteByWorkspaceId: vi.fn(),
    countOwnersByWorkSpaceId: vi.fn(),
    listByWorkSpaceId: vi.fn(),
    findById: vi.fn(),
    updateRole: vi.fn(),
    softDelete: vi.fn(),
    listByProfileAndTenant: vi.fn().mockResolvedValue([]),
    restore: vi.fn(), findOwnerProfileIdsByTenantId: vi.fn(), listLiveWorkspaceIdsByProfile: vi.fn(),
});

const makeProfileRepo = (): IProfileRepository => ({
    create: vi.fn(),
    findByEmail: vi.fn(),
    assignToMemberShip: vi.fn(),
    findById: vi.fn(),
    findProfileById: vi.fn(),
    update: vi.fn(),
    findManyByIds: vi.fn(),
});

const makeTenantLimitRepo = (): ITenantLimitRepository => ({
    checkCanCreateUser: vi.fn(),
});

const makeAuthAccountRepo = (): IAuthAccountRepository => ({
    createAccount: vi.fn(),
    deleteAccount: vi.fn(),
    sendInviteEmail: vi.fn(),
});

describe('UserInviteOrchestrator', () => {
    let memberShipRepository: IMemberShipRepository;
    let profileRepository: IProfileRepository;
    let tenantLimitRepository: ITenantLimitRepository;
    let authAccountRepository: IAuthAccountRepository;
    let eventBus: IEventBus;
    let orchestrator: UserInviteOrchestrator;

    const command = {
        email: 'new@example.com', firstName: 'New', lastName: 'Member',
        roleId: 'OPERATOR' as const, workSpaceId: 'ws-1', tenantId: 'tenant-1', actorProfileId: 'owner-1',
    };
    const published = () => vi.mocked(eventBus.publish).mock.calls.map(([event]) => event);

    beforeEach(() => {
        memberShipRepository = makeMemberShipRepo();
        profileRepository = makeProfileRepo();
        tenantLimitRepository = makeTenantLimitRepo();
        authAccountRepository = makeAuthAccountRepo();
        eventBus = {publish: vi.fn().mockResolvedValue(undefined), subscribe: vi.fn(), unsubscribe: vi.fn()} as unknown as IEventBus;
        orchestrator = new UserInviteOrchestrator(
            memberShipRepository, profileRepository, tenantLimitRepository, authAccountRepository, eventBus,
        );

        vi.mocked(memberShipRepository.countDistinctProfilesByTenantId).mockResolvedValue(1);
        vi.mocked(tenantLimitRepository.checkCanCreateUser).mockResolvedValue({allowed: true});
        vi.mocked(profileRepository.findByEmail).mockResolvedValue(null);
        vi.mocked(authAccountRepository.createAccount).mockResolvedValue({id: 'auth-1'});
        vi.mocked(profileRepository.create).mockResolvedValue({id: 'auth-1', fullName: 'New Member'});
    });

    it('Rule D: passes the distinct-person count to the user limit check', async () => {
        await orchestrator.execute(command);
        // phase 2 ส่วนเพิ่ม A — นับคนไม่ซ้ำของ tenant (owner หลาย workspace = 1) ด้วย tenantId ของ command
        expect(memberShipRepository.countDistinctProfilesByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(tenantLimitRepository.checkCanCreateUser).toHaveBeenCalledWith({
            workSpaceId: 'ws-1', currentCount: 1, requestedCount: 1,
        });
    });

    it('Rule A/B: throws UserLimitExceededError when the limit check fails with PLAN_LIMIT_EXCEEDED', async () => {
        vi.mocked(tenantLimitRepository.checkCanCreateUser).mockResolvedValueOnce({
            allowed: false, reason: 'PLAN_LIMIT_EXCEEDED',
        });
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(UserLimitExceededError);
        expect(authAccountRepository.createAccount).not.toHaveBeenCalled();
    });

    it('Rule B: throws UserPlanExpiredError when the limit check fails with TENANT_EXPIRED', async () => {
        vi.mocked(tenantLimitRepository.checkCanCreateUser).mockResolvedValueOnce({
            allowed: false, reason: 'TENANT_EXPIRED',
        });
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(UserPlanExpiredError);
    });

    it('Rule E: creates account, profile, membership and sends exactly one invite email on success', async () => {
        await orchestrator.execute(command);

        expect(authAccountRepository.createAccount).toHaveBeenCalledWith('new@example.com');
        expect(profileRepository.create).toHaveBeenCalledWith({
            id: 'auth-1', email: 'new@example.com', firstName: 'New', lastName: 'Member',
        });
        // Rule B (phase 2) — membership ใหม่มี tenantId ของ workspace
        expect(profileRepository.assignToMemberShip).toHaveBeenCalledWith('auth-1', 'ws-1', 'OPERATOR', 'tenant-1');
        expect(authAccountRepository.sendInviteEmail).toHaveBeenCalledTimes(1);
        expect(authAccountRepository.sendInviteEmail).toHaveBeenCalledWith('auth-1', 'new@example.com');
    });

    it('throws UserAccountProvisionError when Supabase account creation itself fails (nothing to roll back)', async () => {
        vi.mocked(authAccountRepository.createAccount).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(UserAccountProvisionError);
        expect(profileRepository.create).not.toHaveBeenCalled();
        expect(authAccountRepository.deleteAccount).not.toHaveBeenCalled();
    });

    it('Rule E: rolls back the newly created auth account when profile creation fails', async () => {
        vi.mocked(profileRepository.create).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(UserAccountProvisionError);
        expect(authAccountRepository.deleteAccount).toHaveBeenCalledWith('auth-1');
        expect(profileRepository.assignToMemberShip).not.toHaveBeenCalled();
        expect(authAccountRepository.sendInviteEmail).not.toHaveBeenCalled();
    });

    // เพิ่มสมาชิกเดิมของ tenant เข้า workspace อื่น — docs/feature/users/add-existing-member-to-workspace.md
    describe('a person who already has an account', () => {
        const live = (workspaceId: string, roleId = 'OPERATOR') => ({id: `m-${workspaceId}-${roleId}`, workspaceId, roleId, deletedAt: null});
        const removed = (workspaceId: string, roleId = 'OPERATOR') => ({...live(workspaceId, roleId), deletedAt: new Date('2026-09-01')});

        beforeEach(() => {
            vi.mocked(profileRepository.findByEmail).mockResolvedValue({id: 'person-1'});
        });

        it('Rule A: adds a member of another workspace in the tenant without creating an account or sending an invite', async () => {
            vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([live('ws-2')]);

            const result = await orchestrator.execute(command);

            expect(memberShipRepository.listByProfileAndTenant).toHaveBeenCalledWith('person-1', 'tenant-1');
            expect(profileRepository.assignToMemberShip).toHaveBeenCalledWith('person-1', 'ws-1', 'OPERATOR', 'tenant-1');
            expect(authAccountRepository.createAccount).not.toHaveBeenCalled();
            expect(authAccountRepository.sendInviteEmail).not.toHaveBeenCalled();
            expect(result).toEqual({id: 'person-1', existing: true});
        });

        it('Rule A: keeps the existing profile name and ignores the names in the form', async () => {
            vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([live('ws-2')]);

            await orchestrator.execute({...command, firstName: 'Other', lastName: 'Name'});

            expect(profileRepository.create).not.toHaveBeenCalled();
            expect(profileRepository.update).not.toHaveBeenCalled();
        });

        it('Rule B: asks the limit check for zero new seats when the person already holds one', async () => {
            vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([live('ws-2')]);

            await orchestrator.execute(command);

            expect(tenantLimitRepository.checkCanCreateUser).toHaveBeenCalledWith({workSpaceId: 'ws-1', currentCount: 1, requestedCount: 0});
        });

        it('Rule C: rejects a person who is already a live member of this workspace', async () => {
            vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([live('ws-1', 'USER')]);

            await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(MemberAlreadyInWorkspaceError);
            expect(profileRepository.assignToMemberShip).not.toHaveBeenCalled();
            expect(memberShipRepository.restore).not.toHaveBeenCalled();
        });

        it('Rule D: re-adds a former member of the tenant and charges a new seat', async () => {
            vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([removed('ws-2')]);

            await orchestrator.execute(command);

            expect(tenantLimitRepository.checkCanCreateUser).toHaveBeenCalledWith({workSpaceId: 'ws-1', currentCount: 1, requestedCount: 1});
            expect(profileRepository.assignToMemberShip).toHaveBeenCalledWith('person-1', 'ws-1', 'OPERATOR', 'tenant-1');
        });

        it('Rule D: restores the removed membership when re-added to the same workspace with the same role', async () => {
            vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([removed('ws-1', 'OPERATOR')]);

            await orchestrator.execute(command);

            expect(memberShipRepository.restore).toHaveBeenCalledWith('m-ws-1-OPERATOR');
            expect(profileRepository.assignToMemberShip).not.toHaveBeenCalled();
        });

        it('Rule D: creates a new membership when re-added with a different role than the removed one', async () => {
            vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([removed('ws-1', 'USER')]);

            await orchestrator.execute(command);

            expect(memberShipRepository.restore).not.toHaveBeenCalled();
            expect(profileRepository.assignToMemberShip).toHaveBeenCalledWith('person-1', 'ws-1', 'OPERATOR', 'tenant-1');
        });

        // docs/fix/users/add-member-from-other-tenant.md — เดิมคนที่ไม่เคยอยู่ใน tenant นี้ถูกปฏิเสธ (EmailAlreadyExistsError)
        describe('person whose account belongs to another tenant', () => {
            it('Rule A: adds a person whose account belongs to another tenant, with the chosen role', async () => {
                vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([]);

                const result = await orchestrator.execute(command);

                expect(profileRepository.assignToMemberShip).toHaveBeenCalledWith('person-1', 'ws-1', 'OPERATOR', 'tenant-1');
                expect(result).toEqual({id: 'person-1', existing: true});
            });

            it('Rule B: counts a person from another tenant as a new seat', async () => {
                vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([]);
                await orchestrator.execute(command);
                expect(tenantLimitRepository.checkCanCreateUser).toHaveBeenCalledWith({workSpaceId: 'ws-1', currentCount: 1, requestedCount: 1});
            });

            it('Rule B: refuses when the plan has no seat left, and adds nothing', async () => {
                vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([]);
                vi.mocked(tenantLimitRepository.checkCanCreateUser).mockResolvedValueOnce({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});

                await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(UserLimitExceededError);
                expect(profileRepository.assignToMemberShip).not.toHaveBeenCalled();
                expect(eventBus.publish).not.toHaveBeenCalled();
            });

            it('Rule C: does not create an account or send a set-password invite to someone who already has one', async () => {
                vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([]);
                await orchestrator.execute({...command, firstName: 'Other', lastName: 'Name'});
                expect(authAccountRepository.createAccount).not.toHaveBeenCalled();
                expect(authAccountRepository.sendInviteEmail).not.toHaveBeenCalled();
                expect(profileRepository.create).not.toHaveBeenCalled();
                expect(profileRepository.update).not.toHaveBeenCalled();
            });
        });

        describe('announcement', () => {
            it('Rule D: announces the addition of an existing person (other tenant or re-added)', async () => {
                vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([]);
                await orchestrator.execute(command);
                vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([removed('ws-1', 'OPERATOR')]);
                await orchestrator.execute(command);

                expect(published()).toHaveLength(2);
                for (const event of published()) {
                    expect(event).toBeInstanceOf(MemberAddedToWorkspaceEvent);
                    expect(event).toMatchObject({profileId: 'person-1', workSpaceId: 'ws-1', roleId: 'OPERATOR', addedByProfileId: 'owner-1'});
                }
            });

            it('Rule D: does not announce when nothing was added', async () => {
                vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([live('ws-1')]);
                await orchestrator.execute(command).catch(() => undefined);
                expect(eventBus.publish).not.toHaveBeenCalled();
            });
        });

        it('Rule E: still refuses a person who is already a live member of this workspace', async () => {
            vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([live('ws-1', 'OWNER')]);
            await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(MemberAlreadyInWorkspaceError);
        });

        it('Rule F: rejects adding an existing member when the plan has expired', async () => {
            vi.mocked(memberShipRepository.listByProfileAndTenant).mockResolvedValueOnce([live('ws-2')]);
            vi.mocked(tenantLimitRepository.checkCanCreateUser).mockResolvedValueOnce({allowed: false, reason: 'TENANT_EXPIRED'});

            await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(UserPlanExpiredError);
            expect(profileRepository.assignToMemberShip).not.toHaveBeenCalled();
        });
    });

    it('returns existing: false for a brand-new person', async () => {
        expect(await orchestrator.execute(command)).toEqual({id: 'auth-1', existing: false});
    });

    it('Rule D: does not announce a brand-new account (it gets the set-password invite instead)', async () => {
        await orchestrator.execute(command);
        expect(authAccountRepository.sendInviteEmail).toHaveBeenCalled();
        expect(eventBus.publish).not.toHaveBeenCalled();
    });
});

