import {describe, it, expect} from 'vitest';
import {
    applyPresets,
    mergeOrderItems,
    orderBallTotal,
    orderItemProblems,
    orderPackCapacity,
    orderPackProblems,
    orderTotalAmount,
    positivePacks,
    OrderCatalogPackState,
    OrderCatalogProductState,
} from './orderComposition.service';

const products: OrderCatalogProductState[] = [
    {id: 'p-kati', name: 'แป้งกะทิ', isActive: true, attributes: [
        {id: 'a-dark', name: 'ดาร์กช็อก', isActive: true},
        {id: 'a-taro', name: 'เผือก', isActive: true},
        {id: 'a-off', name: 'ชาไทย', isActive: false},
    ]},
    {id: 'p-plain', name: 'แป้งธรรมดา', isActive: true, attributes: []},
    {id: 'p-closed', name: 'แป้งปิด', isActive: false, attributes: []},
];
const packTypes: OrderCatalogPackState[] = [
    {id: 'pk-bag', name: 'ถุง', ballCount: 10, isActive: true},
    {id: 'pk-box', name: 'กล่อง', ballCount: 20, isActive: false},
];
const row = (productId: string, productAttributeId: string | null, ballCount: number, presetId: string | null = null) =>
    ({productId, productAttributeId, ballCount, presetId});

describe('order composition (B4)', () => {
    describe('Rule B: แถวขนม', () => {
        it('Rule B: คู่ซ้ำรวมเป็นแถวเดียว — รวมจำนวน คงลำดับแถวแรก', () => {
            expect(mergeOrderItems([row('p-kati', 'a-dark', 3), row('p-plain', null, 2), row('p-kati', 'a-dark', 4)]))
                .toEqual([row('p-kati', 'a-dark', 7), row('p-plain', null, 2)]);
        });

        // B4b — รวมแถวต่อที่มา (สูตรเดียวกัน / สั่งเดี่ยวด้วยกัน) — ที่มาต่างกันไม่รวม เพื่อแยก "สั่งตามสูตร" กับ "สั่งแยกเดี่ยว" ตอนแพ็ก
        it('Rule B (B4b): คู่ซ้ำจากสูตรเดียวกันรวมกัน คงสูตรไว้', () => {
            expect(mergeOrderItems([row('p-kati', 'a-dark', 5, 'ps-1'), row('p-kati', 'a-dark', 5, 'ps-1')]))
                .toEqual([row('p-kati', 'a-dark', 10, 'ps-1')]);
        });

        it('Rule B (B4b): คู่ซ้ำจากสูตรต่างกัน หรือสูตรกับสั่งเดี่ยว ไม่รวมกัน — ยังบอกที่มาได้', () => {
            expect(mergeOrderItems([row('p-kati', 'a-dark', 5, 'ps-1'), row('p-kati', 'a-dark', 5, 'ps-2')]))
                .toEqual([row('p-kati', 'a-dark', 5, 'ps-1'), row('p-kati', 'a-dark', 5, 'ps-2')]);
            expect(mergeOrderItems([row('p-kati', 'a-dark', 5, 'ps-1'), row('p-kati', 'a-dark', 3), row('p-kati', 'a-dark', 2)]))
                .toEqual([row('p-kati', 'a-dark', 5, 'ps-1'), row('p-kati', 'a-dark', 5, null)]);
        });

        it('Rule B: แป้งที่มีไส้ต้องเลือกไส้ · ไส้ต้องเป็นของแป้งนั้น', () => {
            expect(orderItemProblems([row('p-kati', null, 5)], products)).toEqual([{code: 'ATTRIBUTE_REQUIRED', productId: 'p-kati'}]);
            expect(orderItemProblems([row('p-plain', 'a-dark', 5)], products))
                .toEqual([{code: 'ATTRIBUTE_UNAVAILABLE', productId: 'p-plain', productAttributeId: 'a-dark'}]);
            expect(orderItemProblems([row('p-kati', 'a-dark', 5), row('p-plain', null, 5)], products)).toEqual([]);
        });

        it('Rule B: เพิ่มใหม่ได้เฉพาะแป้ง/ไส้ที่เปิดอยู่ (ปิด · ถูกลบ · ของร้านอื่น = ใช้ไม่ได้)', () => {
            expect(orderItemProblems([row('p-closed', null, 5)], products)).toEqual([{code: 'PRODUCT_UNAVAILABLE', productId: 'p-closed'}]);
            expect(orderItemProblems([row('p-gone', null, 5)], products)).toEqual([{code: 'PRODUCT_UNAVAILABLE', productId: 'p-gone'}]);
            expect(orderItemProblems([row('p-kati', 'a-off', 5)], products))
                .toEqual([{code: 'ATTRIBUTE_UNAVAILABLE', productId: 'p-kati', productAttributeId: 'a-off'}]);
        });

        it('Rule F: แก้ออเดอร์ที่มีแป้งถูกปิดไปแล้ว คงแถวเดิมไว้ได้ (คู่ที่อยู่ในออเดอร์เดิมไม่ตรวจกับ catalog)', () => {
            const kept = new Set(['p-closed:', 'p-kati:a-off', 'p-gone:']);
            expect(orderItemProblems([row('p-closed', null, 5), row('p-kati', 'a-off', 2), row('p-gone', null, 1)], products, kept)).toEqual([]);
            // คู่ใหม่ยังต้องเปิดอยู่
            expect(orderItemProblems([row('p-closed', null, 5), row('p-kati', 'a-taro', 1)], products, new Set(['p-kati:a-off'])))
                .toEqual([{code: 'PRODUCT_UNAVAILABLE', productId: 'p-closed'}]);
        });
    });

    describe('Rule C: สูตร', () => {
        const bag = {
            id: 'ps-mix', packTypeId: 'pk-bag',
            items: [{productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 5}, {productId: 'p-kati', productAttributeId: 'a-taro', ballCount: 5}],
        };
        const plainBox = {id: 'ps-plain', packTypeId: 'pk-box', items: [{productId: 'p-plain', productAttributeId: null, ballCount: 20}]};

        it('Rule C: เลือกสูตร × 2 → เติมแถวขนม (ลูก × 2) และแพ็ก × 2', () => {
            expect(applyPresets([{preset: bag, quantity: 2}])).toEqual({
                items: [row('p-kati', 'a-dark', 10, 'ps-mix'), row('p-kati', 'a-taro', 10, 'ps-mix')],
                packs: [{packTypeId: 'pk-bag', quantity: 2}],
            });
        });

        it('Rule C: เลือกได้หลายสูตรในออเดอร์เดียว — แพ็กชนิดเดียวกันรวมจำนวน', () => {
            const result = applyPresets([{preset: bag, quantity: 1}, {preset: plainBox, quantity: 1}, {preset: bag, quantity: 1}]);
            expect(result.packs).toEqual([{packTypeId: 'pk-bag', quantity: 2}, {packTypeId: 'pk-box', quantity: 1}]);
            expect(orderBallTotal(result.items)).toBe(40);
        });

        it('Rule C: จำนวนสูตร 0 หรือติดลบ ไม่เติมอะไร', () => {
            expect(applyPresets([{preset: bag, quantity: 0}])).toEqual({items: [], packs: []});
        });
    });

    describe('Rule D: ราคา', () => {
        it('Rule D: ยอดรวม = ค่าขนม + ค่าส่ง (ไม่มีเศษทศนิยมลอย)', () => {
            expect(orderTotalAmount(450, 50)).toBe(500);
            expect(orderTotalAmount(0.1, 0.2)).toBe(0.3);
            expect(orderTotalAmount(199.99, 0)).toBe(199.99);
        });
    });

    describe('Rule E: แพ็ก', () => {
        it('Rule E: เก็บเฉพาะแพ็กที่จำนวน > 0 และรวมชนิดซ้ำ', () => {
            expect(positivePacks([{packTypeId: 'pk-bag', quantity: 0}, {packTypeId: 'pk-box', quantity: 2}, {packTypeId: 'pk-box', quantity: 1}]))
                .toEqual([{packTypeId: 'pk-box', quantity: 3}]);
        });

        it('Rule E: แพ็กใหม่ต้องเปิดอยู่ · แพ็กที่อยู่ในออเดอร์เดิมคงไว้ได้', () => {
            expect(orderPackProblems([{packTypeId: 'pk-box', quantity: 1}], packTypes)).toEqual([{code: 'PACK_TYPE_UNAVAILABLE', packTypeId: 'pk-box'}]);
            expect(orderPackProblems([{packTypeId: 'pk-gone', quantity: 1}], packTypes)).toEqual([{code: 'PACK_TYPE_UNAVAILABLE', packTypeId: 'pk-gone'}]);
            expect(orderPackProblems([{packTypeId: 'pk-box', quantity: 1}], packTypes, new Set(['pk-box']))).toEqual([]);
            expect(orderPackProblems([{packTypeId: 'pk-bag', quantity: 3}], packTypes)).toEqual([]);
        });

        it('Rule E: ลูกไม่เท่าความจุแพ็กไม่ใช่ปัญหา — แค่ข้อมูลแสดง', () => {
            const items = [row('p-plain', null, 7)];
            const packs = [{packBallCount: 10, quantity: 2}];
            expect(orderBallTotal(items)).toBe(7);
            expect(orderPackCapacity(packs)).toBe(20);
            expect(orderItemProblems(items, products)).toEqual([]);
            expect(orderPackProblems([{packTypeId: 'pk-bag', quantity: 2}], packTypes)).toEqual([]);
        });
    });
});
