import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanListOrchestrator} from './tenantPlanList.orchestrator';
import {ITenantRepository} from '@/server/tenant/domain/repositories/tenant.repository';

const makeRepo = (): ITenantRepository => ({
    create: vi.fn(),
    updatePlan: vi.fn(),
    findFeatureLimitContextByWorkSpaceId: vi.fn(),
    findPlanById: vi.fn(),
    createPlanOrder: vi.fn(),
    hasOpenPlanPurchase: vi.fn(),
    findPlanPurchaseById: vi.fn(),
    listPlanPurchases: vi.fn(),
    approvePlanPurchase: vi.fn(),
    rejectPlanPurchase: vi.fn(),
    findLatestPlanPurchaseByWorkSpaceId: vi.fn(),
    listPurchasablePlans: vi.fn(),
    findSummaryByWorkSpaceId: vi.fn(),
    findAllowedFeatureKeysByWorkSpaceId: vi.fn(),
    findPlanPurchaseByWorkSpaceId: vi.fn(), cancelPlanPurchase: vi.fn(), attachPlanPurchaseSlip: vi.fn(), isPlanPurchaseSlipReferenced: vi.fn(), findPlanPurchaseSlipByWorkSpaceId: vi.fn(), listPlanPurchaseHistoryByWorkSpaceId: vi.fn(),
    findReferencedPlanPurchaseSlips: vi.fn(), findPlanPurchasesBySlipSha256: vi.fn(), findPlanLimitsForTenant: vi.fn(), countTenantsOnPlan: vi.fn(),
});

describe('TenantPlanListOrchestrator', () => {
    let repo: ITenantRepository;
    let orchestrator: TenantPlanListOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new TenantPlanListOrchestrator(repo);
    });

    it('returns the purchasable plans from the repository as-is', async () => {
        const plans = [
            {id: 'Basic', name: 'Basic', price: 100, billingPeriodDays: 30, limits: {rooms: 10, workspaces: 1, users: 3}},
            {id: 'Starter', name: 'Starter', price: 200, billingPeriodDays: 30, limits: {rooms: 20, workspaces: 1, users: 3}},
        ];
        vi.mocked(repo.listPurchasablePlans).mockResolvedValueOnce(plans);
        const result = await orchestrator.execute();
        expect(result).toEqual(plans);
    });
});
