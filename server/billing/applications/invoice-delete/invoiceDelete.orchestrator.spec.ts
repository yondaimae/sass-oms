import {describe, it, expect, vi, beforeEach} from 'vitest';
import {InvoiceDeleteOrchestrator} from './invoiceDelete.orchestrator';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';
import {InvoiceNotDraftError, InvoiceNotFoundError} from '@/server/billing/domain/errors/billing.error';

type Status = 'DRAFT' | 'PUBLISHED' | 'PAID';

// Rule B — ลบบิลรายห้องได้เฉพาะบิลร่าง (docs/fix/billing/draft-bill-delete-and-recreate.md)
const makeInvoice = (status: Status) => InvoiceEntity.create({
    id: 'inv-1',
    billingCycleId: 'cycle-1',
    roomId: 'room-101',
    grandTotal: 5000,
    status,
});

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

const COMMAND = {workSpaceId: 'ws-1', id: 'inv-1'};

describe('InvoiceDeleteOrchestrator', () => {
    let repo: IInvoiceRepository;
    let orchestrator: InvoiceDeleteOrchestrator;

    beforeEach(() => {
        repo = makeInvoiceRepo();
        orchestrator = new InvoiceDeleteOrchestrator(repo);
    });

    it('refuses to delete a PUBLISHED invoice', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeInvoice('PUBLISHED'));
        await expect(orchestrator.execute(COMMAND, 'actor-1')).rejects.toBeInstanceOf(InvoiceNotDraftError);
        expect(repo.deleteDraft).not.toHaveBeenCalled();
    });

    it('refuses to delete a PAID invoice', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeInvoice('PAID'));
        await expect(orchestrator.execute(COMMAND, 'actor-1')).rejects.toBeInstanceOf(InvoiceNotDraftError);
        expect(repo.deleteDraft).not.toHaveBeenCalled();
    });

    it('deletes a DRAFT invoice even when its cycle is already PUBLISHED', async () => {
        // บิลห้องตกหล่นที่เพิ่มเข้ารอบที่เผยแพร่แล้ว — กติกาดูสถานะของบิล ไม่ใช่ของรอบ
        const invoice = makeInvoice('DRAFT');
        vi.mocked(repo.findById).mockResolvedValueOnce(invoice);
        vi.mocked(repo.deleteDraft).mockResolvedValueOnce({invoice, cycleDeleted: false});

        const result = await orchestrator.execute(COMMAND, 'actor-1');

        expect(repo.deleteDraft).toHaveBeenCalledWith('inv-1', 'ws-1', 'actor-1');
        expect(result).toEqual({invoice, cycleDeleted: false});
    });

    it('reports when the cycle was removed together with its last invoice', async () => {
        const invoice = makeInvoice('DRAFT');
        vi.mocked(repo.findById).mockResolvedValueOnce(invoice);
        vi.mocked(repo.deleteDraft).mockResolvedValueOnce({invoice, cycleDeleted: true});

        await expect(orchestrator.execute(COMMAND, 'actor-1')).resolves.toMatchObject({cycleDeleted: true});
    });

    it('throws InvoiceNotFoundError when the invoice does not exist in the workspace', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(COMMAND, 'actor-1')).rejects.toBeInstanceOf(InvoiceNotFoundError);
    });

    it('refuses when the invoice gets published between the check and the delete (repository guard returns null)', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeInvoice('DRAFT'));
        vi.mocked(repo.deleteDraft).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(COMMAND, 'actor-1')).rejects.toBeInstanceOf(InvoiceNotDraftError);
    });
});
