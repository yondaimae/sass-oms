import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkSpaceProfileCompleteCheckOrchestrator} from './workSpaceProfileCompleteCheck.orchestrator';
import {IWorkSpaceRepository} from '@/server/tenant/domain/repositories/workSpace.repository';
import {WorkSpaceEntity} from '@/server/tenant/domain/entities/workSpace.entity';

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

describe('WorkSpaceProfileCompleteCheckOrchestrator', () => {
    let repo: IWorkSpaceRepository;
    let orchestrator: WorkSpaceProfileCompleteCheckOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new WorkSpaceProfileCompleteCheckOrchestrator(repo);
    });

    it('returns false when the workspace still has the "Default" placeholder name from signup', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({name: 'Default', tenantId: 'tenant-1'}),
        );
        const result = await orchestrator.execute('ws-1');
        expect(result).toBe(false);
    });

    it('returns true when the workspace name has been changed from the placeholder', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({name: 'บ้านสุขใจ', tenantId: 'tenant-1'}),
        );
        const result = await orchestrator.execute('ws-1');
        expect(result).toBe(true);
    });

    it('returns false when the workspace cannot be found', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        const result = await orchestrator.execute('ws-1');
        expect(result).toBe(false);
    });
});
