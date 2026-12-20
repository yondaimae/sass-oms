import {describe, it, expect, vi} from 'vitest';
import {PresetMoveOrchestrator} from './presetMove.orchestrator';
import {PresetNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makePresetRepo, preset} from '@/server/catalog/testing/packPresetRepository.mock';

describe('PresetMoveOrchestrator', () => {
    it('เลื่อนขึ้นสลับกับสูตรข้างๆ · สูตรของร้านอื่น = ไม่พบ', async () => {
        const repo = makePresetRepo();
        vi.mocked(repo.list).mockResolvedValue([preset({id: 'ps-1', sortOrder: 0}), preset({id: 'ps-2', sortOrder: 1})]);
        const orchestrator = new PresetMoveOrchestrator(repo);
        expect(await orchestrator.execute({workSpaceId: 'ws-1', id: 'ps-2', direction: 'UP'})).toEqual({id: 'ps-2', changed: 2});
        expect(repo.reorder).toHaveBeenCalledWith('ws-1', [{id: 'ps-2', sortOrder: 0}, {id: 'ps-1', sortOrder: 1}]);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'other', direction: 'UP'})).rejects.toBeInstanceOf(PresetNotFoundError);
    });
});
