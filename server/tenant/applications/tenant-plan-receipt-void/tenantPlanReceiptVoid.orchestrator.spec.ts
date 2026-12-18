import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanReceiptVoidOrchestrator} from './tenantPlanReceiptVoid.orchestrator';
import {IPlanReceiptRepository} from '@/server/tenant/domain/repositories/planReceipt.repository';
import {makePlanReceipt} from '@/server/tenant/domain/repositories/planReceipt.fixture';
import {PlanReceiptAlreadyVoidError, PlanReceiptNotFoundError} from '@/server/tenant/domain/errors/tenant.error';

// D4 — แอดมินยกเลิกใบเสร็จ (เก็บไว้ ไม่ลบ) พร้อมเหตุผล แผนของลูกค้าไม่เปลี่ยน docs/feature/tenant/plan-purchase-receipt.md (Rule D)
describe('TenantPlanReceiptVoidOrchestrator', () => {
    let repo: IPlanReceiptRepository;
    let orchestrator: TenantPlanReceiptVoidOrchestrator;

    beforeEach(() => {
        repo = {listByPurchaseForWorkSpace: vi.fn(), listByPurchase: vi.fn(), voidReceipt: vi.fn(), reissue: vi.fn()};
        orchestrator = new TenantPlanReceiptVoidOrchestrator(repo);
    });

    it('Rule D: voids the receipt as the admin with the trimmed reason and returns it', async () => {
        const voided = makePlanReceipt({voidedAt: new Date(), voidReason: 'ชื่อหอผิด'});
        vi.mocked(repo.voidReceipt).mockResolvedValueOnce(voided);

        const result = await orchestrator.execute({receiptId: 'receipt-1', actorId: 'admin-1', reason: '  ชื่อหอผิด  '});

        expect(repo.voidReceipt).toHaveBeenCalledWith('receipt-1', 'admin-1', 'ชื่อหอผิด');
        expect(result).toBe(voided);
    });

    it('Rule D: refuses to void the same receipt twice', async () => {
        vi.mocked(repo.voidReceipt).mockResolvedValueOnce('ALREADY_VOID');
        await expect(orchestrator.execute({receiptId: 'receipt-1', actorId: 'admin-1', reason: 'ซ้ำ'}))
            .rejects.toBeInstanceOf(PlanReceiptAlreadyVoidError);
    });

    it('answers an unknown receipt as not found', async () => {
        vi.mocked(repo.voidReceipt).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({receiptId: 'nope', actorId: 'admin-1', reason: 'ไม่มี'}))
            .rejects.toBeInstanceOf(PlanReceiptNotFoundError);
    });
});
