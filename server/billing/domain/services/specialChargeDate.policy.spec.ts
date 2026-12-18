import {describe, it, expect} from 'vitest';
import {specialChargeDateOfCycle} from './specialChargeDate.policy';
import {calendarMonthPeriod} from '@/server/billing/domain/repositories/billingCycle.repository';

const dayIn = (date: Date, timeZone: string) =>
    date.toLocaleDateString('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'});

// ค่าใช้จ่ายพิเศษที่ยกมา/เพิ่มผ่าน Edit Invoice ต้องลงวันที่ที่ generation ของเดือนรอบอ่านเจอ — docs/fix/billing/special-charge-cycle-date.md
describe('specialChargeDateOfCycle', () => {
    it('Rule SC-A: falls inside the calendar month that generation reads for the cycle', () => {
        const {from, to} = calendarMonthPeriod(10, 2026);
        const date = specialChargeDateOfCycle(10, 2026);

        expect(date.getTime()).toBeGreaterThanOrEqual(from.getTime());
        expect(date.getTime()).toBeLessThan(to.getTime());
    });

    it('Rule SC-A: is day 1 of the cycle month both on the server (UTC) and in Thai time', () => {
        const date = specialChargeDateOfCycle(10, 2026);

        expect(dayIn(date, 'UTC')).toBe('2026-10-01');
        expect(dayIn(date, 'Asia/Bangkok')).toBe('2026-10-01');
    });

    it('Rule SC-A: stays inside the cycle window that locks the charge once the bill is published (cut-off day 25)', () => {
        const date = specialChargeDateOfCycle(10, 2026);
        const startDate = new Date(Date.UTC(2026, 8, 26));
        const endDate = new Date(Date.UTC(2026, 9, 25));

        expect(date.getTime()).toBeGreaterThanOrEqual(startDate.getTime());
        expect(date.getTime()).toBeLessThan(endDate.getTime());
    });

    it('handles January (cycle month 1)', () => {
        expect(dayIn(specialChargeDateOfCycle(1, 2027), 'Asia/Bangkok')).toBe('2027-01-01');
    });
});
