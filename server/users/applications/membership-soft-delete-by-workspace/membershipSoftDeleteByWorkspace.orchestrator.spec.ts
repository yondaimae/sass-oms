import {describe, it, expect, vi} from 'vitest';
import {MembershipSoftDeleteByWorkspaceOrchestrator} from './membershipSoftDeleteByWorkspace.orchestrator';

describe('MembershipSoftDeleteByWorkspaceOrchestrator', () => {
    it('forwards the command to IMemberShipRepository.softDeleteByWorkspaceId and returns its result as-is', async () => {
        const repo = {softDeleteByWorkspaceId: vi.fn().mockResolvedValue({ok: true})};
        const result = await new MembershipSoftDeleteByWorkspaceOrchestrator(repo as never).execute({} as never);
        expect(repo.softDeleteByWorkspaceId).toHaveBeenCalledWith({});
        expect(result).toEqual({ok: true});
    });
});
