import {prisma} from "@/server/share/libs/prisma";

// K9-1 — ทำให้ workspace "E2E Billing" (ผ่าน resolveBillingWorkspace() guard แล้วเท่านั้น) กลับเป็น "ยังไม่เคยใส่ช่องทางชำระเงิน
// และยังไม่ได้ข้าม" ชั่วคราว: ย้ายแถว PaymentMethod ไปไว้ใต้ workspaceId พัก (ไม่ลบ/ไม่สร้างใหม่ — ค่าที่เข้ารหัสไว้กลับมาเหมือนเดิมทุกตัว)
// แล้วคืนตอนจบ ดู docs/keen/k9-onboarding-skip-payment-plan.md — Playwright รัน 1 worker จึงไม่ชนกับ billing.e2e-spec.ts
const parkedId = (workSpaceId: string) => `${workSpaceId}:k9-parked`;

export async function parkPaymentSetup(workSpaceId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
        await tx.paymentMethod.updateMany({where: {workSpaceId}, data: {workSpaceId: parkedId(workSpaceId)}});
        await tx.paymentSetupSetting.deleteMany({where: {workSpaceId}});
    }, {timeout: 30000, maxWait: 10000});
}

// เรียกได้ซ้ำ — beforeAll เรียกก่อน park เผื่อรันก่อนหน้าค้าง (afterAll ไม่ทำงาน) ไม่ให้แถวพักหายไปถาวร
export async function restorePaymentSetup(workSpaceId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
        await tx.paymentMethod.updateMany({where: {workSpaceId: parkedId(workSpaceId)}, data: {workSpaceId}});
        await tx.paymentSetupSetting.deleteMany({where: {workSpaceId}});
    }, {timeout: 30000, maxWait: 10000});
}

// K9-2 — หอที่ข้ามขั้นช่องทางชำระเงินแล้ว (ตั้งค่าครบ ไม่มีช่องทาง) — เรียกหลัง parkPaymentSetup()
export async function markPaymentSetupSkipped(workSpaceId: string): Promise<void> {
    await prisma.paymentSetupSetting.upsert({
        where: {workSpaceId},
        update: {},
        create: {workSpaceId, skippedAt: new Date()},
    });
}
