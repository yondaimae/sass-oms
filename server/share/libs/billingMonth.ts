// กติกาเปิดเดือนจดมิเตอร์/ออกบิล — กติกาเดียวแทนเงื่อนไขที่เคยซ้ำ 7 จุด (meter, billing, dashboard, หน้าเว็บ) ดู
// docs/fix/billing/record-and-bill-after-cutoff.md — pure function เท่านั้น: ไม่มี Prisma ไม่ import จาก domain ใด
// และรับเวลาปัจจุบันเป็นพารามิเตอร์ `now` เสมอ

export interface CycleMonth {
    cycleMonth: number;
    cycleYear: number;
}

const bangkokDateFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
});

// วันที่ตามเวลาไทย ไม่ใช่ timezone ของ server (container เป็น UTC — AL-08)
export function bangkokToday(now: Date): { year: number; month: number; day: number } {
    const parts = bangkokDateFormat.formatToParts(now);
    const part = (type: 'year' | 'month' | 'day') => Number(parts.find((p) => p.type === type)?.value);
    return {year: part('year'), month: part('month'), day: part('day')};
}

export function currentCycle(now: Date): CycleMonth {
    const {year, month} = bangkokToday(now);
    return {cycleMonth: month, cycleYear: year};
}

export function previousMonth(cycleMonth: number, cycleYear: number): CycleMonth {
    return cycleMonth === 1 ? {cycleMonth: 12, cycleYear: cycleYear - 1} : {cycleMonth: cycleMonth - 1, cycleYear};
}

export const daysInMonth = (cycleYear: number, cycleMonth: number) => new Date(Date.UTC(cycleYear, cycleMonth, 0)).getUTCDate();

// วันตัดรอบของเดือน M — ตัดรอบเกินจำนวนวันของเดือน (29–31 ในเดือนสั้น) = วันสุดท้ายของเดือน ใช้ทั้ง isCycleOpen และช่วงวันที่ของรอบบิล
// (docs/fix/billing/cutoff-day-month-end-clamp.md)
export function cutOffDateOfMonth(cutOffDay: number, cycleMonth: number, cycleYear: number): number {
    return Math.min(cutOffDay, daysInMonth(cycleYear, cycleMonth));
}

// เดือน M เปิดตั้งแต่วันตัดรอบของ M (ตัดรอบเกินจำนวนวัน = วันสุดท้ายของเดือน) ไม่มีวันปิด — ล็อกหลังออกบิลเป็นของ guard ต่อห้อง
// cutOffDay 0 = ยังไม่ตั้งค่า BillingConfig ไม่บล็อก (BR-40 กันไว้อีกชั้น)
export function isCycleOpen(cutOffDay: number, cycleMonth: number, cycleYear: number, now: Date): boolean {
    if (cutOffDay <= 0) return true;
    const cutOff = cutOffDateOfMonth(cutOffDay, cycleMonth, cycleYear);
    const today = bangkokToday(now);
    return today.year * 10000 + today.month * 100 + today.day >= cycleYear * 10000 + cycleMonth * 100 + cutOff;
}

// เดือนเริ่มต้นของหน้าจดมิเตอร์/หน้าบิล: เดือนนี้ยังไม่เปิดและเดือนก่อนยังไม่มีรอบบิล → เดือนก่อน นอกนั้นเดือนนี้
export function defaultCycle(cutOffDay: number, now: Date, previousHasCycle: boolean): CycleMonth {
    const current = currentCycle(now);
    if (previousHasCycle || isCycleOpen(cutOffDay, current.cycleMonth, current.cycleYear, now)) return current;
    return previousMonth(current.cycleMonth, current.cycleYear);
}
