import {describe, it, expect} from 'vitest';
import {
    addDaysToIso, dbDateToIsoDate, isIsoDate, isOverdue, isoDateToDbDate, isShopDateInRange, todayInShopTimeZone, weekStartMonday,
} from './orderDate.service';

// B4 Rule A — วันที่ของออเดอร์เป็น "วันตามปฏิทิน" ไม่ใช่เวลา · "วันนี้" คิดตามเวลาไทยเสมอ (docs/feature/bakery/B4-order-entry.md)
describe('order dates (Rule A)', () => {
    it('Rule A: วันนี้คิดตามเวลาไทย (23:30 UTC = วันถัดไป)', () => {
        expect(todayInShopTimeZone(new Date('2026-12-20T23:30:00.000Z'))).toBe('2026-12-21');
    });

    it('Rule A: ก่อน 07:00 เวลาไทยยังเป็นวันเดียวกับ UTC เมื่อวาน+1 — 16:59 UTC ยังเป็นวันเดิมของไทย', () => {
        expect(todayInShopTimeZone(new Date('2026-12-20T16:59:59.000Z'))).toBe('2026-12-20');
        expect(todayInShopTimeZone(new Date('2026-12-20T17:00:00.000Z'))).toBe('2026-12-21');
    });

    it.each(['2026-12-25', '2028-02-29'])('Rule A: รับวันที่จริงตามปฏิทิน %s', (value) => {
        expect(isIsoDate(value)).toBe(true);
    });

    it.each(['2026-13-01', '2026-02-30', '2027-02-29', '25/12/2026', '2026-1-5', '', '2026-12-25T00:00'])('Rule A: ไม่รับ %j', (value) => {
        expect(isIsoDate(value)).toBe(false);
    });

    it('Rule A: แปลงไป-กลับคอลัมน์ DATE แล้ววันไม่เลื่อน', () => {
        const db = isoDateToDbDate('2026-12-25');
        expect(db.toISOString()).toBe('2026-12-25T00:00:00.000Z');
        expect(dbDateToIsoDate(db)).toBe('2026-12-25');
    });
});

// B6 Rule B — เลยกำหนด = วันส่งก่อนวันนี้ตามเวลาไทย (วันนี้เองไม่นับ) — docs/feature/bakery/B6-packing-tab.md
describe('isOverdue (B6 Rule B)', () => {
    it('Rule B: วันส่งก่อนวันนี้ = เลยกำหนด', () => {
        expect(isOverdue('2026-12-19', '2026-12-20')).toBe(true);
    });

    it('Rule B: วันส่งวันนี้หรืออนาคต = ไม่เลยกำหนด', () => {
        expect(isOverdue('2026-12-20', '2026-12-20')).toBe(false);
        expect(isOverdue('2026-12-21', '2026-12-20')).toBe(false);
    });
});

// B7 รอบ 6 Rule A — หน้าต่าง = สัปดาห์ปฏิทิน จันทร์–อาทิตย์ ของวันที่เลือก (docs/feature/bakery/B7-production-week.md)
describe('production window — calendar week (B7 รอบ 6 Rule A)', () => {
    it.each([
        ['2026-12-21', 'จันทร์'], ['2026-12-22', 'อังคาร'], ['2026-12-23', 'พุธ'], ['2026-12-24', 'พฤหัส'],
        ['2026-12-25', 'ศุกร์'], ['2026-12-26', 'เสาร์'], ['2026-12-27', 'อาทิตย์ (ยังเป็นสัปดาห์ที่เริ่มจันทร์ก่อนหน้า)'],
    ])('%s (%s) → จันทร์ 2026-12-21', (date) => {
        expect(weekStartMonday(date)).toBe('2026-12-21');
    });

    it('จันทร์ถัดไปเริ่มสัปดาห์ใหม่', () => {
        expect(weekStartMonday('2026-12-28')).toBe('2026-12-28');
    });

    it('ข้ามเดือน / ข้ามปี', () => {
        expect(weekStartMonday('2026-12-02')).toBe('2026-11-30');
        expect(weekStartMonday('2027-01-03')).toBe('2026-12-28');
        expect(weekStartMonday('2027-01-01')).toBe('2026-12-28');
    });

    it('ข้ามเดือน/ข้ามปี/ปีอธิกสุรทิน', () => {
        expect(addDaysToIso('2026-12-30', 7)).toBe('2027-01-06');
        expect(addDaysToIso('2028-02-27', 3)).toBe('2028-03-01');
        expect(addDaysToIso('2027-01-01', -1)).toBe('2026-12-31');
    });

    it('Rule: ช่วง 2000-01-01..2099-12-31 เท่านั้น', () => {
        for (const ok of ['2000-01-01', '2099-12-31', '2026-12-23']) expect(isShopDateInRange(ok)).toBe(true);
        for (const bad of ['1999-12-31', '2100-01-01', '0002-12-24', '9999-12-31']) expect(isShopDateInRange(bad)).toBe(false);
    });
});
