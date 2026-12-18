import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseRejectOrchestrator} from './tenantPlanPurchaseReject.orchestrator';
import {ITenantRepository, PlanPurchaseRecord} from '@/server/tenant/domain/repositories/tenant.repository';
import {IEventBus} from '@/server/share/events/domain/eventBus.interface';
import {PlanPurchaseReviewedEvent} from '@/server/tenant/domain/events/planPurchaseReviewed.event';
import {
    TenantPlanPurchaseNotFoundError,
    TenantPlanPurchaseNotPendingError,
    TenantPlanPurchaseRejectReasonRequiredError,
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
    id: 'purchase-1', tenantId: 'tenant-1', tenantName: 'หอพักสุขใจ', workSpaceId: 'ws-1',
    workSpaceNames: ['อาคาร A'], planId: 'Basic', planName: 'Basic', amount: 100, billingPeriodDays: 30,
    status: 'PENDING', slipPath: 'plan-purchases/ws-1/a.png', slipBucket: 'platFormSlip', slipSha256: null, note: null,
    submitterProfileId: 'owner-1', createdAt: new Date('2026-09-24T00:00:00.000Z'), reviewedAt: null, rejectReason: null,
    orderNo: 'PO000001', listPrice: null, expiresAt: null, slipSubmittedAt: null,
    kind: 'NEW', creditAmount: 0, fromPlanId: null, fromPlanName: null, fromPeriodEnd: null,
    workSpaceName: null, periodStart: null, periodEnd: null,
    ...overrides,
});

describe('TenantPlanPurchaseRejectOrchestrator', () => {
    let repo: ITenantRepository;
    let eventBus: IEventBus;
    let orchestrator: TenantPlanPurchaseRejectOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        eventBus = {subscribe: vi.fn(), publish: vi.fn(), unsubscribe: vi.fn()};
        orchestrator = new TenantPlanPurchaseRejectOrchestrator(repo, eventBus);
    });

    it.each(['', '   ', '\n\t'])('Rule F: requires a reason (%j is not enough) and touches nothing', async (reason) => {
        await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1', reason}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseRejectReasonRequiredError);
        expect(repo.rejectPlanPurchase).not.toHaveBeenCalled();
        expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it('throws TenantPlanPurchaseNotFoundError when the purchase does not exist', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({purchaseId: 'nope', reviewerId: 'admin-1', reason: 'ยอดไม่ตรง'}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseNotFoundError);
    });

    it.each(['APPROVED', 'REJECTED', 'AWAITING_PAYMENT', 'CANCELED'] as const)('Rule D: cannot reject a purchase that is already %s', async (status) => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord({status}));
        await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1', reason: 'ยอดไม่ตรง'}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseNotPendingError);
        expect(repo.rejectPlanPurchase).not.toHaveBeenCalled();
    });

    it('Rule D: loses the race gracefully when the repository reports it was no longer pending', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.rejectPlanPurchase).mockResolvedValueOnce(false);
        await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1', reason: 'ยอดไม่ตรง'}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseNotPendingError);
        expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it('Rule F: rejects with the trimmed reason, never changes the tenant plan and never deletes the slip file', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.rejectPlanPurchase).mockResolvedValueOnce(true);

        const result = await orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1', reason: '  ยอดไม่ตรง  '});

        expect(repo.rejectPlanPurchase).toHaveBeenCalledWith('purchase-1', 'admin-1', 'ยอดไม่ตรง', expect.any(Date));
        expect(repo.updatePlan).not.toHaveBeenCalled();
        expect(result.purchase).toMatchObject({tenantId: 'tenant-1', workSpaceId: 'ws-1'});
        expect(result.reason).toBe('ยอดไม่ตรง');
        // orchestrator ไม่มี storage dependency เลย — ไฟล์สลิปเก็บไว้เป็นหลักฐาน
        expect(orchestrator).not.toHaveProperty('storageRepository');
    });

    it('publishes PlanPurchaseReviewedEvent(REJECTED) with the reason for the submitting owner', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.rejectPlanPurchase).mockResolvedValueOnce(true);

        await orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1', reason: 'ยอดไม่ตรง'});

        const event = vi.mocked(eventBus.publish).mock.calls[0][0] as PlanPurchaseReviewedEvent;
        expect(event).toMatchObject({decision: 'REJECTED', rejectReason: 'ยอดไม่ตรง', submitterProfileId: 'owner-1'});
    });

    it('Rule J: the rejection stands even when the notification event cannot be published', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.rejectPlanPurchase).mockResolvedValueOnce(true);
        vi.mocked(eventBus.publish).mockRejectedValueOnce(new Error('smtp down'));
        await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1', reason: 'ยอดไม่ตรง'})).resolves.toBeDefined();
    });

    // APP-18 — docs/feature/launch/phase1-sales-launch.md § 3 (D3)
    it('APP-18 Rule F: admin reject returns the order to AWAITING_PAYMENT with at least 3 more days to re-attach', async () => {
        const now = new Date('2026-10-30T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            // ใบหมดอายุไปแล้วระหว่างรอตรวจ → ขยายเป็นตอนนี้ + 3 วัน
            vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord({expiresAt: new Date('2026-10-23T00:00:00.000Z')}));
            vi.mocked(repo.rejectPlanPurchase).mockResolvedValueOnce(true);

            await orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1', reason: 'ยอดไม่ตรง'});

            expect(repo.rejectPlanPurchase).toHaveBeenCalledWith('purchase-1', 'admin-1', 'ยอดไม่ตรง', new Date('2026-11-02T00:00:00.000Z'));
        } finally {
            vi.useRealTimers();
        }
    });
});
