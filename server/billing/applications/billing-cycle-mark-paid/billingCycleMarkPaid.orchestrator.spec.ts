import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingCycleMarkPaidOrchestrator} from './billingCycleMarkPaid.orchestrator';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {
    BillingCycleCannotUpdateStatusError,
    BillingCycleHasDraftError,
    BillingCycleNotFoundError,
    BillingCycleNotPublishedError,
} from '@/server/billing/domain/errors/billing.error';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';

const makeRepo = (): IBillingCycleRepository => ({
    findPreviousCycle: vi.fn(),
    findByMonth: vi.fn(),
    fetchGenerationData: vi.fn(),
    persistGeneration: vi.fn(),
    findOrCreateForMonth: vi.fn(),
    appendInvoicesToCycle: vi.fn(),
    replaceDraftInvoices: vi.fn(),
    list: vi.fn(),
    detail: vi.fn(),
    softDelete: vi.fn(),
    publish: vi.fn(),
    markAllWithStatus: vi.fn(),
    updateBillingCycle: vi.fn(),
    existsPaidCycle: vi.fn(),
    findLatestCycleMonthInPeriod: vi.fn(),
    isMonthLocked: vi.fn(),
    existsAnyBillingCycle: vi.fn(),
    findCycleStatus: vi.fn(),
    findCycleInfoByInvoiceId: vi.fn(),
});

const makeCycle = (status: 'DRAFT' | 'PUBLISHED' | 'PAID') =>
    BillingCycleEntity.create({
        id: 'cycle-1',
        workSpaceId: 'ws-1',
        startDate: new Date('2026-05-26'),
        endDate: new Date('2026-06-25'),
        dueDate: new Date('2026-07-03'),
        cycleMonth: 6,
        cycleYear: 2026,
        status,
        totalAmount: 10000,
    });

describe('BillingCycleMarkPaidOrchestrator', () => {
    let repo: IBillingCycleRepository;
    let orchestrator: BillingCycleMarkPaidOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new BillingCycleMarkPaidOrchestrator(repo);
    });

    it('throws BillingCycleNotFoundError when billing cycle not found', async () => {
        vi.mocked(repo.detail).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(BillingCycleNotFoundError);
    });

    it('throws BillingCycleNotPublishedError when cycle is DRAFT', async () => {
        vi.mocked(repo.detail).mockResolvedValueOnce(makeCycle('DRAFT'));
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(BillingCycleNotPublishedError);
    });

    it('throws BillingCycleNotPublishedError when cycle is already PAID', async () => {
        vi.mocked(repo.detail).mockResolvedValueOnce(makeCycle('PAID'));
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(BillingCycleNotPublishedError);
    });

    it('throws BillingCycleCannotUpdateStatusError when markAllWithStatus returns null', async () => {
        vi.mocked(repo.detail).mockResolvedValueOnce(makeCycle('PUBLISHED'));
        vi.mocked(repo.markAllWithStatus).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(BillingCycleCannotUpdateStatusError);
    });

    it('returns updated cycle entity on success', async () => {
        const paidCycle = makeCycle('PAID');
        vi.mocked(repo.detail).mockResolvedValueOnce(makeCycle('PUBLISHED'));
        vi.mocked(repo.markAllWithStatus).mockResolvedValueOnce(paidCycle);

        const result = await orchestrator.execute('cycle-1', 'ws-1', 'actor-1');

        expect(repo.markAllWithStatus).toHaveBeenCalledWith('cycle-1', 'PAID', 'ws-1', 'actor-1');
        expect(result.status).toBe('PAID');
    });

    // Rule F — บิลร่างต้องผ่านการเผยแพร่ (และ guard บิลเก่า) ก่อนเสมอ ไม่ข้ามไปเป็น "ชำระแล้ว" (docs/fix/billing/rate-change-flow.md)
    it('Rule F: refuses to mark a cycle paid while it still has a draft bill', async () => {
        const cycle = BillingCycleEntity.create({
            ...makeCycle('PUBLISHED').toJSON(),
            invoices: [{id: 'inv-1', status: 'PUBLISHED'}, {id: 'inv-2', status: 'DRAFT'}] as never,
        });
        vi.mocked(repo.detail).mockResolvedValueOnce(cycle);

        await expect(orchestrator.execute('cycle-1', 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(BillingCycleHasDraftError);
        expect(repo.markAllWithStatus).not.toHaveBeenCalled();
    });
});
