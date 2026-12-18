import {describe, it, expect, vi} from 'vitest';
import {MembershipListWorkspaceIdsOrchestrator} from './membershipListWorkspaceIds.orchestrator';

describe('MembershipListWorkspaceIdsOrchestrator', () => {
    it('forwards the command to IMemberShipRepository.listLiveWorkspaceIdsByProfile and returns its result as-is', async () => {
        const repo = {listLiveWorkspaceIdsByProfile: vi.fn().mockResolvedValue({ok: true})};
        const result = await new MembershipListWorkspaceIdsOrchestrator(repo as never).execute({} as never);
        expect(repo.listLiveWorkspaceIdsByProfile).toHaveBeenCalledWith({});
        expect(result).toEqual({ok: true});
    });
});
