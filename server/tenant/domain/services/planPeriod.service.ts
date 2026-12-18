import {GRACE_PERIOD_DAYS} from "@/server/tenant/domain/services/tenantStatusEvaluation.service";

const DAY_MS = 24 * 60 * 60 * 1000;

interface NextPeriodEndInput {
    previousEnd: Date | null;
    now: Date;
    periodDays: number;
}

// รอบใหม่หลังยืนยันการจ่ายเงิน — ต่ออายุก่อนหมด หรืออยู่ในช่วงผ่อนผัน = เริ่มที่วันสิ้นสุดเดิม (วันผ่อนผันไม่ใช่
// วันฟรี — คนจ่ายช้าทุกรอบต้องได้เท่ากับคนจ่ายตรงเวลา); พ้นช่วงผ่อนผันแล้ว/ยังไม่เคยจ่าย (trial) = เริ่มจากวันที่ยืนยัน
// start ใช้บนใบเสร็จรับเงิน (docs/feature/tenant/plan-purchase-receipt.md) — ดู docs/feature/tenant/paid-plan-expiry.md
export function computeNextPeriod({previousEnd, now, periodDays}: NextPeriodEndInput): { start: Date; end: Date } {
    const stillCovered = previousEnd !== null && now.getTime() < previousEnd.getTime() + GRACE_PERIOD_DAYS * DAY_MS;
    const base = stillCovered ? previousEnd.getTime() : now.getTime();
    return {start: new Date(base), end: new Date(base + periodDays * DAY_MS)};
}

export function computeNextPeriodEnd(input: NextPeriodEndInput): Date {
    return computeNextPeriod(input).end;
}
