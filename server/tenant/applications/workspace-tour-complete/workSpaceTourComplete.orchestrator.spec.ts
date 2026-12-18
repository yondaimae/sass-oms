import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkSpaceTourCompleteOrchestrator} from './workSpaceTourComplete.orchestrator';
import {IWorkSpaceRepository} from '@/server/tenant/domain/repositories/workSpace.repository';
import {WorkSpaceEntity} from '@/server/tenant/domain/entities/workSpace.entity';
import {WorkSpaceNotFoundError, WorkSpaceTourCompleteError} from '@/server/tenant/domain/errors/workSpace.error';

const makeWorkSpaceRepo = (): IWorkSpaceRepository => ({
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

describe('WorkSpaceTourCompleteOrchestrator', () => {
    let workSpaceRepo: IWorkSpaceRepository;
    let orchestrator: WorkSpaceTourCompleteOrchestrator;

    beforeEach(() => {
        workSpaceRepo = makeWorkSpaceRepo();
        orchestrator = new WorkSpaceTourCompleteOrchestrator(workSpaceRepo);
    });

    it('throws WorkSpaceNotFoundError when the workspace does not exist', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('ws-1')).rejects.toBeInstanceOf(WorkSpaceNotFoundError);
        expect(workSpaceRepo.update).not.toHaveBeenCalled();
    });

    it('throws WorkSpaceTourCompleteError when repository.update returns null', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1'}),
        );
        vi.mocked(workSpaceRepo.update).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('ws-1')).rejects.toBeInstanceOf(WorkSpaceTourCompleteError);
    });

    it('marks tourCompletedAt and persists it on success', async () => {
        const workSpace = WorkSpaceEntity.create({id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1'});
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(workSpace);
        const updated = WorkSpaceEntity.create({
            id: 'ws-1',
            name: 'My Dorm',
            tenantId: 'tenant-1',
            tourCompletedAt: new Date('2026-01-01'),
        });
        vi.mocked(workSpaceRepo.update).mockResolvedValueOnce(updated);

        const result = await orchestrator.execute('ws-1');

        expect(workSpaceRepo.update).toHaveBeenCalledWith(workSpace);
        expect(workSpace.tourCompletedAt).toBeInstanceOf(Date);
        expect(result).toBe(updated);
    });
});
