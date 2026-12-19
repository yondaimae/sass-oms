import {describe, it, expect} from 'vitest';
import {floorBaht, formatCurrency, formatUnitPrice, hasAtMostDecimals, roundMoney} from './money';

describe('roundMoney()', () => {
    it('rounds to 2 decimal places when decimals=2', () => {
        expect(roundMoney(45.666, 2)).toBe(45.67);
    });

    it('rounds to a whole number when decimals=0', () => {
        expect(roundMoney(5123.456, 0)).toBe(5123);
    });

    it('rounds negative values correctly (discounts)', () => {
        expect(roundMoney(-45.666, 2)).toBe(-45.67);
        expect(roundMoney(-5123.5, 0)).toBe(-5123);
    });

    it('does not alter a value that already has the target precision', () => {
        expect(roundMoney(100, 0)).toBe(100);
        expect(roundMoney(45.50, 2)).toBe(45.5);
    });

    it('rounds a .5 tie up to the next whole number (documents existing Math.round tie-break behavior)', () => {
        expect(roundMoney(2.5, 0)).toBe(3);
    });
});

// ยอดชำระของบิลปัดลงเป็นบาทเต็มเสมอ ไม่เกินผลรวมรายการ ดู docs/fix/billing/floor-invoice-total.md Rule A
describe('floorBaht() — Rule A: the payable total always rounds down to whole baht', () => {
    it('rounds 6,543.82 down to 6,543', () => {
        expect(floorBaht(6543.82)).toBe(6543);
    });

    it('rounds 5,218.38 down to 5,218', () => {
        expect(floorBaht(5218.38)).toBe(5218);
    });

    it('rounds .50 and .99 down, never up', () => {
        expect(floorBaht(5218.5)).toBe(5218);
        expect(floorBaht(0.99)).toBe(0);
    });

    it('keeps an exact whole total unchanged', () => {
        expect(floorBaht(6543)).toBe(6543);
    });

    it('does not lose a baht to float noise — 0.1 + 0.57 + 0.33 is 1', () => {
        expect(floorBaht(0.1 + 0.57 + 0.33)).toBe(1);
    });

    it('rounds a negative total down too (-10.50 → -11)', () => {
        expect(floorBaht(-10.5)).toBe(-11);
    });
});

// ราคาต่อหน่วยแสดงตามที่กรอก 2-4 ตำแหน่ง — ผู้เช่าคูณหน่วย × ราคาที่เห็นแล้วต้องได้ยอดในบิล
// ดู docs/fix/billing/unit-price-four-decimals.md Rule A
describe('formatUnitPrice() — Rule A: shows the rate as entered, 2 to 4 decimals', () => {
    it('shows a whole-number rate with two decimals: 7 → 7.00', () => {
        expect(formatUnitPrice(7)).toBe('7.00');
    });

    it('pads a one-decimal rate to two: 4.7 → 4.70', () => {
        expect(formatUnitPrice(4.7)).toBe('4.70');
    });

    it('shows all four decimals as entered: 4.7048 → 4.7048', () => {
        expect(formatUnitPrice(4.7048)).toBe('4.7048');
    });

    it('does not pad three decimals to four: 4.705 → 4.705', () => {
        expect(formatUnitPrice(4.705)).toBe('4.705');
    });

    it('groups thousands like other amounts: 1234.5 → 1,234.50', () => {
        expect(formatUnitPrice(1234.5)).toBe('1,234.50');
    });
});

describe('hasAtMostDecimals() — Rule B: the rate has at most 4 decimals', () => {
    it('accepts 4.7048 at 4 decimals', () => {
        expect(hasAtMostDecimals(4.7048, 4)).toBe(true);
    });

    it('rejects 4.70485 at 4 decimals', () => {
        expect(hasAtMostDecimals(4.70485, 4)).toBe(false);
    });

    it('accepts whole numbers', () => {
        expect(hasAtMostDecimals(7, 4)).toBe(true);
    });
});

describe('formatCurrency() — money is always shown with exactly 2 decimals (plan page prices)', () => {
    it('pads whole baht and groups thousands', () => {
        expect(formatCurrency(1234.5)).toBe('1,234.50');
        expect(formatCurrency(99)).toBe('99.00');
    });

    it('rounds to 2 decimals', () => {
        expect(formatCurrency(0.125)).toMatch(/^0\.1[23]$/);
        expect(formatCurrency(10.999)).toBe('11.00');
    });
});
