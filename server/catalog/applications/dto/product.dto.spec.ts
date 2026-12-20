import {describe, it, expect} from 'vitest';
import {MessageKeyMap} from '@/messages';
import {ProductAttributeCreateSchema, ProductAttributeUpdateSchema, ProductCreateSchema, ProductUpdateSchema} from './product.dto';

// B2 Rule A — ชื่อ (กติกา 1) · มติข้อ 2 — ราคา optional
const messageAt = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, path: string) =>
    result.error?.issues.find((issue) => issue.path.join('.') === path)?.message;

describe('product DTO', () => {
    it('Rule A: ชื่อว่าง/มีแต่ช่องว่าง ไม่ผ่าน', () => {
        for (const name of ['', '   ']) {
            expect(messageAt(ProductCreateSchema.safeParse({workSpaceId: 'ws-1', name}), 'name')).toBe(MessageKeyMap.validate.required);
            expect(messageAt(ProductAttributeCreateSchema.safeParse({workSpaceId: 'ws-1', productId: 'p-1', name}), 'name'))
                .toBe(MessageKeyMap.validate.required);
        }
    });

    it('Rule A: ตัดช่องว่างหน้าหลังของชื่อ', () => {
        expect(ProductCreateSchema.parse({workSpaceId: 'ws-1', name: '  แป้งกะทิ  '}).name).toBe('แป้งกะทิ');
        expect(ProductAttributeCreateSchema.parse({workSpaceId: 'ws-1', productId: 'p-1', name: ' ดาร์กช็อก '}).name).toBe('ดาร์กช็อก');
    });

    // B3 Rule G — groupName ไม่อยู่ใน DTO แล้ว (server ใส่ "ไส้" เอง) · client ส่งมาก็ถูกตัดทิ้ง
    it('Rule G: สร้าง/แก้ไส้ client ส่ง groupName มาก็ไม่ใช้', () => {
        const created = ProductAttributeCreateSchema.parse({workSpaceId: 'ws-1', productId: 'p-1', name: 'ลูกเกด', groupName: 'ขนาด'});
        expect(created).toEqual({workSpaceId: 'ws-1', productId: 'p-1', name: 'ลูกเกด'});
        const updated = ProductAttributeUpdateSchema.parse({workSpaceId: 'ws-1', id: 'a-1', name: 'ลูกเกด', groupName: 'ขนาด'});
        expect(updated).toEqual({workSpaceId: 'ws-1', id: 'a-1', name: 'ลูกเกด'});
    });

    it('ราคา: ไม่ส่ง/null/"" = ไม่มีราคา · มากกว่า 0 ทศนิยมไม่เกิน 2 ตำแหน่ง', () => {
        expect(ProductCreateSchema.parse({workSpaceId: 'ws-1', name: 'x'}).price).toBeUndefined();
        expect(ProductCreateSchema.parse({workSpaceId: 'ws-1', name: 'x', price: null}).price).toBeNull();
        expect(ProductCreateSchema.parse({workSpaceId: 'ws-1', name: 'x', price: ''}).price).toBeNull();
        expect(ProductCreateSchema.parse({workSpaceId: 'ws-1', name: 'x', price: '25.50'}).price).toBe(25.5);
        expect(messageAt(ProductCreateSchema.safeParse({workSpaceId: 'ws-1', name: 'x', price: '25.555'}), 'price'))
            .toBe(MessageKeyMap.validate.priceMaxTwoDecimals);
    });

    it('แก้แป้ง: ส่งเฉพาะสวิตช์เปิด/ปิดได้ (ไม่ต้องส่งชื่อ)', () => {
        expect(ProductUpdateSchema.parse({workSpaceId: 'ws-1', id: 'p-1', isActive: false})).toEqual({workSpaceId: 'ws-1', id: 'p-1', isActive: false});
    });

    // review L3 — คอลัมน์ Decimal(10,2) เก็บได้ไม่เกิน 99,999,999.99: เกินต้องเป็น validation ไม่ใช่ 500 จาก Postgres
    it('Rule A: ราคาเกินที่คอลัมน์เก็บได้ ถูกปฏิเสธที่ zod', () => {
        expect(ProductCreateSchema.safeParse({workSpaceId: 'ws-1', name: 'กะทิ', price: '99999999.99'}).success).toBe(true);
        expect(ProductCreateSchema.safeParse({workSpaceId: 'ws-1', name: 'กะทิ', price: 1e9}).success).toBe(false);
    });
});
