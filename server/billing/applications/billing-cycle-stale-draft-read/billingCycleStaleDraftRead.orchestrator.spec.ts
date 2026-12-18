import {describe, it, expect, vi} from 'vitest';
import {BillingCycleStaleDraftReadOrchestrator} from './billingCycleStaleDraftRead.orchestrator';

// หน้า billing: บิลไหนเก่า (แถบ "บิลร่างนี้ใช้ข้อมูลเก่า" + ปิดปุ่มเผยแพร่) — docs/fix/billing/rate-change-flow.md Rule E
describe('BillingCycleStaleDraftReadOrchestrator', () => {
    it('Rule E: returns the ids of the stale drafts of the month', async () => {
        const staleCheck = {findStale: vi.fn().mockResolvedValue([{invoiceId: 'inv-1', roomId: 'room-1', billingCycleId: 'c', expected: {}}])};

        const result = await new BillingCycleStaleDraftReadOrchestrator(staleCheck).execute({workSpaceId: 'ws-1', cycleMonth: 10, cycleYear: 2026});

        expect(result).toEqual({staleInvoiceIds: ['inv-1']});
        expect(staleCheck.findStale).toHaveBeenCalledWith('ws-1', 10, 2026);
    });
});
