import {describe, it, expect, vi} from 'vitest';
import {MembershipFindByProfileAndWorkspaceOrchestrator} from './membershipFindByProfileAndWorkspace.orchestrator';

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('MembershipFindByProfileAndWorkspaceOrchestrator', () => {
    it('forwards the command to IMemberShipRepository.findByProfileAndWorkspace and returns its result as-is', async () => {
        const repo = {findByProfileAndWorkspace: vi.fn().mockResolvedValue({workspaceId: 'ws-1', roleId: 'OWNER'})};
        const result = await new MembershipFindByProfileAndWorkspaceOrchestrator(repo as never).execute({profileId: 'p1', workspaceId: 'ws-1'});
        expect(repo.findByProfileAndWorkspace).toHaveBeenCalledWith(...['p1', 'ws-1']);
        expect(result).toEqual({workspaceId: 'ws-1', roleId: 'OWNER'});
    });
});
