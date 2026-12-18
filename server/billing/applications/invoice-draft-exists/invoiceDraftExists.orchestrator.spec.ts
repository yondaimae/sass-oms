import {describe, it, expect, vi} from 'vitest';
import {InvoiceDraftExistsOrchestrator} from './invoiceDraftExists.orchestrator';

// Rule I — เตือนเมื่อแก้ค่าตั้งตอนมีบิลร่าง (docs/fix/billing/draft-bill-delete-and-recreate.md)
describe('InvoiceDraftExistsOrchestrator', () => {
    it('reports a draft exists when the dorm has a live DRAFT invoice', async () => {
        const repo = {countDraft: vi.fn().mockResolvedValue(2)};
        await expect(new InvoiceDraftExistsOrchestrator(repo as never).execute('ws-1')).resolves.toBe(true);
        expect(repo.countDraft).toHaveBeenCalledWith('ws-1');
    });

    it('reports no draft when every invoice is published or deleted', async () => {
        const repo = {countDraft: vi.fn().mockResolvedValue(0)};
        await expect(new InvoiceDraftExistsOrchestrator(repo as never).execute('ws-1')).resolves.toBe(false);
    });
});
