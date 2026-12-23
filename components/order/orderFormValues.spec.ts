import {describe, it, expect} from 'vitest';
import {isLastPresetRow, groupOrderLines, withPresetQuantity} from './orderFormValues';
import type {IResponseOrder} from '@/server/order/applications/dto/order.dto';

// B6 ข้อ 8 — ลบแถวสุดท้ายของสูตร = เอาสูตรออก · กฎจัดกลุ่มแถวสูตร/เดี่ยว (Rule C) ใช้ groupOrderLines ตัวเดียว
const row = (presetId: string, productId = 'p-kati') => ({productId, productAttributeId: '', ballCount: '10', presetId});

describe('isLastPresetRow (B6 ข้อ 8)', () => {
    const presetIds = new Set(['ps-mix']);

    it('แถวเดียวของสูตร → เป็นแถวสุดท้าย (ลบแล้วต้องเอาสูตรออก)', () => {
        expect(isLastPresetRow([row('ps-mix'), row('')], presetIds, 0)).toBe(true);
    });

    it('สูตรมี 2 แถว → ลบแถวหนึ่งไม่ใช่แถวสุดท้าย', () => {
        const items = [row('ps-mix'), row('ps-mix', 'p-plain')];
        expect(isLastPresetRow(items, presetIds, 0)).toBe(false);
        expect(isLastPresetRow(items, presetIds, 1)).toBe(false);
    });

    it('แถวสั่งเดี่ยว (presetId ว่าง หรือสูตรไม่อยู่ในออเดอร์) → ไม่ใช่แถวของสูตร', () => {
        expect(isLastPresetRow([row('')], presetIds, 0)).toBe(false);
        expect(isLastPresetRow([row('ps-gone')], presetIds, 0)).toBe(false);
    });

    it('ลบแถวสุดท้ายผ่าน withPresetQuantity(...,0) แล้วไม่เหลือสูตร "× n · 0 ลูก"', () => {
        const choice = {id: 'ps-mix', name: 'กะทิคละไส้', packTypeId: 'pk-bag', items: [{productId: 'p-kati', productAttributeId: null, ballCount: 5}], closed: false};
        const next = withPresetQuantity({items: [row('ps-mix')], presets: [{presetId: 'ps-mix', quantity: '2'}], packs: [{packTypeId: 'pk-bag', quantity: '2'}]} as never, choice as never, 0);
        expect(next.presets).toEqual([]);
        expect(next.items.some((item) => item.presetId === 'ps-mix')).toBe(false);
    });
});

describe('groupOrderLines (B6 Rule C)', () => {
    it('คู่แป้ง/ไส้เดียวกันแต่ที่มาต่างกัน → คนละบล็อก ไม่รวมกัน', () => {
        const order = {
            presets: [{presetId: 'ps-mix', presetName: 'กะทิคละไส้', quantity: 1, ballCount: 10}],
            items: [
                {productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 10, presetId: 'ps-mix'},
                {productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 5, presetId: null},
            ],
        } as unknown as IResponseOrder;
        const {presets, singles} = groupOrderLines(order);
        expect(presets[0].items.map((item) => item.ballCount)).toEqual([10]);
        expect(singles.map((item) => item.ballCount)).toEqual([5]);
    });
});
