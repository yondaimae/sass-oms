import {describe, it, expect, vi} from 'vitest';
import {InvoiceStaleDraftRecreateOrchestrator} from './invoiceStaleDraftRecreate.orchestrator';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';
import {InvoiceNotDraftError} from '@/server/billing/domain/errors/billing.error';

const expected = (roomId: string) => ({roomId, grandTotal: 3070, items: []});
const stale = [
    {invoiceId: 'inv-1', roomId: 'room-1', billingCycleId: 'cycle-1', expected: expected('room-1')},
    {invoiceId: 'inv-3', roomId: 'room-3', billingCycleId: 'cycle-1', expected: expected('room-3')},
];
const updated = new BillingCycleEntity({id: 'cycle-1', workSpaceId: 'ws-1', cycleMonth: 10, cycleYear: 2026} as never);

const make = (found = stale) => {
    const staleCheck = {findStale: vi.fn().mockResolvedValue(found)};
    const repo = {replaceDraftInvoices: vi.fn().mockResolvedValue(updated)};
    return {staleCheck, repo, orchestrator: new InvoiceStaleDraftRecreateOrchestrator(staleCheck, repo)};
};

const command = {workSpaceId: 'ws-1', cycleMonth: 10, cycleYear: 2026};

// Rule H — docs/fix/billing/rate-change-flow.md
describe('InvoiceStaleDraftRecreateOrchestrator', () => {
    it('Rule H: recreates only stale drafts, found again on the server, and leaves fresh drafts untouched', async () => {
        const {staleCheck, repo, orchestrator} = make();

        const result = await orchestrator.execute(command, 'owner-1');

        expect(staleCheck.findStale).toHaveBeenCalledWith('ws-1', 10, 2026);
        expect(repo.replaceDraftInvoices).toHaveBeenCalledWith('cycle-1', 'ws-1', [
            {invoiceId: 'inv-1', expected: expected('room-1')},
            {invoiceId: 'inv-3', expected: expected('room-3')},
        ], 'owner-1');
        expect(result).toEqual({recreatedCount: 2});
    });

    it('Rule H: fails without changes when a stale draft was published in between', async () => {
        const {repo, orchestrator} = make();
        repo.replaceDraftInvoices.mockResolvedValueOnce(null);

        await expect(orchestrator.execute(command, 'owner-1')).rejects.toBeInstanceOf(InvoiceNotDraftError);
    });

    it('writes nothing when no draft is stale', async () => {
        const {repo, orchestrator} = make([]);

        expect(await orchestrator.execute(command, 'owner-1')).toEqual({recreatedCount: 0});
        expect(repo.replaceDraftInvoices).not.toHaveBeenCalled();
    });
});
