import {describe, it, expect, vi} from 'vitest';
import {TenantTrialEndOrchestrator} from './tenantTrialEnd.orchestrator';

// C2 — docs/feature/auth/email-confirmation-and-trial-block.md
describe('TenantTrialEndOrchestrator', () => {
    it('ends the trial of the tenant that owns the workspace, now', async () => {
        const repo = {endTrialByWorkSpaceId: vi.fn().mockResolvedValue(true)};
        const before = Date.now();
        expect(await new TenantTrialEndOrchestrator(repo).execute({workSpaceId: 'ws-1'})).toEqual({ended: true});
        const [workSpaceId, now] = repo.endTrialByWorkSpaceId.mock.calls[0];
        expect(workSpaceId).toBe('ws-1');
        expect(now.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('reports nothing changed for a tenant that is not trialing', async () => {
        const repo = {endTrialByWorkSpaceId: vi.fn().mockResolvedValue(false)};
        expect(await new TenantTrialEndOrchestrator(repo).execute({workSpaceId: 'ws-1'})).toEqual({ended: false});
    });
});
