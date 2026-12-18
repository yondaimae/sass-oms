import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SlipUpdateOrchestrator} from './slipUpdate.orchestrator';
import {ISlipRepository} from '@/server/billing/domain/repositories/slip.repository';
import {ISlipStorageRepository} from '@/server/billing/domain/contracts/slipStorage.repository';
import {PaymentAmountBelowTotalError, SlipNotFoundError, SlipPathInvalidError} from '@/server/billing/domain/errors/billing.error';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';
import {SlipEntity} from '@/server/billing/domain/entities/slip.entity';

const makeSlipRepo = (): ISlipRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findLatestByInvoiceIds: vi.fn(),
});

const makeStorageRepo = (): ISlipStorageRepository => ({
    createSignedUrl: vi.fn(),
    createSignedUrls: vi.fn(),
    delete: vi.fn(),
});

const makeInvoiceRepo = (): IInvoiceRepository => ({
    list: vi.fn(),
    markPaid: vi.fn(),
    publishSingle: vi.fn(),
    findByRoomAndCycle: vi.fn(),
    findById: vi.fn().mockResolvedValue(InvoiceEntity.create({id: 'inv-1', roomId: 'room-1', grandTotal: 5000, status: 'PAID'})),
    deleteDraft: vi.fn(),
    createSingle: vi.fn(),
    countNonPaid: vi.fn(),
    aggregateOverdue: vi.fn(),
    countDraft: vi.fn(),
    findPublishedRoomIds: vi.fn(),
    reviseItems: vi.fn(),
});

const makeSlip = (slipUrl = 'payments/ws-1/old.jpg') => SlipEntity.create({
    id: 'slip-1',
    invoiceId: 'inv-1',
    amount: 5000,
    paymentDate: new Date('2026-06-01'),
    slipUrl,
});

const baseCommand = {
    id: 'slip-1',
    workSpaceId: 'ws-1',
};

describe('SlipUpdateOrchestrator', () => {
    let slipRepo: ISlipRepository;
    let storageRepo: ISlipStorageRepository;
    let invoiceRepo: IInvoiceRepository;
    let orchestrator: SlipUpdateOrchestrator;

    beforeEach(() => {
        slipRepo = makeSlipRepo();
        storageRepo = makeStorageRepo();
        invoiceRepo = makeInvoiceRepo();
        orchestrator = new SlipUpdateOrchestrator(slipRepo, storageRepo, invoiceRepo);
    });

    it('throws SlipNotFoundError when slip does not exist', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(SlipNotFoundError);
    });

    it('throws SlipNotFoundError when update returns null', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(makeSlip());
        vi.mocked(slipRepo.update).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(SlipNotFoundError);
    });

    it('updates slip without changing file when slipPath is not provided', async () => {
        const slip = makeSlip();
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(slip);
        vi.mocked(slipRepo.update).mockResolvedValueOnce(slip);
        await orchestrator.execute({...baseCommand, amount: 6000});
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('deletes old file from storage when slipPath changes', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(makeSlip('payments/ws-1/old.jpg'));
        vi.mocked(slipRepo.update).mockResolvedValueOnce(makeSlip('payments/ws-1/new.jpg'));
        vi.mocked(storageRepo.delete).mockResolvedValueOnce(undefined);
        await orchestrator.execute({...baseCommand, slipPath: 'payments/ws-1/new.jpg'});
        expect(storageRepo.delete).toHaveBeenCalledWith('payments/ws-1/old.jpg', 'slips');
    });

    // Rule B — เปลี่ยนสลิปเป็นไฟล์ของ workspace อื่นไม่ได้
    it('rejects replacing the slip with another workspace path', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(makeSlip());
        await expect(orchestrator.execute({...baseCommand, slipPath: 'payments/ws-OTHER/new.jpg'}))
            .rejects.toBeInstanceOf(SlipPathInvalidError);
        expect(slipRepo.update).not.toHaveBeenCalled();
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    // wiring — ลบด้วย bucket slips เสมอ ไม่ใช่ bucket จาก client
    it('deletes the old slip using the slips bucket, not a client-supplied bucket', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(makeSlip('payments/ws-1/old.jpg'));
        vi.mocked(slipRepo.update).mockResolvedValueOnce(makeSlip('payments/ws-1/new.jpg'));
        vi.mocked(storageRepo.delete).mockResolvedValueOnce(undefined);

        await orchestrator.execute({...baseCommand, slipPath: 'payments/ws-1/new.jpg', bucket: 'platFormSlip'} as never);

        expect(storageRepo.delete).toHaveBeenCalledWith('payments/ws-1/old.jpg', 'slips');
    });

    it('deleteSlip uses the slips bucket, not a client-supplied bucket', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(makeSlip('payments/ws-1/old.jpg'));
        vi.mocked(storageRepo.delete).mockResolvedValueOnce(undefined);

        await orchestrator.deleteSlip({...baseCommand, slipPath: 'payments/ws-1/new.jpg', bucket: 'platFormSlip'} as never);

        expect(storageRepo.delete).toHaveBeenCalledWith('payments/ws-1/new.jpg', 'slips');
    });

    // docs/fix/billing/confirm-payment-full-amount.md Rule H — ล้มเหลวแล้วลบเฉพาะไฟล์ที่เพิ่งอัปโหลด ไม่ลบไฟล์ของคนอื่น
    it('Rule H: cleanup never deletes a file outside this dorm\'s slip folder', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(makeSlip('payments/ws-1/old.jpg'));

        await orchestrator.deleteSlip({...baseCommand, slipPath: 'payments/ws-2/their-slip.jpg'});

        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('Rule H: cleanup never deletes the slip file the bill still uses', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(makeSlip('payments/ws-1/old.jpg'));

        await orchestrator.deleteSlip({...baseCommand, slipPath: 'payments/ws-1/old.jpg'});

        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('Rule H: a failed replacement removes the newly uploaded file', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValue(makeSlip('payments/ws-1/old.jpg'));
        vi.mocked(storageRepo.delete).mockResolvedValue(undefined);
        const command = {...baseCommand, amount: 4999.99, slipPath: 'payments/ws-1/new.jpg'};

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(PaymentAmountBelowTotalError);
        await orchestrator.deleteSlip(command);

        expect(storageRepo.delete).toHaveBeenCalledTimes(1);
        expect(storageRepo.delete).toHaveBeenCalledWith('payments/ws-1/new.jpg', 'slips');
    });

    // docs/fix/billing/confirm-payment-full-amount.md Rule E — แทนที่สลิปลดยอดต่ำกว่ายอดบิลไม่ได้ (บิลชำระแล้วต้องได้ยอดครบ)
    it('Rule E: refuses a replacement amount below the bill total and changes nothing', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(makeSlip());
        await expect(orchestrator.execute({...baseCommand, amount: 4999.99, slipPath: 'payments/ws-1/new.jpg'}))
            .rejects.toBeInstanceOf(PaymentAmountBelowTotalError);
        expect(invoiceRepo.findById).toHaveBeenCalledWith('inv-1', 'ws-1');
        expect(slipRepo.update).not.toHaveBeenCalled();
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('Rule E: accepts a replacement amount equal to or above the bill total', async () => {
        vi.mocked(slipRepo.findById).mockResolvedValueOnce(makeSlip());
        vi.mocked(slipRepo.update).mockResolvedValueOnce(makeSlip());
        await orchestrator.execute({...baseCommand, amount: 5000});
        expect(slipRepo.update).toHaveBeenCalled();
    });
});
