export interface IResponseOnboardingChecklistStatus {
    hasWorkSpaceProfile: boolean;
    // ขั้น "ช่องทางชำระเงิน" เสร็จ = เคยมีช่องทาง (รวมที่ลบแล้ว) หรือข้ามไว้ — ไม่ใช่ "มีช่องทางที่ใช้งานอยู่" (ใช้ hasActivePaymentMethod)
    // K9-1 ดู docs/keen/k9-onboarding-skip-payment-plan.md
    hasPaymentMethod: boolean;
    hasCommonExpense: boolean;
    hasUtilitySetting: boolean;
    hasBillingConfig: boolean;
    hasRoom: boolean;
    // K9-1 — ข้อมูลประกอบ ไม่ใช้ตัดสินว่าตั้งค่าครบ: ข้ามขั้นช่องทางชำระเงินไว้ / มีช่องทางที่ผู้เช่าเห็นบนบิล
    paymentSetupSkipped: boolean;
    hasActivePaymentMethod: boolean;
}

// ย้ายมาจาก server/share/libs/onboardingChecklist.ts — share import billing ไม่ได้ (docs/fix/architecture/ddd-boundaries-lint-gaps.md)
export function isOnboardingComplete(checklist: IResponseOnboardingChecklistStatus): boolean {
    return checklist.hasWorkSpaceProfile
        && checklist.hasPaymentMethod
        && checklist.hasCommonExpense
        && checklist.hasUtilitySetting
        && checklist.hasBillingConfig
        && checklist.hasRoom;
}
