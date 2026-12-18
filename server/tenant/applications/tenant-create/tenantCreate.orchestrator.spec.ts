import {describe, it, expect, vi} from 'vitest';
import {TenantCreateOrchestrator} from './tenantCreate.orchestrator';

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('TenantCreateOrchestrator', () => {
    it('forwards the command to ITenantRepository.create and returns its result as-is', async () => {
        const repo = {create: vi.fn().mockResolvedValue({id: 't1'})};
        const result = await new TenantCreateOrchestrator(repo as never).execute({name: 'Default', planId: 'FreeTrial', status: 'TRIALING' as const, trialEndsAt: null});
        expect(repo.create).toHaveBeenCalledWith(...[{name: 'Default', planId: 'FreeTrial', status: 'TRIALING', trialEndsAt: null}]);
        expect(result).toEqual({id: 't1'});
    });
});
