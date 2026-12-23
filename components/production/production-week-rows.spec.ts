import {describe, it, expect} from 'vitest';
import {groupWeekRows, initialOpenDay} from './production-week-rows';
import {ProductionDaySummary} from '@/server/order/applications/production-summary-read/productionSummaryRead.orchestrator';

// B7 รอบ 4/6 — จัดแถวที่แสดง (display only): รวมวันว่างที่ติดกัน · วันนี้ไม่ถูกรวม · อดีตกับอนาคตไม่รวมกัน · วันที่เสร็จหมดเป็นแถวของตัวเอง
const FROM = '2026-12-21'; // จันทร์
const iso = (offset: number) => {
    const date = new Date(`${FROM}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
};
// working = offset ที่มีออเดอร์ค้าง · done = offset ที่มีออเดอร์เสร็จแล้ว
const week = (working: number[], done: number[] = []): ProductionDaySummary[] => Array.from({length: 7}, (_, index) => ({
    date: iso(index), orderCount: working.includes(index) ? 1 : 0, totalBalls: working.includes(index) ? 5 : 0, packCount: 0,
    doneOrderCount: done.includes(index) ? 1 : 0, donePackCount: done.includes(index) ? 2 : 0, groups: [],
}));
// W=ค้าง (O=ค้างที่เลยกำหนด) · D=เสร็จหมด · T=วันนี้ว่าง · E(from-to xN)=ว่างอนาคต/วันนี้เป็นต้นไป · P(...)=ว่างในอดีต
const shape = (working: number[], today: string, done: number[] = []) => groupWeekRows(week(working, done), today).map((row) => {
    const d = (value: string) => value.slice(8);
    if (row.kind === 'working') return `${row.overdue ? 'O' : 'W'}${d(row.day.date)}`;
    if (row.kind === 'done') return `D${d(row.day.date)}`;
    if (row.kind === 'today-empty') return `T${d(row.day.date)}`;
    return `${row.past ? 'P' : 'E'}${d(row.from)}-${d(row.to)}x${row.days}`;
});
const FUTURE_WEEK_TODAY = '2026-12-01';
const PAST_WEEK_TODAY = '2027-01-15';

describe('groupWeekRows — B7 รอบ 4/6', () => {
    it('ไม่มีวันว่าง (สัปดาห์อนาคต) → 7 แถวทำงาน', () => {
        expect(shape([0, 1, 2, 3, 4, 5, 6], FUTURE_WEEK_TODAY)).toEqual(['W21', 'W22', 'W23', 'W24', 'W25', 'W26', 'W27']);
    });

    it('วันว่างเดี่ยว → แถวเดี่ยว (days 1)', () => {
        expect(shape([0, 1, 3, 4, 5, 6], FUTURE_WEEK_TODAY)).toEqual(['W21', 'W22', 'E23-23x1', 'W24', 'W25', 'W26', 'W27']);
    });

    it('วันว่างติดกันช่วงต้น / กลาง / ท้าย → รวม', () => {
        expect(shape([3, 4, 5, 6], FUTURE_WEEK_TODAY)).toEqual(['E21-23x3', 'W24', 'W25', 'W26', 'W27']);
        expect(shape([0, 1, 5, 6], FUTURE_WEEK_TODAY)).toEqual(['W21', 'W22', 'E23-25x3', 'W26', 'W27']);
        expect(shape([0, 1, 2], FUTURE_WEEK_TODAY)).toEqual(['W21', 'W22', 'W23', 'E24-27x4']);
    });

    it('วันนี้ว่างตัดช่วงวันว่าง · อดีตกับอนาคตไม่รวมกัน', () => {
        expect(shape([], iso(3))).toEqual(['P21-23x3', 'T24', 'E25-27x3']);
    });

    it('วันที่ผ่านมาแล้วที่มีค้าง = แถวเลยกำหนด · วันนี้/อนาคตที่มีค้าง = แถวปกติ', () => {
        expect(shape([0, 2, 4], iso(2))).toEqual(['O21', 'P22-22x1', 'W23', 'E24-24x1', 'W25', 'E26-27x2']);
    });

    it('วันที่ไม่มีค้างแต่มีเสร็จแล้ว = แถว "เสร็จแล้ว" ของตัวเอง ไม่รวมกับวันว่าง (รวมถึงวันนี้)', () => {
        expect(shape([], iso(2), [0, 2, 5])).toEqual(['D21', 'P22-22x1', 'D23', 'E24-25x2', 'D26', 'E27-27x1']);
    });

    it('วันที่มีทั้งค้างและเสร็จแล้ว = แถวทำงานปกติ', () => {
        expect(shape([1], iso(2), [1])).toEqual(['P21-21x1', 'O22', 'T23', 'E24-27x4']);
    });

    it('ว่างทั้งหน้าต่าง: มีวันนี้ → อดีต + วันนี้ + อนาคต · สัปดาห์อนาคต → แถวเดียว · สัปดาห์อดีต → แถวอดีตแถวเดียว', () => {
        expect(shape([], iso(0))).toEqual(['T21', 'E22-27x6']);
        expect(shape([], FUTURE_WEEK_TODAY)).toEqual(['E21-27x7']);
        expect(shape([], PAST_WEEK_TODAY)).toEqual(['P21-27x7']);
    });

    it('สัปดาห์อดีตเต็ม: ค้างเป็นเลยกำหนดทุกแถว', () => {
        expect(shape([0, 6], PAST_WEEK_TODAY, [3])).toEqual(['O21', 'P22-23x2', 'D24', 'P25-26x2', 'O27']);
    });
});

describe('initialOpenDay — B7 รอบ 6', () => {
    it('?date= ที่มีค้าง → วันนั้น (แม้เป็นวันที่ผ่านมาแล้ว)', () => {
        expect(initialOpenDay(week([0, 4]), iso(0), iso(2))).toBe(iso(0));
    });

    it('date ไม่มีค้าง → วันแรกตั้งแต่วันนี้ที่มีค้าง (ข้ามวันที่ผ่านมาแล้ว)', () => {
        expect(initialOpenDay(week([0, 4, 5]), iso(2), iso(2))).toBe(iso(4));
    });

    it('ไม่มีค้างตั้งแต่วันนี้ → วันแรกที่มีค้าง (อดีต)', () => {
        expect(initialOpenDay(week([1]), iso(3), iso(3))).toBe(iso(1));
    });

    it('วันที่เสร็จหมด (ไม่มีค้าง) ไม่ถูกเปิด · ไม่มีค้างเลย → null', () => {
        expect(initialOpenDay(week([], [2, 3]), iso(2), iso(2))).toBeNull();
    });
});
