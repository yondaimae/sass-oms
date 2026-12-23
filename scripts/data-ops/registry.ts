// รายการสคริปต์ข้อมูลที่รันผ่าน make <name> ENV=<env> [APPLY=1] — เพิ่มสคริปต์ใหม่ = เพิ่ม entry ที่นี่ + target ใน Makefile
// (registry.spec.ts ตรวจว่ามี target) สคริปต์ต้องทำตามสัญญา: ไม่มี flag = เขียนจริง, --dry-run = ไม่เขียน,
// --dry-run --expect-none = exit 1 ถ้ายังมีงานค้าง, idempotent, ไม่พิมพ์ secret/ข้อมูลที่ถอดรหัส — docs/feature/ops/data-script-runner.md
export interface DataScript {
    file: string;
    // ตัวแปรใน .env.<env> ที่สคริปต์นี้ต้องใช้ (นอกจาก DATA_OPS_PROJECT_REF/DIRECT_URL/NEXT_PUBLIC_SUPABASE_URL)
    requires: readonly string[];
}

export const DATA_SCRIPTS = {
    "activate-bakery-shop": {file: "prisma/activate-bakery-shop.ts", requires: []},
    "backfill-pii": {file: "scripts/backfill-encrypt-remaining-pii.ts", requires: ["PROFILE_PII_ENCRYPTION_KEY"]},
    "seed-paid-plans": {file: "prisma/seed-paid-plans.ts", requires: []},
    "seed-bakery-b2-products-menu": {file: "prisma/seed-bakery-b2-products-menu.ts", requires: []},
    "seed-bakery-b3-packs-presets-menu": {file: "prisma/seed-bakery-b3-packs-presets-menu.ts", requires: []},
    "seed-bakery-b4-orders-menu": {file: "prisma/seed-bakery-b4-orders-menu.ts", requires: []},
    "seed-bakery-b5-production-menu": {file: "prisma/seed-bakery-b5-production-menu.ts", requires: []},
    "seed-bakery-b6-packing-menu": {file: "prisma/seed-bakery-b6-packing-menu.ts", requires: []},
} satisfies Record<string, DataScript>;

export type DataScriptName = keyof typeof DATA_SCRIPTS;

export const isDataScriptName = (name: unknown): name is DataScriptName => typeof name === "string" && Object.hasOwn(DATA_SCRIPTS, name);
