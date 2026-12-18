import {cutOffDateOfMonth, previousMonth} from "@/server/share/libs/billingMonth";

export interface BillingPeriodInput {
    cutOffDay: number;
    cycleMonth: number;
    cycleYear: number;
    lastBillingCycleEndDate: Date | null;
}

export interface BillingPeriodResult {
    startDate: Date;
    endDate: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// วันตัดรอบของเดือน (UTC เที่ยงคืน) — ตัดรอบ 29–31 ในเดือนสั้น = วันสุดท้ายของเดือน แล้วกลับเป็นวันที่ตั้งไว้ในเดือนถัดไป (AL-16)
const cutOffDate = (cutOffDay: number, cycleMonth: number, cycleYear: number) =>
    new Date(Date.UTC(cycleYear, cycleMonth - 1, cutOffDateOfMonth(cutOffDay, cycleMonth, cycleYear)));

// วันถัดไปของวันที่แบบ UTC เที่ยงคืน — ใช้ getter แบบ UTC ไม่ขึ้นกับ timezone ของ server
const nextDay = (date: Date) => {
    const next = new Date(date.getTime() + DAY_MS);
    return new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth(), next.getUTCDate()));
};

export class BillingPeriodCalculationService {
    public compute(input: BillingPeriodInput): BillingPeriodResult {
        const {cutOffDay, cycleMonth, cycleYear, lastBillingCycleEndDate} = input;

        const endDate = cutOffDate(cutOffDay, cycleMonth, cycleYear);

        const previous = previousMonth(cycleMonth, cycleYear);
        const startDate = nextDay(lastBillingCycleEndDate ?? cutOffDate(cutOffDay, previous.cycleMonth, previous.cycleYear));

        return {startDate, endDate};
    }
}
