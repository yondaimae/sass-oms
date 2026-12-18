// ล้างข้อมูลบน staging ให้กลับเป็นเหมือนเพิ่ง seed
//
// RESET_SCOPE=customer (default) เก็บ plan/feature/permission/role/menu, ช่องทางรับเงินของ platform และ
// บัญชี platform admin (+ tenant/workspace ที่ admin เป็นสมาชิก) ไว้ ที่เหลือลบหมด: ข้อมูลหอ/บิล/มิเตอร์, ใบซื้อแผน, log, ผู้ใช้อื่นใน
// Supabase Auth และไฟล์ทุกตัวใน Storage
// RESET_SCOPE=all ล้างทุกตาราง (เหลือแค่ PlatformPaymentSetting) + ผู้ใช้ทุกคนใน Auth + ไฟล์ทั้งหมด แล้วรัน prisma/seed.ts ใหม่ — ใช้เมื่อ
//   seed.ts เปลี่ยน หลังจากนั้นต้องสมัคร platform admin ใหม่ (Seed Staging Database task=platform-admin)
// ตารางไหนทำอะไรดู scripts/staging/resetStagingPlan.ts
//
// รันผ่าน workflow "Reset Staging Database" เท่านั้น (ใช้ secret ของ environment staging) ดู "Reset staging" ใน
// docs/deploy/production-runbook.md — ทางสำรองจาก ~/dorm-staging-ops: RESET_MODE=plan pnpm exec tsx scripts/staging/reset-staging-data.ts
//
// RESET_MODE=plan  (default) อ่านอย่างเดียว: นับแถวที่จะถูกลบ/เก็บ
// RESET_MODE=reset ลบจริง — ต้องมี RESET_CONFIRM="reset staging" — รันซ้ำได้ (ถ้าพังกลางทางรันใหม่ได้เลย)
// ไม่ log อีเมล/ชื่อ — log แค่จำนวนและ project ref
import "dotenv/config";
import {execFileSync} from "child_process";
import {createClient, SupabaseClient} from "@supabase/supabase-js";
import {prisma} from "@/server/share/libs/prisma";
import {ALLOWED_STORAGE_BUCKETS} from "@/server/share/constants/storageBuckets";
import {decryptPII} from "@/server/share/libs/crypto/piiCipher";
import {planKeptPiiUpdates, quoteTable, resolveKeptRows, ResetScope, supabaseProjectRef, truncatedTables} from "./resetStagingPlan";

const CONFIRM_PHRASE = "reset staging";

async function main() {
    const mode = process.env.RESET_MODE ?? "plan";
    if (mode !== "plan" && mode !== "reset") throw new Error(`RESET_MODE must be plan or reset, got ${mode}`);
    if (mode === "reset" && process.env.RESET_CONFIRM !== CONFIRM_PHRASE) {
        throw new Error(`RESET_MODE=reset requires RESET_CONFIRM="${CONFIRM_PHRASE}"`);
    }
    const scope = process.env.RESET_SCOPE ?? "customer";
    if (scope !== "customer" && scope !== "all") throw new Error(`RESET_SCOPE must be customer or all, got ${scope}`);

    const directUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!directUrl || !supabaseUrl || !serviceRoleKey) {
        throw new Error("DIRECT_URL, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
    }
    console.log(`Supabase project: ${supabaseProjectRef(directUrl, supabaseUrl)} — mode=${mode} scope=${scope}`);

    const supabase = createClient(supabaseUrl, serviceRoleKey, {auth: {persistSession: false, autoRefreshToken: false}});

    // scope=all ไม่เก็บใครเลย (Membership อ้าง Role, Tenant อ้าง Plan ที่ถูก seed ใหม่)
    const kept = scope === "all" ? resolveKeptRows([], []) : resolveKeptRows(
        await prisma.platformAdmin.findMany({select: {profileId: true, deletedAt: true}}),
        await prisma.membership.findMany({select: {profileId: true, workspaceId: true, tenantId: true}}),
    );
    const tables = truncatedTables(scope);
    const keepProfiles = new Set(kept.profileIds);
    const authUserIds = await listAuthUserIds(supabase);
    const authToDelete = authUserIds.filter((id) => !keepProfiles.has(id));
    const keptPii = await planKeptPii(scope, kept.workspaceIds, kept.profileIds);

    console.log(`keep: ${kept.profileIds.length} platform admin(s), ${kept.workspaceIds.length} workspace(s), ${kept.tenantIds.length} tenant(s)`);
    for (const table of tables) {
        const [{count}] = await prisma.$queryRawUnsafe<{ count: bigint }[]>(`SELECT count(*) AS count FROM ${quoteTable(table)}`);
        console.log(`wipe ${table.schema}.${table.model}: ${count}`);
    }
    if (scope === "customer") {
        console.log(`delete Profile: ${await prisma.profile.count({where: {id: {notIn: kept.profileIds}}})}`);
        console.log(`delete Membership: ${await prisma.membership.count({where: {profileId: {notIn: kept.profileIds}}})}`);
        console.log(`delete WorkSpaces: ${await prisma.workSpaces.count({where: {id: {notIn: kept.workspaceIds}}})}`);
        console.log(`delete Tenant: ${await prisma.tenant.count({where: {id: {notIn: kept.tenantIds}}})}`);
        console.log(`delete PlatformAdmin (soft-deleted): ${await prisma.platformAdmin.count({where: {deletedAt: {not: null}}})}`);
    } else {
        console.log("then run prisma/seed.ts");
    }
    console.log(`encrypt plaintext PII on kept rows: WorkSpaces ${keptPii.workSpaces.length}, PlatformPaymentSetting ${keptPii.platformPaymentSettings.length}`);
    console.log(`delete Supabase Auth users: ${authToDelete.length} of ${authUserIds.length}`);
    console.log(`empty Storage buckets: ${ALLOWED_STORAGE_BUCKETS.join(", ")}`);

    if (mode === "plan") {
        console.log("plan only — nothing was changed");
        return;
    }

    // 1) DB ใน transaction เดียว — ข้อมูลไม่ค้างครึ่งๆ
    await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map(quoteTable).join(", ")}`);
        await tx.membership.deleteMany({where: {profileId: {notIn: kept.profileIds}}});
        await tx.profile.deleteMany({where: {id: {notIn: kept.profileIds}}});
        await tx.platformAdmin.deleteMany({where: {deletedAt: {not: null}}});
        await tx.workSpaces.deleteMany({where: {id: {notIn: kept.workspaceIds}}});
        await tx.tenant.deleteMany({where: {id: {notIn: kept.tenantIds}}});
        // ไฟล์ใน Storage ถูกล้างด้านล่าง — ล้าง path ที่ชี้ไปหาไฟล์ด้วย และให้ workspace ของ admin เริ่ม setup/tour ใหม่เหมือนหอใหม่
        await tx.profile.updateMany({data: {avatarUrl: null, avatarPath: null, avatarBucket: null}});
        await tx.workSpaces.updateMany({
            data: {logoUrl: null, logoPath: null, logoBucket: null, setupCompletedAt: null, tourCompletedAt: null},
        });
        // แถวที่เก็บไว้ (เขียนก่อน F5) → ciphertext v2 แบบเดียวกับ repository — มีแค่ workspace ของ admin + 1 แถว setting
        for (const {id, data} of keptPii.workSpaces) await tx.workSpaces.update({where: {id}, data});
        for (const {id, data} of keptPii.platformPaymentSettings) await tx.platformPaymentSetting.update({where: {id}, data});
    }, {timeout: 120000});
    console.log("database: done");

    // seed ใหม่หลังล้าง — ถ้าพัง รัน script ซ้ำได้ (TRUNCATE ก่อน seed ทุกครั้ง)
    if (scope === "all") {
        execFileSync("pnpm", ["exec", "prisma", "db", "seed"], {stdio: "inherit", env: {...process.env, DATABASE_URL: directUrl}});
        console.log("seed: done");
    }

    // 2) Auth — นอก transaction (คนละระบบ) รันซ้ำได้: user ที่ลบไปแล้วจะไม่อยู่ใน list รอบถัดไป
    for (const id of authToDelete) {
        const {error} = await supabase.auth.admin.deleteUser(id);
        if (error) throw error;
    }
    console.log(`auth: deleted ${authToDelete.length} user(s)`);

    // 3) Storage — bucket ยังอยู่ (private เหมือนเดิม) แค่ไม่มีไฟล์
    for (const bucket of ALLOWED_STORAGE_BUCKETS) {
        const {error} = await supabase.storage.emptyBucket(bucket);
        if (error) throw error;
        console.log(`storage ${bucket}: emptied`);
    }
    console.log("reset complete");
}

// เข้ารหัสก่อนเปิด transaction — key หาย/ผิด throw ตรงนี้ ยังไม่มีอะไรถูกลบ (mode=plan ก็ตรวจ key ด้วย)
// docs/fix/security/reset-keeps-plaintext-pii.md
async function planKeptPii(scope: ResetScope, workspaceIds: string[], profileIds: string[]) {
    const rows = {
        workSpaces: scope === "all" ? [] : await prisma.workSpaces.findMany({
            where: {id: {in: workspaceIds}},
            select: {id: true, address: true, mobile: true, phone: true},
        }),
        platformPaymentSettings: await prisma.platformPaymentSetting.findMany({select: {id: true, accountName: true, accountNumber: true, promptPayId: true}}),
    };
    let updates: ReturnType<typeof planKeptPiiUpdates>;
    try {
        updates = planKeptPiiUpdates(scope, rows);
    } catch {
        throw new Error("Kept rows have plaintext PII: set PROFILE_PII_ENCRYPTION_KEY (+ PII_ENCRYPTION_KEYS/PII_ENCRYPTION_KEY_ID if used) of this environment. Nothing was changed.");
    }
    if (updates.workSpaces.length + updates.platformPaymentSettings.length > 0) await assertKeyMatchesDatabase(profileIds);
    return updates;
}

// ciphertext ที่มีอยู่แล้วต้องถอดได้ด้วย key นี้ — ไม่งั้นค่าใหม่จะเข้ารหัสด้วย key ที่ server ของ environment นี้อ่านไม่ได้
async function assertKeyMatchesDatabase(profileIds: string[]) {
    const sample = await prisma.profile.findFirst({
        where: {...(profileIds.length > 0 ? {id: {in: profileIds}} : {}), OR: [{firstName: {startsWith: "v1."}}, {firstName: {startsWith: "v2."}}]},
        select: {firstName: true},
    });
    if (!sample) return;
    try {
        decryptPII(sample.firstName);
    } catch {
        throw new Error("PROFILE_PII_ENCRYPTION_KEY does not decrypt this database's existing data — wrong environment? Nothing was changed.");
    }
}

async function listAuthUserIds(supabase: SupabaseClient): Promise<string[]> {
    const perPage = 1000;
    const ids: string[] = [];
    for (let page = 1; ; page++) {
        const {data, error} = await supabase.auth.admin.listUsers({page, perPage});
        if (error) throw error;
        ids.push(...data.users.map((user) => user.id));
        if (data.users.length < perPage) return ids;
    }
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
