import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseCancelOrchestrator} from './tenantPlanPurchaseCancel.orchestrator';
import {ITenantRepository, PlanPurchaseRecord} from '@/server/tenant/domain/repositories/tenant.repository';
import {
    TenantPlanPurchaseNotFoundError,
    TenantPlanPurchaseNotPendingError,
} from '@/server/tenant/domain/errors/tenant.error';

const makeRepo = (): ITenantRepository => ({
    create: vi.fn(), updatePlan: vi.fn(), findFeatureLimitContextByWorkSpaceId: vi.fn(), findPlanById: vi.fn(),
    createPlanOrder: vi.fn(), hasOpenPlanPurchase: vi.fn(), findPlanPurchaseById: vi.fn(),
    listPlanPurchases: vi.fn(), approvePlanPurchase: vi.fn(), rejectPlanPurchase: vi.fn(),
    findLatestPlanPurchaseByWorkSpaceId: vi.fn(), listPurchasablePlans: vi.fn(), findSummaryByWorkSpaceId: vi.fn(),
    findAllowedFeatureKeysByWorkSpaceId: vi.fn(),
    findPlanPurchaseByWorkSpaceId: vi.fn(), cancelPlanPurchase: vi.fn(), attachPlanPurchaseSlip: vi.fn(), isPlanPurchaseSlipReferenced: vi.fn(), findPlanPurchaseSlipByWorkSpaceId: vi.fn(), listPlanPurchaseHistoryByWorkSpaceId: vi.fn(),
    findReferencedPlanPurchaseSlips: vi.fn(), findPlanPurchasesBySlipSha256: vi.fn(), findPlanLimitsForTenant: vi.fn(), countTenantsOnPlan: vi.fn(),
});

const makeRecord = (overrides: Partial<PlanPurchaseRecord> = {}): PlanPurchaseRecord => ({
    id: 'purchase-1', tenantId: 'tenant-1', tenantName: 'Default', workSpaceId: 'ws-1',
    workSpaceNames: ['อาคาร A'], planId: 'Starter', planName: 'Starter', amount: 167, billingPeriodDays: 30,
    status: 'AWAITING_PAYMENT', slipPath: 'plan-purchases/ws-1/a.png', slipBucket: 'platFormSlip', slipSha256: null, note: null,
    submitterProfileId: 'owner-1', createdAt: new Date('2026-09-24T00:00:00.000Z'), reviewedAt: null, rejectReason: null,
    orderNo: 'PO000001', listPrice: null, expiresAt: null, slipSubmittedAt: null,
    kind: 'UPGRADE', creditAmount: 33, fromPlanId: 'Basic', fromPlanName: 'Basic', fromPeriodEnd: null,
    workSpaceName: null, periodStart: null, periodEnd: null,
    ...overrides,
});

const command = {workSpaceId: 'ws-1', purchaseId: 'purchase-1', actorId: 'owner-2'};

describe('TenantPlanPurchaseCancelOrchestrator', () => {
    let repo: ITenantRepository;
    let orchestrator: TenantPlanPurchaseCancelOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new TenantPlanPurchaseCancelOrchestrator(repo);
    });

    it('Rule C: treats a purchase of another tenant as not found and cancels nothing', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(null);

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(TenantPlanPurchaseNotFoundError);
        expect(repo.findPlanPurchaseByWorkSpaceId).toHaveBeenCalledWith('ws-1', 'purchase-1');
        expect(repo.cancelPlanPurchase).not.toHaveBeenCalled();
    });

    it.each(['APPROVED', 'REJECTED', 'CANCELED'] as const)('Rule A: refuses to cancel a purchase that is already %s', async (status) => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeRecord({status}));

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(TenantPlanPurchaseNotPendingError);
        expect(repo.cancelPlanPurchase).not.toHaveBeenCalled();
    });

    // BR-25 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-25: cannot cancel an order once a slip is attached — it waits for the admin review', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeRecord({status: 'PENDING'}));

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(TenantPlanPurchaseNotPendingError);
        expect(repo.cancelPlanPurchase).not.toHaveBeenCalled();
    });

    it('BR-25: cancels an order that has no slip yet, recording who canceled it', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.cancelPlanPurchase).mockResolvedValueOnce(true);

        await expect(orchestrator.execute(command)).resolves.toEqual({id: 'purchase-1', planName: 'Starter'});
        expect(repo.cancelPlanPurchase).toHaveBeenCalledWith('purchase-1', 'owner-2');
    });

    it('Rule B: reports not-pending when a slip was attached (or the order expired) between the read and the cancel', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.cancelPlanPurchase).mockResolvedValueOnce(false);

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(TenantPlanPurchaseNotPendingError);
    });
});
