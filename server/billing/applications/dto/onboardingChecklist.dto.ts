// S2a — checklist ของร้านขนม: บังคับแค่ข้อมูลร้าน (docs/feature/bakery/S2a-remove-dorm-business-code.md)
// B2/B3 จะเพิ่ม hasProduct/hasPackType
export interface IResponseOnboardingChecklistStatus {
    hasWorkSpaceProfile: boolean;
    // ข้อมูลประกอบ ไม่ใช้ตัดสินว่าตั้งค่าครบ: เคยมีช่องทางชำระ (รวมที่ลบแล้ว) หรือข้ามไว้ (K9-1 ดู docs/keen/k9-onboarding-skip-payment-plan.md)
    hasPaymentMethod: boolean;
    // ข้อมูลประกอบ: ข้ามขั้นช่องทางชำระไว้ / มีช่องทางที่ใช้งานอยู่
    paymentSetupSkipped: boolean;
    hasActivePaymentMethod: boolean;
}

// ย้ายมาจาก server/share/libs/onboardingChecklist.ts — share import billing ไม่ได้ (docs/fix/architecture/ddd-boundaries-lint-gaps.md)
export function isOnboardingComplete(checklist: IResponseOnboardingChecklistStatus): boolean {
    return checklist.hasWorkSpaceProfile;
}
