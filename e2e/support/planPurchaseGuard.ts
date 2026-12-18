// APP-18 E2E — spec ซื้อแผนแก้ tenant ของบัญชี E2E (วันสิ้นสุด + ใบสั่งซื้อ) แล้ว restore ทีหลัง — ตรวจก่อนแตะทุกครั้ง
// ดู docs/fix/e2e/app18-plan-purchase-e2e.md
import {PLAN_RENEWAL_WINDOW_DAYS} from "@/server/tenant/domain/services/planChangePricing.service";

interface PurchaseTenantCheck {
    tenant: { id: string; planId: string; status: string; planIsPurchasable: boolean; planPrice: number } | null;
    mainTenantId: string; // tenant ของ workspace หลักที่ E2E อื่นใช้ (membership เก่าสุดของ E2E_EMAIL)
}

// spec ต่ออายุแผนเดิมเท่านั้น (แผน/โควตาไม่เปลี่ยน) — ไม่ครบข้อใดข้อหนึ่ง = โยน error และไม่แตะอะไรเลย ไม่ซื้อแผนอื่นแทน
export function assertRenewablePurchaseTenant({tenant, mainTenantId}: PurchaseTenantCheck): void {
    if (!tenant) {
        throw new Error("ไม่พบ tenant ของ E2E_EMAIL");
    }
    if (tenant.id !== mainTenantId) {
        throw new Error(`refusing to touch tenant ${tenant.id}: not the E2E account's tenant`);
    }
    if (tenant.status !== "ACTIVE") {
        throw new Error(
            `tenant ของ E2E ต้องเป็น ACTIVE บนแผนที่ซื้อได้ (ตอนนี้ ${tenant.status} / ${tenant.planId}) — spec ต่ออายุแผนเดิมเท่านั้น`,
        );
    }
    if (!tenant.planIsPurchasable || tenant.planPrice <= 0) {
        throw new Error(`แผน ${tenant.planId} ของ tenant E2E ต่ออายุไม่ได้ (ปิดขาย/ฟรี) — ย้าย tenant E2E ไปแผนที่ขายจริงก่อน`);
    }
}

// วันสิ้นสุดที่ spec ตั้งให้ก่อนรัน — อยู่ในช่วงต่ออายุได้ (เหลือไม่เกิน PLAN_RENEWAL_WINDOW_DAYS) ราคาต่ออายุจึงไม่ถูกบล็อก
export function purchaseTestPeriodEnd(now: Date): Date {
    return new Date(now.getTime() + Math.min(3, PLAN_RENEWAL_WINDOW_DAYS) * 86_400_000);
}
