import {describe, it, expect} from 'vitest';
import {planPriceChanges, priceCheckExitCode} from './planPriceUpdate';

// Rule E — สคริปต์รันซ้ำได้ แก้แค่ราคา ดู docs/feature/tenant/plan-price-charm-2026-11.md
const catalog = [
    {id: 'Basic', price: 99},
    {id: 'Starter', price: 199},
    {id: 'Growth', price: 499},
    {id: 'Pro', price: 899},
];

describe('planPriceChanges()', () => {
    it('Rule E: lists old -> new price only for plans whose price differs', () => {
        const rows = [{id: 'Basic', price: 120}, {id: 'Starter', price: 240}, {id: 'Growth', price: 499}, {id: 'Pro', price: 950}];
        expect(planPriceChanges(rows, catalog)).toEqual({
            changes: [{id: 'Basic', from: 120, to: 99}, {id: 'Starter', from: 240, to: 199}, {id: 'Pro', from: 950, to: 899}],
            missing: [],
        });
    });

    it('Rule E: plans no change when every plan already has the catalog price', () => {
        expect(planPriceChanges(catalog.map((plan) => ({...plan})), catalog)).toEqual({changes: [], missing: []});
    });

    it('Rule E: reports a catalog plan missing from the database instead of creating it', () => {
        const rows = [{id: 'Basic', price: 120}, {id: 'Starter', price: 199}];
        expect(planPriceChanges(rows, catalog)).toEqual({changes: [{id: 'Basic', from: 120, to: 99}], missing: ['Growth', 'Pro']});
    });

    it('Rule E: ignores plans outside the catalog (Free Trial, Reference)', () => {
        const rows = [...catalog, {id: 'FreeTrial', price: 0}, {id: 'Reference', price: 0}];
        expect(planPriceChanges(rows, catalog)).toEqual({changes: [], missing: []});
    });

    // docs/feature/ops/data-script-runner.md Rule E — dry-run ซ้ำหลัง apply
    it('exits non-zero on --expect-none when a plan price still differs or is missing', () => {
        const pending = {changes: [{id: 'Basic', from: 120, to: 99}], missing: []};
        expect(priceCheckExitCode(pending, {expectNone: true})).toBe(1);
        expect(priceCheckExitCode({changes: [], missing: ['Pro']}, {expectNone: true})).toBe(1);
        expect(priceCheckExitCode({changes: [], missing: []}, {expectNone: true})).toBe(0);
    });

    it('keeps a plain dry-run successful with changes pending, but always fails on a missing plan', () => {
        expect(priceCheckExitCode({changes: [{id: 'Basic', from: 120, to: 99}], missing: []}, {expectNone: false})).toBe(0);
        expect(priceCheckExitCode({changes: [], missing: ['Pro']}, {expectNone: false})).toBe(1);
    });
});
