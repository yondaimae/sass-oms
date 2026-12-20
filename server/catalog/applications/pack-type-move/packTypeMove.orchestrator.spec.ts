import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PackTypeMoveOrchestrator} from './packTypeMove.orchestrator';
import {IPackTypeRepository} from '@/server/catalog/domain/repositories/packType.repository';
import {PackTypeNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makePackTypeRepo, packType} from '@/server/catalog/testing/packPresetRepository.mock';

describe('PackTypeMoveOrchestrator', () => {
    let repo: IPackTypeRepository;

    beforeEach(() => {
        repo = makePackTypeRepo();
        vi.mocked(repo.list).mockResolvedValue([packType({id: 'pk-1', sortOrder: 0}), packType({id: 'pk-2', name: 'กล่อง', sortOrder: 1})]);
    });

    it('เลื่อนลงสลับกับแพ็กข้างๆ ในร้านเดียวกัน', async () => {
        const result = await new PackTypeMoveOrchestrator(repo).execute({workSpaceId: 'ws-1', id: 'pk-1', direction: 'DOWN'});
        expect(repo.list).toHaveBeenCalledWith('ws-1');
        expect(repo.reorder).toHaveBeenCalledWith('ws-1', [{id: 'pk-2', sortOrder: 0}, {id: 'pk-1', sortOrder: 1}]);
        expect(result).toEqual({id: 'pk-1', changed: 2});
    });

    it('Rule E: เลื่อนแพ็กของร้านอื่นไม่ได้ (ไม่อยู่ในรายการของร้านนี้)', async () => {
        await expect(new PackTypeMoveOrchestrator(repo).execute({workSpaceId: 'ws-1', id: 'other', direction: 'UP'}))
            .rejects.toBeInstanceOf(PackTypeNotFoundError);
        expect(repo.reorder).not.toHaveBeenCalled();
    });
});
