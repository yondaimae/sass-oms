import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanUpdateOrchestrator} from './tenantPlanUpdate.orchestrator';
import {ITenantRepository} from '@/server/tenant/domain/repositories/tenant.repository';
import {ReferencePlanCapReachedError, TenantPlanNotFoundError, TenantUpdatePlanError} from '@/server/tenant/domain/errors/tenant.error';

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

describe('TenantPlanUpdateOrchestrator', () => {
    let repo: ITenantRepository;
    let orchestrator: TenantPlanUpdateOrchestrator;

    const plan = (isPurchasable: boolean) => ({id: 'p', price: 100, billingPeriodDays: 30, isPurchasable});

    beforeEach(() => {
        repo = makeRepo();
        vi.mocked(repo.findPlanById).mockResolvedValue(plan(true));
        orchestrator = new TenantPlanUpdateOrchestrator(repo);
    });

    it('Rule H: sets status to ACTIVE and computes a new currentPeriodEnd on manual plan update', async () => {
        vi.mocked(repo.updatePlan).mockResolvedValueOnce({id: 'tenant-1'});
        const before = Date.now();

        await orchestrator.execute({tenantId: 'tenant-1', planId: 'Starter', periodDays: 30});

        const after = Date.now();
        expect(repo.updatePlan).toHaveBeenCalledTimes(1);
        const [tenantId, props] = vi.mocked(repo.updatePlan).mock.calls[0];
        expect(tenantId).toBe('tenant-1');
        expect(props.planId).toBe('Starter');
        expect(props.status).toBe('ACTIVE');
        const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
        expect(props.currentPeriodEnd!.getTime()).toBeGreaterThanOrEqual(before + THIRTY_DAYS_MS);
        expect(props.currentPeriodEnd!.getTime()).toBeLessThanOrEqual(after + THIRTY_DAYS_MS);
    });

    it('defaults periodDays to 30 when not provided', async () => {
        vi.mocked(repo.updatePlan).mockResolvedValueOnce({id: 'tenant-1'});
        const before = Date.now();

        await orchestrator.execute({tenantId: 'tenant-1', planId: 'Basic'});

        const after = Date.now();
        const [, props] = vi.mocked(repo.updatePlan).mock.calls[0];
        const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
        expect(props.currentPeriodEnd!.getTime()).toBeGreaterThanOrEqual(before + THIRTY_DAYS_MS);
        expect(props.currentPeriodEnd!.getTime()).toBeLessThanOrEqual(after + THIRTY_DAYS_MS);
    });

    it('throws TenantUpdatePlanError when the repository returns null', async () => {
        vi.mocked(repo.updatePlan).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({tenantId: 'tenant-1', planId: 'Starter'}))
            .rejects.toBeInstanceOf(TenantUpdatePlanError);
    });

    it('returns the tenant id on success', async () => {
        vi.mocked(repo.updatePlan).mockResolvedValueOnce({id: 'tenant-1'});
        const id = await orchestrator.execute({tenantId: 'tenant-1', planId: 'Starter'});
        expect(id).toBe('tenant-1');
    });

    it('Rule E: activating another non-purchasable internal plan sets no currentPeriodEnd — it never expires', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValue(plan(false));
        vi.mocked(repo.updatePlan).mockResolvedValueOnce({id: 'tenant-1'});

        await orchestrator.execute({tenantId: 'tenant-1', planId: 'Internal'});

        const [, props] = vi.mocked(repo.updatePlan).mock.calls[0];
        expect(props.status).toBe('ACTIVE');
        expect(props.currentPeriodEnd).toBeNull();
    });

    it('Rule E: an explicit periodDays still gives a non-purchasable plan an end date', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValue(plan(false));
        vi.mocked(repo.updatePlan).mockResolvedValueOnce({id: 'tenant-1'});

        await orchestrator.execute({tenantId: 'tenant-1', planId: 'Internal', periodDays: 60});

        const [, props] = vi.mocked(repo.updatePlan).mock.calls[0];
        expect(props.currentPeriodEnd).toBeInstanceOf(Date);
    });

    it('throws TenantPlanNotFoundError when the plan does not exist', async () => {
        vi.mocked(repo.findPlanById).mockResolvedValue(null);
        await expect(orchestrator.execute({tenantId: 'tenant-1', planId: 'Nope'}))
            .rejects.toBeInstanceOf(TenantPlanNotFoundError);
        expect(repo.updatePlan).not.toHaveBeenCalled();
    });

    // BR-80 — docs/fix/business-rules/phase1-br-fixes.md
    describe('BR-80 Reference plan', () => {
        const reference = {id: 'Reference', price: 0, billingPeriodDays: 365, isPurchasable: false};

        beforeEach(() => {
            vi.mocked(repo.findPlanById).mockResolvedValue(reference);
            vi.mocked(repo.updatePlan).mockResolvedValue({id: 'tenant-1'});
        });

        it('BR-80: a Reference dorm gets a 12-month period with an end date (not unlimited)', async () => {
            vi.mocked(repo.countTenantsOnPlan).mockResolvedValueOnce(3);
            const before = Date.now();

            await orchestrator.execute({tenantId: 'tenant-1', planId: 'Reference'});

            const end = vi.mocked(repo.updatePlan).mock.calls[0][1].currentPeriodEnd!;
            expect(end.getTime()).toBeGreaterThanOrEqual(before + 365 * 24 * 60 * 60 * 1000);
            expect(end.getTime()).toBeLessThanOrEqual(Date.now() + 365 * 24 * 60 * 60 * 1000);
        });

        it('BR-80: refuses an 11th Reference tenant once 10 already use the plan', async () => {
            vi.mocked(repo.countTenantsOnPlan).mockResolvedValueOnce(10);

            await expect(orchestrator.execute({tenantId: 'tenant-11', planId: 'Reference'})).rejects.toBeInstanceOf(ReferencePlanCapReachedError);
            expect(repo.countTenantsOnPlan).toHaveBeenCalledWith('Reference', 'tenant-11');
            expect(repo.updatePlan).not.toHaveBeenCalled();
        });

        it('BR-80: the 10th Reference tenant is still allowed', async () => {
            vi.mocked(repo.countTenantsOnPlan).mockResolvedValueOnce(9);
            await expect(orchestrator.execute({tenantId: 'tenant-10', planId: 'Reference'})).resolves.toBe('tenant-1');
        });

        it('BR-80: re-applying Reference to a tenant already on it does not count it against the cap', async () => {
            vi.mocked(repo.countTenantsOnPlan).mockResolvedValueOnce(9); // repository ไม่นับ tenant ตัวเอง
            await orchestrator.execute({tenantId: 'tenant-1', planId: 'Reference'});
            expect(repo.countTenantsOnPlan).toHaveBeenCalledWith('Reference', 'tenant-1');
        });
    });
});
