import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkSpaceListOrchestrator} from './workSpaceList.orchestrator';
import {IWorkSpaceRepository} from '@/server/tenant/domain/repositories/workSpace.repository';
import {IMemberWorkspacesRepository} from '@/server/tenant/domain/contracts/memberWorkspaces.repository';
import {TenantWorkspaceLimitCheckOrchestrator} from '@/server/tenant/applications/tenant-workspace-limit-check/tenantWorkspaceLimitCheck.orchestrator';
import {WorkSpaceEntity} from '@/server/tenant/domain/entities/workSpace.entity';
import {WorkSpaceNotFoundError} from '@/server/tenant/domain/errors/workSpace.error';

const makeRepo = (): IWorkSpaceRepository => ({
    create: vi.fn(),
    findByTenantId: vi.fn(),
    findById: vi.fn(),
    findTenantIdById: vi.fn(),
    update: vi.fn(),
    listByTenantId: vi.fn(),
    countByTenantId: vi.fn().mockResolvedValue(1),
    softDelete: vi.fn(),
    findManyByIds: vi.fn(),
});

// limit check อยู่โดเมนเดียวกันแล้ว (phase 1) — mock orchestrator ของ tenant ตรงๆ แทน port/Public Service
const makeTenantLimitRepo = () => ({
    execute: vi.fn().mockResolvedValue({allowed: true}),
});

const ws = (id: string, tenantId: string, name = id, createdAt = new Date('2026-01-01')) => WorkSpaceEntity.create({id, name, tenantId, createdAt});
const COMMAND = {workSpaceId: 'ws-1', actorProfileId: 'p-1'};

// รายการ "หอพักของฉัน" ทุก tenant — docs/fix/users/add-member-from-other-tenant.md
describe('WorkSpaceListOrchestrator', () => {
    let repo: IWorkSpaceRepository;
    let tenantLimitRepo: ReturnType<typeof makeTenantLimitRepo>;
    let memberWorkspaces: IMemberWorkspacesRepository;
    let orchestrator: WorkSpaceListOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        tenantLimitRepo = makeTenantLimitRepo();
        memberWorkspaces = {listLiveWorkspaceIdsByProfile: vi.fn().mockResolvedValue(['ws-1'])};
        orchestrator = new WorkSpaceListOrchestrator(repo, tenantLimitRepo as unknown as TenantWorkspaceLimitCheckOrchestrator, memberWorkspaces);
        vi.mocked(repo.findById).mockResolvedValue(ws('ws-1', 'tenant-1', 'Default'));
    });

    it('throws WorkSpaceNotFoundError when the actor current workspace cannot be resolved', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(WorkSpaceNotFoundError);
        expect(tenantLimitRepo.execute).not.toHaveBeenCalled();
    });

    it('Rule H: lists dorms in other tenants where the person is a member, marked so they can only be switched to', async () => {
        vi.mocked(memberWorkspaces.listLiveWorkspaceIdsByProfile).mockResolvedValueOnce(['ws-9', 'ws-1', 'ws-3']);
        vi.mocked(repo.findManyByIds).mockResolvedValueOnce([
            ws('ws-9', 'tenant-2', 'Other dorm', new Date('2025-01-01')),
            ws('ws-1', 'tenant-1', 'Default', new Date('2026-01-01')),
            ws('ws-3', 'tenant-1', 'Third', new Date('2026-02-01')),
        ]);

        const result = await orchestrator.execute(COMMAND);

        expect(memberWorkspaces.listLiveWorkspaceIdsByProfile).toHaveBeenCalledWith('p-1');
        expect(result.items.map(({id, isActive, otherTenant}) => ({id, isActive, otherTenant}))).toEqual([
            {id: 'ws-1', isActive: true, otherTenant: false},
            {id: 'ws-3', isActive: false, otherTenant: false},
            {id: 'ws-9', isActive: false, otherTenant: true},
        ]);
    });

    it('Rule I: lists only dorms the person is a member of, even within the current tenant', async () => {
        vi.mocked(memberWorkspaces.listLiveWorkspaceIdsByProfile).mockResolvedValueOnce(['ws-1']);
        vi.mocked(repo.findManyByIds).mockResolvedValueOnce([ws('ws-1', 'tenant-1')]);

        const result = await orchestrator.execute(COMMAND);

        expect(repo.findManyByIds).toHaveBeenCalledWith(['ws-1']);
        expect(repo.listByTenantId).not.toHaveBeenCalled();
        expect(result.items.map((item) => item.id)).toEqual(['ws-1']);
    });

    it('Rule H: does not list a dorm in another tenant after the membership is removed or the dorm is deleted', async () => {
        // membership ที่ถูกลบไม่อยู่ใน id ที่ users คืนมา และ workspace ที่ถูกลบไม่ถูกคืนจาก findManyByIds
        vi.mocked(memberWorkspaces.listLiveWorkspaceIdsByProfile).mockResolvedValueOnce(['ws-1', 'ws-deleted']);
        vi.mocked(repo.findManyByIds).mockResolvedValueOnce([ws('ws-1', 'tenant-1')]);

        const result = await orchestrator.execute(COMMAND);

        expect(result.items.map((item) => item.id)).toEqual(['ws-1']);
    });

    it('always includes the current workspace, even if it is missing from the membership list', async () => {
        vi.mocked(memberWorkspaces.listLiveWorkspaceIdsByProfile).mockResolvedValueOnce([]);
        vi.mocked(repo.findManyByIds).mockResolvedValueOnce([ws('ws-1', 'tenant-1')]);

        await orchestrator.execute(COMMAND);

        expect(repo.findManyByIds).toHaveBeenCalledWith(['ws-1']);
    });

    it('Rule H: keeps the workspace limit counting only the current tenant', async () => {
        vi.mocked(memberWorkspaces.listLiveWorkspaceIdsByProfile).mockResolvedValueOnce(['ws-1', 'ws-9']);
        vi.mocked(repo.findManyByIds).mockResolvedValueOnce([ws('ws-1', 'tenant-1'), ws('ws-9', 'tenant-2')]);
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(3);

        await orchestrator.execute(COMMAND);

        expect(repo.countByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(tenantLimitRepo.execute).toHaveBeenCalledWith({workSpaceId: 'ws-1', currentCount: 3, requestedCount: 1});
    });

    it('reports canCreateMore: false when the tenant limit check disallows another workspace (limit reached or plan expired)', async () => {
        vi.mocked(repo.findManyByIds).mockResolvedValueOnce([ws('ws-1', 'tenant-1')]);
        vi.mocked(tenantLimitRepo.execute).mockResolvedValueOnce({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
        expect((await orchestrator.execute(COMMAND)).canCreateMore).toBe(false);
    });
});
