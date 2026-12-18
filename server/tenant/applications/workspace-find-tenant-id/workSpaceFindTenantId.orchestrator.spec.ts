import {describe, it, expect, vi} from 'vitest';
import {WorkSpaceFindTenantIdOrchestrator} from './workSpaceFindTenantId.orchestrator';

describe('WorkSpaceFindTenantIdOrchestrator', () => {
    it('forwards the command to IWorkSpaceRepository.findTenantIdById and returns its result as-is', async () => {
        const repo = {findTenantIdById: vi.fn().mockResolvedValue({ok: true})};
        const result = await new WorkSpaceFindTenantIdOrchestrator(repo as never).execute({} as never);
        expect(repo.findTenantIdById).toHaveBeenCalledWith({});
        expect(result).toEqual({ok: true});
    });
});
