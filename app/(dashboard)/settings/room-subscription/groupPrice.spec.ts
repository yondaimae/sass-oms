import {describe, it, expect} from 'vitest';
import {formatGroupPrice} from './groupPrice';

// Rule E — การ์ดกลุ่มไม่แสดงราคาเดียวที่ผิด: แก้ราคาจากบิลทำให้ห้องในกลุ่มราคาต่างกันได้
// ดู docs/fix/billing/edit-invoice-subscription-mechanic.md
describe('formatGroupPrice', () => {
    it('shows a single price when every member pays the same amount', () => {
        expect(formatGroupPrice([{amount: 200}, {amount: 200}])).toBe('฿200');
    });

    it('shows a price range when members of a group have different amounts', () => {
        expect(formatGroupPrice([{amount: 300}, {amount: 1500}, {amount: 200}])).toBe('฿200–1,500');
    });
});
