import {describe, expect, it, vi} from 'vitest';
import {TenantExpiryCheckOrchestrator} from './tenantExpiryCheck.orchestrator';
import {ITenantRepository} from '@/server/tenant/domain/repositories/tenant.repository';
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

describe('TenantExpiryCheckOrchestrator', () => {
    it('throws TenantNotFoundError when the workspace has no tenant', async () => {
        const repo = makeRepo();
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(null);
        const orchestrator = new TenantExpiryCheckOrchestrator(repo);
        await expect(orchestrator.execute({workSpaceId: 'ws-1'})).rejects.toBeInstanceOf(TenantNotFoundError);
    });

    it('Rule A: returns expired:true when tenant status is EXPIRED', async () => {
        const repo = makeRepo();
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
            planId: 'p1', planName: 'Basic', status: 'EXPIRED', trialEndsAt: null, currentPeriodEnd: null,
        });
        const orchestrator = new TenantExpiryCheckOrchestrator(repo);
        await expect(orchestrator.execute({workSpaceId: 'ws-1'})).resolves.toEqual({expired: true});
    });

    it('Rule B: returns expired:true when tenant status is CANCELED', async () => {
        const repo = makeRepo();
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
            planId: 'p1', planName: 'Basic', status: 'CANCELED', trialEndsAt: null, currentPeriodEnd: null,
        });
        const orchestrator = new TenantExpiryCheckOrchestrator(repo);
        await expect(orchestrator.execute({workSpaceId: 'ws-1'})).resolves.toEqual({expired: true});
    });

    it('Rule C: returns expired:true for a TRIALING tenant past trialEndsAt (lazy expiry, no cron needed)', async () => {
        const repo = makeRepo();
        const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
            planId: 'p1', planName: 'FreeTrial', status: 'TRIALING', trialEndsAt: yesterday, currentPeriodEnd: null,
        });
        const orchestrator = new TenantExpiryCheckOrchestrator(repo);
        await expect(orchestrator.execute({workSpaceId: 'ws-1'})).resolves.toEqual({expired: true});
    });

    it('Rule D: returns expired:false for PAST_DUE (grace period — not blocked, matches existing non-goal)', async () => {
        const repo = makeRepo();
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
            planId: 'p1', planName: 'Basic', status: 'PAST_DUE', trialEndsAt: null, currentPeriodEnd: null,
        });
        const orchestrator = new TenantExpiryCheckOrchestrator(repo);
        await expect(orchestrator.execute({workSpaceId: 'ws-1'})).resolves.toEqual({expired: false});
    });

    it('Rule E: returns expired:false for ACTIVE', async () => {
        const repo = makeRepo();
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
            planId: 'p1', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: null,
        });
        const orchestrator = new TenantExpiryCheckOrchestrator(repo);
        await expect(orchestrator.execute({workSpaceId: 'ws-1'})).resolves.toEqual({expired: false});
    });

    it('Rule F: returns expired:false for a TRIALING tenant whose trialEndsAt has not passed yet', async () => {
        const repo = makeRepo();
        const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
            planId: 'p1', planName: 'FreeTrial', status: 'TRIALING', trialEndsAt: tomorrow, currentPeriodEnd: null,
        });
        const orchestrator = new TenantExpiryCheckOrchestrator(repo);
        await expect(orchestrator.execute({workSpaceId: 'ws-1'})).resolves.toEqual({expired: false});
    });

    it('Rule G (paid plan): returns expired:true for an ACTIVE tenant past currentPeriodEnd + 3 days grace', async () => {
        const repo = makeRepo();
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
            planId: 'p1', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
            currentPeriodEnd: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
        });
        const orchestrator = new TenantExpiryCheckOrchestrator(repo);
        await expect(orchestrator.execute({workSpaceId: 'ws-1'})).resolves.toEqual({expired: true});
    });

    it('Rule H (paid plan): returns expired:false for an ACTIVE tenant still inside the 3-day grace period', async () => {
        const repo = makeRepo();
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
            planId: 'p1', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
            currentPeriodEnd: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
        });
        const orchestrator = new TenantExpiryCheckOrchestrator(repo);
        await expect(orchestrator.execute({workSpaceId: 'ws-1'})).resolves.toEqual({expired: false});
    });
});
