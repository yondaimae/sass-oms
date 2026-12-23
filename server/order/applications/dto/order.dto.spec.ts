import {describe, it, expect} from 'vitest';
import {MessageKeyMap} from '@/messages';
import {ORDER_CHANNELS, OrderCreateSchema, OrderUpdateSchema, ProductionSummarySchema} from './order.dto';

const input = (overrides: Record<string, unknown> = {}) => ({
    workSpaceId: 'ws-1',
    customerName: '  คุณแอน  ',
    channel: 'LINE',
    orderedOn: '2026-12-20',
    dueOn: '2026-12-24',
    itemsAmount: '450',
    shippingAmount: '50.5',
    items: [{productId: 'p-kati', productAttributeId: 'a-dark', ballCount: '10'}],
    packs: [{packTypeId: 'pk-bag', quantity: '1'}, {packTypeId: 'pk-box', quantity: '0'}],
    ...overrides,
});

const messageAt = (overrides: Record<string, unknown>, path: string) => {
    const result = OrderCreateSchema.safeParse(input(overrides));
    expect(result.success, `expected ${path} to fail`).toBe(false);
    return result.error!.issues.find((issue) => issue.path.join('.') === path)?.message;
};

describe('order DTO (B4)', () => {
    it('ช่องทางคงที่ 5 แบบ: LINE · Facebook · โทรศัพท์ · หน้าร้าน · อื่นๆ', () => {
        expect(ORDER_CHANNELS).toEqual(['LINE', 'FACEBOOK', 'PHONE', 'STOREFRONT', 'OTHER']);
        expect(messageAt({channel: 'EMAIL'}, 'channel')).toBeDefined();
    });

    it('แปลงค่าจากฟอร์ม: ตัดช่องว่างชื่อ · เงิน/จำนวนเป็นตัวเลข · วันที่คงเป็นวันเดิม · แพ็ก 0 ถูกตัดทิ้ง', () => {
        const parsed = OrderCreateSchema.parse(input());
        expect(parsed.customerName).toBe('คุณแอน');
        expect(parsed.itemsAmount).toBe(450);
        expect(parsed.shippingAmount).toBe(50.5);
        expect(parsed.dueOn).toBe('2026-12-24');
        expect(parsed.items).toEqual([{productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 10, presetId: null}]);
        expect(parsed.packs).toEqual([{packTypeId: 'pk-bag', quantity: 1}]);
        expect(parsed.note).toBeNull();
    });

    describe('Rule A: วันที่', () => {
        it('Rule A: วันส่งบังคับ', () => {
            expect(messageAt({dueOn: undefined}, 'dueOn')).toBe(MessageKeyMap.validate.required);
            expect(messageAt({dueOn: ''}, 'dueOn')).toBe(MessageKeyMap.validate.required);
        });

        it('Rule A: วันที่ที่ไม่มีจริงไม่ผ่าน', () => {
            expect(messageAt({dueOn: '2026-02-30'}, 'dueOn')).toBe(MessageKeyMap.validate.invalidDate);
        });

        it('Rule A: วันส่งก่อนวันสั่งไม่ได้ · วันเดียวกันได้', () => {
            expect(messageAt({orderedOn: '2026-12-20', dueOn: '2026-12-19'}, 'dueOn')).toBe(MessageKeyMap.validate.dueBeforeOrdered);
            expect(OrderCreateSchema.safeParse(input({orderedOn: '2026-12-20', dueOn: '2026-12-20'})).success).toBe(true);
        });
    });

    describe('Rule B: ขนม', () => {
        it('Rule B: ต้องมีอย่างน้อย 1 แถว', () => {
            expect(messageAt({items: []}, 'items')).toBe(MessageKeyMap.validate.orderItemsRequired);
        });

        it.each(['0', '1.5', '-1'])('Rule B: จำนวนลูก %j ไม่ผ่าน', (ballCount) => {
            expect(OrderCreateSchema.safeParse(input({items: [{productId: 'p-kati', productAttributeId: 'a-dark', ballCount}]})).success).toBe(false);
        });
    });

    describe('Rule D: ราคา', () => {
        it('Rule D: ค่าขนม/ค่าส่ง 0 ได้', () => {
            expect(OrderCreateSchema.safeParse(input({itemsAmount: '0', shippingAmount: 0})).success).toBe(true);
        });

        it('Rule D: ติดลบ/ทศนิยมเกิน 2 ไม่ผ่าน', () => {
            expect(messageAt({itemsAmount: '-1'}, 'itemsAmount')).toBe(MessageKeyMap.validate.amountNotNegative);
            expect(messageAt({shippingAmount: '10.555'}, 'shippingAmount')).toBe(MessageKeyMap.validate.priceMaxTwoDecimals);
            expect(messageAt({itemsAmount: ''}, 'itemsAmount')).toBe(MessageKeyMap.validate.required);
        });
    });

    describe('Rule E: แพ็ก', () => {
        it('Rule E: ต้องมีแพ็กอย่างน้อย 1 (ทุกช่องเป็น 0 = ไม่มีแพ็ก)', () => {
            expect(messageAt({packs: [{packTypeId: 'pk-bag', quantity: '0'}]}, 'packs')).toBe(MessageKeyMap.validate.orderPacksRequired);
            expect(messageAt({packs: []}, 'packs')).toBe(MessageKeyMap.validate.orderPacksRequired);
        });
    });

    it('ชื่อลูกค้าบังคับ', () => {
        expect(messageAt({customerName: '   '}, 'customerName')).toBe(MessageKeyMap.validate.required);
    });

    it('แก้ออเดอร์ใช้กติกาเดียวกัน + ต้องมี id', () => {
        expect(OrderUpdateSchema.safeParse(input({id: 'o-1'})).success).toBe(true);
        expect(OrderUpdateSchema.safeParse(input()).success).toBe(false);
        expect(OrderUpdateSchema.safeParse(input({id: 'o-1', orderedOn: '2026-12-25'})).success).toBe(false);
    });
    // review L9/L10 — เพดานต่อแถวตรวจหลังรวมคู่ซ้ำ · ทศนิยมตรวจจากตัวเลขที่พิมพ์ (ไม่พึ่ง float ใกล้เพดาน)
    it('แถวคู่เดียวกันรวมแล้วเกิน 10,000 ลูก → orderBallCountMax ที่ items', () => {
        const row = {productId: 'p-plain', productAttributeId: null, ballCount: 6000, presetId: null};
        const result = OrderCreateSchema.safeParse(input({items: [row, row]}));
        expect(result.success).toBe(false);
        expect(result.error!.issues.some((issue) => issue.path.join('.') === 'items' && issue.message === MessageKeyMap.validate.orderBallCountMax)).toBe(true);
    });

    it('แพ็กชนิดเดียวกันรวมแล้วเกิน 1,000 → orderPackQuantityMax ที่ packs', () => {
        const pack = {packTypeId: 'pk-bag', quantity: 600};
        const result = OrderCreateSchema.safeParse(input({packs: [pack, pack]}));
        expect(result.success).toBe(false);
        expect(result.error!.issues.some((issue) => issue.path.join('.') === 'packs' && issue.message === MessageKeyMap.validate.orderPackQuantityMax)).toBe(true);
    });

    it('ยอดทศนิยม 2 ตำแหน่งใกล้เพดานผ่าน · 3 ตำแหน่งไม่ผ่าน', () => {
        expect(OrderCreateSchema.safeParse(input({itemsAmount: '99999999.99'})).success).toBe(true);
        expect(OrderCreateSchema.safeParse(input({itemsAmount: '99999999.97'})).success).toBe(true);
        expect(OrderCreateSchema.safeParse(input({itemsAmount: '10.555'})).success).toBe(false);
    });
});

// B5 กติกา 9 — วันที่ใน URL ผิดอะไรก็ตาม (รวมยาวเกิน) ต้องไม่ error: ส่ง undefined ให้ orchestrator ใช้วันนี้ (review M1)
describe('ProductionSummarySchema — B5', () => {
    it('วันที่ปกติผ่านตามเดิม', () => {
        expect(ProductionSummarySchema.parse({workSpaceId: 'ws-1', date: ' 2026-12-24 '}).date).toBe('2026-12-24');
    });

    it('ยาวเกิน / ไม่ส่ง → undefined (ไม่ error)', () => {
        expect(ProductionSummarySchema.parse({workSpaceId: 'ws-1', date: 'a'.repeat(21)}).date).toBeUndefined();
        expect(ProductionSummarySchema.parse({workSpaceId: 'ws-1'}).date).toBeUndefined();
    });
});
