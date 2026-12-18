import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseApproveOrchestrator} from './tenantPlanPurchaseApprove.orchestrator';
import {ITenantRepository, PlanPurchaseRecord} from '@/server/tenant/domain/repositories/tenant.repository';
import {IEventBus} from '@/server/share/events/domain/eventBus.interface';
import {PlanPurchaseReviewedEvent} from '@/server/tenant/domain/events/planPurchaseReviewed.event';
import {
    PlanChangedSincePurchaseError,
    TenantPlanPurchaseNotFoundError,
    SellerProfileIncompleteError,
    TenantPlanPurchaseNotPendingError,
} from '@/server/tenant/domain/errors/tenant.error';
import {IPlatformSellerRepository, PlatformSellerProfile} from '@/server/tenant/domain/contracts/platformSeller.repository';
import {IProfileContactRepository} from '@/server/tenant/domain/contracts/profileContact.repository';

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
    workSpaceName: 'อาคาร A', periodStart: null, periodEnd: null,
    ...overrides,
});

const SELLER: PlatformSellerProfile = {
    brandName: 'CodeNormal', legalName: 'นายทดสอบ ใจดี', address: '1 ถนนสุขุมวิท', email: 'hello@example.com', lineId: '@codenormal',
};

describe('TenantPlanPurchaseApproveOrchestrator', () => {
    let repo: ITenantRepository;
    let eventBus: IEventBus;
    let sellerRepo: IPlatformSellerRepository;
    let profileRepo: IProfileContactRepository;
    let orchestrator: TenantPlanPurchaseApproveOrchestrator;
    const periodEnd = new Date('2026-10-24T00:00:00.000Z');
    const approved = {currentPeriodEnd: periodEnd, receiptNo: 'RC000007'};

    beforeEach(() => {
        repo = makeRepo();
        eventBus = {subscribe: vi.fn(), publish: vi.fn(), unsubscribe: vi.fn()};
        sellerRepo = {findSellerProfile: vi.fn().mockResolvedValue(SELLER)};
        profileRepo = {findContactsByIds: vi.fn().mockResolvedValue([{id: 'owner-1', name: 'สมชาย เจ้าของหอ', email: 'owner@example.com'}])};
        orchestrator = new TenantPlanPurchaseApproveOrchestrator(repo, eventBus, sellerRepo, profileRepo);
    });

    it('throws TenantPlanPurchaseNotFoundError when the purchase does not exist', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({purchaseId: 'nope', reviewerId: 'admin-1'}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseNotFoundError);
        expect(repo.approvePlanPurchase).not.toHaveBeenCalled();
    });

    it.each(['APPROVED', 'REJECTED'] as const)('Rule D: cannot approve a purchase that is already %s', async (status) => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord({status}));
        await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseNotPendingError);
        expect(repo.approvePlanPurchase).not.toHaveBeenCalled();
        expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it('Rule D: when another admin wins the race (approvePlanPurchase returns null) it fails and sends no notification', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.approvePlanPurchase).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-2'}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseNotPendingError);
        expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it('Rule I: refuses to approve when the tenant plan changed since submit (another purchase was approved first)', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.approvePlanPurchase).mockResolvedValueOnce('PLAN_CHANGED');

        await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'}))
            .rejects.toBeInstanceOf(PlanChangedSincePurchaseError);
        expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it('Rule E: approves through the repository as the reviewing admin and returns the purchase context + new period end', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.approvePlanPurchase).mockResolvedValueOnce(approved);

        const result = await orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'});

        expect(repo.approvePlanPurchase).toHaveBeenCalledWith('purchase-1', 'admin-1', expect.any(Object));
        expect(result.currentPeriodEnd).toBe(periodEnd);
        expect(result.receiptNo).toBe('RC000007');
        expect(result.purchase).toMatchObject({tenantId: 'tenant-1', workSpaceId: 'ws-1'});
    });

    it('publishes PlanPurchaseReviewedEvent(APPROVED) addressed to the submitting owner', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.approvePlanPurchase).mockResolvedValueOnce(approved);

        await orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'});

        const event = vi.mocked(eventBus.publish).mock.calls[0][0] as PlanPurchaseReviewedEvent;
        expect(event).toBeInstanceOf(PlanPurchaseReviewedEvent);
        expect(event).toMatchObject({
            purchaseId: 'purchase-1', decision: 'APPROVED', planName: 'Basic',
            currentPeriodEnd: periodEnd, submitterProfileId: 'owner-1',
        });
    });

    it('Rule J: the approval stands even when the notification event cannot be published', async () => {
        vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
        vi.mocked(repo.approvePlanPurchase).mockResolvedValueOnce(approved);
        vi.mocked(eventBus.publish).mockRejectedValueOnce(new Error('smtp down'));

        await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'})).resolves.toMatchObject({currentPeriodEnd: periodEnd});
    });

    // ใบเสร็จรับเงิน — docs/feature/tenant/plan-purchase-receipt.md
    describe('receipt issued with the approval', () => {
        it('Rule B (D5): refuses to approve while the seller details are incomplete and leaves the purchase PENDING', async () => {
            vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
            vi.mocked(sellerRepo.findSellerProfile).mockResolvedValueOnce({...SELLER, legalName: null});

            await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'}))
                .rejects.toBeInstanceOf(SellerProfileIncompleteError);
            expect(repo.approvePlanPurchase).not.toHaveBeenCalled();
            expect(eventBus.publish).not.toHaveBeenCalled();
        });

        it('Rule B (D5): refuses to approve when the seller was never configured', async () => {
            vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
            vi.mocked(sellerRepo.findSellerProfile).mockResolvedValueOnce(null);

            await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'}))
                .rejects.toBeInstanceOf(SellerProfileIncompleteError);
        });

        it('Rule C: hands the seller and the owner name as they are right now to the approval transaction', async () => {
            vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
            vi.mocked(repo.approvePlanPurchase).mockResolvedValueOnce(approved);

            await orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'});

            expect(profileRepo.findContactsByIds).toHaveBeenCalledWith(['owner-1']);
            expect(repo.approvePlanPurchase).toHaveBeenCalledWith('purchase-1', 'admin-1', {
                seller: SELLER, buyerOwnerName: 'สมชาย เจ้าของหอ', issuedBy: 'admin-1',
            });
        });

        it('still issues the receipt when the owner profile is gone, with a dash for the owner name', async () => {
            vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord());
            vi.mocked(profileRepo.findContactsByIds).mockResolvedValueOnce([]);
            vi.mocked(repo.approvePlanPurchase).mockResolvedValueOnce(approved);

            await orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'});

            expect(vi.mocked(repo.approvePlanPurchase).mock.calls[0][2].buyerOwnerName).toBe('-');
        });

        it('checks the purchase status before the seller, so a stale click still reports not pending', async () => {
            vi.mocked(repo.findPlanPurchaseById).mockResolvedValueOnce(makeRecord({status: 'APPROVED'}));
            vi.mocked(sellerRepo.findSellerProfile).mockResolvedValueOnce(null);

            await expect(orchestrator.execute({purchaseId: 'purchase-1', reviewerId: 'admin-1'}))
                .rejects.toBeInstanceOf(TenantPlanPurchaseNotPendingError);
        });
    });
});
