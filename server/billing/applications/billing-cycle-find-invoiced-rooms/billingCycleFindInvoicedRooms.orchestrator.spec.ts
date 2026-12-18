import {describe, it, expect, vi} from 'vitest';
import {BillingCycleFindInvoicedRoomsOrchestrator} from './billingCycleFindInvoicedRooms.orchestrator';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';

// Rule G — meter ล็อกต่อห้องตามบิลที่ยังอยู่ (docs/fix/billing/draft-bill-delete-and-recreate.md)
const makeCycle = (roomIds: string[]) => BillingCycleEntity.create({
    id: 'cycle-1',
    workSpaceId: 'ws-1',
    startDate: new Date(2026, 9, 1),
    endDate: new Date(2026, 9, 31),
    dueDate: new Date(2026, 10, 10),
    cycleMonth: 10,
    cycleYear: 2026,
    status: 'DRAFT',
    totalAmount: 0,
    actorId: 'actor-1',
    invoices: roomIds.map((roomId, i) => ({id: `inv-${i}`, billingCycleId: 'cycle-1', roomId, grandTotal: 100, status: 'DRAFT'})),
});

describe('BillingCycleFindInvoicedRoomsOrchestrator', () => {
    it('returns no rooms when the month has no cycle', async () => {
        const repo = {findByMonth: vi.fn().mockResolvedValue(null)};
        const result = await new BillingCycleFindInvoicedRoomsOrchestrator(repo as never)
            .execute({workSpaceId: 'ws-1', cycleMonth: 10, cycleYear: 2026});
        expect(result).toEqual([]);
    });

    it('returns the rooms that still have a live invoice in the month cycle', async () => {
        const repo = {findByMonth: vi.fn().mockResolvedValue(makeCycle(['room-101', 'room-102']))};
        const result = await new BillingCycleFindInvoicedRoomsOrchestrator(repo as never)
            .execute({workSpaceId: 'ws-1', cycleMonth: 10, cycleYear: 2026});
        expect(repo.findByMonth).toHaveBeenCalledWith('ws-1', 10, 2026);
        expect(result).toEqual(['room-101', 'room-102']);
    });
});
