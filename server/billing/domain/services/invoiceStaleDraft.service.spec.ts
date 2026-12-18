import {describe, it, expect} from 'vitest';
import {DraftInvoiceSnapshot, InvoiceStaleDraftFinder} from './invoiceStaleDraft.service';
import {ComputedInvoiceData} from './billingCalculation.service';

const finder = new InvoiceStaleDraftFinder();

const computed = (overrides: Partial<Record<'water' | 'rent', number>> = {}, extra: ComputedInvoiceData['items'] = []): ComputedInvoiceData => {
    const items: ComputedInvoiceData['items'] = [
        {name: 'ค่าเช่าห้อง', category: 'BASE_RENT', amount: overrides.rent ?? 3000},
        {name: 'ค่าน้ำ', category: 'UTILITY', sourceId: 'reading-1', amount: overrides.water ?? 80},
        {name: 'ค่าส่วนกลาง', category: 'COMMON_EXPENSE', sourceId: 'expense-1', amount: 200},
        ...extra,
    ];
    return {roomId: 'room-1', grandTotal: items.reduce((s, i) => s + i.amount, 0), items};
};

const draft = (items: DraftInvoiceSnapshot['items'] = [
    {name: 'x', category: 'BASE_RENT', sourceId: null, amount: 3000, isActive: true},
    {name: 'x', category: 'UTILITY', sourceId: 'reading-1', amount: 80, isActive: true},
    {name: 'x', category: 'COMMON_EXPENSE', sourceId: 'expense-1', amount: 200, isActive: true},
]): DraftInvoiceSnapshot => ({id: 'inv-1', roomId: 'room-1', grandTotal: items.filter((i) => i.isActive).reduce((s, i) => s + i.amount, 0), items});

const isStale = (d: DraftInvoiceSnapshot, c: ComputedInvoiceData) => finder.isStale(d, c);

// Rule E — docs/fix/billing/rate-change-flow.md
describe('InvoiceStaleDraftFinder', () => {
    it('Rule E: does not flag an untouched draft', () => {
        expect(isStale(draft(), computed())).toBe(false);
    });

    it('Rule E: flags a draft whose reading price changed (the reading was repriced into a new version)', () => {
        const repriced = computed({}, []);
        repriced.items[1] = {name: 'ค่าน้ำ', category: 'UTILITY', sourceId: 'reading-2', amount: 70};

        expect(isStale(draft(), repriced)).toBe(true);
    });

    it('Rule E: flags a draft whose rent or common expense changed', () => {
        expect(isStale(draft(), computed({rent: 3500}))).toBe(true);
        const newExpense = computed({}, [{name: 'ค่าขยะ', category: 'COMMON_EXPENSE', sourceId: 'expense-2', amount: 50}]);
        expect(isStale(draft(), newExpense)).toBe(true);
    });

    it('Rule E: compares only the active rows of the draft', () => {
        const superseded = draft([
            {name: 'x', category: 'BASE_RENT', sourceId: null, amount: 3000, isActive: true},
            {name: 'x', category: 'UTILITY', sourceId: 'reading-1', amount: 80, isActive: false},
            {name: 'x', category: 'UTILITY', sourceId: 'reading-2', amount: 95, isActive: true},
            {name: 'x', category: 'COMMON_EXPENSE', sourceId: 'expense-1', amount: 200, isActive: true},
        ]);
        const fresh = computed();
        fresh.items[1] = {name: 'ค่าน้ำ', category: 'UTILITY', sourceId: 'reading-2', amount: 95};
        fresh.grandTotal = 3295;

        expect(isStale(superseded, fresh)).toBe(false);
    });

    // บิลร่างต้องเท่ากับการคำนวณใหม่จากต้นทางเสมอ — ไม่มีข้อยกเว้นให้รายการที่ "ลบออกจากบิลนี้" (Edit Invoice ใช้กับบิลร่างไม่ได้แล้ว)
    // docs/fix/billing/draft-removals-and-charge-month.md Rule A1
    it('Rule A1-3: a draft with a line removed on the bill is stale — a draft must equal a fresh calculation', () => {
        const removed = draft([
            {name: 'x', category: 'BASE_RENT', sourceId: null, amount: 3000, isActive: true},
            {name: 'x', category: 'UTILITY', sourceId: 'reading-1', amount: 80, isActive: true},
            {name: 'x', category: 'COMMON_EXPENSE', sourceId: 'expense-1', amount: 200, isActive: false},
        ]);

        expect(isStale(removed, computed())).toBe(true);
    });

    // บิลร่างที่ปัดขึ้นไว้ก่อนเปลี่ยนเป็นปัดลง ต้องขึ้นแถบ "สร้างบิลร่างใหม่" ดู docs/fix/billing/floor-invoice-total.md
    it('flags a draft rounded up under the old rule (6,544) when the fresh total rounds down (6,543)', () => {
        const items: DraftInvoiceSnapshot['items'] = [
            {name: 'x', category: 'BASE_RENT', sourceId: null, amount: 5000, isActive: true},
            {name: 'x', category: 'UTILITY', sourceId: 'reading-1', amount: 1543.82, isActive: true},
        ];
        const fresh: ComputedInvoiceData = {
            roomId: 'room-1', grandTotal: 6543,
            items: [{name: 'ค่าเช่าห้อง', category: 'BASE_RENT', amount: 5000}, {name: 'ค่าน้ำ', category: 'UTILITY', sourceId: 'reading-1', amount: 1543.82}],
        };
        expect(isStale({id: 'inv-1', roomId: 'room-1', grandTotal: 6544, items}, fresh)).toBe(true);
    });

    it('compares money to the satang, not floating point noise', () => {
        const d = draft([{name: 'x', category: 'UTILITY', sourceId: 'reading-1', amount: 94.5, isActive: true}]);
        const c: ComputedInvoiceData = {roomId: 'room-1', grandTotal: 95, items: [{name: 'ค่าน้ำ', category: 'UTILITY', sourceId: 'reading-1', amount: 13.5 * 7}]};

        expect(finder.isStale({...d, grandTotal: 95}, c)).toBe(false);
    });

    // "เก่า" = ต่างจากที่สร้างใหม่จะได้เป๊ะๆ — ไม่มีข้อยกเว้นให้ special charge อีกแล้ว เพราะแถวที่ยกมา/เพิ่มผ่าน Edit Invoice ลงวันที่ในเดือนรอบ
    // (generation อ่านเจอ) ดู docs/fix/billing/special-charge-cycle-date.md
    it('Rule SC-D: does not flag a draft whose special charge the recompute finds (carried over or added through Edit Invoice)', () => {
        const withCharge = draft([
            {name: 'x', category: 'BASE_RENT', sourceId: null, amount: 3000, isActive: true},
            {name: 'x', category: 'UTILITY', sourceId: 'reading-1', amount: 80, isActive: true},
            {name: 'x', category: 'COMMON_EXPENSE', sourceId: 'expense-1', amount: 200, isActive: true},
            {name: 'x', category: 'SPECIAL_CHARGE', sourceId: 'charge-1', amount: 150, isActive: true},
        ]);
        const fresh = computed({}, [{name: 'ค่าทำความสะอาด', category: 'SPECIAL_CHARGE', sourceId: 'charge-1', amount: 150}]);

        expect(isStale(withCharge, fresh)).toBe(false);
    });

    it('Rule SC-D: flags a draft whose special charge recreating would drop, so the stale check matches what recreate produces', () => {
        const withCharge = draft([
            {name: 'x', category: 'BASE_RENT', sourceId: null, amount: 3000, isActive: true},
            {name: 'x', category: 'UTILITY', sourceId: 'reading-1', amount: 80, isActive: true},
            {name: 'x', category: 'COMMON_EXPENSE', sourceId: 'expense-1', amount: 200, isActive: true},
            {name: 'x', category: 'SPECIAL_CHARGE', sourceId: 'charge-1', amount: 150, isActive: true},
        ]);

        expect(isStale(withCharge, computed())).toBe(true);
    });
});
