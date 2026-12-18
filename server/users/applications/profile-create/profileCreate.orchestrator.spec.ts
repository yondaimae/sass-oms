import {describe, it, expect, vi} from 'vitest';
import {ProfileCreateOrchestrator} from './profileCreate.orchestrator';

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('ProfileCreateOrchestrator', () => {
    it('forwards the command to IProfileRepository.create and returns its result as-is', async () => {
        const repo = {create: vi.fn().mockResolvedValue({id: 'p1', fullName: 'Somchai Jaidee'})};
        const result = await new ProfileCreateOrchestrator(repo as never).execute({id: 'p1', email: 'a@x.com', firstName: 'Somchai', lastName: 'Jaidee'});
        expect(repo.create).toHaveBeenCalledWith(...[{id: 'p1', email: 'a@x.com', firstName: 'Somchai', lastName: 'Jaidee'}]);
        expect(result).toEqual({id: 'p1', fullName: 'Somchai Jaidee'});
    });
});
