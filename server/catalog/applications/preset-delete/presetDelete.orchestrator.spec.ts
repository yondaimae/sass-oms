import {describe, it, expect, vi} from 'vitest';
import {PresetDeleteOrchestrator} from './presetDelete.orchestrator';
import {PresetNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makePresetRepo} from '@/server/catalog/testing/packPresetRepository.mock';

describe('PresetDeleteOrchestrator', () => {
    it('ลบสูตร = soft delete', async () => {
        const repo = makePresetRepo();
        vi.mocked(repo.softDelete).mockResolvedValueOnce(true);
        expect(await new PresetDeleteOrchestrator(repo).execute({workSpaceId: 'ws-1', id: 'ps-1'})).toEqual({id: 'ps-1'});
        expect(repo.softDelete).toHaveBeenCalledWith('ps-1', 'ws-1');
    });

    it('Rule E: ลบสูตรของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        await expect(new PresetDeleteOrchestrator(makePresetRepo()).execute({workSpaceId: 'ws-1', id: 'other'}))
            .rejects.toBeInstanceOf(PresetNotFoundError);
    });
});
