import {PlanPurchaseStatusValue} from "@/server/tenant/domain/repositories/tenant.repository";

// ใบสั่งซื้อแผน (APP-18) — pure functions ไม่แตะ DB ดู docs/feature/launch/phase1-sales-launch.md § 3
export const PLAN_ORDER_TTL_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export const orderExpiresAt = (issuedAt: Date): Date => new Date(issuedAt.getTime() + PLAN_ORDER_TTL_DAYS * DAY_MS);

// หมดอายุเฉพาะใบที่ยังไม่แนบสลิป — ใบที่รอตรวจไม่หมดอายุเพราะแอดมินตรวจช้า; แถวเก่า (expiresAt null) ไม่หมดอายุ
export const isOrderExpired = (order: { status: PlanPurchaseStatusValue; expiresAt: Date | null }, now: Date): boolean =>
    order.status === 'AWAITING_PAYMENT' && order.expiresAt !== null && order.expiresAt.getTime() <= now.getTime();

// D3 — ปฏิเสธสลิปแล้วลูกค้าต้องมีเวลาแนบใหม่อย่างน้อย PLAN_ORDER_TTL_DAYS วันเสมอ (ไม่ลดวันที่เหลืออยู่เดิม)
export const extendOnReject = (expiresAt: Date | null, now: Date): Date => {
    const fromNow = orderExpiresAt(now);
    return expiresAt !== null && expiresAt.getTime() > fromNow.getTime() ? expiresAt : fromNow;
};
