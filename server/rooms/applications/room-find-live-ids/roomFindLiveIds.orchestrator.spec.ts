import {describe, it, expect, vi} from 'vitest';
import {RoomFindLiveIdsOrchestrator} from './roomFindLiveIds.orchestrator';

describe('RoomFindLiveIdsOrchestrator', () => {
    it('forwards the command to IRoomRepository.findLiveIdsByWorkSpaceId and returns its result as-is', async () => {
        const repo = {findLiveIdsByWorkSpaceId: vi.fn().mockResolvedValue({ok: true})};
        const result = await new RoomFindLiveIdsOrchestrator(repo as never).execute({} as never);
        expect(repo.findLiveIdsByWorkSpaceId).toHaveBeenCalledWith({});
        expect(result).toEqual({ok: true});
    });
});
