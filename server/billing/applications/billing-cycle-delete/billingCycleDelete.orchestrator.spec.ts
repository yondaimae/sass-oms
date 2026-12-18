import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingCycleDeleteOrchestrator} from './billingCycleDelete.orchestrator';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';
import {
    BillingCycleHasPublishedInvoiceError,
    BillingCycleNotDraftError,
    BillingCycleNotFoundError,
} from '@/server/billing/domain/errors/billing.error';

type Status = 'DRAFT' | 'PUBLISHED' | 'PAID';

// Rule A — ลบรอบได้เฉพาะเมื่อทุกบิลยังเป็นร่าง (docs/fix/billing/draft-bill-delete-and-recreate.md)
const makeCycle = (status: Status, invoiceStatuses: Status[]) => BillingCycleEntity.create({
    id: 'cycle-1',
    workSpaceId: 'ws-1',
    startDate: new Date(2026, 9, 1),
    endDate: new Date(2026, 9, 31),
    dueDate: new Date(2026, 10, 10),
    cycleMonth: 10,
    cycleYear: 2026,
    status,
    totalAmount: 0,
    actorId: 'actor-1',
    invoices: invoiceStatuses.map((s, i) => ({id: `inv-${i}`, billingCycleId: 'cycle-1', roomId: `room-${i}`, grandTotal: 100, status: s})),
});

describe('BillingCycleDeleteOrchestrator', () => {
    let repo: { detail: ReturnType<typeof vi.fn>; softDelete: ReturnType<typeof vi.fn> };
    let orchestrator: BillingCycleDeleteOrchestrator;

    beforeEach(() => {
        repo = {detail: vi.fn(), softDelete: vi.fn()};
        orchestrator = new BillingCycleDeleteOrchestrator(repo as never);
    });

    it('refuses to delete a PUBLISHED cycle', async () => {
        repo.detail.mockResolvedValueOnce(makeCycle('PUBLISHED', ['PUBLISHED']));
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1')).rejects.toBeInstanceOf(BillingCycleNotDraftError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('refuses to delete a PAID cycle', async () => {
        repo.detail.mockResolvedValueOnce(makeCycle('PAID', ['PAID']));
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1')).rejects.toBeInstanceOf(BillingCycleNotDraftError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('refuses to delete a DRAFT cycle that contains an individually published invoice', async () => {
        repo.detail.mockResolvedValueOnce(makeCycle('DRAFT', ['DRAFT', 'PUBLISHED']));
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1')).rejects.toBeInstanceOf(BillingCycleHasPublishedInvoiceError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('deletes a DRAFT cycle whose invoices are all DRAFT', async () => {
        const cycle = makeCycle('DRAFT', ['DRAFT', 'DRAFT']);
        repo.detail.mockResolvedValueOnce(cycle);
        repo.softDelete.mockResolvedValueOnce(cycle);
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1')).resolves.toBe(cycle);
        expect(repo.softDelete).toHaveBeenCalledWith('cycle-1', 'ws-1', 'actor-1');
    });

    it('throws BillingCycleNotFoundError when the cycle does not exist in the workspace', async () => {
        repo.detail.mockResolvedValueOnce(null);
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1')).rejects.toBeInstanceOf(BillingCycleNotFoundError);
    });

    it('refuses when an invoice gets published between the check and the delete (repository guard returns null)', async () => {
        repo.detail.mockResolvedValueOnce(makeCycle('DRAFT', ['DRAFT']));
        repo.softDelete.mockResolvedValueOnce(null);
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1')).rejects.toBeInstanceOf(BillingCycleHasPublishedInvoiceError);
    });
});
