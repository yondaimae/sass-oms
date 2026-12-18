import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanReceiptVoidUseCase} from './tenantPlanReceiptVoid.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';
import {makePlanReceipt} from '@/server/tenant/domain/repositories/planReceipt.fixture';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const mockLogger = {info, error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

// Rule D — void ต้องมี audit ว่าใคร เมื่อไร ใบไหน (ไม่มีชื่อ/ที่อยู่ของผู้ขายหรือผู้ซื้อใน log)
describe('TenantPlanReceiptVoidUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule D: writes an AuditLog entry for the void with ids only, no names or address', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(makePlanReceipt({voidedAt: new Date(), voidReason: 'ชื่อหอผิด'}));
        const useCase = new TenantPlanReceiptVoidUseCase(mockOrchestrator as never, mockLogger);

        await useCase.handle({receiptId: 'receipt-1', actorId: 'admin-1', reason: 'ชื่อหอผิด'}, 'trace-1', {actorId: 'admin-1', ip: '1.1.1.1', userAgent: 'ua'});

        const entry = info.mock.calls[0][1];
        expect(entry).toMatchObject({
            action: 'TenantPlanReceiptVoid', entityType: 'PlanPurchaseReceipt', entityId: 'receipt-1', actorId: 'admin-1',
            before: {voided: false}, after: {voided: true},
            metadata: {receiptNo: 'RC000001', purchaseId: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000012'},
        });
        const logged = JSON.stringify(entry);
        for (const secret of ['นายทดสอบ', 'สุขุมวิท', 'สมชาย', 'หอพักสุขใจ', 'hello@example.com']) {
            expect(logged).not.toContain(secret);
        }
    });

    it('re-throws and audits a failed void', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('already void'));
        const useCase = new TenantPlanReceiptVoidUseCase(mockOrchestrator as never, mockLogger);
        await expect(useCase.handle({receiptId: 'receipt-1', actorId: 'admin-1', reason: 'x'})).rejects.toThrow('already void');
        expect(info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
            action: 'TenantPlanReceiptVoid', metadata: expect.objectContaining({status: 'FAIL'}),
        }));
    });
});
