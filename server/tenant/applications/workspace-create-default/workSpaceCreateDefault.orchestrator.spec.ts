import {describe, it, expect, vi} from 'vitest';
import {WorkSpaceCreateDefaultOrchestrator} from './workSpaceCreateDefault.orchestrator';

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('WorkSpaceCreateDefaultOrchestrator', () => {
    it('forwards the command to IWorkSpaceRepository.create and returns its result as-is', async () => {
        const repo = {create: vi.fn().mockResolvedValue({id: 'ws-1'})};
        const result = await new WorkSpaceCreateDefaultOrchestrator(repo as never).execute({name: 'Default', description: 'Default', tenantId: 't1'});
        expect(repo.create).toHaveBeenCalledWith(...[{name: 'Default', description: 'Default', tenantId: 't1'}]);
        expect(result).toEqual({id: 'ws-1'});
    });
});
