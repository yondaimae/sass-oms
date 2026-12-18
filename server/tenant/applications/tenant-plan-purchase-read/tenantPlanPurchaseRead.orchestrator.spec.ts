import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {TenantPlanPurchaseReadOrchestrator} from './tenantPlanPurchaseRead.orchestrator';
import {ITenantRepository, PlanPurchaseRecord} from '@/server/tenant/domain/repositories/tenant.repository';
import {IPlatformPaymentChannelRepository} from '@/server/tenant/domain/contracts/platformPaymentChannel.repository';
import {TenantPlanPurchaseNotFoundError} from '@/server/tenant/domain/errors/tenant.error';
import {PLATFORM_SLIP_BUCKET} from '@/server/share/constants/storageBuckets';
import {IPlatformSellerRepository} from '@/server/tenant/domain/contracts/platformSeller.repository';
import {IProfileContactRepository} from '@/server/tenant/domain/contracts/profileContact.repository';
import {IPlanReceiptRepository, PlanReceipt} from '@/server/tenant/domain/repositories/planReceipt.repository';

// APP-18 — หน้าใบสั่งซื้อของ owner (docs/feature/launch/phase1-sales-launch.md § 3)
const NOW = new Date('2026-10-21T00:00:00.000Z');
const CHANNEL = {accountName: 'A', bankName: 'B', accountNumber: '000', promptPayId: '0800000000', lineOaUrl: null};

const makeOrder = (overrides: Partial<PlanPurchaseRecord> = {}): PlanPurchaseRecord => ({
    id: 'purchase-1', orderNo: 'PO000001', tenantId: 'tenant-1', tenantName: 'Default', workSpaceId: 'ws-1',
    workSpaceNames: ['อาคาร A'], planId: 'Starter', planName: 'Starter', amount: 167, listPrice: 240, billingPeriodDays: 30,
    status: 'AWAITING_PAYMENT', slipPath: null, slipBucket: PLATFORM_SLIP_BUCKET, slipSha256: null, note: null, submitterProfileId: 'owner-1',
    createdAt: new Date('2026-10-20T00:00:00.000Z'), expiresAt: new Date('2026-10-23T00:00:00.000Z'), slipSubmittedAt: null,
    reviewedAt: null, rejectReason: null, kind: 'UPGRADE', creditAmount: 73, fromPlanId: 'Basic', fromPlanName: 'Basic',
    fromPeriodEnd: new Date('2026-10-30T00:00:00.000Z'),
    workSpaceName: 'อาคาร A', periodStart: null, periodEnd: null,
    ...overrides,
});

const SELLER = {brandName: 'CodeNormal', legalName: 'นายทดสอบ ใจดี', address: '1 ถนนสุขุมวิท', email: 'hello@example.com', lineId: null};
const receipt = (overrides: Partial<PlanReceipt> = {}) => ({receiptNo: 'RC000003', voidedAt: null, ...overrides}) as PlanReceipt;

describe('TenantPlanPurchaseReadOrchestrator', () => {
    let repo: ITenantRepository;
    let channels: IPlatformPaymentChannelRepository;
    let sellers: IPlatformSellerRepository;
    let profiles: IProfileContactRepository;
    let receipts: IPlanReceiptRepository;
    let orchestrator: TenantPlanPurchaseReadOrchestrator;

    beforeEach(() => {
        vi.useFakeTimers().setSystemTime(NOW);
        repo = {findPlanPurchaseByWorkSpaceId: vi.fn()} as unknown as ITenantRepository;
        channels = {findPaymentSetting: vi.fn().mockResolvedValue(CHANNEL)};
        sellers = {findSellerProfile: vi.fn().mockResolvedValue(SELLER)};
        profiles = {findContactsByIds: vi.fn().mockResolvedValue([{id: 'owner-1', name: 'สมชาย เจ้าของหอ', email: 'o@example.com'}])};
        receipts = {
            listByPurchaseForWorkSpace: vi.fn().mockResolvedValue([]), listByPurchase: vi.fn(),
            voidReceipt: vi.fn(), reissue: vi.fn(),
        };
        orchestrator = new TenantPlanPurchaseReadOrchestrator(repo, channels, sellers, profiles, receipts);
    });
    afterEach(() => vi.useRealTimers());

    it('returns the order (amounts as issued) together with the platform payment channel', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder());

        const result = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(repo.findPlanPurchaseByWorkSpaceId).toHaveBeenCalledWith('ws-1', 'purchase-1');
        expect(result.paymentChannel).toEqual(CHANNEL);
        expect(result.order).toEqual({
            id: 'purchase-1', orderNo: 'PO000001', status: 'AWAITING_PAYMENT', isExpired: false,
            planName: 'Starter', fromPlanName: 'Basic', kind: 'UPGRADE',
            amount: 167, listPrice: 240, creditAmount: 73, billingPeriodDays: 30,
            createdAt: new Date('2026-10-20T00:00:00.000Z'), expiresAt: new Date('2026-10-23T00:00:00.000Z'),
            slipSubmittedAt: null, hasSlip: false, rejectReason: null, reviewedAt: null,
            buyer: {dormName: 'อาคาร A', ownerName: 'สมชาย เจ้าของหอ'},
            periodStart: null, periodEnd: null, fromPeriodEnd: new Date('2026-10-30T00:00:00.000Z'),
            paymentMethod: 'BANK_TRANSFER', activeReceiptNo: null,
        });
        expect(result.seller).toEqual(SELLER);
    });

    it('does not leak internal fields (slip path/bucket, submitter, tenant name) to the owner', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({slipPath: 'plan-purchases/ws-1/a.png', status: 'PENDING'}));

        const {order} = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(order.hasSlip).toBe(true);
        expect(order).not.toHaveProperty('slipPath');
        expect(order).not.toHaveProperty('slipBucket');
        expect(order).not.toHaveProperty('slipSha256');
        expect(order).not.toHaveProperty('submitterProfileId');
        expect(order).not.toHaveProperty('tenantName');
    });

    it('marks an AWAITING_PAYMENT order past its expiry as expired', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({expiresAt: new Date('2026-10-20T12:00:00.000Z')}));

        const {order} = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(order.isExpired).toBe(true);
    });

    it('answers an order of another tenant as not found and never reads the payment channel', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(null);

        await expect(orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'nope'})).rejects.toBeInstanceOf(TenantPlanPurchaseNotFoundError);
        expect(channels.findPaymentSetting).not.toHaveBeenCalled();
    });

    // ใบเสร็จรับเงิน — docs/feature/tenant/plan-purchase-receipt.md
    it('shows the buyer as the dorm the order was issued from and the owner who issued it', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({workSpaceName: 'หอพักสุขใจ'}));

        const {order} = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(profiles.findContactsByIds).toHaveBeenCalledWith(['owner-1']);
        expect(order.buyer).toEqual({dormName: 'หอพักสุขใจ', ownerName: 'สมชาย เจ้าของหอ'});
    });

    it('Rule E: an approved order carries the actual plan period stored at approval', async () => {
        const periodStart = new Date('2026-10-30T00:00:00.000Z');
        const periodEnd = new Date('2026-11-29T00:00:00.000Z');
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({status: 'APPROVED', periodStart, periodEnd}));

        const {order} = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(order).toMatchObject({periodStart, periodEnd});
    });

    it('Rule G: exposes the active receipt number of an approved order (not a voided one)', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({status: 'APPROVED'}));
        vi.mocked(receipts.listByPurchaseForWorkSpace).mockResolvedValueOnce([
            receipt({receiptNo: 'RC000004'}), receipt({receiptNo: 'RC000003', voidedAt: new Date()}),
        ]);

        const {order} = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(receipts.listByPurchaseForWorkSpace).toHaveBeenCalledWith('ws-1', 'purchase-1');
        expect(order.activeReceiptNo).toBe('RC000004');
    });

    it('Rule G: has no receipt number while the order is not approved and does not look one up', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({status: 'PENDING'}));

        const {order} = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(order.activeReceiptNo).toBeNull();
        expect(receipts.listByPurchaseForWorkSpace).not.toHaveBeenCalled();
    });
});
