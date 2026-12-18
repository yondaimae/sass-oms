import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkSpaceCreateOrchestrator} from './workSpaceCreate.orchestrator';
import {IWorkSpaceRepository} from '@/server/tenant/domain/repositories/workSpace.repository';
import {TenantWorkspaceLimitCheckOrchestrator} from '@/server/tenant/applications/tenant-workspace-limit-check/tenantWorkspaceLimitCheck.orchestrator';
import {IMembershipRepository} from '@/server/tenant/domain/contracts/membership.repository';
import {WorkSpaceEntity} from '@/server/tenant/domain/entities/workSpace.entity';
import {
    WorkSpaceLimitExceededError,
    WorkSpaceNotFoundError,
    WorkSpacePlanExpiredError,
} from '@/server/tenant/domain/errors/workSpace.error';

const makeRepo = (): IWorkSpaceRepository => ({
    create: vi.fn(),
    findByTenantId: vi.fn(),
    findById: vi.fn(),
    findTenantIdById: vi.fn(),
    update: vi.fn(),
    listByTenantId: vi.fn(),
    countByTenantId: vi.fn(),
    findManyByIds: vi.fn(),
    softDelete: vi.fn(),
});

// limit check อยู่โดเมนเดียวกันแล้ว (phase 1) — mock orchestrator ของ tenant ตรงๆ แทน port/Public Service
const makeTenantLimitRepo = () => ({
    execute: vi.fn(),
});

const makeMembershipRepo = (): IMembershipRepository => ({
    assignOwner: vi.fn(),
    softDeleteMembershipsOfWorkspace: vi.fn(),
});

describe('WorkSpaceCreateOrchestrator', () => {
    let repo: IWorkSpaceRepository;
    let tenantLimitRepo: ReturnType<typeof makeTenantLimitRepo>;
    let membershipRepo: IMembershipRepository;
    let orchestrator: WorkSpaceCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        tenantLimitRepo = makeTenantLimitRepo();
        membershipRepo = makeMembershipRepo();
        orchestrator = new WorkSpaceCreateOrchestrator(repo, tenantLimitRepo as unknown as TenantWorkspaceLimitCheckOrchestrator, membershipRepo);
    });

    it('throws WorkSpaceNotFoundError when the actor current workspace cannot be resolved', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({name: 'Second Dorm', workSpaceId: 'ws-1', actorId: 'p1'}))
            .rejects.toBeInstanceOf(WorkSpaceNotFoundError);
        expect(tenantLimitRepo.execute).not.toHaveBeenCalled();
    });

    it('Rule A: blocks creating a workspace when the plan limit is exceeded, without creating anything', async () => {
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(current);
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(1);
        vi.mocked(tenantLimitRepo.execute).mockResolvedValueOnce({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});

        await expect(orchestrator.execute({name: 'Second Dorm', workSpaceId: 'ws-1', actorId: 'p1'}))
            .rejects.toBeInstanceOf(WorkSpaceLimitExceededError);
        expect(repo.create).not.toHaveBeenCalled();
        expect(membershipRepo.assignOwner).not.toHaveBeenCalled();
    });

    it('blocks creating a workspace when the tenant plan is expired', async () => {
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(current);
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(1);
        vi.mocked(tenantLimitRepo.execute).mockResolvedValueOnce({allowed: false, reason: 'TENANT_EXPIRED'});

        await expect(orchestrator.execute({name: 'Second Dorm', workSpaceId: 'ws-1', actorId: 'p1'}))
            .rejects.toBeInstanceOf(WorkSpacePlanExpiredError);
    });

    it('Rule E: assigns the creator as OWNER of the newly created workspace', async () => {
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(current);
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(0);
        vi.mocked(tenantLimitRepo.execute).mockResolvedValueOnce({allowed: true});
        vi.mocked(repo.create).mockResolvedValueOnce({id: 'ws-2'});

        const result = await orchestrator.execute({name: 'Second Dorm', workSpaceId: 'ws-1', actorId: 'p1'});

        expect(repo.create).toHaveBeenCalledWith({name: 'Second Dorm', description: undefined, tenantId: 'tenant-1'});
        // Rule B (phase 2) — membership ของเจ้าของมี tenantId ของ tenant ปัจจุบัน
        expect(membershipRepo.assignOwner).toHaveBeenCalledWith({profileId: 'p1', workspaceId: 'ws-2', tenantId: 'tenant-1'});
        expect(result).toEqual({id: 'ws-2'});
    });

    it('Rule E: does not call assignOwner when workspace creation fails', async () => {
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(current);
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(0);
        vi.mocked(tenantLimitRepo.execute).mockResolvedValueOnce({allowed: true});
        vi.mocked(repo.create).mockResolvedValueOnce(null);

        await expect(orchestrator.execute({name: 'Second Dorm', workSpaceId: 'ws-1', actorId: 'p1'}))
            .rejects.toThrow();
        expect(membershipRepo.assignOwner).not.toHaveBeenCalled();
    });

    it('checks the plan limit before creating the workspace', async () => {
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(current);
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(0);
        const callOrder: string[] = [];
        vi.mocked(tenantLimitRepo.execute).mockImplementationOnce(async () => {
            callOrder.push('checkCanCreateWorkspace');
            return {allowed: true};
        });
        vi.mocked(repo.create).mockImplementationOnce(async () => {
            callOrder.push('create');
            return {id: 'ws-2'};
        });

        await orchestrator.execute({name: 'Second Dorm', workSpaceId: 'ws-1', actorId: 'p1'});

        expect(callOrder).toEqual(['checkCanCreateWorkspace', 'create']);
    });
});
