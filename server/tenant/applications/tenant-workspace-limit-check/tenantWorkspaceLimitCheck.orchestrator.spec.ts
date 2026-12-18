import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantWorkspaceLimitCheckOrchestrator} from './tenantWorkspaceLimitCheck.orchestrator';
import {ITenantRepository, TenantFeatureLimitContext} from '@/server/tenant/domain/repositories/tenant.repository';
import {TenantNotFoundError} from '@/server/tenant/domain/errors/tenant.error';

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

const makeContext = (overrides: Partial<TenantFeatureLimitContext> = {}): TenantFeatureLimitContext => ({
    status: 'ACTIVE',
    trialEndsAt: null,
    overrideAllowed: null,
    overrideValue: null,
    currentPeriodEnd: null,
    planLimitValue: 1,
    ...overrides,
});

describe('TenantWorkspaceLimitCheckOrchestrator', () => {
    let repo: ITenantRepository;
    let orchestrator: TenantWorkspaceLimitCheckOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new TenantWorkspaceLimitCheckOrchestrator(repo);
    });

    it('throws TenantNotFoundError when no tenant/workspace context is found', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1}))
            .rejects.toBeInstanceOf(TenantNotFoundError);
    });

    it('Rule C: blocks creating a workspace when tenant status is EXPIRED regardless of remaining slots', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({status: 'EXPIRED'}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1});
        expect(result).toEqual({allowed: false, reason: 'TENANT_EXPIRED'});
    });

    it('Rule A: blocks creating a 2nd workspace when the plan limit is 1', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({planLimitValue: 1}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 1, requestedCount: 1});
        expect(result).toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
    });

    it('Rule A: allows creating the 1st workspace when currentCount is 0 (boundary)', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({planLimitValue: 1}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1});
        expect(result).toEqual({allowed: true});
    });

    it('Rule D: uses the TenantFeatureOverride value instead of the plan FeatureLimit when an override exists', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({
            currentPeriodEnd: null,
            planLimitValue: 1, overrideAllowed: true, overrideValue: 5,
        }));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 3, requestedCount: 1});
        expect(result).toEqual({allowed: true});
    });

    it('Rule B: allows creating workspaces without limit when the plan has no FeatureLimit row (Reference)', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({planLimitValue: null}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 999, requestedCount: 1});
        expect(result).toEqual({allowed: true});
    });

    it('calls findFeatureLimitContextByWorkSpaceId exactly once with the workspace_management featureKey (single round trip)', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext());
        await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1});
        expect(repo.findFeatureLimitContextByWorkSpaceId).toHaveBeenCalledTimes(1);
        expect(repo.findFeatureLimitContextByWorkSpaceId).toHaveBeenCalledWith('ws-1', 'workspace_management');
    });
});
