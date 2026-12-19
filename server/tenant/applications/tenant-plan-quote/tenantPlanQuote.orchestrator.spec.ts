import {describe, it, expect, vi, beforeEach, afterEach, type Mock} from 'vitest';
import {QuotaOverage} from '@/server/tenant/domain/services/planQuotaFit.service';
import {TenantPlanQuoteOrchestrator} from './tenantPlanQuote.orchestrator';
import {ITenantRepository} from '@/server/tenant/domain/repositories/tenant.repository';
import {TenantNotFoundError, TenantPlanNotFoundError, TenantPlanNotPurchasableError} from '@/server/tenant/domain/errors/tenant.error';

const makeRepo = (): ITenantRepository => ({
    create: vi.fn(), updatePlan: vi.fn(), findFeatureLimitContextByWorkSpaceId: vi.fn(), findPlanById: vi.fn(),
    createPlanOrder: vi.fn(), hasOpenPlanPurchase: vi.fn(), findPlanPurchaseById: vi.fn(),
    listPlanPurchases: vi.fn(), approvePlanPurchase: vi.fn(), rejectPlanPurchase: vi.fn(),
    findLatestPlanPurchaseByWorkSpaceId: vi.fn(), listPurchasablePlans: vi.fn(), findSummaryByWorkSpaceId: vi.fn(),
    findAllowedFeatureKeysByWorkSpaceId: vi.fn(),
    findPlanPurchaseByWorkSpaceId: vi.fn(), cancelPlanPurchase: vi.fn(), attachPlanPurchaseSlip: vi.fn(), isPlanPurchaseSlipReferenced: vi.fn(), findPlanPurchaseSlipByWorkSpaceId: vi.fn(), listPlanPurchaseHistoryByWorkSpaceId: vi.fn(),
    findReferencedPlanPurchaseSlips: vi.fn(), findPlanPurchasesBySlipSha256: vi.fn(), findPlanLimitsForTenant: vi.fn(), countTenantsOnPlan: vi.fn(),
});

const basicPlan = {id: 'Basic', price: 100, billingPeriodDays: 30, isPurchasable: true};
const starterPlan = {id: 'Starter', price: 200, billingPeriodDays: 30, isPurchasable: true};

describe('TenantPlanQuoteOrchestrator', () => {
    let repo: ITenantRepository;
    let quotaFit: { findOverages: Mock<(tenantId: string, planId: string) => Promise<QuotaOverage[]>> };
    let orchestrator: TenantPlanQuoteOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        quotaFit = {findOverages: vi.fn().mockResolvedValue([])};
        orchestrator = new TenantPlanQuoteOrchestrator(repo, quotaFit);
    });

    // BR-14 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-14: quotes a renewal at the locked price the customer bought at', async () => {
        vi.useFakeTimers().setSystemTime(new Date('2026-10-27T00:00:00.000Z'));
        try {
            vi.mocked(repo.findPlanById).mockResolvedValue(basicPlan);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-30T00:00:00.000Z'), planPrice: 79,
            });

            const result = await orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});

            expect(result.quote).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 79});
        } finally {
            vi.useRealTimers();
        }
    });

    // BR-37 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-37: the current plan stays renewable even when usage is over its quota', async () => {
        vi.useFakeTimers().setSystemTime(new Date('2026-10-27T00:00:00.000Z'));
        try {
            vi.mocked(repo.findPlanById).mockResolvedValue(basicPlan);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: new Date('2026-10-30T00:00:00.000Z'),
            });
            quotaFit.findOverages.mockResolvedValue([{feature: 'users', current: 14, limit: 3}]);

            const result = await orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});

            expect(result.quote).toMatchObject({allowed: true, kind: 'RENEWAL'});
            expect(quotaFit.findOverages).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('BR-37: a plan whose quota is below current usage is not buyable, and the quote says what to reduce', async () => {
        vi.mocked(repo.findPlanById).mockImplementation(async (id: string) => (id === 'Basic' ? basicPlan : {...basicPlan, id: 'FreeTrial', price: 0, isPurchasable: false}));
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
            planId: 'FreeTrial', planName: 'Free Trial', status: 'TRIALING', trialEndsAt: new Date('2026-12-01'), currentPeriodEnd: null,
        });
        quotaFit.findOverages.mockResolvedValueOnce([{feature: 'workspaces', current: 2, limit: 1}]);

        const result = await orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});

        expect(quotaFit.findOverages).toHaveBeenCalledWith('tenant-1', 'Basic');
        expect(result).toEqual({
            planId: 'Basic',
            quote: {allowed: false, reason: 'OVER_QUOTA', overages: [{feature: 'workspaces', current: 2, limit: 1}]},
            estimatedPeriodEnd: null,
        });
    });

    // K13 — docs/fix/tenant/k13-renew-over-quota.md
    describe('K13: a cheaper plan card tells the truth about quota while paid time remains', () => {
        const onStarterWithTenDaysLeft = () => {
            vi.mocked(repo.findPlanById).mockImplementation(async (id: string) => (id === 'Starter' ? starterPlan : basicPlan));
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Starter', planName: 'Starter', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-07T00:00:00.000Z'), // เหลือ 10 วัน
            });
        };

        beforeEach(() => {
            vi.useFakeTimers().setSystemTime(new Date('2026-09-27T00:00:00.000Z'));
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('K13 Rule D: a cheaper plan the tenant is over is quoted OVER_QUOTA with the overages while paid time remains', async () => {
            onStarterWithTenDaysLeft();
            quotaFit.findOverages.mockResolvedValueOnce([{feature: 'workspaces', current: 2, limit: 1}]);

            const result = await orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});

            expect(result).toEqual({
                planId: 'Basic',
                quote: {allowed: false, reason: 'OVER_QUOTA', overages: [{feature: 'workspaces', current: 2, limit: 1}]},
                estimatedPeriodEnd: null,
            });
        });

        it('K13 Rule D: a cheaper plan that fits keeps DOWNGRADE_NOT_ALLOWED', async () => {
            onStarterWithTenDaysLeft();

            const result = await orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});

            expect(result.quote).toEqual({allowed: false, reason: 'DOWNGRADE_NOT_ALLOWED'});
        });

        it('K13: asks the quota checker with the tenant and the cheaper plan id when the downgrade is blocked by timing', async () => {
            onStarterWithTenDaysLeft();

            await orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});

            expect(quotaFit.findOverages).toHaveBeenCalledWith('tenant-1', 'Basic');
        });
    });

    it('throws TenantPlanNotFoundError for a planId that does not exist (never reveals pricing for it)', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Nope'})).rejects.toBeInstanceOf(TenantPlanNotFoundError);
    });

    it('throws TenantPlanNotPurchasableError for an internal plan', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValueOnce({...basicPlan, id: 'Reference', isPurchasable: false});
        await expect(orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Reference'})).rejects.toBeInstanceOf(TenantPlanNotPurchasableError);
    });

    it('throws TenantNotFoundError when the workspace/tenant cannot be resolved', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValueOnce(starterPlan);
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Starter'})).rejects.toBeInstanceOf(TenantNotFoundError);
    });

    it('APP-18 Rule B: upgrade confirmation shows credit and net amount equal to evaluatePlanChange, plus the estimated end date', async () => {
        const now = new Date('2026-09-27T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            vi.mocked(repo.findPlanById).mockImplementation(async (id: string) => (id === 'Starter' ? starterPlan : basicPlan));
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-07T00:00:00.000Z'), // เหลือ 10 วัน
            });

            const result = await orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Starter'});

            expect(result).toEqual({
                planId: 'Starter',
                quote: {allowed: true, kind: 'UPGRADE', amountDue: 167, creditAmount: 33, remainingDays: 10, newPeriodDays: 30},
                // D2 — UPGRADE นับรอบใหม่จากวันอนุมัติ: "ถ้าอนุมัติวันนี้" = วันนี้ + 30 วัน
                estimatedPeriodEnd: new Date('2026-10-27T00:00:00.000Z'),
            });
            // Rule A — quote ไม่เขียนอะไรเลย
            expect(repo.createPlanOrder).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('returns an allowed:false quote (never throws) when the change is merely blocked by business rules', async () => {
        const now = new Date('2026-09-27T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            vi.mocked(repo.findPlanById).mockResolvedValueOnce(basicPlan);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-20T00:00:00.000Z'), // เหลือ 23 วัน — ยังไม่ถึงหน้าต่างต่ออายุ
            });

            const result = await orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});

            expect(result.quote).toEqual({allowed: false, reason: 'RENEWAL_TOO_EARLY', opensAt: new Date('2026-10-13T00:00:00.000Z')});
            expect(result.estimatedPeriodEnd).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it('APP-18 (D2): a renewal is estimated to extend from the current period end', async () => {
        const now = new Date('2026-09-27T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            vi.mocked(repo.findPlanById).mockResolvedValueOnce(basicPlan);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-01T00:00:00.000Z'), // เหลือ 4 วัน — ต่ออายุได้
            });

            const result = await orchestrator.execute({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});

            expect(result.quote).toMatchObject({allowed: true, kind: 'RENEWAL'});
            expect(result.estimatedPeriodEnd).toEqual(new Date('2026-10-31T00:00:00.000Z'));
        } finally {
            vi.useRealTimers();
        }
    });
});
