import {describe, it, expect} from 'vitest';
import {
    evaluateExpiryReminder,
    evaluateTenantEffectiveStatus,
    evaluateTenantNotice,
    isTenantEffectivelyExpired,
} from './tenantStatusEvaluation.service';
import {computeNextPeriodEnd} from './planPeriod.service';
import {evaluatePlanChange} from './planChangePricing.service';
import {extendOnReject, isOrderExpired, orderExpiresAt} from './planPurchaseOrder.service';

// กติกาฝั่งลูกค้าของแพลตฟอร์ม ตาม "docs/Business Rules CodeNormal Dorm (Phase 1 เปิดขาย).md" — ชื่อ test ขึ้นต้นด้วยรหัส BR
// ของเอกสารนั้น (หัวข้อ 1, 3, 4) เพื่อเทียบกลับได้ทีละข้อ
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-11-10T00:00:00Z');
const daysFromNow = (days: number) => new Date(NOW.getTime() + days * DAY);

const trial = (trialEndsAt: Date) => ({status: 'TRIALING' as const, trialEndsAt, currentPeriodEnd: null});
const paid = (currentPeriodEnd: Date) => ({status: 'ACTIVE' as const, trialEndsAt: null, currentPeriodEnd});

const STARTER = {planId: 'Starter', price: 199, periodDays: 30};
const GROWTH = {planId: 'Growth', price: 499, periodDays: 30};

describe('Phase 1 business rules — trial (§1)', () => {
    it('BR-03: a trial is usable until its end date', () => {
        expect(evaluateTenantEffectiveStatus(trial(daysFromNow(1)), NOW.getTime())).toBe('TRIALING');
        expect(isTenantEffectivelyExpired(trial(daysFromNow(1)), NOW.getTime())).toBe(false);
    });

    it('BR-05: warns when 3 days or fewer of the trial are left, not before', () => {
        expect(evaluateTenantNotice(trial(daysFromNow(4)), NOW.getTime())).toBeNull();
        expect(evaluateTenantNotice(trial(daysFromNow(3)), NOW.getTime())).toEqual({type: 'TRIAL_ENDING', daysLeft: 3});
        expect(evaluateExpiryReminder(trial(daysFromNow(3)), NOW.getTime()))
            .toMatchObject({stage: 'ENDING_SOON', daysLeft: 3, isTrial: true});
    });

    it('BR-06: an unpaid trial locks the moment it ends — no grace period', () => {
        const justEnded = trial(new Date(NOW.getTime() - 1));

        expect(evaluateTenantEffectiveStatus(justEnded, NOW.getTime())).toBe('EXPIRED');
        expect(isTenantEffectivelyExpired(justEnded, NOW.getTime())).toBe(true);
    });

    it('BR-07: buying during the trial charges the full price and starts the paid period from approval', () => {
        const quote = evaluatePlanChange({current: {planId: 'FreeTrial', price: 0, periodDays: 30, currentPeriodEnd: null}, target: STARTER, now: NOW});

        expect(quote).toMatchObject({allowed: true, kind: 'NEW', amountDue: 199, creditAmount: 0});
        expect(computeNextPeriodEnd({previousEnd: null, now: NOW, periodDays: 30})).toEqual(daysFromNow(30));
    });
});

describe('Phase 1 business rules — orders (§3)', () => {
    it('BR-23: an order with no slip expires 3 days after it is issued', () => {
        const issuedAt = NOW;
        const order = {status: 'AWAITING_PAYMENT' as const, expiresAt: orderExpiresAt(issuedAt)};

        expect(order.expiresAt).toEqual(daysFromNow(3));
        expect(isOrderExpired(order, daysFromNow(2.9))).toBe(false);
        expect(isOrderExpired(order, daysFromNow(3))).toBe(true);
    });

    it('BR-23: an order waiting for review never expires, however slow the review is', () => {
        expect(isOrderExpired({status: 'PENDING', expiresAt: orderExpiresAt(NOW)}, daysFromNow(30))).toBe(false);
    });

    it('BR-27: a rejected order gives the customer at least 3 more days to attach a new slip', () => {
        const almostExpired = new Date(NOW.getTime() + DAY / 2);
        const plentyLeft = daysFromNow(5);

        expect(extendOnReject(almostExpired, NOW)).toEqual(daysFromNow(3));
        expect(extendOnReject(plentyLeft, NOW)).toEqual(plentyLeft);
    });
});

describe('Phase 1 business rules — expiry, renewal and plan changes (§4)', () => {
    it('BR-30: the first paid period runs 30 days from the day we approve, not the day the customer paid', () => {
        const approvedAt = daysFromNow(2);

        expect(computeNextPeriodEnd({previousEnd: null, now: approvedAt, periodDays: 30}))
            .toEqual(new Date(approvedAt.getTime() + 30 * DAY));
    });

    it('BR-31: renewing before expiry continues from the old end date, so no paid day is lost', () => {
        const oldEnd = daysFromNow(5);

        expect(computeNextPeriodEnd({previousEnd: oldEnd, now: NOW, periodDays: 30}))
            .toEqual(new Date(oldEnd.getTime() + 30 * DAY));
    });

    it('BR-31: a renewal opens only when 7 days or fewer are left', () => {
        const tooEarly = evaluatePlanChange({current: {...STARTER, currentPeriodEnd: daysFromNow(8)}, target: STARTER, now: NOW});
        const inWindow = evaluatePlanChange({current: {...STARTER, currentPeriodEnd: daysFromNow(7)}, target: STARTER, now: NOW});

        expect(tooEarly).toMatchObject({allowed: false, reason: 'RENEWAL_TOO_EARLY'});
        expect(inWindow).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 199});
    });

    it('BR-32: warns when 3 days or fewer of a paid period are left', () => {
        expect(evaluateTenantNotice(paid(daysFromNow(4)), NOW.getTime())).toBeNull();
        expect(evaluateTenantNotice(paid(daysFromNow(3)), NOW.getTime())).toEqual({type: 'PLAN_ENDING', daysLeft: 3});
    });

    it('BR-33: a paid plan keeps working for 3 days of grace after it ends', () => {
        const endedYesterday = paid(daysFromNow(-1));

        expect(evaluateTenantEffectiveStatus(endedYesterday, NOW.getTime())).toBe('PAST_DUE');
        expect(isTenantEffectivelyExpired(endedYesterday, NOW.getTime())).toBe(false);
        expect(evaluateTenantNotice(endedYesterday, NOW.getTime())).toEqual({type: 'PAST_DUE', graceDaysLeft: 2});
    });

    it('BR-33: renewing during grace still continues from the old end date (grace days are not free days)', () => {
        const oldEnd = daysFromNow(-2);

        expect(computeNextPeriodEnd({previousEnd: oldEnd, now: NOW, periodDays: 30}))
            .toEqual(new Date(oldEnd.getTime() + 30 * DAY));
    });

    it('BR-34: the account locks once the 3 grace days are over', () => {
        expect(isTenantEffectivelyExpired(paid(daysFromNow(-3)), NOW.getTime())).toBe(true);
    });

    it('BR-34: buying after the lock starts a fresh 30 days from approval', () => {
        expect(computeNextPeriodEnd({previousEnd: daysFromNow(-10), now: NOW, periodDays: 30})).toEqual(daysFromNow(30));
    });

    it('BR-35: an upgrade mid-period pays only the difference, crediting the unused days of the old plan', () => {
        // เหลือ 15 วันของ Starter 199/30 วัน → ส่วนลด 99.5 ปัดลงเป็น 99, จ่าย 499 - 99 = 400
        const quote = evaluatePlanChange({current: {...STARTER, currentPeriodEnd: daysFromNow(15)}, target: GROWTH, now: NOW});

        expect(quote).toMatchObject({allowed: true, kind: 'UPGRADE', creditAmount: 99, amountDue: 400});
    });

    it('BR-36: a downgrade is refused while paid days are left', () => {
        const quote = evaluatePlanChange({current: {...GROWTH, currentPeriodEnd: daysFromNow(5)}, target: STARTER, now: NOW});

        expect(quote).toEqual({allowed: false, reason: 'DOWNGRADE_NOT_ALLOWED'});
    });

    it('BR-36: once the paid days run out, the smaller plan is bought at its full price with no refund of the difference', () => {
        const quote = evaluatePlanChange({current: {...GROWTH, currentPeriodEnd: daysFromNow(-1)}, target: STARTER, now: NOW});

        expect(quote).toMatchObject({allowed: true, kind: 'NEW', amountDue: 199, creditAmount: 0});
    });
});
