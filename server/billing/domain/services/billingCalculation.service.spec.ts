import {describe, it, expect} from 'vitest';
import {BillingCalculationService, BillingGenerationData, mergeMeterReadingsIntoRooms} from './billingCalculation.service';

const makeRoom = (overrides: Partial<BillingGenerationData['rooms'][0]> = {}) => ({
    roomId: 'room-1',
    baseRent: 5000,
    meterReadings: [] as BillingGenerationData['rooms'][0]['meterReadings'],
    subscriptions: [] as BillingGenerationData['rooms'][0]['subscriptions'],
    adjustments: [] as BillingGenerationData['rooms'][0]['adjustments'],
    specialCharges: [] as BillingGenerationData['rooms'][0]['specialCharges'],
    ...overrides,
});

const makeData = (roomOverrides = {}, commonExpenses: BillingGenerationData['commonExpenses'] = []): BillingGenerationData => ({
    rooms: [makeRoom(roomOverrides)],
    commonExpenses,
});

describe('BillingCalculationService.calculate()', () => {
    const service = new BillingCalculationService();

    it('returns grandTotal = baseRent when no meter/subscription/expense', () => {
        const result = service.calculate(makeData());

        expect(result).toHaveLength(1);
        expect(result[0].grandTotal).toBe(5000);
        expect(result[0].items).toHaveLength(1);
        expect(result[0].items[0].category).toBe('BASE_RENT');
        expect(result[0].items[0].amount).toBe(5000);
    });

    it('handles empty meterReadings — no UTILITY items in output', () => {
        const result = service.calculate(makeData({meterReadings: []}));

        expect(result[0].items.some((i) => i.category === 'UTILITY')).toBe(false);
    });

    it('handles empty adjustments — no ADJUSTMENT items in output', () => {
        const result = service.calculate(makeData({adjustments: []}));

        expect(result[0].items.some((i) => i.category === 'ADJUSTMENT')).toBe(false);
    });

    it('DISCOUNT adjustment reduces grandTotal and item amount is negative', () => {
        const result = service.calculate(makeData({
            adjustments: [{id: 'adj-1', name: 'ส่วนลด', amount: 500, type: 'DISCOUNT'}],
        }));

        expect(result[0].grandTotal).toBe(4500);
        const adjItem = result[0].items.find((i) => i.category === 'ADJUSTMENT');
        expect(adjItem?.amount).toBe(-500);
    });

    // ยอดชำระปัดลงเป็นบาทเต็มเสมอ ไม่เกินผลรวมรายการ ดู docs/fix/billing/floor-invoice-total.md Rule B
    it('floors grandTotal — 6,543.82 of items is a 6,543 bill', () => {
        const result = service.calculate(makeData({
            meterReadings: [{id: 'r1', type: 'ELECTRIC', totalAmount: 1543.82}],
        }));

        expect(result[0].grandTotal).toBe(6543);
    });

    it('floors grandTotal — 5,218.38 of items is a 5,218 bill', () => {
        const result = service.calculate(makeData({
            meterReadings: [{id: 'r1', type: 'ELECTRIC', totalAmount: 218.38}],
        }));

        expect(result[0].grandTotal).toBe(5218);
    });

    it('keeps item-level amounts at their original precision — only grandTotal is rounded to a whole number', () => {
        const result = service.calculate(makeData({
            meterReadings: [{id: 'r1', type: 'ELECTRIC', totalAmount: 123.456}],
        }));

        expect(result[0].items.find((i) => i.category === 'UTILITY')?.amount).toBe(123.456);
    });

    it('floors a .5 fraction instead of rounding it up', () => {
        const result = service.calculate(makeData({
            meterReadings: [{id: 'r1', type: 'ELECTRIC', totalAmount: 0.5}],
        }));

        // 5000 + 0.5 = 5000.5 → 5000 (เดิมปัดขึ้นเป็น 5001)
        expect(result[0].grandTotal).toBe(5000);
    });

    it('floors after a discount — 4,876.55 is a 4,876 bill', () => {
        const result = service.calculate(makeData({
            adjustments: [{id: 'adj-1', name: 'ส่วนลด', amount: 123.45, type: 'DISCOUNT'}],
        }));

        // 5000 - 123.45 = 4876.55 → 4876 (เดิมปัดขึ้นเป็น 4877)
        expect(result[0].grandTotal).toBe(4876);
    });

    it('keeps an exact whole total unchanged', () => {
        const result = service.calculate(makeData({
            meterReadings: [{id: 'r1', type: 'ELECTRIC', totalAmount: 1543}],
        }));

        expect(result[0].grandTotal).toBe(6543);
    });

    it('calculates UTILITY items correctly from meterReadings', () => {
        const result = service.calculate(makeData({
            meterReadings: [
                {id: 'e1', type: 'ELECTRIC', totalAmount: 300},
                {id: 'w1', type: 'WATER', totalAmount: 150},
            ],
        }));

        const utilityItems = result[0].items.filter((i) => i.category === 'UTILITY');
        expect(utilityItems).toHaveLength(2);
        expect(result[0].grandTotal).toBe(5450);
    });

    it('adds SPECIAL_CHARGE items to grandTotal', () => {
        const result = service.calculate(makeData({
            specialCharges: [{id: 'sc-1', description: 'ค่าทำกุญแจหาย', amount: 200}],
        }));

        const chargeItem = result[0].items.find((i) => i.category === 'SPECIAL_CHARGE');
        expect(chargeItem?.amount).toBe(200);
        expect(result[0].grandTotal).toBe(5200);
    });

    it('carries deferredSourceId through to the computed item so the persist layer knows to create a new SpecialCharge row', () => {
        const result = service.calculate(makeData({
            specialCharges: [{id: 'sc-old-1', description: 'ค่าทำความสะอาด', amount: 300, deferredSourceId: 'sc-old-1'}],
        }));

        const chargeItem = result[0].items.find((i) => i.category === 'SPECIAL_CHARGE');
        expect(chargeItem?.deferredSourceId).toBe('sc-old-1');
        expect(result[0].grandTotal).toBe(5300);
    });

    it('leaves deferredSourceId undefined for a normal (non-carried) special charge', () => {
        const result = service.calculate(makeData({
            specialCharges: [{id: 'sc-1', description: 'ค่าทำกุญแจหาย', amount: 200}],
        }));

        const chargeItem = result[0].items.find((i) => i.category === 'SPECIAL_CHARGE');
        expect(chargeItem?.deferredSourceId).toBeUndefined();
    });
});

describe('mergeMeterReadingsIntoRooms()', () => {
    const rooms = [
        makeRoom({roomId: 'room-1'}),
        makeRoom({roomId: 'room-2'}),
    ];

    // Rule C (docs/fix/billing/generation-and-revise-integrity.md Fix 2)
    it('maps meter readings onto the matching room by roomId, leaving rooms without matching readings empty', () => {
        const merged = mergeMeterReadingsIntoRooms(rooms, [
            {roomId: 'room-1', id: 'mr-1', type: 'ELECTRIC', totalAmount: 300, isActive: true},
        ]);

        expect(merged.find((r) => r.roomId === 'room-1')!.meterReadings).toEqual([
            {id: 'mr-1', type: 'ELECTRIC', totalAmount: 300, isActive: true},
        ]);
        expect(merged.find((r) => r.roomId === 'room-2')!.meterReadings).toEqual([]);
    });

    it('groups multiple readings (ELECTRIC + WATER) for the same room', () => {
        const merged = mergeMeterReadingsIntoRooms(rooms, [
            {roomId: 'room-1', id: 'mr-1', type: 'ELECTRIC', totalAmount: 300, isActive: true},
            {roomId: 'room-1', id: 'mr-2', type: 'WATER', totalAmount: 150, isActive: true},
        ]);

        expect(merged.find((r) => r.roomId === 'room-1')!.meterReadings).toHaveLength(2);
    });

    it('defaults totalAmount to 0 and isActive to true when omitted', () => {
        const merged = mergeMeterReadingsIntoRooms(rooms, [{roomId: 'room-1', type: 'WATER'}]);

        expect(merged.find((r) => r.roomId === 'room-1')!.meterReadings).toEqual([
            {id: '', type: 'WATER', totalAmount: 0, isActive: true},
        ]);
    });

    it('does not mutate the input rooms array (returns new room objects)', () => {
        const merged = mergeMeterReadingsIntoRooms(rooms, [{roomId: 'room-1', id: 'mr-1', type: 'ELECTRIC', totalAmount: 300}]);

        expect(rooms.find((r) => r.roomId === 'room-1')!.meterReadings).toEqual([]);
        expect(merged).not.toBe(rooms);
    });
});

// APP-04a (D5) — รายการค่าส่วนกลาง 0 บาทไม่ขึ้นเป็นบรรทัดในบิล (docs/feature/launch/phase1-sales-launch.md § 7)
describe('BillingCalculationService — common expenses (APP-04a)', () => {
    const service = new BillingCalculationService();

    it('Rule E: a zero-amount common expense produces no invoice line', () => {
        const result = service.calculate(makeData({}, [{id: 'ce-0', name: 'ค่าส่วนกลาง', amount: 0, method: 'PER_ROOM'}]));

        expect(result[0].items.some((item) => item.category === 'COMMON_EXPENSE')).toBe(false);
        expect(result[0].grandTotal).toBe(5000);
    });

    it('Rule C: a workspace with no common expense rows (not collected) gets no common expense line', () => {
        const result = service.calculate(makeData({}, []));

        expect(result[0].items.some((item) => item.category === 'COMMON_EXPENSE')).toBe(false);
    });

    it('Rule F: every room is still charged the full amount of each non-zero expense (per room, unchanged)', () => {
        const data: BillingGenerationData = {
            rooms: [makeRoom({roomId: 'room-1'}), makeRoom({roomId: 'room-2'})],
            commonExpenses: [
                {id: 'ce-1', name: 'ค่าขยะ', amount: 50, method: 'PER_ROOM'},
                {id: 'ce-0', name: 'ค่าส่วนกลาง', amount: 0, method: 'PER_ROOM'},
                {id: 'ce-2', name: 'ค่าไฟทางเดิน', amount: 30, method: 'FIXED'},
            ],
        };

        const result = service.calculate(data);

        for (const invoice of result) {
            const lines = invoice.items.filter((item) => item.category === 'COMMON_EXPENSE');
            expect(lines.map((line) => [line.sourceId, line.amount])).toEqual([['ce-1', 50], ['ce-2', 30]]);
            expect(invoice.grandTotal).toBe(5080);
        }
    });
});

// docs/business-rules.md ข้อ 8.3 — ยอดบิลต่อห้อง = ผลรวม 6 หมวด แล้วปัดเป็นจำนวนเต็มครั้งเดียวที่ยอดรวม
describe('BillingCalculationService — invoice total (business rule 8.3)', () => {
    const service = new BillingCalculationService();

    it('a SURCHARGE adjustment adds to the total and stays positive on the line', () => {
        const result = service.calculate(makeData({
            adjustments: [{id: 'adj-1', name: 'ค่าปรับจ่ายช้า', amount: 200, type: 'SURCHARGE'}],
        }));

        const line = result[0].items.find((item) => item.category === 'ADJUSTMENT');
        expect(line?.amount).toBe(200);
        expect(result[0].grandTotal).toBe(5200);
    });

    it('charges every monthly subscription of the room as its own line', () => {
        const result = service.calculate(makeData({
            subscriptions: [
                {id: 'sub-1', name: 'อินเทอร์เน็ต', amount: 300},
                {id: 'sub-2', name: 'ที่จอดรถ', amount: 500},
            ],
        }));

        const lines = result[0].items.filter((item) => item.category === 'SUBSCRIPTION');
        expect(lines.map((line) => [line.sourceId, line.amount])).toEqual([['sub-1', 300], ['sub-2', 500]]);
        expect(result[0].grandTotal).toBe(5800);
    });

    it('sums all six categories into one whole-baht total, with discounts subtracted', () => {
        const result = service.calculate(makeData({
            meterReadings: [
                {id: 'm-e', type: 'ELECTRIC', totalAmount: 456.75, isActive: true},
                {id: 'm-w', type: 'WATER', totalAmount: 90.5, isActive: true},
            ],
            subscriptions: [{id: 'sub-1', name: 'อินเทอร์เน็ต', amount: 300}],
            adjustments: [
                {id: 'adj-d', name: 'ส่วนลดผู้เช่าเก่า', amount: 100, type: 'DISCOUNT'},
                {id: 'adj-s', name: 'ค่าทำความสะอาด', amount: 150, type: 'SURCHARGE'},
            ],
            specialCharges: [{id: 'sc-1', description: 'ค่าซ่อมก๊อกน้ำ', amount: 250}],
        }, [{id: 'ce-1', name: 'ค่าขยะ', amount: 50, method: 'PER_ROOM'}]));

        // 5000 + 456.75 + 90.5 + 300 + 50 - 100 + 150 + 250 = 6197.25 → 6197
        expect(new Set(result[0].items.map((item) => item.category))).toEqual(
            new Set(['BASE_RENT', 'UTILITY', 'SUBSCRIPTION', 'COMMON_EXPENSE', 'ADJUSTMENT', 'SPECIAL_CHARGE']));
        expect(result[0].grandTotal).toBe(6197);
    });
});
