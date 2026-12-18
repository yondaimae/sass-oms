import {describe, it, expect} from 'vitest';
import {BillingPeriodCalculationService} from './billingPeriod.service';

const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const iso = (date: Date) => date.toISOString().slice(0, 10);
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

describe('BillingPeriodCalculationService.compute()', () => {
    const service = new BillingPeriodCalculationService();

    it('derives startDate from cycleMonth/cycleYear/cutOffDay when there is no last billing cycle', () => {
        const result = service.compute({
            cutOffDay: 25,
            cycleMonth: 6,
            cycleYear: 2026,
            lastBillingCycleEndDate: null,
        });

        expect(result.endDate).toEqual(new Date(Date.UTC(2026, 5, 25)));
        expect(result.startDate).toEqual(new Date(Date.UTC(2026, 4, 26)));
    });

    it('derives startDate as the day after the last billing cycle endDate when one exists', () => {
        const result = service.compute({
            cutOffDay: 25,
            cycleMonth: 6,
            cycleYear: 2026,
            lastBillingCycleEndDate: new Date(Date.UTC(2026, 3, 30)),
        });

        expect(result.endDate).toEqual(new Date(Date.UTC(2026, 5, 25)));
        expect(result.startDate).toEqual(new Date(Date.UTC(2026, 4, 1)));
    });

    it('rolls cycleMonth/cycleYear back correctly across a year boundary when no last cycle exists', () => {
        const result = service.compute({
            cutOffDay: 25,
            cycleMonth: 1,
            cycleYear: 2026,
            lastBillingCycleEndDate: null,
        });

        expect(result.endDate).toEqual(new Date(Date.UTC(2026, 0, 25)));
        expect(result.startDate).toEqual(new Date(Date.UTC(2025, 11, 26)));
    });

    // docs/fix/billing/cutoff-day-month-end-clamp.md (AL-16)
    describe('cutoff day 29–31 in shorter months', () => {
        // Rule A — วันตัดรอบเกินจำนวนวันของเดือน = วันสุดท้ายของเดือนนั้น ไม่ล้นไปเดือนถัดไป
        it('Rule A: cutoff 31 ends every month of 2027 on the right day', () => {
            const ends = Array.from({length: 12}, (_, i) =>
                iso(service.compute({cutOffDay: 31, cycleMonth: i + 1, cycleYear: 2027, lastBillingCycleEndDate: null}).endDate));
            expect(ends).toEqual([
                '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30',
                '2027-07-31', '2027-08-31', '2027-09-30', '2027-10-31', '2027-11-30', '2027-12-31',
            ]);
        });

        it('Rule A: February ends on the 29th in a leap year (2028) and the 28th otherwise', () => {
            for (const cutOffDay of [29, 30, 31]) {
                expect(iso(service.compute({cutOffDay, cycleMonth: 2, cycleYear: 2028, lastBillingCycleEndDate: null}).endDate))
                    .toBe('2028-02-29');
                expect(iso(service.compute({cutOffDay, cycleMonth: 2, cycleYear: 2027, lastBillingCycleEndDate: null}).endDate))
                    .toBe('2027-02-28');
            }
        });

        // Rule B — เดือนถัดไปกลับไปใช้วันที่ตั้งไว้ และรอบต่อกันพอดี (ไม่มีวันหาย/ซ้ำ)
        it('Rule B: after a short February the March cycle starts on 1 March and ends on the configured day', () => {
            const feb = service.compute({cutOffDay: 30, cycleMonth: 2, cycleYear: 2027, lastBillingCycleEndDate: null});
            const mar = service.compute({cutOffDay: 30, cycleMonth: 3, cycleYear: 2027, lastBillingCycleEndDate: feb.endDate});
            const apr = service.compute({cutOffDay: 30, cycleMonth: 4, cycleYear: 2027, lastBillingCycleEndDate: mar.endDate});

            expect([iso(feb.startDate), iso(feb.endDate)]).toEqual(['2027-01-31', '2027-02-28']);
            expect([iso(mar.startDate), iso(mar.endDate)]).toEqual(['2027-03-01', '2027-03-30']);
            expect([iso(apr.startDate), iso(apr.endDate)]).toEqual(['2027-03-31', '2027-04-30']);
        });

        it('Rule B: without a previous cycle, the first cycle starts the day after the previous month\'s clamped cutoff', () => {
            const mar = service.compute({cutOffDay: 31, cycleMonth: 3, cycleYear: 2027, lastBillingCycleEndDate: null});
            const leapMar = service.compute({cutOffDay: 31, cycleMonth: 3, cycleYear: 2028, lastBillingCycleEndDate: null});
            const may = service.compute({cutOffDay: 31, cycleMonth: 5, cycleYear: 2027, lastBillingCycleEndDate: null});

            expect(iso(mar.startDate)).toBe('2027-03-01');
            expect(iso(leapMar.startDate)).toBe('2028-03-01');
            expect(iso(may.startDate)).toBe('2027-05-01');
        });

        // Rule C — ทุกวันตัดรอบที่ตั้งได้ (25–31) ทุกเดือน 3 ปี (รวมปีอธิกสุรทิน 2028) ต่อกันเป็นสาย: จบในเดือนของรอบเสมอ
        // จบวัน min(ตัดรอบ, วันสุดท้าย), เริ่มวันถัดจากรอบก่อน และเริ่มเหมือนกันไม่ว่าจะมีรอบก่อนหน้าหรือไม่
        it('Rule C: every cutoff 25–31, every month 2026–2028, chains with no gap or overlap', () => {
            for (let cutOffDay = 25; cutOffDay <= 31; cutOffDay++) {
                let previousEnd: Date | null = null;
                for (let year = 2026; year <= 2028; year++) {
                    for (let month = 1; month <= 12; month++) {
                        const label = `cutoff ${cutOffDay} ${year}-${month}`;
                        const chained = service.compute({cutOffDay, cycleMonth: month, cycleYear: year, lastBillingCycleEndDate: previousEnd});
                        const fresh = service.compute({cutOffDay, cycleMonth: month, cycleYear: year, lastBillingCycleEndDate: null});

                        expect(chained.endDate, label).toEqual(utc(year, month, Math.min(cutOffDay, daysInMonth(year, month))));
                        expect(fresh.startDate, label).toEqual(chained.startDate);
                        if (previousEnd) {
                            expect(chained.startDate.getTime() - previousEnd.getTime(), label).toBe(24 * 60 * 60 * 1000);
                        }
                        expect(chained.startDate.getTime(), label).toBeLessThan(chained.endDate.getTime());
                        previousEnd = chained.endDate;
                    }
                }
            }
        });
    });
});
