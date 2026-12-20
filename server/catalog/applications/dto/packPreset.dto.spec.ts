import {describe, it, expect} from 'vitest';
import {MessageKeyMap} from '@/messages';
import {PACK_BALL_MAX, PackTypeCreateSchema, PackTypeUpdateSchema} from './packType.dto';
import {PresetCreateSchema, PresetUpdateSchema} from './preset.dto';

// B3 — docs/feature/bakery/B3-pack-types-presets.md กติกา 1 (ชื่อ) · 3 (จำนวนลูก)
const messageAt = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, path: string) =>
    result.error?.issues.find((issue) => issue.path.join('.') === path)?.message;
const item = {productId: 'p-1', productAttributeId: 'a-1', ballCount: 10};

describe('pack type / preset DTO', () => {
    it('Rule A: ชื่อแพ็ก/สูตร ตัดช่องว่าง · ห้ามว่าง', () => {
        expect(PackTypeCreateSchema.parse({workSpaceId: 'ws-1', name: '  ถุง  ', ballCount: 10}).name).toBe('ถุง');
        expect(PresetCreateSchema.parse({workSpaceId: 'ws-1', name: ' กะทิคละไส้ ', packTypeId: 'pk-1', items: [item]}).name).toBe('กะทิคละไส้');
        expect(messageAt(PackTypeCreateSchema.safeParse({workSpaceId: 'ws-1', name: '   ', ballCount: 10}), 'name')).toBe(MessageKeyMap.validate.required);
        expect(messageAt(PresetCreateSchema.safeParse({workSpaceId: 'ws-1', name: '', packTypeId: 'pk-1', items: [item]}), 'name'))
            .toBe(MessageKeyMap.validate.required);
    });

    it('Rule B: ขนาดแพ็กเป็นจำนวนเต็ม 1..PACK_BALL_MAX (รับตัวเลขที่มาเป็นข้อความจากฟอร์ม)', () => {
        expect(PackTypeCreateSchema.parse({workSpaceId: 'ws-1', name: 'ถุง', ballCount: '10'}).ballCount).toBe(10);
        for (const ballCount of [0, -1, 1.5, PACK_BALL_MAX + 1, 'abc']) {
            expect(PackTypeCreateSchema.safeParse({workSpaceId: 'ws-1', name: 'ถุง', ballCount}).success).toBe(false);
        }
        expect(messageAt(PackTypeCreateSchema.safeParse({workSpaceId: 'ws-1', name: 'ถุง', ballCount: 0}), 'ballCount'))
            .toBe(MessageKeyMap.validate.ballCountMin);
    });

    it('Rule B: จำนวนลูกต่อแถวต้อง ≥ 1 และเป็นจำนวนเต็ม', () => {
        for (const ballCount of [0, -2, 1.5]) {
            const result = PresetCreateSchema.safeParse({workSpaceId: 'ws-1', name: 'x', packTypeId: 'pk-1', items: [{...item, ballCount}]});
            expect(result.success).toBe(false);
        }
        expect(messageAt(PresetCreateSchema.safeParse({workSpaceId: 'ws-1', name: 'x', packTypeId: 'pk-1', items: [{...item, ballCount: 0}]}),
            'items.0.ballCount')).toBe(MessageKeyMap.validate.ballCountMin);
    });

    it('Rule B: สูตรต้องมีอย่างน้อย 1 แถว · ไส้ "" = ไม่มีไส้ (null)', () => {
        expect(PresetCreateSchema.safeParse({workSpaceId: 'ws-1', name: 'x', packTypeId: 'pk-1', items: []}).success).toBe(false);
        const parsed = PresetCreateSchema.parse({workSpaceId: 'ws-1', name: 'x', packTypeId: 'pk-1', items: [{...item, productAttributeId: ''}]});
        expect(parsed.items[0].productAttributeId).toBeNull();
    });

    it('แก้สูตร: เปิด/ปิดอย่างเดียวได้ · แพ็กกับรายการต้องส่งมาคู่กัน', () => {
        expect(PresetUpdateSchema.parse({workSpaceId: 'ws-1', id: 'ps-1', isActive: false})).toEqual({workSpaceId: 'ws-1', id: 'ps-1', isActive: false});
        expect(PresetUpdateSchema.safeParse({workSpaceId: 'ws-1', id: 'ps-1', packTypeId: 'pk-2'}).success).toBe(false);
        expect(PresetUpdateSchema.safeParse({workSpaceId: 'ws-1', id: 'ps-1', items: [item]}).success).toBe(false);
        expect(PresetUpdateSchema.safeParse({workSpaceId: 'ws-1', id: 'ps-1', name: 'x', packTypeId: 'pk-1', items: [item]}).success).toBe(true);
    });

    it('แก้แพ็ก: ส่งเฉพาะสวิตช์เปิด/ปิดได้', () => {
        expect(PackTypeUpdateSchema.parse({workSpaceId: 'ws-1', id: 'pk-1', isActive: false})).toEqual({workSpaceId: 'ws-1', id: 'pk-1', isActive: false});
    });
});
