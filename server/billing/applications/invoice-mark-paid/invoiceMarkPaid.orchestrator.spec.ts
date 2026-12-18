import {describe, it, expect, vi, beforeEach} from 'vitest';
import {InvoiceMarkPaidOrchestrator} from './invoiceMarkPaid.orchestrator';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {InvoiceNotPublishedError} from '@/server/billing/domain/errors/billing.error';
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

// ชำระรายห้องแบบไม่มีสลิป (เงินสด/ผ่อนชำระที่ได้รับครบแล้ว) — docs/fix/billing/confirm-payment-full-amount.md Rule F
// การปิดรอบเมื่อห้องสุดท้ายชำระอยู่ใน markPaid (ทรานแซกชันเดียวกัน) — ทดสอบกับ DB ใน invoiceConfirmPayment.int-spec.ts Rule D
describe('InvoiceMarkPaidOrchestrator', () => {
    let invoiceRepo: IInvoiceRepository;
    let orchestrator: InvoiceMarkPaidOrchestrator;

    beforeEach(() => {
        invoiceRepo = makeInvoiceRepo();
        orchestrator = new InvoiceMarkPaidOrchestrator(invoiceRepo);
    });

    it('throws InvoiceNotPublishedError when invoice is not found or not PUBLISHED', async () => {
        vi.mocked(invoiceRepo.markPaid).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('inv-1', 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(InvoiceNotPublishedError);
    });

    it('Rule F: marks one bill paid without a slip, with the session workspace and actor', async () => {
        const paid = InvoiceEntity.create({id: 'inv-1', billingCycleId: 'cycle-1', roomId: 'room-1', grandTotal: 5000, status: 'PAID'});
        vi.mocked(invoiceRepo.markPaid).mockResolvedValueOnce(paid);

        await expect(orchestrator.execute('inv-1', 'ws-1', 'actor-1')).resolves.toBe(paid);
        expect(invoiceRepo.markPaid).toHaveBeenCalledWith('inv-1', 'ws-1', 'actor-1');
    });
});
