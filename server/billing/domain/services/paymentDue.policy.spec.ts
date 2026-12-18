import {describe, it, expect} from 'vitest';
import {computeDueDate, PAYMENT_DUE_DAYS} from './paymentDue.policy';

// BR-65 — docs/fix/billing/due-date-plus-ten-days.md
// ใช้ local-date constructor ให้ getDate() ได้วันที่ตั้งใจในทุก timezone เหมือน spec อื่นของ billing
describe('computeDueDate (BR-65)', () => {
    it('BR-65: tenants get 10 days to pay', () => {
        expect(PAYMENT_DUE_DAYS).toBe(10);
    });

    it('BR-65: a cycle created on 26 Jun is due on 6 Jul', () => {
        expect(computeDueDate(new Date(2026, 5, 26))).toEqual(new Date(Date.UTC(2026, 6, 6)));
    });

    it('BR-65: the due date rolls into the next month (25 Oct → 4 Nov)', () => {
        expect(computeDueDate(new Date(2026, 9, 25))).toEqual(new Date(Date.UTC(2026, 10, 4)));
    });

    it('BR-65: the due date rolls into the next year (25 Dec → 4 Jan)', () => {
        expect(computeDueDate(new Date(2026, 11, 25))).toEqual(new Date(Date.UTC(2027, 0, 4)));
    });

    it('BR-65: the due date is a date-only value at UTC midnight, whatever the time of creation', () => {
        expect(computeDueDate(new Date(2026, 5, 26, 23, 59, 59))).toEqual(new Date(Date.UTC(2026, 6, 6)));
    });
});
