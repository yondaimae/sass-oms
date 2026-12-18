import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {TenantPlanPurchaseSlipAttachOrchestrator} from './tenantPlanPurchaseSlipAttach.orchestrator';
import {ITenantRepository, PlanPurchaseRecord} from '@/server/tenant/domain/repositories/tenant.repository';
import {IEventBus} from '@/server/share/events/domain/eventBus.interface';
import {IStorageRepository} from '@/server/tenant/domain/contracts/storage.repository';
import {PlanPurchaseSubmittedEvent} from '@/server/tenant/domain/events/planPurchaseSubmitted.event';
import {
    PlanOrderExpiredError,
    PlanOrderNotAwaitingPaymentError,
    TenantPlanPurchaseNotFoundError,
    TenantPlanPurchaseSlipInvalidError,
} from '@/server/tenant/domain/errors/tenant.error';
import {PLATFORM_SLIP_BUCKET} from '@/server/share/constants/storageBuckets';

// APP-18 — แนบสลิปเข้าใบสั่งซื้อ (docs/feature/launch/phase1-sales-launch.md § 3)
const NOW = new Date('2026-10-21T00:00:00.000Z');

const makeRepo = () => ({
    findPlanPurchaseByWorkSpaceId: vi.fn(),
    attachPlanPurchaseSlip: vi.fn(),
    isPlanPurchaseSlipReferenced: vi.fn().mockResolvedValue(false),
}) as unknown as ITenantRepository;

const SHA = 'a'.repeat(64);
const makeStorage = () => ({
    delete: vi.fn().mockResolvedValue(undefined),
    findUploadedObject: vi.fn().mockResolvedValue({sha256: SHA, scopeId: 'ws-1', claimedAt: null}),
    claimUpload: vi.fn().mockResolvedValue(true),
}) as unknown as IStorageRepository;

const makeEventBus = (): IEventBus => ({subscribe: vi.fn(), publish: vi.fn(), unsubscribe: vi.fn()});

const makeOrder = (overrides: Partial<PlanPurchaseRecord> = {}): PlanPurchaseRecord => ({
    id: 'purchase-1', orderNo: 'PO000001', tenantId: 'tenant-1', tenantName: 'Default', workSpaceId: 'ws-1',
    workSpaceNames: ['อาคาร A'], planId: 'Basic', planName: 'Basic', amount: 120, listPrice: 120, billingPeriodDays: 30,
    status: 'AWAITING_PAYMENT', slipPath: null, slipBucket: PLATFORM_SLIP_BUCKET, slipSha256: null, note: null, submitterProfileId: 'owner-1',
    createdAt: new Date('2026-10-20T00:00:00.000Z'), expiresAt: new Date('2026-10-23T00:00:00.000Z'), slipSubmittedAt: null,
    reviewedAt: null, rejectReason: null, kind: 'NEW', creditAmount: 0, fromPlanId: 'FreeTrial', fromPlanName: 'Free Trial', fromPeriodEnd: null,
    workSpaceName: null, periodStart: null, periodEnd: null,
    ...overrides,
});

const command = (overrides: Record<string, unknown> = {}) => ({
    workSpaceId: 'ws-1', purchaseId: 'purchase-1', slipUrl: 'plan-purchases/ws-1/1700000000-abc.png',
    note: 'โอนจากบัญชีบริษัท', actorId: 'owner-1', ...overrides,
});

describe('TenantPlanPurchaseSlipAttachOrchestrator', () => {
    let repo: ITenantRepository;
    let eventBus: IEventBus;
    let storage: IStorageRepository;
    let orchestrator: TenantPlanPurchaseSlipAttachOrchestrator;

    beforeEach(() => {
        vi.useFakeTimers().setSystemTime(NOW);
        repo = makeRepo();
        eventBus = makeEventBus();
        storage = makeStorage();
        orchestrator = new TenantPlanPurchaseSlipAttachOrchestrator(repo, eventBus, storage);
    });
    afterEach(() => vi.useRealTimers());

    it('Rule C: owner can attach a slip later to an AWAITING_PAYMENT order — it moves to PENDING review', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder());
        vi.mocked(repo.attachPlanPurchaseSlip).mockResolvedValueOnce(true);

        const result = await orchestrator.execute(command());

        expect(repo.findPlanPurchaseByWorkSpaceId).toHaveBeenCalledWith('ws-1', 'purchase-1');
        expect(repo.attachPlanPurchaseSlip).toHaveBeenCalledWith('purchase-1', {
            slipPath: 'plan-purchases/ws-1/1700000000-abc.png', slipBucket: PLATFORM_SLIP_BUCKET, note: 'โอนจากบัญชีบริษัท', slipSha256: SHA,
        }, NOW);
        expect(result).toEqual({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});
    });

    it('notifies the platform admins only when the slip is attached (not when the order is issued)', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({amount: 167}));
        vi.mocked(repo.attachPlanPurchaseSlip).mockResolvedValueOnce(true);

        await orchestrator.execute(command());

        const event = vi.mocked(eventBus.publish).mock.calls[0][0] as PlanPurchaseSubmittedEvent;
        expect(event).toBeInstanceOf(PlanPurchaseSubmittedEvent);
        expect(event).toMatchObject({purchaseId: 'purchase-1', tenantId: 'tenant-1', amount: 167, submitterProfileId: 'owner-1'});
    });

    it('Rule D: rejects slip attach on an expired order without writing anything', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({expiresAt: new Date('2026-10-20T23:59:59.000Z')}));

        await expect(orchestrator.execute(command())).rejects.toBeInstanceOf(PlanOrderExpiredError);
        expect(repo.attachPlanPurchaseSlip).not.toHaveBeenCalled();
        expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it.each(['PENDING', 'APPROVED', 'REJECTED', 'CANCELED'] as const)('rejects attaching to a %s order', async (status) => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({status}));

        await expect(orchestrator.execute(command())).rejects.toBeInstanceOf(PlanOrderNotAwaitingPaymentError);
        expect(repo.attachPlanPurchaseSlip).not.toHaveBeenCalled();
    });

    it('loses the race cleanly when the order changed between read and write (cancel/expiry)', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder());
        vi.mocked(repo.attachPlanPurchaseSlip).mockResolvedValueOnce(false);

        await expect(orchestrator.execute(command())).rejects.toBeInstanceOf(PlanOrderNotAwaitingPaymentError);
        expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it('answers an order of another tenant as not found', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(null);

        await expect(orchestrator.execute(command())).rejects.toBeInstanceOf(TenantPlanPurchaseNotFoundError);
    });

    it.each([
        ['another workspace', 'plan-purchases/ws-OTHER/1700000000-abc.png'],
        ['the rent-slip folder', 'payments/ws-1/1700000000-abc.png'],
        ['a path that only shares the workspace id prefix', 'plan-purchases/ws-10/1700000000-abc.png'],
        ['a traversal attempt', 'plan-purchases/ws-1/../ws-OTHER/x.png'],
    ])('Rule I: slip path from another workspace is rejected (%s)', async (_label, slipUrl) => {
        await expect(orchestrator.execute(command({slipUrl}))).rejects.toBeInstanceOf(TenantPlanPurchaseSlipInvalidError);
        expect(repo.findPlanPurchaseByWorkSpaceId).not.toHaveBeenCalled();
        expect(repo.attachPlanPurchaseSlip).not.toHaveBeenCalled();
        // security review #1 — path ที่ไม่ใช่ของผู้เรียกต้องไม่ถูกลบ (เดิม action ลบทุก path ที่แนบไม่สำเร็จ)
        expect(storage.delete).not.toHaveBeenCalled();
    });

    // security review #1 — ไฟล์ที่เพิ่งอัปโหลดแล้วแนบไม่สำเร็จถูกลบ (ไม่ทิ้งไฟล์ลอย) แต่ไม่แตะไฟล์ที่ใบไหนอ้างถึงอยู่ (หลักฐานการชำระ)
    it.each([
        ['the order is expired', () => vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({expiresAt: new Date('2026-10-20T00:00:00.000Z')}))],
        ['the order is not found', () => vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(null)],
        ['the order lost the race', () => {
            vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder());
            vi.mocked(repo.attachPlanPurchaseSlip).mockResolvedValueOnce(false);
        }],
    ])('deletes the caller\'s own unreferenced upload when attaching fails (%s)', async (_label, arrange) => {
        arrange();
        await expect(orchestrator.execute(command())).rejects.toThrow();
        expect(repo.isPlanPurchaseSlipReferenced).toHaveBeenCalledWith('plan-purchases/ws-1/1700000000-abc.png');
        expect(storage.delete).toHaveBeenCalledWith('plan-purchases/ws-1/1700000000-abc.png', PLATFORM_SLIP_BUCKET);
    });

    it('never deletes an own slip that an order already references (evidence of a past payment)', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(null);
        vi.mocked(repo.isPlanPurchaseSlipReferenced).mockResolvedValueOnce(true);

        await expect(orchestrator.execute(command())).rejects.toBeInstanceOf(TenantPlanPurchaseNotFoundError);
        expect(storage.delete).not.toHaveBeenCalled();
    });

    it('keeps the original error when the cleanup itself fails', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(null);
        vi.mocked(storage.delete).mockRejectedValueOnce(new Error('storage down'));

        await expect(orchestrator.execute(command())).rejects.toBeInstanceOf(TenantPlanPurchaseNotFoundError);
    });

    it('does not delete anything when the slip is attached', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder());
        vi.mocked(repo.attachPlanPurchaseSlip).mockResolvedValueOnce(true);

        await orchestrator.execute(command());
        expect(storage.delete).not.toHaveBeenCalled();
    });

    it('still succeeds when publishing the notification fails after the slip is attached', async () => {
        vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder());
        vi.mocked(repo.attachPlanPurchaseSlip).mockResolvedValueOnce(true);
        vi.mocked(eventBus.publish).mockRejectedValueOnce(new Error('smtp down'));

        await expect(orchestrator.execute(command())).resolves.toEqual({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});
    });

    // A5/A6 — docs/fix/security/slip-upload-abuse.md
    describe('upload record (A5/A6)', () => {
        it('Rule G: refuses a slip path that was never uploaded through the server — nothing attached, nothing deleted', async () => {
            vi.mocked(storage.findUploadedObject).mockResolvedValueOnce(null);

            await expect(orchestrator.execute(command())).rejects.toBeInstanceOf(TenantPlanPurchaseSlipInvalidError);
            expect(storage.findUploadedObject).toHaveBeenCalledWith('plan-purchases/ws-1/1700000000-abc.png', PLATFORM_SLIP_BUCKET);
            expect(repo.attachPlanPurchaseSlip).not.toHaveBeenCalled();
            expect(storage.delete).not.toHaveBeenCalled();
        });

        it('Rule G: refuses a recorded file that another workspace uploaded', async () => {
            vi.mocked(storage.findUploadedObject).mockResolvedValueOnce({sha256: SHA, scopeId: 'ws-OTHER', claimedAt: null});

            await expect(orchestrator.execute(command())).rejects.toBeInstanceOf(TenantPlanPurchaseSlipInvalidError);
            expect(repo.attachPlanPurchaseSlip).not.toHaveBeenCalled();
        });

        it('Rule H: claims the upload once the slip is attached, so the cleanup job never removes it', async () => {
            vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder());
            vi.mocked(repo.attachPlanPurchaseSlip).mockResolvedValueOnce(true);

            await orchestrator.execute(command());

            expect(storage.claimUpload).toHaveBeenCalledWith('plan-purchases/ws-1/1700000000-abc.png', PLATFORM_SLIP_BUCKET, NOW);
        });

        it('Rule H: a failed claim does not fail an attach that already succeeded (the cleanup job still checks references)', async () => {
            vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder());
            vi.mocked(repo.attachPlanPurchaseSlip).mockResolvedValueOnce(true);
            vi.mocked(storage.claimUpload).mockRejectedValueOnce(new Error('db down'));

            await expect(orchestrator.execute(command())).resolves.toEqual({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});
            expect(eventBus.publish).toHaveBeenCalled();
        });

        it('Rule H: does not claim an upload whose attach failed', async () => {
            vi.mocked(repo.findPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(makeOrder({status: 'PENDING'}));

            await expect(orchestrator.execute(command())).rejects.toBeInstanceOf(PlanOrderNotAwaitingPaymentError);
            expect(storage.claimUpload).not.toHaveBeenCalled();
        });
    });
});
