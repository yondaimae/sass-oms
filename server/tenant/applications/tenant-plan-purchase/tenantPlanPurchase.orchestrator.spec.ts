import {describe, it, expect, vi, beforeEach, type Mock} from 'vitest';
import {QuotaOverage} from '@/server/tenant/domain/services/planQuotaFit.service';
import {TenantPlanPurchaseOrchestrator} from './tenantPlanPurchase.orchestrator';
import {ITenantRepository} from '@/server/tenant/domain/repositories/tenant.repository';
import {
    PlanChangeNotPayableError,
    PlanQuotaExceededError,
    PlanDowngradeNotAllowedError,
    PlanRenewalTooEarlyError,
    TenantNotFoundError,
    TenantPlanNotFoundError,
    TenantPlanNotPurchasableError,
    TenantPlanPurchasePendingExistsError,
    TenantUpdatePlanError,
} from '@/server/tenant/domain/errors/tenant.error';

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

const makeCommand = (overrides: Record<string, unknown> = {}) => ({
    workSpaceId: 'ws-1',
    tenantId: 'tenant-1',
    planId: 'Basic',
    actorId: 'actor-1',
    ...overrides,
});

const basicPlan = {id: 'Basic', price: 100, billingPeriodDays: 30, isPurchasable: true};
const starterPlan = {id: 'Starter', price: 200, billingPeriodDays: 30, isPurchasable: true};

// tenant ยังไม่เคยจ่ายเงินเลย (trial) — ไม่มีเวลาที่จ่ายไว้ให้ปกป้อง ทุกการซื้อเป็น NEW ราคาเต็มเสมอ
const trialSummary = {planId: 'FreeTrial', planName: 'Free Trial', status: 'TRIALING' as const, trialEndsAt: new Date('2026-10-01'), currentPeriodEnd: null};
const freeTrialPlan = {id: 'FreeTrial', price: 0, billingPeriodDays: 30, isPurchasable: false};

describe('TenantPlanPurchaseOrchestrator', () => {
    let repo: ITenantRepository;
    let quotaFit: { findOverages: Mock<(tenantId: string, planId: string) => Promise<QuotaOverage[]>> };
    let orchestrator: TenantPlanPurchaseOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        quotaFit = {findOverages: vi.fn().mockResolvedValue([])};
        orchestrator = new TenantPlanPurchaseOrchestrator(repo, quotaFit);
    });

    // ทดลองใช้ → ซื้อ Basic ครั้งแรก = NEW เสมอ (ไม่มีเวลาที่จ่ายไว้เหลือให้คำนวณส่วนลด)
    const happyPath = () => {
        vi.mocked(repo.findPlanById).mockImplementation(async (id: string) => (id === 'Basic' ? basicPlan : freeTrialPlan));
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(trialSummary);
        vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
        vi.mocked(repo.createPlanOrder).mockResolvedValueOnce({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});
    };

    // BR-14 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-14: a renewal order is priced at the locked price, and snapshots it as the order list price', async () => {
        vi.useFakeTimers().setSystemTime(new Date('2026-10-27T00:00:00.000Z'));
        try {
            vi.mocked(repo.findPlanById).mockResolvedValue(basicPlan); // ราคาปัจจุบัน 100
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-30T00:00:00.000Z'), planPrice: 79,
            });
            vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
            vi.mocked(repo.createPlanOrder).mockResolvedValueOnce({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});

            await orchestrator.execute(makeCommand());

            expect(repo.createPlanOrder).toHaveBeenCalledWith('ws-1', expect.objectContaining({
                kind: 'RENEWAL', amount: 79, listPrice: 79,
            }), expect.any(Date));
        } finally {
            vi.useRealTimers();
        }
    });

    it('BR-14: buying a different plan snapshots that plan current price', async () => {
        happyPath();

        await orchestrator.execute(makeCommand());

        expect(repo.createPlanOrder).toHaveBeenCalledWith('ws-1', expect.objectContaining({kind: 'NEW', amount: 100, listPrice: 100}), expect.any(Date));
    });

    // BR-37 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-37: refuses to issue an order for a plan whose quota is below current usage', async () => {
        happyPath();
        quotaFit.findOverages.mockResolvedValueOnce([{feature: 'users', current: 4, limit: 3}]);

        const error = await orchestrator.execute(makeCommand()).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(PlanQuotaExceededError);
        expect((error as PlanQuotaExceededError).overages).toEqual([{feature: 'users', current: 4, limit: 3}]);
        expect(quotaFit.findOverages).toHaveBeenCalledWith('tenant-1', 'Basic');
        expect(repo.createPlanOrder).not.toHaveBeenCalled();
    });

    it('BR-37: renewing the current plan is never blocked by quota (only a plan change is)', async () => {
        vi.useFakeTimers().setSystemTime(new Date('2026-10-27T00:00:00.000Z'));
        try {
            vi.mocked(repo.findPlanById).mockResolvedValue(basicPlan);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: new Date('2026-10-30T00:00:00.000Z'),
            });
            vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
            vi.mocked(repo.createPlanOrder).mockResolvedValueOnce({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});
            quotaFit.findOverages.mockResolvedValue([{feature: 'rooms', current: 144, limit: 10}]);

            await expect(orchestrator.execute(makeCommand())).resolves.toMatchObject({id: 'purchase-1'});
            expect(quotaFit.findOverages).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('BR-37: issues the order when current usage fits the new plan', async () => {
        happyPath();

        await expect(orchestrator.execute(makeCommand())).resolves.toEqual({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});
        expect(repo.createPlanOrder).toHaveBeenCalledTimes(1);
    });

    it('Rule E: throws TenantPlanNotFoundError when the planId does not exist', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(TenantPlanNotFoundError);
        expect(repo.createPlanOrder).not.toHaveBeenCalled();
    });

    it('Rule D: blocks purchasing a plan whose isPurchasable flag is false, without writing anything', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValueOnce({...basicPlan, id: 'Reference', price: 0, isPurchasable: false});
        await expect(orchestrator.execute(makeCommand({planId: 'Reference'})))
            .rejects.toBeInstanceOf(TenantPlanNotPurchasableError);
        expect(repo.createPlanOrder).not.toHaveBeenCalled();
    });

    it('APP-18 Rule A: issuing an order never touches the tenant plan, status or period', async () => {
        happyPath();
        await orchestrator.execute(makeCommand());
        expect(repo.createPlanOrder).toHaveBeenCalledTimes(1);
        expect(repo.updatePlan).not.toHaveBeenCalled();
    });

    it('APP-18 Rule E: rejects issuing a second order while one is AWAITING_PAYMENT or PENDING', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValueOnce(basicPlan);
        vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(true);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(TenantPlanPurchasePendingExistsError);
        expect(repo.hasOpenPlanPurchase).toHaveBeenCalledWith('ws-1', expect.any(Date));
        expect(repo.createPlanOrder).not.toHaveBeenCalled();
    });

    // security review #2 — เช็คก่อนหน้าผ่านแล้วแต่คำขอพร้อมกันอีกอันออกใบไปก่อน: repository ตรวจซ้ำใน transaction เดียวกับที่สร้าง
    it('Rule B: a concurrent request that already opened an order wins — this one is refused, not a second open order', async () => {
        happyPath();
        vi.mocked(repo.createPlanOrder).mockReset().mockResolvedValueOnce('OPEN_EXISTS');

        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(TenantPlanPurchasePendingExistsError);
    });

    it('creates the order with the same "now" it used for the open-order check', async () => {
        happyPath();
        await orchestrator.execute(makeCommand());

        const checkedAt = vi.mocked(repo.hasOpenPlanPurchase).mock.calls[0][1];
        expect(vi.mocked(repo.createPlanOrder).mock.calls[0][2]).toBe(checkedAt);
    });

    it('throws TenantNotFoundError when the caller workspace/tenant cannot be resolved for pricing', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValueOnce(basicPlan);
        vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(TenantNotFoundError);
        expect(repo.createPlanOrder).not.toHaveBeenCalled();
    });

    it('Rule T: charges the full price and records kind NEW on a tenant\'s very first paid purchase', async () => {
        happyPath();
        await orchestrator.execute(makeCommand());
        expect(repo.createPlanOrder).toHaveBeenCalledWith('ws-1', {
            planId: 'Basic', amount: 100, listPrice: 100, billingPeriodDays: 30, actorId: 'actor-1',
            kind: 'NEW', creditAmount: 0, fromPlanId: 'FreeTrial', fromPeriodEnd: null,
            expiresAt: expect.any(Date),
        }, expect.any(Date));
    });

    it('Rule T: never trusts client-supplied amount/kind/credit — always recomputes server-side', async () => {
        happyPath();
        await orchestrator.execute(makeCommand({amount: 1, kind: 'RENEWAL', creditAmount: 999}));
        const [, props] = vi.mocked(repo.createPlanOrder).mock.calls[0];
        expect(props.amount).toBe(100);
        expect(props.kind).toBe('NEW');
        expect(props.creditAmount).toBe(0);
    });

    it('Rule U: renews the current plan at full price and snapshots the old plan + period end', async () => {
        const now = new Date('2026-09-27T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            const currentPeriodEnd = new Date('2026-10-01T00:00:00.000Z'); // เหลือ 4 วัน — อยู่ในหน้าต่างต่ออายุ
            vi.mocked(repo.findPlanById).mockResolvedValueOnce(basicPlan);
            vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd,
            });
            vi.mocked(repo.createPlanOrder).mockResolvedValueOnce({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});

            await orchestrator.execute(makeCommand({planId: 'Basic'}));

            // findPlanById เรียกครั้งเดียว (ไม่ query ซ้ำเพราะแผนปัจจุบัน === แผนที่ซื้อ)
            expect(repo.findPlanById).toHaveBeenCalledTimes(1);
            expect(repo.createPlanOrder).toHaveBeenCalledWith('ws-1', expect.objectContaining({
                amount: 100, kind: 'RENEWAL', creditAmount: 0, fromPlanId: 'Basic', fromPeriodEnd: currentPeriodEnd,
            }), expect.any(Date));
        } finally {
            vi.useRealTimers();
        }
    });

    it('Rule U: refuses to renew the current plan too early', async () => {
        const now = new Date('2026-09-27T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            vi.mocked(repo.findPlanById).mockResolvedValueOnce(basicPlan);
            vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-20T00:00:00.000Z'), // เหลือ 23 วัน
            });

            await expect(orchestrator.execute(makeCommand({planId: 'Basic'})))
                .rejects.toBeInstanceOf(PlanRenewalTooEarlyError);
            expect(repo.createPlanOrder).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('Rule V: prices an upgrade as the new price minus the unused value of the old plan', async () => {
        const now = new Date('2026-09-27T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            vi.mocked(repo.findPlanById).mockImplementation(async (id: string) => (id === 'Starter' ? starterPlan : basicPlan));
            vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-07T00:00:00.000Z'), // เหลือ 10 วัน
            });
            vi.mocked(repo.createPlanOrder).mockResolvedValueOnce({id: 'purchase-2', tenantId: 'tenant-1', orderNo: 'PO000002'});

            await orchestrator.execute(makeCommand({planId: 'Starter'}));

            expect(repo.createPlanOrder).toHaveBeenCalledWith('ws-1', expect.objectContaining({
                planId: 'Starter', amount: 167, kind: 'UPGRADE', creditAmount: 33,
                fromPlanId: 'Basic', fromPeriodEnd: new Date('2026-10-07T00:00:00.000Z'),
            }), expect.any(Date));
        } finally {
            vi.useRealTimers();
        }
    });

    it('Rule W: blocks a downgrade while paid time remains', async () => {
        const now = new Date('2026-09-27T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            vi.mocked(repo.findPlanById).mockImplementation(async (id: string) => (id === 'Basic' ? basicPlan : starterPlan));
            vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Starter', planName: 'Starter', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-17T00:00:00.000Z'), // เหลือ 20 วัน
            });

            await expect(orchestrator.execute(makeCommand({planId: 'Basic'})))
                .rejects.toBeInstanceOf(PlanDowngradeNotAllowedError);
            expect(repo.createPlanOrder).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('Rule X: refuses a change that would need no payment', async () => {
        const now = new Date('2026-09-27T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            const cheapLongPlan = {id: 'CheapLong', price: 30, billingPeriodDays: 30, isPurchasable: true};
            const pricierPerDayLowTotal = {id: 'PricierPerDayLowTotal', price: 25, billingPeriodDays: 20, isPurchasable: true};
            vi.mocked(repo.findPlanById).mockImplementation(async (id: string) => (id === 'PricierPerDayLowTotal' ? pricierPerDayLowTotal : cheapLongPlan));
            vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'CheapLong', planName: 'CheapLong', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-26T00:00:00.000Z'), // เหลือ 29 วัน
            });

            await expect(orchestrator.execute(makeCommand({planId: 'PricierPerDayLowTotal'})))
                .rejects.toBeInstanceOf(PlanChangeNotPayableError);
            expect(repo.createPlanOrder).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('throws TenantUpdatePlanError when the order cannot be recorded', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValue(basicPlan);
        vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
        vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce(trialSummary);
        vi.mocked(repo.createPlanOrder).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(TenantUpdatePlanError);
    });

    it('APP-18: issues an AWAITING_PAYMENT order that expires 3 days later and returns its order number', async () => {
        const now = new Date('2026-10-20T03:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            happyPath();
            const result = await orchestrator.execute(makeCommand());

            expect(result).toEqual({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});
            const [, props] = vi.mocked(repo.createPlanOrder).mock.calls[0];
            expect(props.expiresAt).toEqual(new Date('2026-10-23T03:00:00.000Z'));
        } finally {
            vi.useRealTimers();
        }
    });

    it('APP-18 Rule H: snapshots the full plan price (listPrice) next to the net amount at issue time', async () => {
        const now = new Date('2026-09-27T00:00:00.000Z');
        vi.useFakeTimers().setSystemTime(now);
        try {
            vi.mocked(repo.findPlanById).mockImplementation(async (id: string) => (id === 'Starter' ? starterPlan : basicPlan));
            vi.mocked(repo.hasOpenPlanPurchase).mockResolvedValueOnce(false);
            vi.mocked(repo.findSummaryByWorkSpaceId).mockResolvedValueOnce({
                planId: 'Basic', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null,
                currentPeriodEnd: new Date('2026-10-07T00:00:00.000Z'),
            });
            vi.mocked(repo.createPlanOrder).mockResolvedValueOnce({id: 'purchase-2', tenantId: 'tenant-1', orderNo: 'PO000002'});

            await orchestrator.execute(makeCommand({planId: 'Starter'}));

            expect(repo.createPlanOrder).toHaveBeenCalledWith('ws-1', expect.objectContaining({listPrice: 200, amount: 167, creditAmount: 33}), expect.any(Date));
        } finally {
            vi.useRealTimers();
        }
    });
});
