import {describe, it, expect, vi} from 'vitest';
import {TenantPlanReceiptAdminListOrchestrator} from './tenantPlanReceiptAdminList.orchestrator';
import {IPlanReceiptRepository} from '@/server/tenant/domain/repositories/planReceipt.repository';
import {makePlanReceipt} from '@/server/tenant/domain/repositories/planReceipt.fixture';

describe('TenantPlanReceiptAdminListOrchestrator', () => {
    it('lists every receipt of the purchase, voided ones included (nothing is ever hidden or deleted)', async () => {
        const all = [makePlanReceipt({id: 'r-2'}), makePlanReceipt({id: 'r-1', voidedAt: new Date()})];
        const repo: IPlanReceiptRepository = {
            listByPurchaseForWorkSpace: vi.fn(), listByPurchase: vi.fn().mockResolvedValue(all), voidReceipt: vi.fn(), reissue: vi.fn(),
        };
        expect(await new TenantPlanReceiptAdminListOrchestrator(repo).execute({purchaseId: 'purchase-1'})).toEqual({receipts: all});
        expect(repo.listByPurchase).toHaveBeenCalledWith('purchase-1');
    });
});
