import {describe, it, expect, vi} from 'vitest';
import {ProfileFindByIdOrchestrator} from './profileFindById.orchestrator';

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('ProfileFindByIdOrchestrator', () => {
    it('forwards the command to IProfileRepository.findById and returns its result as-is', async () => {
        const repo = {findById: vi.fn().mockResolvedValue({id: 'p1'})};
        const result = await new ProfileFindByIdOrchestrator(repo as never).execute({id: 'p1'});
        expect(repo.findById).toHaveBeenCalledWith(...['p1']);
        expect(result).toEqual({id: 'p1'});
    });
});
