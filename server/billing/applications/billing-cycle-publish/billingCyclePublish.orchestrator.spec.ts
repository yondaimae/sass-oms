import {describe, it, expect, vi} from 'vitest';
import {BillingCyclePublishOrchestrator} from './billingCyclePublish.orchestrator';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';
import {BillingCycleNotDraftError, InvoiceDraftStaleError} from '@/server/billing/domain/errors/billing.error';

const cycle = (status: 'DRAFT' | 'PUBLISHED') => new BillingCycleEntity({
    id: 'cycle-1', workSpaceId: 'ws-1', cycleMonth: 10, cycleYear: 2026, status, totalAmount: 0,
    startDate: new Date(2026, 8, 26), endDate: new Date(2026, 9, 25), dueDate: new Date(2026, 10, 5),
} as never);

const make = (status: 'DRAFT' | 'PUBLISHED' = 'DRAFT') => {
    const repo = {detail: vi.fn().mockResolvedValue(cycle(status)), publish: vi.fn().mockResolvedValue(cycle('PUBLISHED'))};
    const staleCheck = {assertFresh: vi.fn().mockResolvedValue(undefined)};
    return {repo, staleCheck, orchestrator: new BillingCyclePublishOrchestrator(repo as never, staleCheck)};
};

// Rule E — docs/fix/billing/rate-change-flow.md
describe('BillingCyclePublishOrchestrator', () => {
    it('Rule E: refuses to publish the cycle while any draft is stale, publishing nothing', async () => {
        const {repo, staleCheck, orchestrator} = make();
        staleCheck.assertFresh.mockRejectedValueOnce(new InvoiceDraftStaleError());

        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1')).rejects.toBeInstanceOf(InvoiceDraftStaleError);
        expect(staleCheck.assertFresh).toHaveBeenCalledWith('ws-1', 10, 2026);
        expect(repo.publish).not.toHaveBeenCalled();
    });

    it('publishes when every draft is up to date', async () => {
        const {repo, orchestrator} = make();

        await orchestrator.execute('cycle-1', 'ws-1', 'actor-1');

        expect(repo.publish).toHaveBeenCalledWith('cycle-1', 'ws-1', 'actor-1');
    });

    it('refuses a cycle that is not a draft', async () => {
        const {orchestrator} = make('PUBLISHED');

        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1')).rejects.toBeInstanceOf(BillingCycleNotDraftError);
    });
});
