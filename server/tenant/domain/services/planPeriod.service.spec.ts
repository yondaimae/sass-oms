import {describe, it, expect} from 'vitest';
import {computeNextPeriod, computeNextPeriodEnd} from './planPeriod.service';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-09-24T00:00:00.000Z');
const days = (n: number) => new Date(now.getTime() + n * DAY);

describe('computeNextPeriodEnd()', () => {
    it('Rule E: renewing before the period ends adds the new period on top of the remaining days', () => {
        const previousEnd = days(10);
        expect(computeNextPeriodEnd({previousEnd, now, periodDays: 30}).getTime()).toBe(previousEnd.getTime() + 30 * DAY);
    });

    it('Rule E: approving during the grace period extends from the old end, so grace days are not free', () => {
        const previousEnd = days(-1);
        expect(computeNextPeriodEnd({previousEnd, now, periodDays: 30}).getTime()).toBe(previousEnd.getTime() + 30 * DAY);
    });

    it('Rule E: after the grace period is over the new period counts from the approval date, not the old end', () => {
        expect(computeNextPeriodEnd({previousEnd: days(-20), now, periodDays: 30}).getTime()).toBe(now.getTime() + 30 * DAY);
    });

    it('Rule E: the first paid period after a trial (no currentPeriodEnd) counts from the approval date', () => {
        expect(computeNextPeriodEnd({previousEnd: null, now, periodDays: 30}).getTime()).toBe(now.getTime() + 30 * DAY);
    });

    it('Rule E: honors the purchase billingPeriodDays snapshot instead of a hardcoded 30 days', () => {
        expect(computeNextPeriodEnd({previousEnd: null, now, periodDays: 365}).getTime()).toBe(now.getTime() + 365 * DAY);
    });
});

// ใบเสร็จรับเงินต้องบอกช่วงวันที่ของแผนที่จ่ายจริง — docs/feature/tenant/plan-purchase-receipt.md (Rule E)
describe('computeNextPeriod()', () => {
    it('Rule E (receipt): a renewal before the end starts on the old end date', () => {
        const previousEnd = days(10);
        const period = computeNextPeriod({previousEnd, now, periodDays: 30});
        expect(period.start.getTime()).toBe(previousEnd.getTime());
        expect(period.end.getTime()).toBe(previousEnd.getTime() + 30 * DAY);
    });

    it('Rule E (receipt): a renewal inside the grace period still starts on the old end date', () => {
        const previousEnd = days(-2); // GRACE_PERIOD_DAYS = 3
        expect(computeNextPeriod({previousEnd, now, periodDays: 30}).start.getTime()).toBe(previousEnd.getTime());
    });

    it('Rule E (receipt): with no covered period the plan starts at approval time', () => {
        const period = computeNextPeriod({previousEnd: null, now, periodDays: 30});
        expect(period.start.getTime()).toBe(now.getTime());
        expect(period.end.getTime()).toBe(now.getTime() + 30 * DAY);
    });

    it('agrees with computeNextPeriodEnd so the tenant and the receipt never disagree', () => {
        for (const previousEnd of [null, days(10), days(-3), days(-30)]) {
            expect(computeNextPeriod({previousEnd, now, periodDays: 30}).end.getTime())
                .toBe(computeNextPeriodEnd({previousEnd, now, periodDays: 30}).getTime());
        }
    });
});
