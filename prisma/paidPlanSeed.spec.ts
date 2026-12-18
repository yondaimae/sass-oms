import {describe, it, expect} from 'vitest';
import {PaidPlanSeedState, PaidPlanSeedTarget, paidPlanSeedExitCode, paidPlanSeedPending, planPaidPlanSeed} from './paidPlanSeed';

// ทำแผนที่ซื้อได้ใน DB ให้ตรงแคตตาล็อก — docs/feature/ops/seed-paid-plans.md
const target: PaidPlanSeedTarget = {
    plans: [
        {id: 'Basic', name: 'Basic', price: 99, billingPeriodDays: 30, isPurchasable: true},
        {id: 'Pro', name: 'Pro', price: 899, billingPeriodDays: 30, isPurchasable: true},
    ],
    planFeatures: [
        {planId: 'Basic', featureKey: 'room_management'},
        {planId: 'Pro', featureKey: 'room_management'},
    ],
    limits: [
        {planId: 'Basic', featureKey: 'room_management', value: 10, unit: 'room'},
        {planId: 'Pro', featureKey: 'room_management', value: 100, unit: 'room'},
    ],
};

const matching = (): PaidPlanSeedState => ({
    featureKeys: ['room_management'],
    plans: target.plans.map((plan) => ({...plan, deleted: false})),
    planFeatures: target.planFeatures.map((link) => ({...link, deleted: false})),
    limits: target.limits.map((limit) => ({...limit, deleted: false})),
});

describe('planPaidPlanSeed()', () => {
    it('Rule A: creates every catalog plan, plan feature and limit that the database does not have', () => {
        const state = matching();
        state.plans = state.plans.filter((plan) => plan.id !== 'Pro');
        state.planFeatures = state.planFeatures.filter((link) => link.planId !== 'Pro');
        state.limits = state.limits.filter((limit) => limit.planId !== 'Pro');

        const work = planPaidPlanSeed(state, target);
        expect(work.plans).toEqual([{id: 'Pro', action: 'create', fields: []}]);
        expect(work.planFeatures).toEqual([{planId: 'Pro', featureKey: 'room_management', action: 'create'}]);
        expect(work.limits).toEqual([
            {planId: 'Pro', featureKey: 'room_management', action: 'create', from: null, to: {value: 100, unit: 'room'}},
        ]);
        expect(work.missingFeatures).toEqual([]);
    });

    it('Rule B: updates only the plan fields and limits that differ from the catalog', () => {
        const state = matching();
        state.plans[0] = {...state.plans[0], price: 120, isPurchasable: false};
        state.limits[1] = {...state.limits[1], value: 50};

        const work = planPaidPlanSeed(state, target);
        expect(work.plans).toEqual([{id: 'Basic', action: 'update', fields: ['price', 'isPurchasable']}]);
        expect(work.planFeatures).toEqual([]);
        expect(work.limits).toEqual([
            {planId: 'Pro', featureKey: 'room_management', action: 'update', from: {value: 50, unit: 'room'}, to: {value: 100, unit: 'room'}},
        ]);
    });

    it('Rule C: restores soft-deleted plans, plan features and limits', () => {
        const state = matching();
        state.plans[1] = {...state.plans[1], deleted: true};
        state.planFeatures[1] = {...state.planFeatures[1], deleted: true};
        state.limits[0] = {...state.limits[0], deleted: true};

        const work = planPaidPlanSeed(state, target);
        expect(work.plans).toEqual([{id: 'Pro', action: 'update', fields: ['deletedAt']}]);
        expect(work.planFeatures).toEqual([{planId: 'Pro', featureKey: 'room_management', action: 'restore'}]);
        expect(work.limits).toEqual([
            {planId: 'Basic', featureKey: 'room_management', action: 'restore', from: {value: 10, unit: 'room'}, to: {value: 10, unit: 'room'}},
        ]);
    });

    it('Rule D: plans no work when the database already matches the catalog', () => {
        const work = planPaidPlanSeed(matching(), target);
        expect(work).toEqual({plans: [], planFeatures: [], limits: [], missingFeatures: []});
        expect(paidPlanSeedPending(work)).toBe(false);
    });

    it('Rule E: ignores plans outside the catalog (FreeTrial, Reference)', () => {
        const state = matching();
        state.plans.push({id: 'FreeTrial', name: 'Free Trial', price: 0, billingPeriodDays: 30, isPurchasable: false, deleted: false});
        state.planFeatures.push({planId: 'Reference', featureKey: 'room_management', deleted: true});
        state.limits.push({planId: 'FreeTrial', featureKey: 'room_management', value: 100, unit: 'room', deleted: false});

        expect(paidPlanSeedPending(planPaidPlanSeed(state, target))).toBe(false);
    });

    it('Rule F: reports catalog features missing from the database instead of creating them', () => {
        const state = {...matching(), featureKeys: []};
        const work = planPaidPlanSeed(state, target);
        expect(work.missingFeatures).toEqual(['room_management']);
    });

    it('exits non-zero when a feature is missing, and on --expect-none when work is left', () => {
        const none = planPaidPlanSeed(matching(), target);
        const pending = planPaidPlanSeed({...matching(), plans: []}, target);
        const missing = planPaidPlanSeed({...matching(), featureKeys: []}, target);

        expect(paidPlanSeedExitCode(none, {expectNone: true})).toBe(0);
        expect(paidPlanSeedExitCode(pending, {expectNone: false})).toBe(0);
        expect(paidPlanSeedExitCode(pending, {expectNone: true})).toBe(1);
        expect(paidPlanSeedExitCode(missing, {expectNone: false})).toBe(1);
    });
});
