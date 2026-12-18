import {describe, it, expect, vi} from 'vitest';
import {RoomCountByTenantOrchestrator} from './roomCountByTenant.orchestrator';

describe('RoomCountByTenantOrchestrator', () => {
    it('forwards the command to IRoomRepository.countByTenantId and returns its result as-is', async () => {
        const repo = {countByTenantId: vi.fn().mockResolvedValue({ok: true})};
        const result = await new RoomCountByTenantOrchestrator(repo as never).execute({} as never);
        expect(repo.countByTenantId).toHaveBeenCalledWith({});
        expect(result).toEqual({ok: true});
    });
});
