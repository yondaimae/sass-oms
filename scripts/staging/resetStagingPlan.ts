import {ENCRYPTED_PII_FIELDS} from '../pii-backfill/encryptedFields';
import {planEncryptFields} from '../pii-backfill/planRowUpdate';

// ตัดสินว่าแต่ละตารางทำอะไรตอน reset staging (scripts/staging/reset-staging-data.ts) — แยกจาก runner เพื่อ unit test โดยไม่แตะ DB
// ทุก model ใน prisma/schema/ ต้องอยู่ในกลุ่มใดกลุ่มหนึ่งข้างล่าง (resetStagingPlan.spec.ts fail ถ้า model ใหม่ยังไม่ถูกจัดกลุ่ม)
// ดู "Reset staging" ใน docs/deploy/production-runbook.md

// scope=customer — ล้างข้อมูลลูกค้า เก็บข้อมูลตั้งต้นของ seed และ platform admin
// scope=all      — ล้างทุกตาราง (ยกเว้น KEEP_ALWAYS) แล้ว seed ใหม่ — ใช้เมื่อ prisma/seed.ts เปลี่ยน (seed.ts ใช้ createMany รันทับของเดิมไม่ได้)
export type ResetScope = 'customer' | 'all';

// ค่าที่ platform admin กรอกเอง (ไม่อยู่ใน seed) — ไม่แตะทั้ง 2 scope
// PlanReceiptCounter: เลขใบเสร็จไม่ย้อนกลับแม้ล้าง staging — ใบเสร็จถูกล้างพร้อมใบสั่งซื้อ แต่เลขถัดไปเดินต่อ (ไม่มีเลขซ้ำกับใบที่เคยพิมพ์ออกไป)
// docs/feature/tenant/plan-purchase-receipt.md — migration seed แถว 'default' ไว้แล้ว prisma/seed.ts ไม่เขียนตารางนี้
export const KEEP_ALWAYS = [
    {model: 'PlatformPaymentSetting', schema: 'users'},
    {model: 'PlanReceiptCounter', schema: 'tenant'},
] as const;

// ตารางที่ prisma/seed.ts เขียน — scope=customer เก็บไว้, scope=all ล้างแล้ว seed ใหม่
export const SEED_TABLES = [
    {model: 'Plan', schema: 'tenant'},
    {model: 'Feature', schema: 'tenant'},
    {model: 'PlanFeature', schema: 'tenant'},
    {model: 'FeatureLimit', schema: 'tenant'},
    {model: 'Menu', schema: 'tenant'},
    {model: 'Role', schema: 'users'},
    {model: 'Permission', schema: 'users'},
    {model: 'RolePermission', schema: 'users'},
] as const;

// scope=customer เก็บเฉพาะแถวของ platform admin ที่ยัง active (+ tenant/workspace ที่ admin เป็นสมาชิก เพื่อให้ login เข้าแอปได้เหมือนเดิม)
// scope=all ล้างทั้งตาราง (Membership อ้าง Role, Tenant อ้าง Plan — เก็บไว้ไม่ได้เมื่อ seed ใหม่)
export const PARTIAL_TABLES = [
    {model: 'PlatformAdmin', schema: 'users'},
    {model: 'Profile', schema: 'users'},
    {model: 'Membership', schema: 'users'},
    {model: 'WorkSpaces', schema: 'tenant'},
    {model: 'Tenant', schema: 'tenant'},
] as const;

// ข้อมูลลูกค้า/log ทั้งหมด — TRUNCATE ทั้งตาราง (ไม่ใช้ CASCADE: ถ้ามีตารางที่เก็บไว้อ้าง FK มาที่ตารางเหล่านี้ Postgres จะ error แทนการลบเงียบๆ)
export const WIPE_TABLES = [
    // S2b — ตาราง rooms/meter/billing ของหอถูกลบ (docs/feature/bakery/S2b-schema-baseline-seed.md)
    {model: 'PaymentMethod', schema: 'billing'},
    // B2 — สินค้า/ไส้ของร้าน (ข้อมูลลูกค้า) — ไส้อ้าง FK ไปแป้ง: TRUNCATE คำสั่งเดียวกันจึงไม่ติด FK (docs/feature/bakery/B2-products-attributes.md)
    // B3 — แพ็ก/สูตร/รายการในสูตรของร้าน — อ้าง FK ไปแป้ง/ไส้/แพ็ก: อยู่ใน TRUNCATE คำสั่งเดียวกัน (docs/feature/bakery/B3-pack-types-presets.md)
    // B4 — ออเดอร์ของร้าน (ข้อมูลลูกค้า) — แถวขนม/แพ็กอ้าง FK ไปออเดอร์: อยู่ใน TRUNCATE คำสั่งเดียวกัน (docs/feature/bakery/B4-order-entry.md)
    {model: 'OrderPreset', schema: 'orders'},
    {model: 'OrderItem', schema: 'orders'},
    {model: 'OrderPack', schema: 'orders'},
    {model: 'Order', schema: 'orders'},
    {model: 'PresetItem', schema: 'catalog'},
    {model: 'Preset', schema: 'catalog'},
    {model: 'PackType', schema: 'catalog'},
    {model: 'ProductAttribute', schema: 'catalog'},
    {model: 'Product', schema: 'catalog'},
    {model: 'TenantExpiryReminder', schema: 'tenant'},
    {model: 'PlanPurchaseReceipt', schema: 'tenant'},
    {model: 'TenantPlanPurchase', schema: 'tenant'},
    {model: 'TenantFeatureOverride', schema: 'tenant'},
    {model: 'ErrorLog', schema: 'logger'},
    {model: 'AuditLog', schema: 'logger'},
    {model: 'PasswordResetAttempt', schema: 'logger'},
    {model: 'AuthAttempt', schema: 'logger'},
    {model: 'PasswordResetToken', schema: 'logger'},
    {model: 'TrialClaim', schema: 'logger'},
    {model: 'StorageObject', schema: 'logger'},
] as const;

export const quoteTable = ({model, schema}: { model: string; schema: string }) => `"${schema}"."${model}"`;

// ตารางที่ TRUNCATE ทั้งตาราง — scope=customer ตารางที่เหลือ (PARTIAL_TABLES) ลบรายแถวตาม resolveKeptRows
export function truncatedTables(scope: ResetScope) {
    return scope === 'all' ? [...WIPE_TABLES, ...PARTIAL_TABLES, ...SEED_TABLES] : [...WIPE_TABLES];
}

export interface KeptRows {
    profileIds: string[];
    workspaceIds: string[];
    tenantIds: string[];
}

// admin ที่ถูก soft-delete ไม่นับ — profile ของเขาถูกลบเหมือนผู้ใช้ทั่วไป
export function resolveKeptRows(
    admins: { profileId: string; deletedAt: Date | null }[],
    memberships: { profileId: string; workspaceId: string; tenantId: string }[],
): KeptRows {
    const profileIds = admins.filter((a) => a.deletedAt === null).map((a) => a.profileId);
    const keep = new Set(profileIds);
    const kept = memberships.filter((m) => keep.has(m.profileId));
    return {
        profileIds,
        workspaceIds: [...new Set(kept.map((m) => m.workspaceId))],
        tenantIds: [...new Set(kept.map((m) => m.tenantId))],
    };
}

// DB (session pooler: user `postgres.<ref>`, หรือ direct: host `db.<ref>.supabase.co`) กับ Supabase URL (`https://<ref>.supabase.co`)
// ต้องเป็น project เดียวกัน — กัน secret ชุดหนึ่งชี้ staging อีกชุดชี้ project อื่น แล้วลบ auth user/ไฟล์ของ project ผิดตัว
export function supabaseProjectRef(directUrl: string, supabaseUrl: string): string {
    const db = new URL(directUrl);
    const dbRef = /^postgres\.([a-z0-9]+)$/.exec(decodeURIComponent(db.username))?.[1]
        ?? /^db\.([a-z0-9]+)\.supabase\.co$/.exec(db.hostname)?.[1];
    const apiRef = /^([a-z0-9]+)\.supabase\.co$/.exec(new URL(supabaseUrl).hostname)?.[1];
    if (!dbRef || !apiRef) throw new Error('Cannot read the Supabase project ref from DIRECT_URL or NEXT_PUBLIC_SUPABASE_URL');
    if (dbRef !== apiRef) throw new Error(`DIRECT_URL (${dbRef}) and NEXT_PUBLIC_SUPABASE_URL (${apiRef}) point at different projects`);
    return dbRef;
}

// แถวที่ reset เก็บไว้อาจถูกเขียนก่อน F5 (plaintext) — เข้ารหัสใหม่ในรอบ reset เพื่อให้ dry-run ของ backfill เหลือ 0
// ดู docs/fix/security/reset-keeps-plaintext-pii.md
export function reencryptedTables(scope: ResetScope): ('WorkSpaces' | 'PlatformPaymentSetting')[] {
    return scope === 'all' ? ['PlatformPaymentSetting'] : ['WorkSpaces', 'PlatformPaymentSetting'];
}

type Nullable<K extends string> = { id: string } & Record<K, string | null>;
export interface KeptPiiRows {
    workSpaces: Nullable<(typeof ENCRYPTED_PII_FIELDS.WorkSpaces)[number]>[];
    platformPaymentSettings: Nullable<(typeof ENCRYPTED_PII_FIELDS.PlatformPaymentSetting)[number]>[];
}
export interface RowUpdate {
    id: string;
    data: Record<string, string>;
}

// เข้ารหัสด้วย encryptPII (v2) ตัวเดียวกับ writePII ของ repository — ข้ามค่าที่เข้ารหัสแล้ว/ว่าง (รันซ้ำได้)
// key หาย/ผิดรูปแบบ throw ที่นี่ — runner เรียกก่อนเปิด transaction จึงยังไม่มีอะไรถูกลบ
export function planKeptPiiUpdates(scope: ResetScope, rows: KeptPiiRows): { workSpaces: RowUpdate[]; platformPaymentSettings: RowUpdate[] } {
    const tables = reencryptedTables(scope);
    const plan = (list: ({ id: string } & Record<string, string | null>)[], fields: readonly string[]) => list.flatMap((row) => {
        const data = planEncryptFields(row, fields);
        return data ? [{id: row.id, data}] : [];
    });
    return {
        workSpaces: tables.includes('WorkSpaces') ? plan(rows.workSpaces, ENCRYPTED_PII_FIELDS.WorkSpaces) : [],
        platformPaymentSettings: plan(rows.platformPaymentSettings, ENCRYPTED_PII_FIELDS.PlatformPaymentSetting),
    };
}
