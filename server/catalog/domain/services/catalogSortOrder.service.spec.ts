import {describe, it, expect} from 'vitest';
import {moveItem, nextSortOrder} from './catalogSortOrder.service';

// B2 Rule C — ลำดับ: ของใหม่ต่อท้ายเสมอ · ปุ่มขึ้น/ลงสลับกับตัวข้างๆ
const items = [{id: 'a', sortOrder: 0}, {id: 'b', sortOrder: 1}, {id: 'c', sortOrder: 2}];

describe('catalog sort order (Rule C)', () => {
    it('แป้งใหม่ต่อท้ายลำดับเสมอ (ร้านว่าง = 0)', () => {
        expect(nextSortOrder(null)).toBe(0);
        expect(nextSortOrder(4)).toBe(5);
    });

    it('เลื่อนขึ้นสลับกับตัวก่อนหน้า ตัวบนสุดเลื่อนขึ้นไม่ได้', () => {
        expect(moveItem(items, 'b', 'UP')).toEqual([{id: 'b', sortOrder: 0}, {id: 'a', sortOrder: 1}]);
        expect(moveItem(items, 'a', 'UP')).toEqual([]);
    });

    it('เลื่อนลงสลับกับตัวถัดไป ตัวล่างสุดเลื่อนลงไม่ได้', () => {
        expect(moveItem(items, 'b', 'DOWN')).toEqual([{id: 'c', sortOrder: 1}, {id: 'b', sortOrder: 2}]);
        expect(moveItem(items, 'c', 'DOWN')).toEqual([]);
    });

    it('ไม่พบ id ในรายการ (ของร้านอื่น/ถูกลบ) คืน null', () => {
        expect(moveItem(items, 'x', 'UP')).toBeNull();
    });

    it('ลำดับใน DB ซ้ำกันหรือเว้นช่วง ยังเลื่อนได้จริง (เรียงเลขใหม่ตามที่เห็นบนจอ)', () => {
        const messy = [
            {id: 'a', sortOrder: 0, createdAt: new Date('2026-12-20T01:00:00Z')},
            {id: 'b', sortOrder: 0, createdAt: new Date('2026-12-20T02:00:00Z')},
            {id: 'c', sortOrder: 5, createdAt: new Date('2026-12-20T03:00:00Z')},
        ];
        // b ขึ้นไปอยู่บนสุด (เลข 0 เดิม) · a เป็น 1 · c เรียงใหม่เป็น 2
        expect(moveItem(messy, 'b', 'UP')).toEqual([{id: 'a', sortOrder: 1}, {id: 'c', sortOrder: 2}]);
    });
});
