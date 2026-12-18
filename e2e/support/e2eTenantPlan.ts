import {existsSync, readFileSync} from "fs";
import path from "path";
import {parse} from "dotenv";
import {assertE2eDatabase, E2eDatabaseEnv, keepPlanActiveUpdate} from "./e2eTenantPlanGuard";

// release v0.10.0 ข้อ 5 — แผนของ tenant E2E หมดอายุ = ทุก mutation ถูก gate ทั้ง suite ล้มโดยไม่บอกสาเหตุ
// ดู docs/fix/e2e/keep-e2e-tenant-plan-active.md

const projectRefOf = (root: string, env: 'dev' | 'staging' | 'prod') => {
    const file = path.join(root, `.env.${env}`);
    if (!existsSync(file)) return undefined;
    return parse(readFileSync(file)).DATA_OPS_PROJECT_REF?.trim() || undefined;
};

// ตรวจก่อนแตะ DB ทุกครั้ง — ไม่ใช่ dev/local = โยน error (global setup หยุด ไม่มี test รัน)
export function assertE2eEnvironment(root: string): E2eDatabaseEnv {
    const databaseUrl = process.env.DATABASE_URL;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!databaseUrl || !supabaseUrl) {
        throw new Error('E2E refuses to run: DATABASE_URL and NEXT_PUBLIC_SUPABASE_URL must be set in .env');
    }
    return assertE2eDatabase({
        databaseUrl,
        supabaseUrl,
        refs: {dev: projectRefOf(root, 'dev'), staging: projectRefOf(root, 'staging'), prod: projectRefOf(root, 'prod')},
    });
}

// tenant ของ E2E_EMAIL (membership เก่าสุด — เหมือน billingWorkspace.ts/planPurchase.ts) — ต่อแผนเมื่อใกล้/หมดอายุ
// เรียกหลัง assertE2eEnvironment() เท่านั้น (import prisma ตอนนี้ ไม่ใช่ตอนโหลดไฟล์)
export async function keepE2eTenantPlanActive(now: Date = new Date()): Promise<string> {
    const {prisma} = await import("@/server/share/libs/prisma");
    const email = process.env.E2E_EMAIL;
    if (!email) throw new Error("E2E_EMAIL must be set in .env");
    const profile = await prisma.profile.findUnique({where: {email}, select: {id: true}});
    if (!profile) throw new Error(`no profile for E2E_EMAIL="${email}"`);
    const membership = await prisma.membership.findFirst({
        where: {profileId: profile.id, deletedAt: null},
        orderBy: {createdAt: "asc"},
        select: {tenantId: true},
    });
    if (!membership) throw new Error(`no active workspace membership for E2E_EMAIL="${email}"`);

    const tenant = await prisma.tenant.findUnique({
        where: {id: membership.tenantId},
        select: {id: true, status: true, trialEndsAt: true, currentPeriodEnd: true},
    });
    if (!tenant) throw new Error(`no tenant for E2E_EMAIL="${email}"`);

    const update = keepPlanActiveUpdate(tenant, now);
    if (!update) return 'unchanged';
    await prisma.tenant.update({where: {id: tenant.id}, data: update});
    const until = 'currentPeriodEnd' in update ? update.currentPeriodEnd : update.trialEndsAt;
    return `extended to ${until.toISOString().slice(0, 10)}`;
}
