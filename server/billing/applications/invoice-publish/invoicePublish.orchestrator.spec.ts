import {describe, it, expect, vi, beforeEach, Mock} from 'vitest';
import {InvoicePublishOrchestrator} from './invoicePublish.orchestrator';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {InvoiceDraftStaleError, InvoiceNotDraftError} from '@/server/billing/domain/errors/billing.error';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';

const makeInvoiceRepo = (): IInvoiceRepository => ({
    list: vi.fn(),
    markPaid: vi.fn(),
    publishSingle: vi.fn(),
    findByRoomAndCycle: vi.fn(),
    findById: vi.fn(),
    deleteDraft: vi.fn(),
    createSingle: vi.fn(),
    countNonPaid: vi.fn(),
    aggregateOverdue: vi.fn(),
    countDraft: vi.fn(),
    findPublishedRoomIds: vi.fn(),
    reviseItems: vi.fn(),
});

const makeInvoice = () =>
    InvoiceEntity.create({
        id: 'inv-1',
        billingCycleId: 'cycle-1',
        roomId: 'room-1',
        grandTotal: 5000,
        status: 'PUBLISHED',
    });

describe('InvoicePublishOrchestrator', () => {
    let invoiceRepo: IInvoiceRepository;
    let orchestrator: InvoicePublishOrchestrator;
    let cycleRepo: {findCycleInfoByInvoiceId: Mock<() => Promise<{cycleMonth: string} | null>>};
    let staleCheck: {assertFresh: Mock<() => Promise<void>>};

    beforeEach(() => {
        invoiceRepo = makeInvoiceRepo();
        cycleRepo = {findCycleInfoByInvoiceId: vi.fn().mockResolvedValue({cycleMonth: '2026-10'})};
        staleCheck = {assertFresh: vi.fn().mockResolvedValue(undefined)};
        orchestrator = new InvoicePublishOrchestrator(invoiceRepo, cycleRepo, staleCheck);
    });

    // Rule E — docs/fix/billing/rate-change-flow.md
    it('Rule E: refuses to publish a stale draft and publishes nothing', async () => {
        staleCheck.assertFresh.mockRejectedValueOnce(new InvoiceDraftStaleError());

        await expect(orchestrator.execute('inv-1', 'ws-1', 'actor-1')).rejects.toBeInstanceOf(InvoiceDraftStaleError);
        expect(staleCheck.assertFresh).toHaveBeenCalledWith('ws-1', 10, 2026, ['inv-1']);
        expect(invoiceRepo.publishSingle).not.toHaveBeenCalled();
    });

    it('throws InvoiceNotDraftError when the invoice is not in the workspace', async () => {
        cycleRepo.findCycleInfoByInvoiceId.mockResolvedValueOnce(null);

        await expect(orchestrator.execute('inv-1', 'ws-1', 'actor-1')).rejects.toBeInstanceOf(InvoiceNotDraftError);
        expect(invoiceRepo.publishSingle).not.toHaveBeenCalled();
    });

    // Rule A
    it('throws InvoiceNotDraftError when the invoice is not currently DRAFT (or not found)', async () => {
        vi.mocked(invoiceRepo.publishSingle).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('inv-1', 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(InvoiceNotDraftError);
    });

    // Rule B
    it('returns the published invoice when the invoice was DRAFT, with no cycle-level side effect', async () => {
        const published = makeInvoice();
        vi.mocked(invoiceRepo.publishSingle).mockResolvedValueOnce(published);

        const result = await orchestrator.execute('inv-1', 'ws-1', 'actor-1');

        expect(result).toBe(published);
        expect(invoiceRepo.publishSingle).toHaveBeenCalledWith('inv-1', 'ws-1', 'actor-1');
    });
});
