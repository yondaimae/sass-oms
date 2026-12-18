// release v0.10.0 ข้อ 5 — global setup คงแผนของ tenant E2E ให้ active บน dev/local เท่านั้น ที่อื่นหยุดทันทีก่อนเขียนอะไร
// pure function ล้วน (ไม่มี Prisma) เพื่อ unit test — ดู docs/fix/e2e/keep-e2e-tenant-plan-active.md
import {supabaseProjectRef} from "../../scripts/staging/resetStagingPlan";
import type {TenantStatusValue} from "@/server/tenant/domain/entities/tenant.entity";

export type E2eDatabaseEnv = 'dev' | 'local';

export interface E2eDatabaseCheck {
    databaseUrl: string;
    supabaseUrl: string;
    // DATA_OPS_PROJECT_REF ของ .env.dev/.env.staging/.env.prod (ไฟล์ไหนไม่มีก็ไม่มี key)
    refs: Partial<Record<'dev' | 'staging' | 'prod', string>>;
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

// ข้อความ error มีแค่ project ref/host ไม่มีรหัสผ่านหรือ URL เต็ม
const hostnameOf = (name: string, value: string) => {
    try {
        return new URL(value).hostname;
    } catch {
        throw new Error(`E2E guard: ${name} in .env is not a valid URL`);
    }
};

export function assertE2eDatabase({databaseUrl, supabaseUrl, refs}: E2eDatabaseCheck): E2eDatabaseEnv {
    const dbHost = hostnameOf('DATABASE_URL', databaseUrl);
    const apiHost = hostnameOf('NEXT_PUBLIC_SUPABASE_URL', supabaseUrl);
    if (LOOPBACK.has(dbHost) && LOOPBACK.has(apiHost)) return 'local';

    let ref: string;
    try {
        ref = supabaseProjectRef(databaseUrl, supabaseUrl);
    } catch (error) {
        throw new Error(`E2E refuses to run: ${error instanceof Error ? error.message : 'cannot read the Supabase project'} — E2E runs on dev or local only`, {cause: error});
    }
    for (const env of ['prod', 'staging'] as const) {
        if (refs[env] && refs[env] === ref) {
            throw new Error(`E2E refuses to run: .env points at ${env} (project ${ref}) — E2E writes test data and runs on dev or local only`);
        }
    }
    if (!refs.dev) {
        throw new Error('E2E refuses to run: cannot confirm .env is dev — set DATA_OPS_PROJECT_REF in .env.dev (or use a local database)');
    }
    if (ref !== refs.dev) {
        throw new Error(`E2E refuses to run: project ${ref} in .env is not the dev project in .env.dev (${refs.dev})`);
    }
    return 'dev';
}

// เหลือน้อยกว่านี้ = ต่อ (banner เตือนขึ้นที่ ≤ 3 วัน) — ต่อครั้งละ 30 วัน
export const E2E_PLAN_MIN_DAYS_LEFT = 7;
export const E2E_PLAN_EXTEND_DAYS = 30;
const DAY_MS = 86_400_000;

interface TenantPlanState {
    status: TenantStatusValue;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
}

export type KeepPlanActiveUpdate =
    | { status: 'ACTIVE'; currentPeriodEnd: Date }
    | { trialEndsAt: Date };

// ค่าที่ต้องเขียนให้แผนยัง active ตลอด suite (null = ไม่ต้องแก้) — ไม่เปลี่ยนแผน (planId) และไม่ปลุก tenant ที่ยกเลิกแล้ว
export function keepPlanActiveUpdate(tenant: TenantPlanState, now: Date): KeepPlanActiveUpdate | null {
    const minEnd = now.getTime() + E2E_PLAN_MIN_DAYS_LEFT * DAY_MS;
    const extendedEnd = new Date(now.getTime() + E2E_PLAN_EXTEND_DAYS * DAY_MS);

    if (tenant.status === 'CANCELED') {
        throw new Error('E2E tenant is CANCELED — move the E2E account to an active plan by hand (global setup does not revive canceled tenants)');
    }
    if (tenant.status === 'TRIALING') {
        if (tenant.trialEndsAt === null || tenant.trialEndsAt.getTime() >= minEnd) return null;
        return {trialEndsAt: extendedEnd};
    }
    // แผนไม่มีวันสิ้นสุด (Reference/internal) ไม่หมดอายุ — ACTIVE อยู่แล้วไม่ต้องแตะ
    if (tenant.currentPeriodEnd === null && tenant.status === 'ACTIVE') return null;
    if (tenant.status === 'ACTIVE' && tenant.currentPeriodEnd !== null && tenant.currentPeriodEnd.getTime() >= minEnd) return null;
    return {status: 'ACTIVE', currentPeriodEnd: extendedEnd};
}
