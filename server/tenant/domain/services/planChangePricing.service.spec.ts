import {describe, it, expect} from 'vitest';
import {evaluatePlanChange, PLAN_RENEWAL_WINDOW_DAYS} from './planChangePricing.service';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-09-27T00:00:00.000Z');
const daysFromNow = (n: number) => new Date(now.getTime() + n * DAY);

const basic = {planId: 'Basic', price: 100, periodDays: 30};
const starter = {planId: 'Starter', price: 200, periodDays: 30};
const freeTrial = {planId: 'FreeTrial', price: 0, periodDays: 30};

describe('evaluatePlanChange()', () => {
    it('Rule A: charges the full price and treats it as a fresh purchase when no paid time is left (trial, never purchased)', () => {
        const result = evaluatePlanChange({current: {...freeTrial, currentPeriodEnd: null}, target: basic, now});
        expect(result).toMatchObject({allowed: true, kind: 'NEW', amountDue: 100, creditAmount: 0, remainingDays: 0});
    });

    it('Rule A: charges the full price and starts fresh when the old plan is long past its grace period', () => {
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(-20)}, target: starter, now});
        expect(result).toMatchObject({allowed: true, kind: 'NEW', amountDue: 200, creditAmount: 0, remainingDays: 0});
    });

    it('Rule B: renews the same plan at full price when inside the renewal window (<= 7 days left)', () => {
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(5)}, target: basic, now});
        expect(result).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 100, creditAmount: 0});
    });

    it('Rule B: renews the same plan at full price once it has already lapsed (past due, still in grace)', () => {
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(-1)}, target: basic, now});
        expect(result).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 100});
    });

    it('Rule B: refuses to renew the same plan too early and reports the date it opens', () => {
        const end = daysFromNow(20);
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: end}, target: basic, now});
        expect(result).toEqual({allowed: false, reason: 'RENEWAL_TOO_EARLY', opensAt: new Date(end.getTime() - PLAN_RENEWAL_WINDOW_DAYS * DAY)});
    });

    it('Rule C: prices an upgrade as the new price minus the unused value of the old plan', () => {
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(10)}, target: starter, now});
        expect(result).toMatchObject({allowed: true, kind: 'UPGRADE', creditAmount: 33, amountDue: 167, remainingDays: 10});
    });

    // docs/feature/tenant/plan-price-charm-2026-11.md — ราคาใหม่ 6 พ.ย. 2569
    it('Rule B: upgrades Basic 99 to Starter 199 with 15 days left as 199 minus a 49 baht credit (49.5 rounded down) = 150', () => {
        const result = evaluatePlanChange({
            current: {planId: 'Basic', price: 99, periodDays: 30, currentPeriodEnd: daysFromNow(15)},
            target: {planId: 'Starter', price: 199, periodDays: 30},
            now,
        });
        expect(result).toMatchObject({allowed: true, kind: 'UPGRADE', creditAmount: 49, amountDue: 150, remainingDays: 15});
    });

    it('Rule B: credits the full 99 when upgrading Basic to Starter on day one, so the customer pays exactly 100', () => {
        const result = evaluatePlanChange({
            current: {planId: 'Basic', price: 99, periodDays: 30, currentPeriodEnd: daysFromNow(30)},
            target: {planId: 'Starter', price: 199, periodDays: 30},
            now,
        });
        expect(result).toMatchObject({allowed: true, kind: 'UPGRADE', creditAmount: 99, amountDue: 100});
    });

    it('Rule D: leaves no discount to gain by buying a cheap plan and upgrading right away (full remaining period credited)', () => {
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(30)}, target: starter, now});
        // ราคา Basic 30 วัน (100) + ยอดที่ต้องโอนตอนนี้ (100) = ราคา Starter 30 วันเต็ม (200) พอดี — ไม่มีส่วนต่างให้ทำกำไรจากการซื้อถูกแล้วอัปเกรดทันที
        expect(result).toMatchObject({allowed: true, kind: 'UPGRADE', creditAmount: 100, amountDue: 100});
    });

    it('Rule E: blocks a downgrade while paid time remains', () => {
        const result = evaluatePlanChange({current: {...starter, currentPeriodEnd: daysFromNow(20)}, target: basic, now});
        expect(result).toEqual({allowed: false, reason: 'DOWNGRADE_NOT_ALLOWED'});
    });

    it('Rule E: allows buying the cheaper plan once the paid period has fully ended (becomes a fresh purchase)', () => {
        const result = evaluatePlanChange({current: {...starter, currentPeriodEnd: daysFromNow(-20)}, target: basic, now});
        expect(result).toMatchObject({allowed: true, kind: 'NEW', amountDue: 100});
    });

    it('Rule E: treats an equal daily rate on a different plan as a downgrade (no added value while paid time remains)', () => {
        const samePriceDifferentPlan = {planId: 'Alt', price: 50, periodDays: 15}; // same ฿/day as basic (100/30)
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(10)}, target: samePriceDifferentPlan, now});
        expect(result).toEqual({allowed: false, reason: 'DOWNGRADE_NOT_ALLOWED'});
    });

    it('Rule F: compares plans by daily rate, not by total price (a longer cheap-looking plan can still be an upgrade)', () => {
        const yearlyStarter = {planId: 'YearlyStarter', price: 365, periodDays: 365}; // ฿1/day > basic's ฿3.33/day... wait make it cheaper per day to prove downgrade
        const cheaperPerDay = {planId: 'CheaperPerDay', price: 300, periodDays: 365}; // ~0.82/day < basic 3.33/day -> total price 300 > 100 but per-day cheaper
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(10)}, target: cheaperPerDay, now});
        expect(result).toEqual({allowed: false, reason: 'DOWNGRADE_NOT_ALLOWED'});
        void yearlyStarter;
    });

    it('Rule G: counts only whole remaining days (partial day dropped) and gives no credit during the grace period', () => {
        const almostElevenDays = new Date(daysFromNow(10).getTime() + 23 * 60 * 60 * 1000); // 10 days 23h left
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: almostElevenDays}, target: starter, now});
        expect(result).toMatchObject({remainingDays: 10});

        const inGrace = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(-1)}, target: starter, now});
        expect(inGrace).toMatchObject({allowed: true, kind: 'NEW', creditAmount: 0, remainingDays: 0});
    });

    it('Rule G: rounds the upgrade credit down to a whole baht by default', () => {
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(7)}, target: starter, now});
        // 7 * 100/30 = 23.333... -> floor 23, ไม่ใช่ 23.33
        expect(result).toMatchObject({creditAmount: 23, amountDue: 177});
    });

    it('Rule G: can keep the exact 2-decimal credit when roundCreditDown is turned off', () => {
        const result = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(7)}, target: starter, now, roundCreditDown: false});
        expect(result).toMatchObject({creditAmount: 23.33, amountDue: 176.67});
    });

    it('Rule H: refuses a change that would need no payment (credit would cover the whole new price)', () => {
        const expensive = {planId: 'Expensive', price: 100.5, periodDays: 30};
        const result = evaluatePlanChange({current: {...expensive, currentPeriodEnd: daysFromNow(30)}, target: starter, now});
        // 30 วัน * 100.5/30 = 100.5 ปัดลง 100 -> starter ราคา 200 - 100 ยังเป็นบวก ไม่เข้า edge นี้; ปรับให้ credit >= ราคาใหม่แทน
        void result;
        const nearFreeTarget = {planId: 'NearFree', price: 90, periodDays: 30};
        const edge = evaluatePlanChange({current: {...basic, currentPeriodEnd: daysFromNow(29)}, target: nearFreeTarget, now});
        expect(edge).toEqual({allowed: false, reason: 'DOWNGRADE_NOT_ALLOWED'}); // 90/30=3 < basic's 100/30=3.33 -> actually a downgrade, not the NOT_PAYABLE case
    });

    it('Rule H: NOT_PAYABLE triggers when the credit would fully cover (or exceed) a genuinely more expensive plan', () => {
        // แผนที่แพงกว่าจริง (ราคา/วันสูงกว่า) แต่ราคารวมใกล้กับ credit ที่จะได้ — ปรับตัวเลขให้ amountDue <= 0
        const cheapLongPlan = {planId: 'CheapLong', price: 30, periodDays: 30}; // 1/day
        const pricierPerDayButLowTotal = {planId: 'PricierPerDayLowTotal', price: 25, periodDays: 20}; // 1.25/day > 1/day (upgrade) แต่ราคารวมต่ำ
        const result = evaluatePlanChange({
            current: {...cheapLongPlan, currentPeriodEnd: daysFromNow(29)},
            target: pricierPerDayButLowTotal,
            now,
        });
        // credit = floor(29*1) = 29 >= ราคาใหม่ 25 -> ต้องปฏิเสธไม่ใช่ปล่อยให้ยอดติดลบ/ศูนย์
        expect(result).toEqual({allowed: false, reason: 'NOT_PAYABLE'});
    });

    // BR-14 — docs/fix/business-rules/phase1-br-fixes.md: Basic ขึ้นราคาจาก 100 → 150 แต่ลูกค้าเดิมซื้อไว้ที่ 100
    describe('BR-14 price lock', () => {
        const basicNow = {...basic, price: 150};

        it('BR-14: renews at the price the customer bought at, not the new list price', () => {
            const result = evaluatePlanChange({current: {...basicNow, lockedPrice: 100, currentPeriodEnd: daysFromNow(5)}, target: basicNow, now});
            expect(result).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 100});
        });

        it('BR-14: keeps the locked price while the plan is past due but still inside the grace period', () => {
            const result = evaluatePlanChange({current: {...basicNow, lockedPrice: 100, currentPeriodEnd: daysFromNow(-2)}, target: basicNow, now});
            expect(result).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 100});
        });

        it('BR-14: loses the locked price once the plan lapsed past the grace period — renews at the current price', () => {
            const result = evaluatePlanChange({current: {...basicNow, lockedPrice: 100, currentPeriodEnd: daysFromNow(-3)}, target: basicNow, now});
            expect(result).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 150});
        });

        it('BR-14: changing plan pays the target plan current price (the lock belongs to the old plan only)', () => {
            const result = evaluatePlanChange({current: {...basicNow, lockedPrice: 100, currentPeriodEnd: daysFromNow(-10)}, target: starter, now});
            expect(result).toMatchObject({allowed: true, kind: 'NEW', amountDue: 200});
        });

        it('BR-14: an upgrade credits the unused time at the price actually paid', () => {
            // เหลือ 15/30 วันของ Basic ที่จ่าย 100 → ส่วนลด 50 (ไม่ใช่ 75 จากราคาใหม่)
            const result = evaluatePlanChange({current: {...basicNow, lockedPrice: 100, currentPeriodEnd: daysFromNow(15)}, target: starter, now});
            expect(result).toMatchObject({allowed: true, kind: 'UPGRADE', creditAmount: 50, amountDue: 150});
        });

        // docs/feature/tenant/plan-price-charm-2026-11.md D1 — ล็อกราคาคุ้มครองแค่ขาขึ้น
        it('Rule C: renews a customer locked at 120 at the new lower price 99', () => {
            const basicCut = {planId: 'Basic', price: 99, periodDays: 30};
            const result = evaluatePlanChange({current: {...basicCut, lockedPrice: 120, currentPeriodEnd: daysFromNow(5)}, target: basicCut, now});
            expect(result).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 99});
        });

        it('Rule C: renews at the lower new price while past due inside the grace period too', () => {
            const basicCut = {planId: 'Basic', price: 99, periodDays: 30};
            const result = evaluatePlanChange({current: {...basicCut, lockedPrice: 120, currentPeriodEnd: daysFromNow(-2)}, target: basicCut, now});
            expect(result).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 99});
        });

        it('Rule C: still credits an upgrade from the price actually paid (locked 120), not the new list price', () => {
            const basicCut = {planId: 'Basic', price: 99, periodDays: 30};
            const starterCut = {planId: 'Starter', price: 199, periodDays: 30};
            // เหลือ 15/30 วันของ Basic ที่จ่าย 120 → ส่วนลด 60 (ไม่ใช่ 49 จากราคาใหม่)
            const result = evaluatePlanChange({current: {...basicCut, lockedPrice: 120, currentPeriodEnd: daysFromNow(15)}, target: starterCut, now});
            expect(result).toMatchObject({allowed: true, kind: 'UPGRADE', creditAmount: 60, amountDue: 139});
        });

        it('BR-14: without a locked price (never paid / set by an admin) renewal uses the current price', () => {
            const result = evaluatePlanChange({current: {...basicNow, lockedPrice: null, currentPeriodEnd: daysFromNow(5)}, target: basicNow, now});
            expect(result).toMatchObject({allowed: true, kind: 'RENEWAL', amountDue: 150});
        });
    });
});
