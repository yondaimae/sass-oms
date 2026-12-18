import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkSpaceDeleteOrchestrator} from './workSpaceDelete.orchestrator';
import {IWorkSpaceRepository} from '@/server/tenant/domain/repositories/workSpace.repository';
import {WorkSpaceEntity} from '@/server/tenant/domain/entities/workSpace.entity';
import {WorkSpaceCannotDeleteActiveError, WorkSpaceNotFoundError} from '@/server/tenant/domain/errors/workSpace.error';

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

describe('WorkSpaceDeleteOrchestrator', () => {
    let repo: IWorkSpaceRepository;
    let orchestrator: WorkSpaceDeleteOrchestrator;

    let membershipRepo: { softDeleteMembershipsOfWorkspace: ReturnType<typeof vi.fn> };
    beforeEach(() => {
        repo = makeRepo();
        membershipRepo = {softDeleteMembershipsOfWorkspace: vi.fn().mockResolvedValue(undefined)};
        orchestrator = new WorkSpaceDeleteOrchestrator(repo, membershipRepo as never);
    });

    it('throws WorkSpaceNotFoundError when the target workspace does not exist', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({id: 'ws-2', workSpaceId: 'ws-1'}))
            .rejects.toBeInstanceOf(WorkSpaceNotFoundError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('Rule F: rejects deleting a workspace that belongs to a different tenant', async () => {
        const target = WorkSpaceEntity.create({id: 'ws-2', name: 'Second', tenantId: 'tenant-2'});
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(target).mockResolvedValueOnce(current);

        await expect(orchestrator.execute({id: 'ws-2', workSpaceId: 'ws-1'}))
            .rejects.toBeInstanceOf(WorkSpaceNotFoundError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('Rule G: blocks deleting the workspace the actor is currently active in', async () => {
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(current).mockResolvedValueOnce(current);

        await expect(orchestrator.execute({id: 'ws-1', workSpaceId: 'ws-1'}))
            .rejects.toBeInstanceOf(WorkSpaceCannotDeleteActiveError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('Rule G: allows deleting a different, non-active workspace under the same tenant', async () => {
        const target = WorkSpaceEntity.create({id: 'ws-2', name: 'Second', tenantId: 'tenant-1'});
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(target).mockResolvedValueOnce(current);

        await orchestrator.execute({id: 'ws-2', workSpaceId: 'ws-1'});

        expect(repo.softDelete).toHaveBeenCalledWith('ws-2');
    });

    // phase 2 — docs/fix/architecture/phase2-tenant-context-rooms-users.md
    it('Rule C: soft-deletes the memberships of the deleted workspace right after the workspace', async () => {
        const order: string[] = [];
        const target = WorkSpaceEntity.create({id: 'ws-2', name: 'Second', tenantId: 'tenant-1'});
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(target).mockResolvedValueOnce(current);
        vi.mocked(repo.softDelete).mockImplementationOnce(async () => { order.push('workspace'); });
        membershipRepo.softDeleteMembershipsOfWorkspace.mockImplementationOnce(async () => { order.push('memberships'); });

        await orchestrator.execute({id: 'ws-2', workSpaceId: 'ws-1'});

        expect(membershipRepo.softDeleteMembershipsOfWorkspace).toHaveBeenCalledWith('ws-2');
        expect(order).toEqual(['workspace', 'memberships']);
    });

    it('Rule C: fails the whole delete when the membership cascade fails, so the transaction rolls back', async () => {
        const target = WorkSpaceEntity.create({id: 'ws-2', name: 'Second', tenantId: 'tenant-1'});
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(target).mockResolvedValueOnce(current);
        membershipRepo.softDeleteMembershipsOfWorkspace.mockRejectedValueOnce(new Error('cascade failed'));

        await expect(orchestrator.execute({id: 'ws-2', workSpaceId: 'ws-1'})).rejects.toThrow('cascade failed');
    });

    it('Rule C: does not cascade when the delete is rejected', async () => {
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(current).mockResolvedValueOnce(current);

        await expect(orchestrator.execute({id: 'ws-1', workSpaceId: 'ws-1'})).rejects.toBeInstanceOf(WorkSpaceCannotDeleteActiveError);
        expect(membershipRepo.softDeleteMembershipsOfWorkspace).not.toHaveBeenCalled();
    });
});
