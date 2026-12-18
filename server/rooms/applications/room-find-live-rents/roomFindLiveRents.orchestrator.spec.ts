import {describe, it, expect, vi} from 'vitest';
import {RoomFindLiveRentsOrchestrator} from './roomFindLiveRents.orchestrator';

describe('RoomFindLiveRentsOrchestrator', () => {
    it('forwards the command to IRoomRepository.findLiveRents and returns its result as-is', async () => {
        const repo = {findLiveRents: vi.fn().mockResolvedValue({ok: true})};
        const result = await new RoomFindLiveRentsOrchestrator(repo as never).execute({} as never);
        expect(repo.findLiveRents).toHaveBeenCalledWith({});
        expect(result).toEqual({ok: true});
    });
});
