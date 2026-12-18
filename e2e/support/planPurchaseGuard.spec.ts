import {describe, it, expect} from 'vitest';
import {PLAN_RENEWAL_WINDOW_DAYS} from '@/server/tenant/domain/services/planChangePricing.service';
import {assertRenewablePurchaseTenant, purchaseTestPeriodEnd} from './planPurchaseGuard';

// APP-18 E2E — spec ซื้อแผนแก้ tenant ของบัญชี E2E (วันสิ้นสุด + ใบสั่งซื้อ) จึงต้องแตะได้เฉพาะ tenant ที่ตั้งใจไว้ และต่ออายุแผนเดิมเท่านั้น
// ดู docs/fix/e2e/app18-plan-purchase-e2e.md
const tenant = {id: 'tenant-e2e', planId: 'Starter', status: 'ACTIVE', planIsPurchasable: true, planPrice: 240};
const valid = {tenant, mainTenantId: 'tenant-e2e'};

describe('assertRenewablePurchaseTenant', () => {
    it('allows the active tenant of the E2E account on a purchasable paid plan', () => {
        expect(() => assertRenewablePurchaseTenant(valid)).not.toThrow();
    });

    it('refuses when the tenant is missing or is not the E2E account tenant', () => {
        expect(() => assertRenewablePurchaseTenant({...valid, tenant: null})).toThrow();
        expect(() => assertRenewablePurchaseTenant({...valid, mainTenantId: 'other-tenant'})).toThrow(/not the E2E account/);
    });

    it('refuses a tenant that is not ACTIVE (a trial cannot be renewed — the spec never buys a different plan)', () => {
        expect(() => assertRenewablePurchaseTenant({...valid, tenant: {...tenant, status: 'TRIALING'}})).toThrow(/ACTIVE/);
    });

    it('refuses a plan that cannot be bought or is free', () => {
        expect(() => assertRenewablePurchaseTenant({...valid, tenant: {...tenant, planIsPurchasable: false}})).toThrow();
        expect(() => assertRenewablePurchaseTenant({...valid, tenant: {...tenant, planPrice: 0}})).toThrow();
    });
});

describe('purchaseTestPeriodEnd', () => {
    it('lands inside the renewal window so the renewal quote is allowed', () => {
        const now = new Date('2026-10-21T00:00:00.000Z');
        const end = purchaseTestPeriodEnd(now);
        const remainingDays = (end.getTime() - now.getTime()) / 86_400_000;
        expect(remainingDays).toBeGreaterThan(0);
        expect(remainingDays).toBeLessThanOrEqual(PLAN_RENEWAL_WINDOW_DAYS);
    });
});
