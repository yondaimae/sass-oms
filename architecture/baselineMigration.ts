import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from './dormBusinessRemoved';

// S2b — migration ชุดเดียว (baseline) แทน 45 ชุดของ Dorm — SQL ที่ Prisma schema แสดงไม่ได้ต้องถูกย้ายมาครบ
// ดู docs/feature/bakery/S2b-schema-baseline-seed.md (Rule C) — เพิ่ม SQL เขียนมือใหม่ในอนาคตให้เพิ่มรายการที่นี่ด้วย
export const MIGRATIONS_DIR = 'prisma/migrations';
export const BASELINE_SUFFIX = '_bakery_baseline';

export interface HandWrittenSql {
    from: string; // migration เดิมที่ SQL นี้มาจาก
    what: string;
    sql: string; // ข้อความที่ต้องพบใน baseline (เทียบแบบไม่สนช่องว่าง)
}

// ต้องอยู่ "ก่อน" DDL ของ Prisma — คอลัมน์ TenantPlanPurchase.orderNo มี default เป็นฟังก์ชันนี้ (dbgenerated)
export const PRELUDE_SQL: HandWrittenSql[] = [
    {
        from: '20261020150000_plan_purchase_order',
        what: 'sequence ของเลขใบสั่งซื้อ',
        sql: 'CREATE SEQUENCE "tenant"."plan_purchase_order_no_seq";',
    },
    {
        from: '20261020150000_plan_purchase_order',
        what: 'ฟังก์ชันออกเลขใบสั่งซื้อ PO + 6 หลัก',
        sql: `CREATE FUNCTION "tenant"."next_plan_purchase_order_no"() RETURNS TEXT`,
    },
];

// ต่อท้าย DDL ของ Prisma
export const APPENDED_SQL: HandWrittenSql[] = [
    {
        from: '20260925054447_add_plan_purchase_review',
        what: 'partial unique index — คำขอซื้อแผนที่รอตรวจได้ 1 รายการต่อ tenant',
        sql: `CREATE UNIQUE INDEX "TenantPlanPurchase_one_pending_per_tenant" ON "tenant"."TenantPlanPurchase" ("tenantId") WHERE "status" = 'PENDING' AND "deletedAt" IS NULL;`,
    },
    {
        from: '20261121090000_plan_purchase_receipt',
        what: 'แถวตัวนับเลขใบเสร็จ',
        sql: `INSERT INTO "tenant"."PlanReceiptCounter" ("id", "lastNo") VALUES ('default', 0);`,
    },
    {
        from: '20261121090000_plan_purchase_receipt',
        what: 'partial unique index — ใบเสร็จที่ยังไม่ void ได้ 1 ใบต่อใบสั่งซื้อ',
        sql: `CREATE UNIQUE INDEX "PlanPurchaseReceipt_purchaseId_active_key" ON "tenant"."PlanPurchaseReceipt" ("purchaseId") WHERE "voidedAt" IS NULL;`,
    },
    {
        from: '20261121090000_plan_purchase_receipt',
        what: 'ฟังก์ชัน trigger กันแก้/ลบใบเสร็จ',
        sql: `CREATE FUNCTION "tenant"."plan_purchase_receipt_immutable"() RETURNS TRIGGER`,
    },
    {
        from: '20261121090000_plan_purchase_receipt',
        what: 'trigger กันแก้/ลบใบเสร็จ',
        sql: `CREATE TRIGGER "PlanPurchaseReceipt_immutable" BEFORE UPDATE OR DELETE ON "tenant"."PlanPurchaseReceipt" FOR EACH ROW EXECUTE FUNCTION "tenant"."plan_purchase_receipt_immutable"();`,
    },
];

// ของหอที่ต้องไม่ถูกย้ายมา
export const DORM_SQL_MARKERS = ['"rooms".', '"meter".', 'room_name_partial_unique', 'BillingCycle', 'UtilitySetting', 'PaymentSetupSetting'];

// ตัดคอมเมนต์ `-- …` ออก — หัวไฟล์ baseline ระบุชื่อ SQL ของหอที่ "ไม่ย้าย" ไว้เป็นเอกสาร
export const stripSqlComments = (sql: string) => sql.replace(/--.*$/gm, '');

export const normalizeSql = (sql: string) => sql.replace(/\s+/g, ' ').replace(/\s*([(),;])\s*/g, '$1').trim();

export function migrationFolders(): string[] {
    const dir = path.join(ROOT, MIGRATIONS_DIR);
    return fs.readdirSync(dir, {withFileTypes: true}).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

export function readBaseline(folder: string): string {
    return fs.readFileSync(path.join(ROOT, MIGRATIONS_DIR, folder, 'migration.sql'), 'utf8');
}

export function missingSql(baseline: string, items: HandWrittenSql[]): string[] {
    const normalized = normalizeSql(baseline);
    return items.filter((item) => !normalized.includes(normalizeSql(item.sql))).map((item) => `${item.from}: ${item.what}`);
}
