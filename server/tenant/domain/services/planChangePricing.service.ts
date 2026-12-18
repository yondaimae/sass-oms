import {QuotaOverage} from "@/server/tenant/domain/services/planQuotaFit.service";
import {GRACE_PERIOD_DAYS} from "@/server/tenant/domain/services/tenantStatusEvaluation.service";

const DAY_MS = 24 * 60 * 60 * 1000;

// ต่ออายุแผนเดิมได้เมื่อเหลือไม่เกินกี่วัน (กันกดต่ออายุสะสมวันไปเรื่อยๆ) — ดู
// docs/feature/tenant/plan-change-pricing.md
export const PLAN_RENEWAL_WINDOW_DAYS = 7;

export type PlanChangeKind = 'NEW' | 'RENEWAL' | 'UPGRADE';

export interface PlanChangeCurrentPlan {
    planId: string;
    price: number;
    // BR-14 — ราคาที่ลูกค้าซื้อแผนปัจจุบัน (Tenant.planPrice) null/ไม่ส่ง = ไม่มีราคาล็อก ใช้ราคาปัจจุบัน
    lockedPrice?: number | null;
    periodDays: number;
    // null = ยังไม่เคยมีรอบที่จ่ายเงิน (เช่น trial) — ดู docs/feature/tenant/paid-plan-expiry.md
    currentPeriodEnd: Date | null;
}

export interface PlanChangeTargetPlan {
    planId: string;
    price: number;
    periodDays: number;
}

export interface EvaluatePlanChangeInput {
    current: PlanChangeCurrentPlan;
    target: PlanChangeTargetPlan;
    now: Date;
    renewalWindowDays?: number;
    // true (default) = ปัดส่วนลดลงเป็นบาทเต็ม (ยอดโอนเป็นเลขกลม) — ดู docs/feature/tenant/plan-change-pricing.md ข้อ 2
    roundCreditDown?: boolean;
}

export type PlanChangeQuote =
    | { allowed: true; kind: PlanChangeKind; amountDue: number; creditAmount: number; remainingDays: number; newPeriodDays: number }
    | { allowed: false; reason: 'RENEWAL_TOO_EARLY'; opensAt: Date }
    | { allowed: false; reason: 'DOWNGRADE_NOT_ALLOWED' }
    | { allowed: false; reason: 'NOT_PAYABLE' }
    // BR-37 — ไม่ได้มาจาก evaluatePlanChange (ไม่ใช่เรื่องเงิน) quote/purchase เติมหลังนับการใช้งานจริง
    | { allowed: false; reason: 'OVER_QUOTA'; overages: QuotaOverage[] };

// คิดว่าการซื้อครั้งนี้เป็นการซื้อใหม่/ต่ออายุ/อัปเกรดแผนเดิม แล้วต้องโอนเท่าไร — pure function ไม่ผูก DB/เวลาจริง
// (caller ส่ง now เข้ามาเพื่อให้ทดสอบได้ง่าย) วันที่เริ่ม/สิ้นสุดรอบใหม่จริงคำนวณแยกที่ planPeriod.service (computeNextPeriodEnd)
// เพราะฟังก์ชันนี้ตอบแค่ "kind + เงิน" ไม่ตอบวันที่ — ดู docs/feature/tenant/plan-change-pricing.md
export function evaluatePlanChange(input: EvaluatePlanChangeInput): PlanChangeQuote {
    const {current, target, now} = input;
    const renewalWindowDays = input.renewalWindowDays ?? PLAN_RENEWAL_WINDOW_DAYS;
    const roundCreditDown = input.roundCreditDown ?? true;

    // ใช้วันที่ล้วนๆ (ไม่สนสถานะ TenantStatusValue) — currentPeriodEnd ที่ผ่านมาแล้วแปลว่าไม่มีวันที่จ่ายไว้เหลือเสมอ
    // ไม่ว่า tenant จะเป็น PAST_DUE (ช่วงผ่อนผัน)/EXPIRED/CANCELED ก็ตาม (วันผ่อนผันไม่ใช่วันที่จ่ายไว้)
    const remainingMs = current.currentPeriodEnd ? current.currentPeriodEnd.getTime() - now.getTime() : -Infinity;
    const remainingDays = Math.max(0, Math.floor(remainingMs / DAY_MS));
    // BR-14 — ราคาที่จ่ายจริงของแผนปัจจุบัน: ใช้คิดส่วนลดอัปเกรด และเป็นราคาต่ออายุตราบใดที่ยังไม่พ้นช่วงผ่อนผัน
    const paidPrice = current.lockedPrice ?? current.price;
    const withinGrace = remainingMs > -GRACE_PERIOD_DAYS * DAY_MS;

    if (current.planId === target.planId) {
        if (remainingMs > 0 && remainingDays > renewalWindowDays) {
            const opensAt = new Date(current.currentPeriodEnd!.getTime() - renewalWindowDays * DAY_MS);
            return {allowed: false, reason: 'RENEWAL_TOO_EARLY', opensAt};
        }
        // ล็อกราคาคุ้มครองแค่ขาขึ้น — ราคาแผนลดลงแล้วลูกค้าเดิมต่ออายุที่ราคาใหม่ (ไม่จ่ายแพงกว่าลูกค้าใหม่)
        // ดู docs/feature/tenant/plan-price-charm-2026-11.md D1
        const renewalPrice = withinGrace ? Math.min(paidPrice, target.price) : target.price;
        return {allowed: true, kind: 'RENEWAL', amountDue: renewalPrice, creditAmount: 0, remainingDays, newPeriodDays: target.periodDays};
    }

    if (remainingDays === 0) {
        return {allowed: true, kind: 'NEW', amountDue: target.price, creditAmount: 0, remainingDays: 0, newPeriodDays: target.periodDays};
    }

    const oldRate = paidPrice / current.periodDays;
    const newRate = target.price / target.periodDays;
    if (newRate <= oldRate) {
        return {allowed: false, reason: 'DOWNGRADE_NOT_ALLOWED'};
    }

    // คูณก่อนหารเพื่อเลี่ยงความคลาดเคลื่อนของ floating point (เช่น 30 วันเต็มของแผนต้องได้ credit เท่าราคาแผนพอดี)
    const rawCredit = (remainingDays * paidPrice) / current.periodDays;
    const creditAmount = roundCreditDown ? Math.floor(rawCredit) : Math.round(rawCredit * 100) / 100;
    // ปัดยอดที่ต้องโอนเป็น 2 ตำแหน่งเสมอ กันเศษ floating point (เช่น 200 - 23.33 ที่ได้ 176.67000000000002)
    const amountDue = Math.round((target.price - creditAmount) * 100) / 100;
    if (amountDue <= 0) {
        return {allowed: false, reason: 'NOT_PAYABLE'};
    }
    return {allowed: true, kind: 'UPGRADE', amountDue, creditAmount, remainingDays, newPeriodDays: target.periodDays};
}
