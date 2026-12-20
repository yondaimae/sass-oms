import {describe, it, expect, vi, beforeEach} from 'vitest';

// B1 Rule B — /signup (+ /signup/check-email) ตอบ 404 เมื่อปิดการสมัคร — หน้า signup เป็น Client Component จึง gate ที่ server layout
const product = vi.hoisted(() => ({PRODUCT: {name: 'Bakery', signupEnabled: false, showPlanUi: false, showWorkspaceSwitcher: false, showHelp: false}}));
vi.mock('@/server/share/config/product', () => product);
vi.mock('next/navigation', () => ({
    notFound: vi.fn(() => {
        throw new Error('NEXT_NOT_FOUND');
    }),
}));

import {notFound} from 'next/navigation';
import SignUpLayout from './layout';

describe('SignUpLayout', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        product.PRODUCT.signupEnabled = false;
    });

    it('Rule B: /signup ตอบ notFound เมื่อ signupEnabled = false', () => {
        expect(() => SignUpLayout({children: 'form'})).toThrow('NEXT_NOT_FOUND');
        expect(notFound).toHaveBeenCalledTimes(1);
    });

    it('แสดงหน้าสมัครตามเดิมเมื่อเปิด signup (โค้ด platform คงไว้)', () => {
        product.PRODUCT.signupEnabled = true;
        expect(SignUpLayout({children: 'form'})).toBe('form');
        expect(notFound).not.toHaveBeenCalled();
    });
});
