import {describe, it, expect} from 'vitest';
import {
    ACTIVATE_TARGET,
    ActivateShopState,
    activateBakeryShopExitCode,
    planActivateBakeryShop,
} from './activateBakeryShop';

// B1 ข้อ A — ร้านเดียวไม่มีวันหมดอายุ — docs/feature/bakery/B1-skeleton-login-shop-settings.md
const trialTenant = () => ({
    id: 'tenant-1',
    status: 'TRIALING',
    planId: 'FreeTrial',
    trialEndsAt: new Date('2027-01-19T00:00:00.000Z'),
    currentPeriodEnd: new Date('2027-01-19T00:00:00.000Z'),
});

const state = (overrides: Partial<ActivateShopState> = {}): ActivateShopState => ({
    tenants: [trialTenant()],
    referencePlanExists: true,
    ...overrides,
});

describe('planActivateBakeryShop()', () => {
    it('Rule A: tenant ทดลองใช้ → ACTIVE ถึง 2099-12-31 แผน Reference และไม่มีวันจบทดลอง', () => {
        const work = planActivateBakeryShop(state());

        expect(work).toEqual({
            kind: 'update',
            tenantId: 'tenant-1',
            fields: ['status', 'planId', 'trialEndsAt', 'currentPeriodEnd'],
        });
        expect(ACTIVATE_TARGET).toEqual({
            status: 'ACTIVE',
            planId: 'Reference',
            trialEndsAt: null,
            currentPeriodEnd: new Date('2099-12-31T00:00:00.000Z'),
        });
        expect(activateBakeryShopExitCode(work, {expectNone: false})).toBe(0);
        expect(activateBakeryShopExitCode(work, {expectNone: true})).toBe(1);
    });

    it('Rule A: tenant ที่ ACTIVE ถึง 2099 แล้ว → ไม่มีอะไรต้องแก้ (expect-none ผ่าน)', () => {
        const work = planActivateBakeryShop(state({tenants: [{id: 'tenant-1', ...ACTIVATE_TARGET}]}));

        expect(work).toEqual({kind: 'none', tenantId: 'tenant-1'});
        expect(activateBakeryShopExitCode(work, {expectNone: true})).toBe(0);
    });

    it('Rule A: แก้เฉพาะ field ที่ยังไม่ตรง', () => {
        const work = planActivateBakeryShop(state({
            tenants: [{id: 'tenant-1', ...ACTIVATE_TARGET, trialEndsAt: new Date('2027-01-19T00:00:00.000Z')}],
        }));

        expect(work).toEqual({kind: 'update', tenantId: 'tenant-1', fields: ['trialEndsAt']});
    });

    it('Rule A: มี tenant มากกว่า 1 หรือไม่มีเลย → หยุดและไม่เขียน', () => {
        const many = planActivateBakeryShop(state({tenants: [trialTenant(), {...trialTenant(), id: 'tenant-2'}]}));
        const none = planActivateBakeryShop(state({tenants: []}));

        expect(many).toEqual({kind: 'blocked', reason: 'multiple-tenants', tenantCount: 2});
        expect(none).toEqual({kind: 'blocked', reason: 'no-tenant', tenantCount: 0});
        // หยุด = exit 1 เสมอ ไม่ว่าจะ --expect-none หรือไม่
        expect(activateBakeryShopExitCode(many, {expectNone: false})).toBe(1);
        expect(activateBakeryShopExitCode(none, {expectNone: false})).toBe(1);
    });

    it('Rule A: ไม่มีแผน Reference ในฐาน → หยุดและไม่เขียน', () => {
        const work = planActivateBakeryShop(state({referencePlanExists: false}));

        expect(work).toEqual({kind: 'blocked', reason: 'reference-plan-missing', tenantCount: 1});
        expect(activateBakeryShopExitCode(work, {expectNone: false})).toBe(1);
    });

    it('Rule A: planner (pure) คืนแผนและไม่เขียนอะไร', () => {
        const input = state();
        const snapshot = structuredClone(input);

        const work = planActivateBakeryShop(Object.freeze(input));

        expect(work.kind).toBe('update');
        expect(input).toEqual(snapshot);
    });
});
