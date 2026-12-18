import {describe, it, expect, vi} from 'vitest';
import {MembershipCountSeatsOrchestrator} from './membershipCountSeats.orchestrator';

describe('MembershipCountSeatsOrchestrator', () => {
    it('forwards the command to IMemberShipRepository.countDistinctProfilesByTenantId and returns its result as-is', async () => {
        const repo = {countDistinctProfilesByTenantId: vi.fn().mockResolvedValue({ok: true})};
        const result = await new MembershipCountSeatsOrchestrator(repo as never).execute({} as never);
        expect(repo.countDistinctProfilesByTenantId).toHaveBeenCalledWith({});
        expect(result).toEqual({ok: true});
    });
});
