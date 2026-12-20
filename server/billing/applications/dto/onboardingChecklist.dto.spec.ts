import {describe, it, expect} from 'vitest';
import {IResponseOnboardingChecklistStatus, isOnboardingComplete} from './onboardingChecklist.dto';

// S2a — ร้านขนมบังคับข้อมูลร้าน (docs/feature/bakery/S2a-remove-dorm-business-code.md)
// B2 — + มีแป้งที่เปิดอยู่อย่างน้อย 1 อย่าง (docs/feature/bakery/B2-products-attributes.md Rule E)
const complete: IResponseOnboardingChecklistStatus = {
    hasWorkSpaceProfile: true,
    hasProduct: true,
    hasPaymentMethod: true,
    hasActivePaymentMethod: true,
};

describe('isOnboardingComplete', () => {
    it('Rule A: ร้านที่กรอกข้อมูลร้านและมีแป้งที่เปิดอยู่แล้ว ถือว่าตั้งค่าครบ', () => {
        expect(isOnboardingComplete(complete)).toBe(true);
    });

    it('Rule A: ร้านที่ยังไม่กรอกข้อมูลร้าน ยังไม่ครบ', () => {
        expect(isOnboardingComplete({...complete, hasWorkSpaceProfile: false})).toBe(false);
    });

    it('Rule E: ร้านที่มีข้อมูลร้านแต่ไม่มีแป้งที่เปิดอยู่ ยังตั้งค่าไม่ครบ', () => {
        expect(isOnboardingComplete({...complete, hasProduct: false})).toBe(false);
    });

    it('Rule A: ไม่มีช่องทางชำระก็ถือว่าครบ — ช่องทางชำระเป็นข้อมูลประกอบ ไม่บังคับ', () => {
        expect(isOnboardingComplete({...complete, hasPaymentMethod: false, hasActivePaymentMethod: false})).toBe(true);
    });

    it('Rule A: ไม่มีขั้นของหอ (ห้อง/ค่าน้ำไฟ/ค่าส่วนกลาง/รอบบิล) เหลือใน checklist', () => {
        expect(Object.keys(complete).sort()).toEqual(
            ['hasActivePaymentMethod', 'hasPaymentMethod', 'hasProduct', 'hasWorkSpaceProfile'],
        );
    });
});
