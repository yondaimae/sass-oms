import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SlipCreateOrchestrator} from './slipCreate.orchestrator';
import {ISlipRepository} from '@/server/billing/domain/repositories/slip.repository';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {InvoiceNotFoundError, SlipInvoiceNotPayableError, SlipPathInvalidError} from '@/server/billing/domain/errors/billing.error';
import {SlipEntity} from '@/server/billing/domain/entities/slip.entity';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';

const makeSlipRepo = (): ISlipRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findLatestByInvoiceIds: vi.fn(),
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

const makeSlipEntity = () => SlipEntity.create({
    id: 'slip-1',
    invoiceId: 'inv-1',
    amount: 5000,
    paymentDate: new Date('2026-06-01'),
    slipUrl: 'payments/ws-1/file.jpg',
});

const makeInvoice = (status: 'DRAFT' | 'PUBLISHED' | 'PAID') =>
    InvoiceEntity.create({id: 'inv-1', roomId: 'room-1', grandTotal: 5000, status});

const baseCommand = {
    invoiceId: 'inv-1',
    workSpaceId: 'ws-1',
    amount: 5000,
    paymentDate: new Date('2026-06-01'),
    slipPath: 'payments/ws-1/file.jpg',
};

describe('SlipCreateOrchestrator', () => {
    let slipRepo: ISlipRepository;
    let invoiceRepo: IInvoiceRepository;
    let orchestrator: SlipCreateOrchestrator;

    beforeEach(() => {
        slipRepo = makeSlipRepo();
        invoiceRepo = makeInvoiceRepo();
        orchestrator = new SlipCreateOrchestrator(slipRepo, invoiceRepo);
    });

    it('throws InvoiceNotFoundError when invoice does not exist', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(InvoiceNotFoundError);
    });

    it('throws SlipInvoiceNotPayableError when invoice is DRAFT', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice('DRAFT'));
        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(SlipInvoiceNotPayableError);
    });

    it('creates slip when invoice is PUBLISHED', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice('PUBLISHED'));
        const slip = makeSlipEntity();
        vi.mocked(slipRepo.create).mockResolvedValueOnce(slip);
        const result = await orchestrator.execute(baseCommand);
        expect(result.id).toBe('slip-1');
        expect(slipRepo.create).toHaveBeenCalledWith(expect.objectContaining({
            invoiceId: 'inv-1',
            slipUrl: 'payments/ws-1/file.jpg',
        }));
    });

    it('creates slip when invoice is PAID', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice('PAID'));
        vi.mocked(slipRepo.create).mockResolvedValueOnce(makeSlipEntity());
        const result = await orchestrator.execute(baseCommand);
        expect(result.invoiceId).toBe('inv-1');
    });

    // Rule B — บันทึกสลิปที่เป็นไฟล์ของ workspace อื่นไม่ได้
    it('rejects a slip path from another workspace', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice('PUBLISHED'));
        await expect(orchestrator.execute({...baseCommand, slipPath: 'payments/ws-OTHER/file.jpg'}))
            .rejects.toBeInstanceOf(SlipPathInvalidError);
        expect(slipRepo.create).not.toHaveBeenCalled();
    });
    // docs/Business Rules CodeNormal Dorm (Phase 1 เปิดขาย).md — BR-64
    it('BR-64: attaching a slip, even one for the full amount, never marks the bill paid — only the owner confirms', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice('PUBLISHED'));
        vi.mocked(slipRepo.create).mockResolvedValueOnce(makeSlipEntity());

        await orchestrator.execute(baseCommand);

        expect(invoiceRepo.markPaid).not.toHaveBeenCalled();
    });
});
