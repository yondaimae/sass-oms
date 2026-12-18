import {describe, it, expect, vi} from 'vitest';
import {ProfileFindByEmailOrchestrator} from './profileFindByEmail.orchestrator';

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('ProfileFindByEmailOrchestrator', () => {
    it('forwards the command to IProfileRepository.findByEmail and returns its result as-is', async () => {
        const repo = {findByEmail: vi.fn().mockResolvedValue({id: 'p1'})};
        const result = await new ProfileFindByEmailOrchestrator(repo as never).execute({email: 'a@x.com'});
        expect(repo.findByEmail).toHaveBeenCalledWith(...['a@x.com']);
        expect(result).toEqual({id: 'p1'});
    });
});
