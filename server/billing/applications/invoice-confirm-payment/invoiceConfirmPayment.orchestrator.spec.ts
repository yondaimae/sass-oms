import {describe, it, expect, vi, beforeEach} from 'vitest';
import {InvoiceConfirmPaymentOrchestrator} from './invoiceConfirmPayment.orchestrator';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {ISlipRepository} from '@/server/billing/domain/repositories/slip.repository';
import {
    InvoiceNotFoundError,
    InvoiceNotPublishedError,
    PaymentAmountBelowTotalError,
    SlipPathInvalidError,
} from '@/server/billing/domain/errors/billing.error';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';
import {SlipEntity} from '@/server/billing/domain/entities/slip.entity';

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

const makeSlipRepo = (): ISlipRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findLatestByInvoiceIds: vi.fn(),
});

const invoice = (status: 'DRAFT' | 'PUBLISHED' | 'PAID', grandTotal = 5000) =>
    InvoiceEntity.create({id: 'inv-1', billingCycleId: 'cycle-1', roomId: 'room-1', grandTotal, status});

const command = {
    invoiceId: 'inv-1',
    workSpaceId: 'ws-1',
    amount: 5000,
    paymentDate: new Date('2026-12-01'),
    note: 'โอนพร้อมเพย์',
    slipPath: 'payments/ws-1/slip.jpg',
};

// docs/fix/billing/confirm-payment-full-amount.md
describe('InvoiceConfirmPaymentOrchestrator', () => {
    let invoiceRepo: IInvoiceRepository;
    let slipRepo: ISlipRepository;
    let orchestrator: InvoiceConfirmPaymentOrchestrator;

    beforeEach(() => {
        invoiceRepo = makeInvoiceRepo();
        slipRepo = makeSlipRepo();
        orchestrator = new InvoiceConfirmPaymentOrchestrator(invoiceRepo, slipRepo);
        vi.mocked(invoiceRepo.findById).mockResolvedValue(invoice('PUBLISHED'));
        vi.mocked(invoiceRepo.markPaid).mockResolvedValue(invoice('PAID'));
        vi.mocked(slipRepo.create).mockResolvedValue(SlipEntity.create({
            id: 'slip-1', invoiceId: 'inv-1', amount: 5000, paymentDate: command.paymentDate, slipUrl: command.slipPath,
        }));
    });

    describe('Rule A — a payment below the bill total cannot be confirmed', () => {
        it('Rule A: refuses a payment below the bill total and records nothing', async () => {
            await expect(orchestrator.execute({...command, amount: 3000}, 'owner-1'))
                .rejects.toBeInstanceOf(PaymentAmountBelowTotalError);
            expect(invoiceRepo.markPaid).not.toHaveBeenCalled();
            expect(slipRepo.create).not.toHaveBeenCalled();
        });

        it('Rule A: refuses one satang short', async () => {
            vi.mocked(invoiceRepo.findById).mockResolvedValue(invoice('PUBLISHED', 4523.5));
            await expect(orchestrator.execute({...command, amount: 4523.49}, 'owner-1'))
                .rejects.toBeInstanceOf(PaymentAmountBelowTotalError);
        });

        it.each([5000, 5200])('Rule A: accepts %s for a 5,000 bill (exact total or overpayment)', async (amount) => {
            await orchestrator.execute({...command, amount}, 'owner-1');
            expect(invoiceRepo.markPaid).toHaveBeenCalledWith('inv-1', 'ws-1', 'owner-1');
            expect(slipRepo.create).toHaveBeenCalledWith(expect.objectContaining({amount}));
        });

        it('Rule A: compares in satang (5000.004 counts as 5000)', async () => {
            vi.mocked(invoiceRepo.findById).mockResolvedValue(invoice('PUBLISHED', 5000.004));
            await expect(orchestrator.execute({...command, amount: 5000}, 'owner-1')).resolves.toBeDefined();
        });
    });

    describe('Rule B — slip and paid status are recorded together', () => {
        it('Rule B: marks the bill paid, then saves the slip with the entered details', async () => {
            const order: string[] = [];
            vi.mocked(invoiceRepo.markPaid).mockImplementation(async () => {
                order.push('markPaid');
                return invoice('PAID');
            });
            vi.mocked(slipRepo.create).mockImplementation(async (data) => {
                order.push('slip');
                return SlipEntity.create({id: 'slip-1', ...data});
            });

            const result = await orchestrator.execute(command, 'owner-1');

            expect(order).toEqual(['markPaid', 'slip']);
            expect(slipRepo.create).toHaveBeenCalledWith({
                invoiceId: 'inv-1',
                amount: 5000,
                paymentDate: command.paymentDate,
                note: 'โอนพร้อมเพย์',
                slipUrl: 'payments/ws-1/slip.jpg',
            });
            expect(result).toEqual({invoiceId: 'inv-1', slipId: 'slip-1', amount: 5000});
        });

        it('Rule B: saves no slip when the bill stopped being payable in the meantime', async () => {
            vi.mocked(invoiceRepo.markPaid).mockResolvedValue(null);
            await expect(orchestrator.execute(command, 'owner-1')).rejects.toBeInstanceOf(InvoiceNotPublishedError);
            expect(slipRepo.create).not.toHaveBeenCalled();
        });
    });

    describe('Rule C — only a published bill of this dorm, with a slip file of this dorm', () => {
        it('Rule C: bill not found', async () => {
            vi.mocked(invoiceRepo.findById).mockResolvedValue(null);
            await expect(orchestrator.execute(command, 'owner-1')).rejects.toBeInstanceOf(InvoiceNotFoundError);
            expect(invoiceRepo.findById).toHaveBeenCalledWith('inv-1', 'ws-1');
        });

        it.each(['DRAFT', 'PAID'] as const)('Rule C: a %s bill cannot be confirmed', async (status) => {
            vi.mocked(invoiceRepo.findById).mockResolvedValue(invoice(status));
            await expect(orchestrator.execute(command, 'owner-1')).rejects.toBeInstanceOf(InvoiceNotPublishedError);
            expect(invoiceRepo.markPaid).not.toHaveBeenCalled();
            expect(slipRepo.create).not.toHaveBeenCalled();
        });

        it('Rule C: a slip file of another dorm is refused', async () => {
            await expect(orchestrator.execute({...command, slipPath: 'payments/ws-OTHER/slip.jpg'}, 'owner-1'))
                .rejects.toBeInstanceOf(SlipPathInvalidError);
            expect(invoiceRepo.markPaid).not.toHaveBeenCalled();
            expect(slipRepo.create).not.toHaveBeenCalled();
        });
    });
});
