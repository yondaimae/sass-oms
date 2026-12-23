import {describe, it, expect} from 'vitest';
import {MessageKeyMap} from '@/messages';
import {OrderCreateSchema, OrderFormSchema, OrderUpdateSchema} from './order.dto';

// B6 ข้อ 8 (ฝั่ง server) — ทุกสูตรในออเดอร์ต้องมีแถวขนมอย่างน้อย 1 แถว กันบันทึกเป็น "สูตร × 2 · 0 ลูก" (docs/feature/bakery/B6-packing-tab.md)
const base = {
    workSpaceId: 'ws-1', customerName: 'คุณแอน', channel: 'LINE', orderedOn: '2026-12-20', dueOn: '2026-12-24',
    itemsAmount: '450', shippingAmount: '50', packs: [{packTypeId: 'pk-bag', quantity: '1'}],
};
const single = {productId: 'p-plain', productAttributeId: null, ballCount: '6', presetId: null};
const presetRow = {productId: 'p-kati', productAttributeId: 'a-dark', ballCount: '10', presetId: 'ps-mix'};

const needsItemsIssue = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
    result.error?.issues.find((issue) => issue.path.join('.') === 'presets');

describe.each([
    ['OrderCreateSchema', (value: Record<string, unknown>) => OrderCreateSchema.safeParse({...base, ...value})],
    ['OrderUpdateSchema', (value: Record<string, unknown>) => OrderUpdateSchema.safeParse({...base, id: 'o-1', ...value})],
    ['OrderFormSchema (ฟอร์มหน้า /)', (value: Record<string, unknown>) => OrderFormSchema.safeParse({...base, ...value})],
])('%s — สูตรต้องมีแถวขนม (B6 ข้อ 8)', (_name, parse) => {
    it('สูตร × 2 แต่ไม่มีแถวของสูตรเลย (มีแต่แถวเดี่ยว) → ปฏิเสธ ที่ path presets พร้อมข้อความไทย', () => {
        const result = parse({presets: [{presetId: 'ps-mix', quantity: '2'}], items: [single]});
        expect(result.success).toBe(false);
        expect(needsItemsIssue(result as never)?.message).toBe(MessageKeyMap.validate.orderPresetNeedsItems);
    });

    it('มีหลายสูตร สูตรหนึ่งไม่มีแถว → ปฏิเสธ แม้อีกสูตรมีแถว', () => {
        const result = parse({
            presets: [{presetId: 'ps-mix', quantity: '1'}, {presetId: 'ps-other', quantity: '1'}],
            items: [presetRow],
        });
        expect(result.success).toBe(false);
        expect(needsItemsIssue(result as never)?.message).toBe(MessageKeyMap.validate.orderPresetNeedsItems);
    });

    it('สูตรมีแถวอย่างน้อย 1 แถว → ผ่าน', () => {
        expect(parse({presets: [{presetId: 'ps-mix', quantity: '2'}], items: [presetRow, single]}).success).toBe(true);
    });

    it('ไม่มีสูตรในออเดอร์ (สั่งเดี่ยวล้วน) → ผ่านเหมือนเดิม', () => {
        expect(parse({items: [single]}).success).toBe(true);
    });
});
