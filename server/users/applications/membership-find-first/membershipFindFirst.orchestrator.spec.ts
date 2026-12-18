import {describe, it, expect, vi} from 'vitest';
import {MembershipFindFirstOrchestrator} from './membershipFindFirst.orchestrator';

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('MembershipFindFirstOrchestrator', () => {
    it('forwards the command to IMemberShipRepository.findFirst and returns its result as-is', async () => {
        const repo = {findFirst: vi.fn().mockResolvedValue({workspaceId: 'ws-1', roleId: 'OWNER'})};
        const result = await new MembershipFindFirstOrchestrator(repo as never).execute({profileId: 'p1'});
        expect(repo.findFirst).toHaveBeenCalledWith(...['p1']);
        expect(result).toEqual({workspaceId: 'ws-1', roleId: 'OWNER'});
    });
});
