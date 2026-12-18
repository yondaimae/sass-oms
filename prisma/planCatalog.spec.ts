import {describe, it, expect} from 'vitest';
import {FEATURES, PAID_PLANS, paidPlanFeatureRows, paidPlanLimitRows, paidPlanRows, referencePlanLimitRows, referencePlanRow} from './planCatalog';
import {TenantLimitEvaluationService} from '@/server/tenant/domain/services/tenantLimitEvaluation.service';
import {evaluatePlanChange} from '@/server/tenant/domain/services/planChangePricing.service';

// APP-03 — docs/feature/launch/phase1-sales-launch.md § 4 (ราคา/โควตาตาม docs/backlog/backlog.md § Pricing)
const plan = (id: string) => PAID_PLANS.find((p) => p.id === id)!;
const limitOf = (planId: string, featureKey: string) =>
    paidPlanLimitRows().find((row) => row.planId === planId && row.featureKey === featureKey)?.value ?? null;

const activeCtx = (planLimitValue: number | null) => ({
    status: 'ACTIVE' as const,
    trialEndsAt: null,
    currentPeriodEnd: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    overrideAllowed: null,
    overrideValue: null,
    planLimitValue,
});

describe('paid plan catalog', () => {
    it('Rule A: prices the paid plans at 99/199/499/899 baht per 30 days (charm pricing 6 Nov 2026)', () => {
        expect(paidPlanRows().map(({id, price, billingPeriodDays, isPurchasable}) => ({id, price, billingPeriodDays, isPurchasable})))
            .toEqual([
                {id: 'Basic', price: 99, billingPeriodDays: 30, isPurchasable: true},
                {id: 'Starter', price: 199, billingPeriodDays: 30, isPurchasable: true},
                {id: 'Growth', price: 499, billingPeriodDays: 30, isPurchasable: true},
                {id: 'Pro', price: 899, billingPeriodDays: 30, isPurchasable: true},
            ]);
    });

    it('Rule A: every paid plan, including Growth and Pro, has every feature', () => {
        const featureKeys = FEATURES.map((feature) => feature.key).sort();
        for (const {id} of PAID_PLANS) {
            const keys = paidPlanFeatureRows().filter((row) => row.planId === id).map((row) => row.featureKey).sort();
            expect(keys, id).toEqual(featureKeys);
        }
    });

    it('sets room / workspace / user quotas per plan', () => {
        const quotas = PAID_PLANS.map(({id}) => ({
            id,
            room: limitOf(id, 'room_management'),
            workspace: limitOf(id, 'workspace_management'),
            user: limitOf(id, 'user_management'),
        }));
        expect(quotas).toEqual([
            {id: 'Basic', room: 10, workspace: 1, user: 3},
            {id: 'Starter', room: 20, workspace: 1, user: 3},
            {id: 'Growth', room: 50, workspace: 2, user: 5},
            {id: 'Pro', room: 100, workspace: 5, user: 10},
        ]);
    });

    it('Rule B: a 35-room dorm on Growth can grow to 50 rooms but not 51', () => {
        const service = new TenantLimitEvaluationService();
        const ctx = activeCtx(limitOf('Growth', 'room_management'));

        expect(service.evaluate(ctx, 35, 15)).toEqual({allowed: true});
        expect(service.evaluate(ctx, 50, 1)).toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
    });

    it('Rule D: Growth can open a 2nd workspace, Basic cannot', () => {
        const service = new TenantLimitEvaluationService();

        expect(service.evaluate(activeCtx(limitOf('Growth', 'workspace_management')), 1, 1)).toEqual({allowed: true});
        expect(service.evaluate(activeCtx(limitOf('Basic', 'workspace_management')), 1, 1))
            .toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
    });

    it('Rule E: Starter → Growth → Pro are upgrades and Growth → Starter is a downgrade', () => {
        const now = new Date('2026-11-01T00:00:00Z');
        const currentPeriodEnd = new Date('2026-11-16T00:00:00Z');
        const change = (from: string, to: string) => evaluatePlanChange({
            current: {planId: from, price: plan(from).price, periodDays: 30, currentPeriodEnd},
            target: {planId: to, price: plan(to).price, periodDays: 30},
            now,
        });

        expect(change('Starter', 'Growth')).toMatchObject({allowed: true, kind: 'UPGRADE', creditAmount: 99, amountDue: 400});
        expect(change('Growth', 'Pro')).toMatchObject({allowed: true, kind: 'UPGRADE'});
        expect(change('Growth', 'Starter')).toEqual({allowed: false, reason: 'DOWNGRADE_NOT_ALLOWED'});
    });
});

// docs/Business Rules CodeNormal Dorm (Phase 1 เปิดขาย).md — หัวข้อ 2
describe('Phase 1 business rules — plans (§2)', () => {
    it('BR-13: no self-serve plan goes above 100 rooms — bigger dorms talk to us', () => {
        expect(Math.max(...PAID_PLANS.map((p) => limitOf(p.id, 'room_management') ?? Infinity))).toBe(100);
    });

    it('BR-16: every plan is billed per 30 days — there is no yearly plan yet', () => {
        expect(PAID_PLANS.every((p) => p.billingPeriodDays === 30)).toBe(true);
    });

    it('BR-12: a full plan refuses one more room, user or dorm until the customer upgrades', () => {
        const service = new TenantLimitEvaluationService();
        const full = (featureKey: string, count: number) =>
            service.evaluate(activeCtx(limitOf('Basic', featureKey)), count, 1);

        expect(full('room_management', 10)).toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
        expect(full('user_management', 3)).toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
        expect(full('workspace_management', 1)).toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
        expect(service.evaluate(activeCtx(limitOf('Starter', 'room_management')), 10, 1)).toEqual({allowed: true});
    });
});

// BR-80 — docs/fix/business-rules/phase1-br-fixes.md
describe('Reference plan catalog', () => {
    it('BR-80: is free, not purchasable, and runs for a 12-month period', () => {
        expect(referencePlanRow()).toEqual({id: 'Reference', name: 'Reference', price: 0, billingPeriodDays: 365, isPurchasable: false});
    });

    it('BR-80: gets 100 rooms, 5 dorms and 10 users', () => {
        expect(referencePlanLimitRows()).toEqual([
            {planId: 'Reference', featureKey: 'room_management', value: 100, unit: 'room'},
            {planId: 'Reference', featureKey: 'workspace_management', value: 5, unit: 'workspace'},
            {planId: 'Reference', featureKey: 'user_management', value: 10, unit: 'user'},
        ]);
    });
});
