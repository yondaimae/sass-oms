import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantRoomLimitCheckOrchestrator} from './tenantRoomLimitCheck.orchestrator';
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
    planLimitValue: 10,
    ...overrides,
});

describe('TenantRoomLimitCheckOrchestrator', () => {
    let repo: ITenantRepository;
    let orchestrator: TenantRoomLimitCheckOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new TenantRoomLimitCheckOrchestrator(repo);
    });

    it('throws TenantNotFoundError when no tenant/workspace context is found', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1}))
            .rejects.toBeInstanceOf(TenantNotFoundError);
    });

    it('Rule B: treats a TRIALING tenant past trialEndsAt as EXPIRED without a status update', async () => {
        const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({
            status: 'TRIALING', trialEndsAt: yesterday, planLimitValue: 10,
        }));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1});
        expect(result).toEqual({allowed: false, reason: 'TENANT_EXPIRED'});
    });

    it('allows a TRIALING tenant whose trialEndsAt has not passed yet, within the plan limit', async () => {
        const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({
            status: 'TRIALING', trialEndsAt: tomorrow, planLimitValue: 10,
        }));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 3, requestedCount: 1});
        expect(result).toEqual({allowed: true});
    });

    it('Rule C: blocks room creation when tenant status is EXPIRED regardless of room count', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({
            status: 'EXPIRED', planLimitValue: null,
        }));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1});
        expect(result).toEqual({allowed: false, reason: 'TENANT_EXPIRED'});
    });

    it('Rule C: blocks room creation when tenant status is CANCELED', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({status: 'CANCELED'}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1});
        expect(result).toEqual({allowed: false, reason: 'TENANT_EXPIRED'});
    });

    it('Rule D: blocks creating an 11th room on a 10-room plan', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({planLimitValue: 10}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 10, requestedCount: 1});
        expect(result).toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
    });

    it('Rule D: allows creating up to exactly the plan limit (boundary)', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({planLimitValue: 10}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 9, requestedCount: 1});
        expect(result).toEqual({allowed: true});
    });

    it('Rule E: uses TenantFeatureOverride.value instead of the plan FeatureLimit when an override exists', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({
            currentPeriodEnd: null,
            planLimitValue: 10, overrideAllowed: true, overrideValue: 15,
        }));
        const blockedAtPlanLimit = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 10, requestedCount: 1});
        expect(blockedAtPlanLimit).toEqual({allowed: true});
    });

    it('Rule E: blocks room creation entirely when TenantFeatureOverride.allowed is false', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({
            currentPeriodEnd: null,
            planLimitValue: 10, overrideAllowed: false, overrideValue: null,
        }));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1});
        expect(result).toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
    });

    it('Rule F: never blocks room creation for a plan with no FeatureLimit row (unlimited/Reference plan)', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext({planLimitValue: null}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 9999, requestedCount: 500});
        expect(result).toEqual({allowed: true});
    });

    it('calls findFeatureLimitContextByWorkSpaceId exactly once with the room_management featureKey (single round trip)', async () => {
        vi.mocked(repo.findFeatureLimitContextByWorkSpaceId).mockResolvedValueOnce(makeContext());
        await orchestrator.execute({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1});
        expect(repo.findFeatureLimitContextByWorkSpaceId).toHaveBeenCalledTimes(1);
        expect(repo.findFeatureLimitContextByWorkSpaceId).toHaveBeenCalledWith('ws-1', 'room_management');
    });
});
