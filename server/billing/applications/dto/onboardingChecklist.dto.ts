// S2a — checklist ของร้านขนม: บังคับแค่ข้อมูลร้าน (docs/feature/bakery/S2a-remove-dorm-business-code.md)
// B2 — + มีแป้งที่เปิดอยู่อย่างน้อย 1 อย่าง (hasProduct) (docs/feature/bakery/B2-products-attributes.md)
// B3 — + มีแพ็กที่เปิดอยู่อย่างน้อย 1 แบบ (hasPackType) · สูตรไม่บังคับ (docs/feature/bakery/B3-pack-types-presets.md)
export interface IResponseOnboardingChecklistStatus {
    hasWorkSpaceProfile: boolean;
    // แป้งที่เปิดอยู่และไม่ถูกลบ ≥ 1 — ไม่มีแป้ง = กรอกออเดอร์ไม่ได้ · ปิดแป้งตัวสุดท้าย = กลับเข้าโหมดตั้งค่า
    hasProduct: boolean;
    // แพ็กที่เปิดอยู่และไม่ถูกลบ ≥ 1 — ไม่มีแพ็ก = กรอกออเดอร์ไม่ได้
    hasPackType: boolean;
    // ข้อมูลประกอบ ไม่ใช้ตัดสินว่าตั้งค่าครบ: เคยมีช่องทางชำระ (รวมที่ลบแล้ว) / มีช่องทางที่ใช้งานอยู่
    // S2b ลบขั้น "ข้ามช่องทางชำระ" (paymentSetupSkipped) ของหอ — docs/feature/bakery/S2b-schema-baseline-seed.md
    hasPaymentMethod: boolean;
    hasActivePaymentMethod: boolean;
}

// ย้ายมาจาก server/share/libs/onboardingChecklist.ts — share import billing ไม่ได้ (docs/fix/architecture/ddd-boundaries-lint-gaps.md)
export function isOnboardingComplete(checklist: IResponseOnboardingChecklistStatus): boolean {
    return checklist.hasWorkSpaceProfile && checklist.hasProduct && checklist.hasPackType;
}
