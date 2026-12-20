import {describe, it, expect} from 'vitest';
import {PRODUCT} from './product';

// B1 ข้อ B — ค่าของ product ที่เดียว: Bakery รุ่นแรกเป็นร้านเดียว ซ่อนส่วน platform (โค้ด platform คงไว้)
// docs/feature/bakery/B1-skeleton-login-shop-settings.md
describe('PRODUCT (Bakery)', () => {
    it('Rule B: ชื่อแอปคือ Bakery และปิดการสมัครเอง (พนักงานเข้าทางคำเชิญ)', () => {
        expect(PRODUCT.name).toBe('Bakery');
        expect(PRODUCT.signupEnabled).toBe(false);
    });

    it('Rule C: ร้านไม่เห็นแผนราคา พื้นที่ทำงาน และคู่มือของหอ', () => {
        expect(PRODUCT.showPlanUi).toBe(false);
        expect(PRODUCT.showWorkspaceSwitcher).toBe(false);
        expect(PRODUCT.showHelp).toBe(false);
    });
});
