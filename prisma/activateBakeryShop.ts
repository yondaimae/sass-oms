// logic ของ prisma/activate-bakery-shop.ts แยกเป็น pure function ให้ test ได้ — B1 ข้อ A: ร้านเดียวไม่มีวันหมดอายุ
// tenant ของร้าน → ACTIVE ถึง 2099-12-31 แผน Reference (ไม่ขาย) ไม่มีวันจบทดลอง · ไม่แตะ AuthorizeOrchestrator/TRIAL_DAYS (platform)
// ดู docs/feature/bakery/B1-skeleton-login-shop-settings.md
export interface ActivateTenantRow {
    id: string;
    status: string;
    planId: string;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
}

export interface ActivateShopState {
    tenants: ActivateTenantRow[]; // tenant ที่ยังไม่ถูกลบ (deletedAt = null)
    referencePlanExists: boolean; // แผน Reference ที่ยังไม่ถูกลบ
}

export const ACTIVATE_TARGET = {
    status: 'ACTIVE',
    planId: 'Reference',
    trialEndsAt: null,
    currentPeriodEnd: new Date('2099-12-31T00:00:00.000Z'),
} as const;

type ActivateField = keyof typeof ACTIVATE_TARGET;

export type ActivateWork =
    | { kind: 'blocked'; reason: 'no-tenant' | 'multiple-tenants' | 'reference-plan-missing'; tenantCount: number }
    | { kind: 'none'; tenantId: string }
    | { kind: 'update'; tenantId: string; fields: ActivateField[] };

const sameDate = (a: Date | null, b: Date | null) => (a === null || b === null ? a === b : a.getTime() === b.getTime());

// guard: ฐานต้องมี tenant ตัวเดียว (one-tenant) — มากกว่า/ไม่มี = หยุด ไม่เดาว่าตัวไหนคือร้าน
export function planActivateBakeryShop(state: ActivateShopState): ActivateWork {
    const tenantCount = state.tenants.length;
    if (tenantCount === 0) return {kind: 'blocked', reason: 'no-tenant', tenantCount};
    if (tenantCount > 1) return {kind: 'blocked', reason: 'multiple-tenants', tenantCount};
    if (!state.referencePlanExists) return {kind: 'blocked', reason: 'reference-plan-missing', tenantCount};

    const [tenant] = state.tenants;
    const fields: ActivateField[] = [];
    if (tenant.status !== ACTIVATE_TARGET.status) fields.push('status');
    if (tenant.planId !== ACTIVATE_TARGET.planId) fields.push('planId');
    if (!sameDate(tenant.trialEndsAt, ACTIVATE_TARGET.trialEndsAt)) fields.push('trialEndsAt');
    if (!sameDate(tenant.currentPeriodEnd, ACTIVATE_TARGET.currentPeriodEnd)) fields.push('currentPeriodEnd');

    return fields.length === 0 ? {kind: 'none', tenantId: tenant.id} : {kind: 'update', tenantId: tenant.id, fields};
}

// หยุด (blocked) = fail เสมอ ไม่เขียนอะไร · ยังมีงานค้าง = fail เฉพาะ --expect-none (ตรวจหลัง apply)
// ดู docs/feature/ops/data-script-runner.md Rule E
export function activateBakeryShopExitCode(work: ActivateWork, {expectNone}: { expectNone: boolean }): 0 | 1 {
    if (work.kind === 'blocked') return 1;
    return expectNone && work.kind === 'update' ? 1 : 0;
}
