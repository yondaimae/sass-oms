import {TenantStatusValue} from "@/server/tenant/domain/entities/tenant.entity";

// เตือนล่วงหน้าเมื่อ trial หรือรอบบิลของแผนที่จ่ายเงินเหลือไม่เกินกี่วัน (รวมวันที่ครบพอดี)
export const TRIAL_ENDING_WARNING_DAYS = 3;

// ช่วงผ่อนผันหลัง currentPeriodEnd ของแผนที่จ่ายเงิน — ยังแก้ข้อมูลได้ แต่ขึ้น banner เตือน (trial ไม่มี grace)
export const GRACE_PERIOD_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export type TenantNotice =
    | { type: 'EXPIRED' }
    | { type: 'TRIAL_ENDING'; daysLeft: number }
    | { type: 'PLAN_ENDING'; daysLeft: number }
    | { type: 'PAST_DUE'; graceDaysLeft: number }
    | null;

interface TenantStatusContext {
    status: TenantStatusValue;
    trialEndsAt: Date | null;
    // ไม่มีค่า (null/undefined) = แผนไม่มีวันหมดอายุ (เช่น Reference/internal) — ดู docs/feature/tenant/paid-plan-expiry.md
    currentPeriodEnd?: Date | null;
}

const daysUntil = (target: Date, from: number): number => Math.max(1, Math.ceil((target.getTime() - from) / DAY_MS));

// Effective status แบบ lazy — ไม่ต้องมี cron มา flip field ใน DB:
//  - TRIALING ที่เลย trialEndsAt = EXPIRED ทันที (ไม่มี grace)
//  - ACTIVE/PAST_DUE ที่เลย currentPeriodEnd = PAST_DUE (ช่วงผ่อนผัน GRACE_PERIOD_DAYS วัน) แล้วเป็น EXPIRED
// แยกเป็น pure function เดียวเพราะ TenantLimitEvaluationService, TenantExpiryCheckOrchestrator และ banner
// ต้องใช้ business rule เดียวกันนี้ร่วมกัน
// now = เวลาที่ใช้ตัดสิน (ms) — default เวลาปัจจุบัน; job เตือนหมดอายุส่งค่าคงที่ของรอบเข้ามาเพื่อให้ทุก tenant ใช้เวลาเดียวกัน
export function evaluateTenantEffectiveStatus(ctx: TenantStatusContext, now: number = Date.now()): TenantStatusValue {
    if (ctx.status === 'TRIALING') {
        return ctx.trialEndsAt !== null && ctx.trialEndsAt.getTime() < now ? 'EXPIRED' : 'TRIALING';
    }
    if ((ctx.status === 'ACTIVE' || ctx.status === 'PAST_DUE') && ctx.currentPeriodEnd) {
        const periodEnd = ctx.currentPeriodEnd.getTime();
        if (now >= periodEnd + GRACE_PERIOD_DAYS * DAY_MS) return 'EXPIRED';
        if (now > periodEnd) return 'PAST_DUE';
    }
    return ctx.status;
}

// tenant ที่ถูก app-wide gate บล็อก mutation (EXPIRED/CANCELED) — PAST_DUE (ช่วงผ่อนผัน) ไม่ถูกบล็อก
export function isTenantEffectivelyExpired(ctx: TenantStatusContext, now: number = Date.now()): boolean {
    const effectiveStatus = evaluateTenantEffectiveStatus(ctx, now);
    return effectiveStatus === 'EXPIRED' || effectiveStatus === 'CANCELED';
}

// ข้อความแจ้งเตือนที่ UI ควรแสดงให้ผู้ใช้เห็น (banner) — ใช้กติกา "หมดอายุ" เดียวกับ gate ฝั่ง backend เสมอ
export function evaluateTenantNotice(ctx: TenantStatusContext, now: number = Date.now()): TenantNotice {
    if (isTenantEffectivelyExpired(ctx, now)) {
        return {type: 'EXPIRED'};
    }
    const effectiveStatus = evaluateTenantEffectiveStatus(ctx, now);

    if (effectiveStatus === 'TRIALING' && ctx.trialEndsAt !== null) {
        const daysLeft = daysUntil(ctx.trialEndsAt, now);
        if (daysLeft <= TRIAL_ENDING_WARNING_DAYS) {
            return {type: 'TRIAL_ENDING', daysLeft};
        }
    }
    if (effectiveStatus === 'ACTIVE' && ctx.currentPeriodEnd) {
        const daysLeft = daysUntil(ctx.currentPeriodEnd, now);
        if (daysLeft <= TRIAL_ENDING_WARNING_DAYS) {
            return {type: 'PLAN_ENDING', daysLeft};
        }
    }
    if (effectiveStatus === 'PAST_DUE' && ctx.currentPeriodEnd) {
        const graceEnd = new Date(ctx.currentPeriodEnd.getTime() + GRACE_PERIOD_DAYS * DAY_MS);
        return {type: 'PAST_DUE', graceDaysLeft: daysUntil(graceEnd, now)};
    }
    return null;
}

export type ExpiryReminderStage = 'ENDING_SOON' | 'ENDED';

export interface ExpiryReminder {
    stage: ExpiryReminderStage;
    periodEnd: Date; // trialEndsAt หรือ currentPeriodEnd ของรอบที่เตือน — ใช้เป็น key กันส่งซ้ำ
    daysLeft: number; // ENDING_SOON = วันที่เหลือก่อนหมด, ENDED = วันผ่อนผันที่เหลือ (trial ไม่มี = 0)
    isTrial: boolean;
}

// อีเมลเตือนหมดอายุ (B5) — แปลงจาก evaluateTenantNotice() ตัวเดียวกับ banner เสมอ อีเมลจึงไม่มีทางบอกต่างจากที่แอปแสดง
// 2 ครั้งต่อรอบ: ENDING_SOON (เหลือ ≤ TRIAL_ENDING_WARNING_DAYS วัน) และ ENDED (trial หมด / แผนจ่ายเงินเข้าช่วงผ่อนผัน)
// แผนจ่ายเงินที่เลยช่วงผ่อนผันแล้ว, CANCELED, EXPIRED ที่ตั้งไว้ใน DB → ไม่ส่ง ดู docs/feature/tenant/plan-expiry-reminder-email.md
export function evaluateExpiryReminder(ctx: TenantStatusContext, now: number = Date.now()): ExpiryReminder | null {
    const notice = evaluateTenantNotice(ctx, now);
    if (notice?.type === 'TRIAL_ENDING' && ctx.trialEndsAt) {
        return {stage: 'ENDING_SOON', periodEnd: ctx.trialEndsAt, daysLeft: notice.daysLeft, isTrial: true};
    }
    if (notice?.type === 'PLAN_ENDING' && ctx.currentPeriodEnd) {
        return {stage: 'ENDING_SOON', periodEnd: ctx.currentPeriodEnd, daysLeft: notice.daysLeft, isTrial: false};
    }
    if (notice?.type === 'PAST_DUE' && ctx.currentPeriodEnd) {
        return {stage: 'ENDED', periodEnd: ctx.currentPeriodEnd, daysLeft: notice.graceDaysLeft, isTrial: false};
    }
    // trial ที่หมดแบบ lazy (status ยังเป็น TRIALING ใน DB)
    if (notice?.type === 'EXPIRED' && ctx.status === 'TRIALING' && ctx.trialEndsAt) {
        return {stage: 'ENDED', periodEnd: ctx.trialEndsAt, daysLeft: 0, isTrial: true};
    }
    return null;
}
