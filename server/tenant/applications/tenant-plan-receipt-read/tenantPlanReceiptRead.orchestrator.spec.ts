import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanReceiptReadOrchestrator} from './tenantPlanReceiptRead.orchestrator';
import {IPlanReceiptRepository} from '@/server/tenant/domain/repositories/planReceipt.repository';
import {makePlanReceipt} from '@/server/tenant/domain/repositories/planReceipt.fixture';
import {PlanReceiptNotFoundError} from '@/server/tenant/domain/errors/tenant.error';

// owner เปิดใบเสร็จของใบสั่งซื้อ — docs/feature/tenant/plan-purchase-receipt.md (Rule D, G)
describe('TenantPlanReceiptReadOrchestrator', () => {
    let repo: IPlanReceiptRepository;
    let orchestrator: TenantPlanReceiptReadOrchestrator;

    beforeEach(() => {
        repo = {listByPurchaseForWorkSpace: vi.fn(), listByPurchase: vi.fn(), voidReceipt: vi.fn(), reissue: vi.fn()};
        orchestrator = new TenantPlanReceiptReadOrchestrator(repo);
    });

    it('Rule G: reads receipts scoped to the workspace of the session', async () => {
        vi.mocked(repo.listByPurchaseForWorkSpace).mockResolvedValueOnce([makePlanReceipt()]);
        await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});
        expect(repo.listByPurchaseForWorkSpace).toHaveBeenCalledWith('ws-1', 'purchase-1');
    });

    it('Rule D: shows the active receipt when one was reissued after a void', async () => {
        const voided = makePlanReceipt({id: 'r-1', receiptNo: 'RC000001', voidedAt: new Date(), voidReason: 'ชื่อหอผิด'});
        const active = makePlanReceipt({id: 'r-2', receiptNo: 'RC000002', replacesReceiptId: 'r-1'});
        vi.mocked(repo.listByPurchaseForWorkSpace).mockResolvedValueOnce([active, voided]);

        const result = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(result.receipt.receiptNo).toBe('RC000002');
        expect(result.replacedReceiptNo).toBe('RC000001');
    });

    it('Rule D: still shows a voided receipt (marked void) when no replacement was issued', async () => {
        vi.mocked(repo.listByPurchaseForWorkSpace).mockResolvedValueOnce([makePlanReceipt({voidedAt: new Date(), voidReason: 'คืนเงิน'})]);

        const result = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(result.receipt.voidReason).toBe('คืนเงิน');
        expect(result.replacedReceiptNo).toBeNull();
    });

    it('Rule G: answers a purchase without receipts (or of another tenant) as not found', async () => {
        vi.mocked(repo.listByPurchaseForWorkSpace).mockResolvedValueOnce([]);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'nope'})).rejects.toBeInstanceOf(PlanReceiptNotFoundError);
    });
});
