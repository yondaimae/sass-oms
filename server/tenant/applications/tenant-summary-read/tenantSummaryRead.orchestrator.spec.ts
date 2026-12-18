import {beforeEach, describe, expect, it, vi} from 'vitest';
import {TenantSummaryReadOrchestrator} from './tenantSummaryRead.orchestrator';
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
    findPlanPurchaseByWorkSpaceId: vi.fn(),
    cancelPlanPurchase: vi.fn(), attachPlanPurchaseSlip: vi.fn(), isPlanPurchaseSlipReferenced: vi.fn(),
    findPlanPurchaseSlipByWorkSpaceId: vi.fn(),
    listPlanPurchaseHistoryByWorkSpaceId: vi.fn(),
    findReferencedPlanPurchaseSlips: vi.fn(), findPlanPurchasesBySlipSha256: vi.fn(), findPlanLimitsForTenant: vi.fn(), countTenantsOnPlan: vi.fn(),
});

describe('TenantSummaryReadOrchestrator', () => {
    let repo: ITenantRepository;
    let orchestrator: TenantSummaryReadOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new TenantSummaryReadOrchestrator(repo);
    });

    it('throws TenantNotFoundError when no tenant is found for the workspace', async () => {
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('ws-1')).rejects.toBeInstanceOf(TenantNotFoundError);
    });

    it('returns the tenant summary from the repository plus its effective status and notice', async () => {
        // สัมพันธ์กับวันนี้เสมอ — วันที่ตายตัว (เดิม 2026-10-01) จะเข้าช่วงเตือน PLAN_ENDING เองเมื่อเวลาผ่านไปแล้วเทสต์พัง
        const summary = {
            planId: 'Basic', planName: 'Basic', status: 'ACTIVE' as const,
            trialEndsAt: null, currentPeriodEnd: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
        };
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(summary);
        const result = await orchestrator.execute('ws-1');
        expect(result).toEqual({...summary, effectiveStatus: 'ACTIVE', notice: null});
        expect(repo.findSummaryByWorkSpaceId).toHaveBeenCalledWith('ws-1');
    });

    const summaryOf = (status: 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'EXPIRED' | 'CANCELED', trialEndsAt: Date | null) => ({
        planId: 'p1', planName: 'FreeTrial', status, trialEndsAt, currentPeriodEnd: null,
    });

    it('Rule A: reports an EXPIRED notice for an expired or canceled tenant', async () => {
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(summaryOf('EXPIRED', null));
        await expect(orchestrator.execute('ws-1')).resolves.toMatchObject({
            effectiveStatus: 'EXPIRED',
            notice: {type: 'EXPIRED'}
        });
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(summaryOf('CANCELED', null));
        await expect(orchestrator.execute('ws-1')).resolves.toMatchObject({notice: {type: 'EXPIRED'}});
    });

    it('Rule A: a TRIALING tenant past trialEndsAt is reported as EXPIRED (same as the backend gate), not TRIALING', async () => {
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(summaryOf('TRIALING', new Date(Date.now() - 24 * 60 * 60 * 1000)));
        await expect(orchestrator.execute('ws-1')).resolves.toMatchObject({
            status: 'TRIALING',
            effectiveStatus: 'EXPIRED',
            notice: {type: 'EXPIRED'}
        });
    });

    it('Rule B: reports TRIAL_ENDING with days left when the trial is about to end', async () => {
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(summaryOf('TRIALING', new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)));
        await expect(orchestrator.execute('ws-1')).resolves.toMatchObject({
            effectiveStatus: 'TRIALING',
            notice: {type: 'TRIAL_ENDING', daysLeft: 2}
        });
    });

    it('Rule C: no notice for a PAST_DUE tenant (not blocked) or a trial with plenty of time left', async () => {
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(summaryOf('PAST_DUE', null));
        await expect(orchestrator.execute('ws-1')).resolves.toMatchObject({notice: null});
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(summaryOf('TRIALING', new Date(Date.now() + 20 * 24 * 60 * 60 * 1000)));
        await expect(orchestrator.execute('ws-1')).resolves.toMatchObject({notice: null});
    });

    const paid = (currentPeriodEnd: Date) => ({
        planId: 'Basic', planName: 'Basic', status: 'ACTIVE' as const, trialEndsAt: null, currentPeriodEnd,
    });
    const DAY = 24 * 60 * 60 * 1000;

    it('Rule B (paid plan): reports PLAN_ENDING when the paid period ends within 3 days', async () => {
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(paid(new Date(Date.now() + 2 * DAY)));
        await expect(orchestrator.execute('ws-1')).resolves.toMatchObject({
            effectiveStatus: 'ACTIVE',
            notice: {type: 'PLAN_ENDING', daysLeft: 2}
        });
    });

    it('Rule C (paid plan): reports PAST_DUE with grace days left just after the period ends', async () => {
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(paid(new Date(Date.now() - DAY)));
        await expect(orchestrator.execute('ws-1')).resolves.toMatchObject({
            status: 'ACTIVE',
            effectiveStatus: 'PAST_DUE',
            notice: {type: 'PAST_DUE', graceDaysLeft: 2}
        });
    });

    it('Rule D (paid plan): reports EXPIRED once the grace period is over', async () => {
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(paid(new Date(Date.now() - 4 * DAY)));
        await expect(orchestrator.execute('ws-1')).resolves.toMatchObject({
            effectiveStatus: 'EXPIRED',
            notice: {type: 'EXPIRED'}
        });
    });
});
