import {describe, it, expect} from 'vitest';
import {IResponseOnboardingChecklistStatus, isOnboardingComplete} from './onboardingChecklist.dto';

// S2a — ร้านขนมบังคับแค่ข้อมูลร้าน (docs/feature/bakery/S2a-remove-dorm-business-code.md)
const complete: IResponseOnboardingChecklistStatus = {
    hasWorkSpaceProfile: true,
    hasPaymentMethod: true,
    paymentSetupSkipped: false,
    hasActivePaymentMethod: true,
};

describe('isOnboardingComplete', () => {
    it('Rule A: ร้านที่กรอกข้อมูลร้านแล้ว ถือว่าตั้งค่าครบ', () => {
        expect(isOnboardingComplete(complete)).toBe(true);
    });

    it('Rule A: ร้านที่ยังไม่กรอกข้อมูลร้าน ยังไม่ครบ', () => {
        expect(isOnboardingComplete({...complete, hasWorkSpaceProfile: false})).toBe(false);
    });

    it('Rule A: ไม่มีช่องทางชำระก็ถือว่าครบ — ช่องทางชำระเป็นข้อมูลประกอบ ไม่บังคับ', () => {
        expect(isOnboardingComplete({
            hasWorkSpaceProfile: true,
            hasPaymentMethod: false,
            paymentSetupSkipped: false,
            hasActivePaymentMethod: false,
        })).toBe(true);
    });

    it('Rule A: ไม่มีขั้นของหอ (ห้อง/ค่าน้ำไฟ/ค่าส่วนกลาง/รอบบิล) เหลือใน checklist', () => {
        expect(Object.keys(complete).sort()).toEqual(
            ['hasActivePaymentMethod', 'hasPaymentMethod', 'hasWorkSpaceProfile', 'paymentSetupSkipped'],
        );
    });
});
