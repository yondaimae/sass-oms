import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkSpaceUpdateOrchestrator} from './workSpaceUpdate.orchestrator';
import {IWorkSpaceRepository} from '@/server/tenant/domain/repositories/workSpace.repository';
import {WorkSpaceEntity} from '@/server/tenant/domain/entities/workSpace.entity';
import {WorkSpaceNotFoundError} from '@/server/tenant/domain/errors/workSpace.error';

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

describe('WorkSpaceUpdateOrchestrator', () => {
    let repo: IWorkSpaceRepository;
    let orchestrator: WorkSpaceUpdateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new WorkSpaceUpdateOrchestrator(repo);
    });

    it('throws WorkSpaceNotFoundError when the target workspace does not exist', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({id: 'ws-2', name: 'Renamed', workSpaceId: 'ws-1'}))
            .rejects.toBeInstanceOf(WorkSpaceNotFoundError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('Rule F: rejects updating a workspace that belongs to a different tenant', async () => {
        const target = WorkSpaceEntity.create({id: 'ws-2', name: 'Second', tenantId: 'tenant-2'});
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(target).mockResolvedValueOnce(current);

        await expect(orchestrator.execute({id: 'ws-2', name: 'Renamed', workSpaceId: 'ws-1'}))
            .rejects.toBeInstanceOf(WorkSpaceNotFoundError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('Rule I: preserves logoUrl/address/mobile/phone when renaming a workspace', async () => {
        const target = WorkSpaceEntity.create({
            id: 'ws-2', name: 'Second', tenantId: 'tenant-1',
            logoUrl: 'https://logo.png', address: '123 Main St', mobile: '0891234567', phone: '021234567',
        });
        const current = WorkSpaceEntity.create({id: 'ws-1', name: 'Default', tenantId: 'tenant-1'});
        vi.mocked(repo.findById).mockResolvedValueOnce(target).mockResolvedValueOnce(current);
        vi.mocked(repo.update).mockResolvedValueOnce(target);

        await orchestrator.execute({id: 'ws-2', name: 'Renamed', description: 'New description', workSpaceId: 'ws-1'});

        const updatedEntity = vi.mocked(repo.update).mock.calls[0][0];
        expect(updatedEntity.name).toBe('Renamed');
        expect(updatedEntity.description).toBe('New description');
        expect(updatedEntity.logoUrl).toBe('https://logo.png');
        expect(updatedEntity.address).toBe('123 Main St');
        expect(updatedEntity.mobile).toBe('0891234567');
        expect(updatedEntity.phone).toBe('021234567');
    });
});
