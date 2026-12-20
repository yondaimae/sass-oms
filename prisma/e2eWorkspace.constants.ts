// ค่าที่ prisma/seed-e2e-workspace.ts กับ spec ใน e2e/ ใช้ร่วมกัน — อยู่ใน prisma/ ไม่ใช่ e2e/ เพราะ .dockerignore ตัด e2e/ ออกจาก image
// แต่ tsconfig type-check ทุกไฟล์ .ts ตอน `next build` — seed ที่ import จาก e2e/ ทำให้ build image ล้ม

// ชื่อร้านหลักของบัญชี E2E (แทน placeholder "Default" — ทำให้ checklist ข้อมูลร้านครบ)
export const E2E_MAIN_WORKSPACE_NAME = 'E2E Shop';

// ร้านที่ 2 ของบัญชี E2E ใน tenant เดียวกัน — ใช้สลับร้านใน e2e/workspace/multiTabGuard.e2e-spec.ts
// S2b — แทน workspace "E2E Billing" ของหอ (docs/feature/bakery/S2b-schema-baseline-seed.md)
export const E2E_SECOND_WORKSPACE_NAME = 'E2E Second Shop';

// ช่องทางชำระเงินของ workspace E2E — seed ใส่ตรงเข้า DB ข้ามฟอร์ม จึงต้องผ่านกติกาเดียวกับแอป (e2e/support/e2eSeedData.spec.ts)
// โอนผ่านธนาคารต้องมี qrPayload เป็น Thai QR — ดู docs/fix/logger/digest-noise-not-signed-in-and-e2e-payment.md,
// docs/fix/billing/payment-method-qr-rules.md
// B2 — แป้งที่เปิดอยู่ของ workspace ทดสอบ (ขั้นบังคับ hasProduct)
export const E2E_PRODUCT_NAME = 'E2E แป้ง';
// B3 — แพ็กที่เปิดอยู่ของ workspace ทดสอบ (ขั้นบังคับ hasPackType)
export const E2E_PACK_TYPE_NAME = 'E2E ถุง';
export const E2E_PACK_TYPE_BALL_COUNT = 10;
// B4 — สูตรของ workspace ทดสอบ (E2E แป้ง × 10 ลูกใน E2E ถุง) — e2e/order/orderEntry.e2e-spec.ts เลือกสูตรนี้ × 2
export const E2E_PRESET_NAME = 'E2E สูตร';
// B4 — ชื่อร้านจริง: การล้างออเดอร์ของ e2e หยุดทันทีถ้า workspace ของ E2E_EMAIL ชื่อนี้ (e2e/support/orderCleanupGuard.ts)
export const REAL_SHOP_WORKSPACE_NAME = 'ขนมบ้านใจฟู';

export const E2E_PAYMENT_METHOD = {
    type: 'BANK_TRANSFER' as const,
    label: 'E2E โอนเงิน',
    bankName: 'E2E Bank',
    accountName: 'E2E Shop',
    accountNumber: '0000000000',
    qrPayload: '00020101021129370016A000000677010111011300668123456785802TH530376463045D82',
};

// แถวเดิมที่ seed เคยสร้าง (PromptPay ไม่มีรูป QR — ผิดกติกา) — seed ซ่อมให้เมื่อรันซ้ำ
export const E2E_LEGACY_PAYMENT_METHOD_LABEL = 'E2E PromptPay';

// workspace เฉพาะของ prod-like E2E (2 replica) — spec reset การตั้งค่า (hard delete ค่าส่วนกลาง) ก่อนรันทุกครั้ง
// ดู docs/feature/ops/prodlike-e2e-release-gate.md
export const E2E_REPLICAS_WORKSPACE_NAME = 'E2E Replicas';
