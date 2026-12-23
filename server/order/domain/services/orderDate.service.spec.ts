import {describe, it, expect} from 'vitest';
import {dbDateToIsoDate, isIsoDate, isOverdue, isoDateToDbDate, todayInShopTimeZone} from './orderDate.service';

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
