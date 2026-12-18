import {describe, it, expect, vi} from 'vitest';
import {RoomFindNamesOrchestrator} from './roomFindNames.orchestrator';

describe('RoomFindNamesOrchestrator', () => {
    it('forwards the command to IRoomRepository.findNamesByIds and returns its result as-is', async () => {
        const repo = {findNamesByIds: vi.fn().mockResolvedValue({ok: true})};
        const result = await new RoomFindNamesOrchestrator(repo as never).execute({} as never);
        expect(repo.findNamesByIds).toHaveBeenCalledWith({});
        expect(result).toEqual({ok: true});
    });
});
