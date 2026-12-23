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

// B2 — migration ถัดจาก baseline (docs/feature/bakery/B2-products-attributes.md มติข้อ 5): SQL เขียนมือของแต่ละชุดอยู่ท้ายไฟล์
// ใต้หัว HAND_WRITTEN_SECTION และลงรายการที่นี่ — key = ชื่อโฟลเดอร์ที่ตัด timestamp ออก
export const HAND_WRITTEN_SECTION = '===== SQL เขียนมือ';

export const LATER_SQL: Record<string, HandWrittenSql[]> = {
    '_bakery_b2_catalog': [
        {
            from: '20261220130000_bakery_b2_catalog',
            what: 'partial unique index — ชื่อแป้งห้ามซ้ำในร้าน (ไม่สนตัวพิมพ์ · ที่ถูกลบไม่นับ)',
            sql: `CREATE UNIQUE INDEX "Product_workSpaceId_lower_name_active_key" ON "catalog"."Product" ("workSpaceId", lower("name")) WHERE "deletedAt" IS NULL;`,
        },
        {
            from: '20261220130000_bakery_b2_catalog',
            what: 'partial unique index — ชื่อไส้ห้ามซ้ำในกลุ่มเดียวกันของแป้งเดียวกัน (ไม่สนตัวพิมพ์ · ที่ถูกลบไม่นับ)',
            sql: `CREATE UNIQUE INDEX "ProductAttribute_productId_groupName_lower_name_active_key" ON "catalog"."ProductAttribute" ("productId", "groupName", lower("name")) WHERE "deletedAt" IS NULL;`,
        },
    ],
    // B3 — แพ็ก + สูตร (docs/feature/bakery/B3-pack-types-presets.md)
    '_bakery_b3_packs_presets': [
        {
            from: '20261220150000_bakery_b3_packs_presets',
            what: 'partial unique index — ชื่อแพ็กห้ามซ้ำในร้าน (ไม่สนตัวพิมพ์ · ที่ถูกลบไม่นับ)',
            sql: `CREATE UNIQUE INDEX "PackType_workSpaceId_lower_name_active_key" ON "catalog"."PackType" ("workSpaceId", lower("name")) WHERE "deletedAt" IS NULL;`,
        },
        {
            from: '20261220150000_bakery_b3_packs_presets',
            what: 'partial unique index — ชื่อสูตรห้ามซ้ำในร้าน (ไม่สนตัวพิมพ์ · ที่ถูกลบไม่นับ)',
            sql: `CREATE UNIQUE INDEX "Preset_workSpaceId_lower_name_active_key" ON "catalog"."Preset" ("workSpaceId", lower("name")) WHERE "deletedAt" IS NULL;`,
        },
        {
            from: '20261220150000_bakery_b3_packs_presets',
            what: 'unique index — คู่ (แป้ง, ไส้) ซ้ำในสูตรเดียวไม่ได้ (ไส้ว่างนับเป็นค่าเดียวกัน)',
            sql: `CREATE UNIQUE INDEX "PresetItem_presetId_productId_attribute_key" ON "catalog"."PresetItem" ("presetId", "productId", COALESCE("productAttributeId", ''));`,
        },
    ],
    // B4 — ออเดอร์ (docs/feature/bakery/B4-order-entry.md) — CHECK ด่านสุดท้ายของข้อมูลต้นทางแท็บ "ทำ"/"แพ็ก"
    '_bakery_b4_orders': [
        {
            from: '20261220180000_bakery_b4_orders',
            what: 'CHECK — ค่าขนม/ค่าส่ง ≥ 0',
            sql: `ALTER TABLE "orders"."Order" ADD CONSTRAINT "Order_amounts_non_negative_check" CHECK ("itemsAmount" >= 0 AND "shippingAmount" >= 0);`,
        },
        {
            from: '20261220180000_bakery_b4_orders',
            what: 'CHECK — วันส่งไม่ก่อนวันสั่ง',
            sql: `ALTER TABLE "orders"."Order" ADD CONSTRAINT "Order_due_not_before_ordered_check" CHECK ("dueOn" >= "orderedOn");`,
        },
        {
            from: '20261220180000_bakery_b4_orders',
            what: 'CHECK — จำนวนลูกต่อแถว ≥ 1',
            sql: `ALTER TABLE "orders"."OrderItem" ADD CONSTRAINT "OrderItem_ballCount_positive_check" CHECK ("ballCount" >= 1);`,
        },
        {
            from: '20261220180000_bakery_b4_orders',
            what: 'CHECK — จำนวนแพ็ก ≥ 1 (เก็บเฉพาะที่ > 0)',
            sql: `ALTER TABLE "orders"."OrderPack" ADD CONSTRAINT "OrderPack_quantity_positive_check" CHECK ("quantity" >= 1);`,
        },
    ],
    // B4b — สูตรที่เติมในออเดอร์ (docs/crumb/B4b-ORDER-PRESET-HANDOFF.md) — unique (orderId, presetId) Prisma schema แสดงเอง ไม่ต้องเขียนมือ
    '_bakery_b4b_order_presets': [
        {
            from: '20261223120000_bakery_b4b_order_presets',
            what: 'CHECK — จำนวนแพ็กของสูตร ≥ 1',
            sql: `ALTER TABLE "orders"."OrderPreset" ADD CONSTRAINT "OrderPreset_quantity_positive_check" CHECK ("quantity" >= 1);`,
        },
    ],
};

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

// ชื่อ index ที่ SQL เขียนมือสร้าง — Prisma ไม่รู้จัก index พวกนี้ (partial/expression) จึงอาจ generate DROP INDEX ใน migration ถัดไป
export function listedIndexNames(items: HandWrittenSql[]): string[] {
    return items.flatMap((item) => {
        const match = /CREATE\s+(?:UNIQUE\s+)?INDEX\s+"([^"]+)"/i.exec(item.sql);
        return match ? [match[1]] : [];
    });
}

export function droppedIndexes(sql: string, names: string[]): string[] {
    return names.filter((name) => new RegExp(`DROP\\s+INDEX\\s+(?:IF\\s+EXISTS\\s+)?(?:"[^"]+"\\.)?"${name}"`, 'i').test(sql));
}
