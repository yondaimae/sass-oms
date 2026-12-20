# S2b · Schema + baseline migration ใหม่ + seed ของร้าน — ปิดงานลบหอ

> **สถานะ: ✅ Implemented ฝั่งโค้ด (19 ธ.ค. 2569 17:28–18:06) — รอเจ้าของรัน runbook ข้อ 6 แล้วรัน `pnpm test:int` + `pnpm test:e2e` · `pnpm test:backup` ยังไม่ได้รัน (Docker ไม่ได้เปิดในเครื่อง)** · ขอบเขตเจ้าของ OK 19 ธ.ค. 2569 14:57 (แชต dev · Crumb) · มติเพิ่มหลังตรวจแผน 19 ธ.ค. ~17:44 (ดู "ผลตรวจแผนกับโค้ดจริง")
> **(20 ธ.ค. 2569 08:23) เจ้าของตัดสิน:** ข้าม `pnpm test:int` / `pnpm test:e2e` / `pnpm test:backup` ของชิ้นนี้ (ใช้ภายใน ยังไม่เปิดลูกค้า — กติกาใหม่ใน CLAUDE.md) · runbook ข้อ 0–2 (ยืนยันโปรเจกต์ → ล้าง → migrate/generate/seed) **ยังต้องทำ** เพราะเป็นการลงฐาน ไม่ใช่เทสต์ · ตรวจด้วยมือแทน: ล็อกอิน → หน้าข้อมูลร้าน · sidebar มี 2 เมนู · `/rooms` → 404 · int-spec `seeded*` กับ e2e `dormPagesRemoved` ยังอยู่ในโค้ด (ไม่ลบ) แต่ไม่ได้รันรอบนี้
> เจ้าของแผน: **Crumb · PO + Senior Dev** · คนลงมือ: **Claude Code** · branch: `feature/bakery-s2b` (agent สร้างเอง ตาม CLAUDE.md)
> ต่อจาก S2a (`fd3b7d3`) — อ่าน "📦 ส่งต่อ S2b" ใน `S2a-remove-dorm-business-code.md` ประกอบ (ทุกข้อในนั้นอยู่ในขอบเขตชิ้นนี้)
> ลำดับ: S1 ✅ → S2a ✅ → **S2b (ชิ้นนี้)** → B1 ล็อกอิน → ตั้งค่าร้าน → B2 สินค้า/ตัวเลือก → B3 แพ็ก/สูตร → B4–B6 ออเดอร์/ทำ/แพ็ก

## เป้าหมาย
1. Prisma schema เหลือเฉพาะ platform + `PaymentMethod` (ของรุ่น ข)
2. **migration ชุดใหม่ชุดเดียว (baseline)** แทน 46 ชุดของ Dorm — ฐาน dev ใหม่ยังไม่มีข้อมูลจริง
3. seed ใหม่ที่ไม่มีห้อง/มิเตอร์/บิล · เมนูตามมติด้านล่าง
4. ปิดงานค้างจาก S2a (bucket สลิป · โค้ดข้ามขั้นที่ไม่มีใครใช้ · สคริปต์ prisma ของหอ · seed ของ e2e)
5. `pnpm test:int` + e2e **ต้องรันจริงและผ่าน** (S2a รันไม่ได้เพราะฐานว่าง)

## มติเมนู (เจ้าของใช้ค่าที่ Crumb แนะนำ · 19 ธ.ค. 14:57)
- **ใส่เมนูทีละชิ้น:** S2b seed เฉพาะหน้าที่มีจริง — แต่ละชิ้นถัดไป (B2…B6) เพิ่มเมนู/feature/permission ของตัวเองด้วย phase seed idempotent ตาม CLAUDE.md "Dynamic Menu" ข้อ 1–8
- **เมนูหลัง S2b:**
  | เมนู | url | featureKey | permission |
  |---|---|---|---|
  | ตั้งค่าร้าน (parent) › ข้อมูลร้าน | `/settings` › `/settings/information` | `setting_management` | `view_setting` |
  | เจ้าหน้าที่ | `/users` | `user_management` | `view_user` |
- **ไม่มีแถวเมนู** (หน้า/สิทธิ์ยังอยู่ — platform): พื้นที่ทำงาน `/workspaces` · ช่องทางชำระ `/settings/payment-methods` · แผนราคา (อยู่ในเมนูโปรไฟล์ — B1 ซ่อน) · คู่มือ `/help` (hardcode ใน sidebar — B1)
- **ไม่มี Dashboard** (`view_dashboard` + เมนู `/` ออก — `/` redirect ไปหน้าตั้งค่า จนกว่า B4 จะทำหน้ากรอกออเดอร์ · B4 สร้าง `order_management` เอง)
- **role (เจ้าของสั่ง 19 ธ.ค. 15:06 — ทับค่า default ใน CLAUDE.md สำหรับ Bakery):** ผู้ใช้ของร้านมี 2 ระดับ = `OWNER` (เจ้าของร้าน) กับ `OPERATOR` (officer/พนักงาน) — ใช้ id เดิม ไม่แก้ enum
  - **ทุกเมนูต้องมีชุดสิทธิ์ครบตามโครงเดิม** (CLAUDE.md "Dynamic Menu" ข้อ 1–8): `Feature` → `PlanFeature` (ทุกแผน) → `Permission` `view/add/change/delete_<x>` → `RolePermission` → `Menu` → action มี `requiredPermission` → หน้ามี `useRequirePermission`
  - **`RolePermission` ตอนนี้:** `OWNER` ได้ทุก permission ของร้าน (+ ของ platform ตามเดิม เช่น `purchase_plan`) · **`OPERATOR` ยังไม่ได้ permission ใดของร้านเลย** (เจ้าของจะเปิดให้ทีหลังโดยเพิ่มแถว RolePermission อย่างเดียว ไม่แก้โค้ด) · permission ส่วนตัวที่ `featureKey: null` (เช่น แก้โปรไฟล์/รหัสผ่าน) ให้ OPERATOR ตามเดิม เพื่อให้ล็อกอินแล้วใช้หน้าโปรไฟล์ได้ · `USER` ไม่ได้อะไร · `SUPER_ADMIN` ตามกติกาเดิม (ไม่ได้ self-service ของ tenant)
  - OPERATOR ที่ไม่มี `view_setting` ล็อกอินแล้วไป `/settings/profile` (กลไก M1 จาก S2a) — ไม่มีใครติดที่ `/access-denied`

## แนวทางแก้ไข

### 1) Prisma schema
- ลบ `prisma/schema/rooms.prisma`, `prisma/schema/meter.prisma`
- `billing.prisma`: เหลือ `PaymentMethod` + enum `PaymentMethodType` · ลบ model/enum อื่นทั้งหมด รวม `PaymentSetupSetting` (ไปพร้อมโค้ดข้ามขั้นในข้อ 4)
- `base.prisma` `schemas`: เอา `rooms`, `meter` ออก
- ตรวจ `architecture/schemaOwnership.spec.ts` ให้ตรงกับไฟล์ที่เหลือ

### 2) Baseline migration
- ลบ `prisma/migrations/*` ทั้งหมด (คง `migration_lock.toml`)
- สร้าง `prisma/migrations/<timestamp>_bakery_baseline/migration.sql` ด้วย `prisma migrate diff --from-empty --to-schema <prisma/schema> --script` (คำสั่งนี้สร้างไฟล์ ไม่แตะ DB)
- **⚠️ SQL เขียนมือที่ Prisma schema แสดงไม่ได้** (ที่ทำจริง: ดู "SQL เขียนมือที่ย้ายเข้า baseline" — มี 3 migration ไม่ใช่ 2 และ sequence/function ต้องอยู่**ก่อน** DDL ไม่ใช่ท้ายไฟล์): ไล่ migration เดิมทุกไฟล์ หา partial unique index / CHECK / function / trigger / GRANT / policy ของตารางที่ยังเหลือ แล้ว**ต่อท้าย baseline ให้ครบ** — ที่เห็นแล้ว: `20261020150000_plan_purchase_order`, `20261121090000_plan_purchase_receipt` (ระบบซื้อแผน = platform ต้องคงไว้) · ของหอ (`room_name_partial_unique`, `billing_cycle_month_unique`) ไม่ต้องย้าย · จดรายการที่ย้ายไว้ใน doc นี้
- คอมเมนต์หัวไฟล์ baseline: มาจากไหน + รายการ SQL เขียนมือที่ต่อท้าย

### 3) Seed (`prisma/seed.ts` เขียนใหม่ เป็น fresh-seed path ตามเดิม)
- Plan: FreeTrial + แผนจาก `prisma/planCatalog.ts` + Reference (ตามเดิม ไม่มีโควตาห้อง)
- Feature/PlanFeature/FeatureLimit: ตัด `room_management`, `meter_management`, `billing_management` และ feature ของ dashboard ออก · คง feature ของ platform (setting/user/workspace/…) — ลบแถว `room_management` ออกจาก `planCatalog.FEATURES` ด้วย
- Permission/RolePermission: ตัดของหอ (`view/add/change/delete_room|meter|billing`, `view_dashboard`) · คงของ platform
- Menu: ตามตารางมติข้างบน
- (ที่ทำจริง: ข้อมูลทั้งหมดย้ายไป `prisma/seedCatalog.ts` (data ล้วน ให้ unit test ได้) — `seed.ts` แค่เขียนลง DB)
- สคริปต์ prisma อื่น: **ลบ** phase/fix/check/backfill ที่ผูกกับประวัติ migration เดิมหรือข้อมูลหอ (เช่น `seed-*-phase*.ts`, `fix-*.ts`, `check-*.sql`, `backfill-plan-purchase-status.ts`, `Membership.sql`, `update-plan-prices-2026-11.ts`) — **คง** `seed.ts`, `seed-platform-admin.ts`, `planCatalog.ts`, `paidPlanSeed.ts`/`seed-paid-plans.ts`/`planPriceUpdate.ts` ถ้ายังถูกอ้างใน `scripts/data-ops/registry.ts`/Makefile (platform ops) · ไม่แน่ใจตัวไหน → ถามก่อนลบ · Makefile target ที่ชี้ไฟล์ที่ลบ ต้องเอาออกด้วย

### 4) ปิดงานค้างจาก S2a
- **bucket สลิปค่าเช่า:** `SLIP_BUCKET` (`server/share/constants/storageBuckets.ts`), scope `change_billing` (`storageScope.service.ts`), `storageUploadLimit.service.ts`, job slips ใน backup workflow + `architecture/backupWorkflow.spec.ts` · **ลบ** `architecture/uploadLimitFitsPlans.spec.ts` — (มติ 1: **คง job slips** เพราะ backup `platFormSlip` ของ platform ด้วย — ถอดแค่ bucket `slips` ออกจาก `scripts/backup/**` · `backupWorkflow.spec.ts` ไม่ต้องแก้)
- **โค้ดข้ามขั้นช่องทางชำระที่ไม่มีใครใช้:** `payment-setup-skip` use case, `PaymentSetupSkip.tsx`, `paymentSetupSkipNext.ts`, `payment-info-banner.tsx`, field `paymentSetupSkipped` ใน checklist DTO · `billingMonth.ts` ถ้าไม่มีผู้ใช้ — ลบ
- **`prisma/seed-e2e-workspace.ts`:** เขียนใหม่ให้ workspace ของ `E2E_EMAIL` ผ่าน checklist ของร้าน (ข้อมูลร้าน) · ไม่สร้างห้อง/ค่าน้ำไฟ/workspace "E2E Billing" · คง "E2E Replicas" · ลบ `E2E_BILLING_WORKSPACE_NAME` ใน `e2eWorkspace.constants.ts` — (ที่ทำจริง: `e2e/workspace/multiTabGuard.e2e-spec.ts` ยังต้องมีร้านที่ 2 → เพิ่ม `E2E_SECOND_WORKSPACE_NAME = 'E2E Second Shop'` แทน)
- คำ `delete_room` / `/meter-record` ที่เหลือเป็นสตริงตัวอย่างใน spec: เปลี่ยนเป็นของ platform ถ้าไม่กระทบความหมายของ test

### 5) CLAUDE.md (documenter · ทำท้ายสุด)
- เปลี่ยน**ตัวอย่าง/อ้างอิงไฟล์**ที่ชี้ `server/rooms`, `server/meter`, ส่วนหอใน `server/billing` และ doc ของหอ ให้ชี้ domain ที่ยังอยู่ (auth/tenant/users/storage/billing payment-method) หรือเขียนเป็นตัวอย่างกลาง
- **ห้ามเปลี่ยนเนื้อกติกา** · ตัดบรรทัด "ตัวอย่างในไฟล์นี้มาจาก Dorm…" ในหัวข้อบริบท Bakery ออกเมื่อทำครบ
- รายการ domain ใน "Data Ownership" (`auth`, `billing`, `logger`, `meter`, …) ให้ตรงกับที่เหลือ

### 6) Runbook ให้เจ้าของ (Claude Code เขียนลง doc นี้ — เจ้าของรันเอง)
ฐาน dev ตอนนี้ถูก migrate ด้วย migration ชุด Dorm ไปแล้ว (19 ธ.ค.) — ต้องล้างก่อนลง baseline ใหม่ เขียนขั้นตอนทีละคำสั่งให้ครบ เช่น
1. ล้างฐาน dev: drop schema ของแอป (`users`, `logger`, `tenant`, `rooms`, `billing`, `meter`) + ตาราง `_prisma_migrations` — **ห้ามแตะ schema ของ Supabase เอง (`auth`, `storage`, `realtime`, `extensions`, …)** — เขียน SQL ให้พร้อมวางใน SQL editor + บอกวิธีเช็คว่าชี้โปรเจกต์ Bakery ไม่ใช่ Dorm
2. `make migrate` → `make prisma-generate` → `pnpm seed` → `pnpm exec tsx prisma/seed-platform-admin.ts` (ถ้าต้องใช้) → `pnpm exec tsx prisma/seed-e2e-workspace.ts`
3. สร้าง `.env.dev` ให้ e2e guard ผ่าน (`DATA_OPS_PROJECT_REF` = ref ของโปรเจกต์ Bakery) + บัญชี `E2E_EMAIL`
4. รัน `pnpm test:int` และ `pnpm test:e2e`

## Tests (ตามกติกาขอบเขตการเทสต์ใน CLAUDE.md — เทสต์ใหม่เฉพาะสิ่งที่ร้านใช้)

### Business rule tests
- **Rule A — เมนูของร้านมีแค่ที่ใช้ได้จริง**
  - int/seed spec: `it('seed ใหม่สร้างเมนูแค่ ตั้งค่าร้าน › ข้อมูลร้าน และ เจ้าหน้าที่')`
  - `it('ไม่มี feature/permission/menu ของห้อง มิเตอร์ บิล หรือ dashboard ในฐานหลัง seed')`
- **Rule B — สิทธิ์ตาม 2 ระดับ**
  - `it('OWNER มี view/add/change/delete ของทุกเมนูร้าน (setting, user) หลัง seed')`
  - `it('OPERATOR ไม่มี permission ของร้านเลยหลัง seed แต่ยังแก้โปรไฟล์ตัวเองได้')`
  - `it('ทุกแถว Menu ชี้ featureKey ที่มี Permission view_<x> และมี PlanFeature ครบทุกแผน')` (กันลืมข้อ 2 ของ Dynamic Menu)
  - `it('OPERATOR ล็อกอินแล้วเห็น sidebar ว่าง และไปหน้าโปรไฟล์ ไม่ติด access-denied')`
- **Rule C — baseline ครบ**
  - `it('baseline มี SQL เขียนมือของระบบซื้อแผนครบ (index/constraint ที่ย้ายมา)')` — ตรวจข้อความใน migration.sql เทียบรายการในข้อ 2
  - architecture: ไม่มีโฟลเดอร์ migration อื่นนอกจาก baseline
- **Rule D — ไม่เหลือร่องรอยหอใน schema**
  - ขยาย `architecture/dormBusinessRemoved.spec.ts`: ไม่มี `rooms.prisma`/`meter.prisma`, ไม่มี `rooms`/`meter` ใน `schemas`, `billing.prisma` มีแค่ `PaymentMethod`
- e2e: `e2e/bakery/dormPagesRemoved.e2e-spec.ts` (จาก S2a) ต้องรันจริงและผ่าน + login → หน้าข้อมูลร้าน

### Wiring/plumbing
- `seedPii.spec.ts`, `planCatalog.spec.ts`, `paidPlanSeed.spec.ts` ปรับตาม seed ใหม่ · ไม่เขียนเทสต์ใหม่ให้ส่วน platform ที่ซ่อน (เทสต์เดิมต้องผ่าน)

## Verification
1. ฝั่ง Claude Code: `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm build` · `prisma validate`
2. ฝั่งเจ้าของ: runbook ข้อ 6 → `pnpm test:int` + `pnpm test:e2e` ต้องผ่าน (ถ้า fail ส่งผลให้ Claude Code แก้ต่อ)
3. Manual: ล็อกอิน → หน้าข้อมูลร้าน · sidebar มี 2 เมนู · เปิด `/rooms` `/billing` → 404
4. ไม่ commit

## ผลตรวจแผนกับโค้ดจริง (architect · 19 ธ.ค. 17:29–17:36) + มติเจ้าของ (~17:44)
ตรวจก่อนลงมือตามกติกา — เจอ 2 เงื่อนไขหยุด (ลบ platform เกินแผน · สคริปต์ที่ไม่แน่ใจ) จึงหยุดถามเจ้าของ

| # | เจออะไร | หลักฐาน | มติ / ที่ทำ |
|---|---|---|---|
| S-1 | job backup "slips" สำรอง bucket `platFormSlip` (สลิปค่าแผน = platform) ด้วย — ลบทั้ง job = เลิก backup สลิปค่าแผน | `scripts/backup/slips-lib.sh:9` `SLIP_BUCKETS=(slips platFormSlip)` | **มติ 1:** คง job · ถอดแค่ `slips` (lib, `create-slip-reader.sql`, comment ของ backup/probe/mint, docker spec 2 ไฟล์) · probe ตรวจเพิ่มว่า token อ่าน `slips` เดิมไม่ได้ · ต้องรัน `pnpm test:backup` |
| S-2 | `multiTabGuard.e2e-spec.ts` import `E2E_BILLING_WORKSPACE_NAME` (ลบแล้ว tsc พัง) + รอ URL `/` ที่ redirect ไปหน้าตั้งค่าแล้วตั้งแต่ S2a | `e2e/workspace/multiTabGuard.e2e-spec.ts:2,19,44` | เพิ่มร้านที่ 2 `E2E Second Shop` ใน seed e2e · รอ "ออกจาก `/workspaces`" แทน `pathname === '/'` |
| S-3 | `resetStagingPlan.ts` `WIPE_TABLES` ยังมีตารางหอ — spec เทียบกับ model ใน schema | `scripts/staging/resetStagingPlan.ts:43-59` | ตัด 14 ตารางของหอ (รวม `PaymentSetupSetting`) |
| S-4 | SQL เขียนมือเพิ่ม 1 ตัวที่แผนไม่ได้ระบุ + ลำดับ: function เลขใบสั่งซื้อเป็น default ของคอลัมน์ ต้องอยู่ก่อนตาราง | `20260925054447_add_plan_purchase_review:47-49` · `tenant.prisma:165` `dbgenerated(...)` | ย้ายครบ — ดูหัวข้อถัดไป |
| S-5/6 | `backfill-plan-purchase-status.ts` (ซ่อมข้อมูลเก่าของ Dorm) · `update-plan-prices-2026-11.ts` (ปรับราคาครั้งเดียวของ Dorm — แผนเขียนทั้ง "ลบ" และ "คงถ้าอยู่ใน registry") | `scripts/data-ops/registry.ts:12`, `Makefile:105` | **มติ 3:** ลบทั้งสอง (ฐานใหม่ seed ราคาปัจจุบันจาก `planCatalog` อยู่แล้ว = data-history ไม่ใช่ความสามารถของ platform) · ลบ entry `update-plan-prices` ใน registry + target ใน Makefile · **คง** data-ops runner, `planPriceUpdate.ts` (logic กลาง), `seed-paid-plans` · **คง** `server/tenant/infrastructure/prisma/planPurchaseStatusBackfill.ts` (+spec) — โค้ด tenant ไม่อยู่ในมติให้ลบ (ตอนนี้ไม่มีผู้เรียก → ส่งต่อ) |
| S-7 | OPERATOR/USER มี `view_workspace` (สลับร้าน) · แผนเขียนว่า OPERATOR มี `change_profile` "ตามเดิม" แต่จริงไม่เคยมี | `prisma/seed.ts:322-325` (เดิม), `:216-252` | **มติ 2:** ถอด `view_workspace` ของ OPERATOR/USER · OPERATOR ได้ `change_profile` (ใหม่ — ไม่มี action ไหนบังคับ permission นี้ จึงไม่กระทบอะไร) |
| — | `restore-test-cli.ts` ตัวอย่าง PII query `rooms."Room"` — พังเมื่อ schema rooms หายไป | `scripts/backup/restore-test-cli.ts:215` | **มติ 4:** ตัดคอลัมน์ห้องออกจาก query + `PiiSampleRow` + spec |
| — | edge case: OPERATOR ในร้านที่ข้อมูลร้านยังไม่ครบ → `/settings/information` → `/access-denied` → ลิงก์ "กลับหน้าแรก" `/` วนกลับ | `app/(dashboard)/(protected)/layout.tsx:21-24`, `app/access-denied/page.tsx:21` | ไม่แก้ใน S2b (OWNER ต้องตั้งค่าร้านก่อนเชิญพนักงาน) → ส่งต่อ B1 |

## SQL เขียนมือที่ย้ายเข้า baseline (`prisma/migrations/20261219120000_bakery_baseline/migration.sql`)
ไล่ migration เดิมครบ 45 ชุด (ไม่ใช่ 46 — นับรวม `migration_lock.toml`) — ไม่มี CHECK / GRANT / RLS policy / CREATE EXTENSION / trigger อื่น

| ตำแหน่งใน baseline | SQL | มาจาก | ตาราง |
|---|---|---|---|
| **ก่อน DDL** (หลัง `CREATE SCHEMA`) | `CREATE SEQUENCE "tenant"."plan_purchase_order_no_seq"` + `CREATE FUNCTION "tenant"."next_plan_purchase_order_no"()` | `20261020150000_plan_purchase_order` | `TenantPlanPurchase.orderNo` default |
| ท้ายไฟล์ | partial unique index `TenantPlanPurchase_one_pending_per_tenant` (`WHERE status = 'PENDING' AND deletedAt IS NULL`) | `20260925054447_add_plan_purchase_review` | `TenantPlanPurchase` |
| ท้ายไฟล์ | `INSERT` แถว `PlanReceiptCounter('default', 0)` | `20261121090000_plan_purchase_receipt` | `PlanReceiptCounter` |
| ท้ายไฟล์ | partial unique index `PlanPurchaseReceipt_purchaseId_active_key` (`WHERE voidedAt IS NULL`) | `20261121090000_plan_purchase_receipt` | `PlanPurchaseReceipt` |
| ท้ายไฟล์ | function `tenant.plan_purchase_receipt_immutable()` + trigger `PlanPurchaseReceipt_immutable` (กันแก้/ลบใบเสร็จ) | `20261121090000_plan_purchase_receipt` | `PlanPurchaseReceipt` |

**ไม่ย้าย (ของหอ):** `20260709034610` (index UtilitySetting — ถูก drop ภายหลังอยู่แล้ว), `20261020120000_room_name_partial_unique`, `20261027120000_billing_cycle_month_unique`, `20261030090000_utility_setting_effective_cycle` · **ไม่ย้าย (data fix):** `UPDATE … 'slips'` ใน `20260925054447` · ส่วน DDL ที่เหลือสร้างด้วย `prisma migrate diff --from-empty --to-schema prisma/schema --script` (ไม่แตะ DB) ไม่แก้มือ · รายการนี้คุมด้วย `architecture/baselineMigration.ts` (Rule C)

## Runbook ข้อ 6 — เจ้าของรันเอง (ตามลำดับ)
> ทุกขั้นแตะเฉพาะฐาน dev ของ **Bakery** · ฐานนี้ไม่มีข้อมูลจริงและแผนฟรีไม่มี backup — ข้อ 1 ทำลายข้อมูลแอปทั้งหมดในฐานนี้

**0. ยืนยันว่าชี้โปรเจกต์ Bakery ไม่ใช่ Dorm** (หยุดทันทีถ้าข้อไหนไม่ตรง)
1. เปิด Supabase Dashboard → เลือกโปรเจกต์ Bakery → ดู ref ใน URL `supabase.com/dashboard/project/<ref>` และชื่อโปรเจกต์มุมซ้ายบน
2. ในเครื่อง: `grep -o 'https://[a-z0-9]*\.supabase\.co' .env` — ref ใน `NEXT_PUBLIC_SUPABASE_URL` ต้องตรงกับข้อ 1 และ**ต้องไม่ใช่ ref ของ Dorm** (เปิดโปรเจกต์ Dorm ใน Dashboard เทียบ ref ได้)
3. เช็ค user ใน URL ฐานข้อมูล (แสดงแค่ส่วน user ไม่แสดงรหัสผ่าน): `grep -oE '^(DIRECT_URL|DATABASE_URL)=postgres(ql)?://[^:]+' .env` — ต้องลงท้าย `postgres.<ref>` ref เดียวกับข้อ 1–2 (`DIRECT_URL` สำคัญสุด — `make migrate` ใช้ตัวนี้) · *แก้ 20 ธ.ค.: เดิมให้ดู `make migrate-status` แต่ Prisma 7 แสดงแค่ host ของ pooler ซึ่งใช้ร่วมกันทั้ง region ยืนยัน ref ไม่ได้*
4. ใน SQL Editor ของโปรเจกต์ที่เปิดอยู่ รัน (อ่านอย่างเดียว):
   ```sql
   select current_database(), inet_server_addr();
   select nspname from pg_namespace where nspname in ('users','logger','tenant','rooms','billing','meter') order by 1;
   select (select count(*) from users."Profile")      as profiles,
          (select count(*) from tenant."WorkSpaces")   as workspaces,
          (select count(*) from rooms."Room")          as rooms;
   ```
   ฐาน dev ของ Bakery เพิ่ง migrate ชุด Dorm เมื่อ 19 ธ.ค. — ควรมี profile/workspace แค่บัญชีทดสอบไม่กี่แถว และ `rooms = 0` · **ถ้าเห็นห้องหรือชื่อหอจริง → หยุด นี่อาจเป็นฐาน Dorm**

**1. ล้าง app schema** — วางใน SQL Editor ของโปรเจกต์ Bakery (แตะเฉพาะ schema ของแอป · ไม่แตะ `auth`, `storage`, `realtime`, `extensions`, `graphql`, `vault`, `supabase_*`, `pgsodium`, `net`, `cron` ของ Supabase):
```sql
begin;
drop schema if exists "rooms"   cascade;
drop schema if exists "meter"   cascade;
drop schema if exists "billing" cascade;
drop schema if exists "tenant"  cascade;  -- รวม sequence/function เลขใบสั่งซื้อ + trigger ใบเสร็จ
drop schema if exists "logger"  cascade;
drop schema if exists "users"   cascade;
drop table  if exists public."_prisma_migrations";
commit;

-- ตรวจ: ต้องไม่เหลือ schema ของแอป และไม่มี _prisma_migrations
select nspname from pg_namespace where nspname in ('users','logger','tenant','rooms','billing','meter');
select to_regclass('public._prisma_migrations');  -- ต้องได้ null
```
- บัญชีใน **Authentication → Users** ไม่ถูกลบด้วย SQL นี้ (อยู่ใน schema `auth` ของ Supabase) — แต่ `Profile` ของบัญชีเหล่านั้นหายไปแล้ว ให้ลบบัญชีทดสอบเดิมใน Dashboard (Authentication → Users → Delete user) ก่อนสมัครใหม่ในข้อ 3
- (ไม่บังคับ) Storage → ลบ bucket `slips` ถ้ามี (ไม่ใช้แล้ว) · bucket ที่แอปใช้: `avatars`, `workspace`, `platFormSlip`

**2. ลง baseline + seed**
```bash
make migrate                              # prisma migrate deploy — ต้องเห็น 1 migration: 20261219120000_bakery_baseline
make prisma-generate
pnpm seed                                 # Plan/Feature/Permission/Role/Menu ของร้าน
make migrate-status                       # ต้องขึ้น "Database schema is up to date!"
```

**3. บัญชี E2E**
1. `pnpm dev` → สมัครที่ `/signup` ด้วยอีเมลที่จะใช้เป็น `E2E_EMAIL` → เปิดลิงก์ยืนยันในอีเมล (ได้ tenant + ร้าน "Default" + role OWNER)
2. ตรวจว่า `.env` มี `E2E_EMAIL` / `E2E_PASSWORD` ของบัญชีนี้ (ถ้าจะรัน e2e ซื้อแผนด้วย: สมัครอีกบัญชีแล้ว `pnpm exec tsx prisma/seed-platform-admin.ts <admin-email>` + ใส่ `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD` — ไม่ใส่ = spec ซื้อแผนถูกข้ามตามที่ global-setup ออกแบบไว้)
3. `pnpm exec tsx prisma/seed-e2e-workspace.ts` — ตั้งชื่อร้านเป็น "E2E Shop" + ปิด tour + ช่องทางชำระตัวอย่าง + สร้าง "E2E Second Shop" และ "E2E Replicas"

**4. `.env.dev` ให้ e2e guard ผ่าน** — คัดลอก `.env.dev.example` เป็น `.env.dev` แล้วใส่ `DATA_OPS_PROJECT_REF=<ref ของ Bakery จากข้อ 0>` (guard ใน `e2e/support/e2eTenantPlanGuard.ts` เทียบ ref ของ `.env` กับไฟล์นี้ และปฏิเสธถ้าตรงกับ `.env.staging`/`.env.prod`)

**5. รันเทสต์**
```bash
pnpm test:int      # รวม seededRolePermission.int-spec.ts + seededMenu.int-spec.ts (Rule A/B บน DB จริง)
pnpm dev           # warm ก่อน (อีกเทอร์มินัล) แล้ว
pnpm test:e2e      # รวม e2e/bakery/dormPagesRemoved.e2e-spec.ts
```
ถ้า fail ส่ง output ให้ Claude Code แก้ต่อ · Manual: ล็อกอิน → หน้าข้อมูลร้าน · sidebar มี "ตั้งค่าร้าน › ข้อมูลร้าน" + "เจ้าหน้าที่" · `/rooms` `/billing` → 404

**6. `pnpm test:backup`** (ต้องเปิด Docker Desktop ก่อน) — บังคับเพราะชิ้นนี้แตะ `scripts/backup/**`

## ผลการตรวจ (Claude Code · 19 ธ.ค.)
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ ผ่าน (0 warning) |
| `pnpm exec tsc --noEmit` | ✅ ผ่าน |
| `pnpm test` | ✅ 400 ไฟล์ · 2362 test ผ่าน |
| `pnpm build` | ✅ ผ่าน (คืน `next-env.d.ts` แล้ว) |
| `pnpm exec prisma validate` | ✅ valid |
| `pnpm test:backup` | ❌ **ยังไม่ได้รัน** — Docker daemon ไม่ได้เปิด: ทั้ง 4 ไฟล์ล้มที่ `docker info` (43 test ไม่ได้รัน) · ไม่ได้ skip — เจ้าของเปิด Docker แล้วรัน (runbook ข้อ 6) |
| `pnpm test:int` / `pnpm test:e2e` | ⏳ รอ runbook (ฐานยังเป็นชุด Dorm — `seeded*.int-spec.ts` จะ fail จนกว่าจะล้าง+seed ใหม่) |

**Code review (code-reviewer):** baseline/seed/storage/role matrix ผ่าน · แก้ตามรีวิวแล้ว: (1) `scripts/backup/restore-test.docker-spec.ts` ยังคาด `room A10x` ใน SHOW_PII → ตัดออก · (2) `multiTabGuard` รอ URL หลวมไป → รอ `pathname.startsWith('/settings')` · (3) คอมเมนต์ผิดใน `storageScope.service.spec.ts` · (4) `scripts/backup/create-backup-reader.sql:40` ชี้ `billing."Invoice"` → `billing."PaymentMethod"` · (5) CLAUDE.md → documenter · (6)(7) จดในส่งต่อ · หลังแก้: lint/tsc + spec ที่แตะ (45 ไฟล์ 345 test) ผ่าน

**TDD:** spec Rule A–D เขียนก่อนและยืนยัน red แล้ว (ระหว่าง 17:28–17:44 ก่อนแก้โค้ด) — Rule D 4 fail (`dormBusinessRemoved.spec.ts`), Rule C 3 fail (`baselineMigration.spec.ts`), Rule A/B suite ล้ม (ยังไม่มี `prisma/seedCatalog.ts`) → green หลัง implement · Rule A/B ฝั่ง DB: `server/users/infrastructure/prisma/seededRolePermission.int-spec.ts`, `server/tenant/infrastructure/prisma/seededMenu.int-spec.ts` (อ่านอย่างเดียว ค่าคาดหวังเขียนแยกจาก seedCatalog โดยตั้งใจ)

**ไฟล์:** ลบ 88 · แก้ 63 · เพิ่ม 7 (ก่อน CLAUDE.md/doc) — ลบรวม migration Dorm 45 ชุด, สคริปต์ prisma 20 ไฟล์, chain ข้ามขั้นช่องทางชำระ, bucket `slips`

## 📦 ส่งต่อ (B1 และถัดไป)
- **`.env.*.example` บรรทัด 1** ยังเขียน `update-plan-prices` ในคอมเมนต์ — agent ห้ามแก้ `.env*` · เจ้าของแก้เองได้ (คอมเมนต์อย่างเดียว ไม่กระทบการทำงาน)
- **`server/tenant/infrastructure/prisma/planPurchaseStatusBackfill.ts` (+spec)** ไม่มีผู้เรียกแล้วหลังลบสคริปต์ backfill — โค้ด tenant ไม่อยู่ในมติให้ลบ · ตัดสินใจลบได้ในชิ้นที่แตะ tenant
- **legacy `slipBucket = 'slips'`** ใน tenant (`tenantPlanPurchaseSlipRead`/`ReviewList` อ่าน bucket ตามแถว) — ฐาน Bakery ไม่มีแถวเก่า · ถ้ามีแถวแบบนั้น `assertAllowedBucket` จะปฏิเสธ (fail closed)
- **`pnpm test:backup` — `restore-test.docker-spec.ts` พึ่ง git tag `v0.8.0` (`:15,48`) ที่ repo Bakery ไม่มี (`git tag` ว่าง — โคลนมาไม่มี tag)** → spec นี้จะ fail ตั้งแต่ก่อน S2b ไม่เกี่ยวกับชิ้นนี้ · เจ้าของเลือก: ดึง tag จาก repo Dorm หรือให้ชิ้นถัดไปเปลี่ยน fixture ให้อิง baseline ใหม่
- **OPERATOR ที่เป็นสมาชิกหลายร้าน** (กรณีเพิ่มข้าม tenant `docs/fix/users/add-member-from-other-tenant.md`) สลับร้านไม่ได้แล้วหลังถอด `view_workspace` (มติ 2) — `/workspaces` → `/access-denied` · ใช้ได้กับร้านเดียว · เปิดคืนได้ด้วยการเพิ่มแถว RolePermission
- **`server/share/libs/devEnv.ts`** (+spec) ของหอ ไม่มีผู้ใช้ — ไม่อยู่ในแผน คงไว้
- **OPERATOR + ร้านที่ข้อมูลยังไม่ครบ** วน `/access-denied` ↔ `/` (ดูตารางผลตรวจ) — B1 ที่ทำหน้าล็อกอิน/ซ่อนหน้า
- **หน้า `/help`** ยังมีลิงก์ `/meter-record` (`help-page-client.tsx:269,350`) — B1 (hardcode ใน sidebar/คู่มือ)
- **CLAUDE.md (documenter ทำแล้ว):** ตัวอย่าง/อ้างอิงไฟล์ชี้ domain ที่เหลือ (payment method · users · tenant · notification) · ตัวอย่างที่ไม่มีของจริงเหลือ (Generation/Batch/Domain Service, shared permission layout) ติดป้าย "ประวัติจาก Dorm" · กติกาไม่เปลี่ยน · ตัด bullet "ตัวอย่างในไฟล์นี้มาจาก Dorm"
- **`server/billing/domain/errors/billing.error.ts`** ยังมี error class ของหอ ~30 ตัว (BillingCycle*/Invoice*/Slip*/…) — ไม่มีผู้ใช้ ลบได้เมื่อแตะ billing
- **icon mapping ของหอ** ใน `components/dashboard/menuIcons.ts` (room/gauge/receipt …) ยังอยู่ — ไม่มีแถวเมนูใช้แล้ว ลบได้เมื่อแตะไฟล์นี้
- **B2…B6:** เพิ่มเมนู/feature ใหม่ใน `prisma/seedCatalog.ts` (+ `SHOP_FEATURE_KEYS`) พร้อม phase seed idempotent สำหรับฐานที่ seed แล้ว — `seedCatalog.spec.ts` (Rule B) จะ fail ถ้าเมนูไม่มี `view_<x>`/PlanFeature ครบ

## 📏 บันทึกผล (ต่อจากตารางของ S2a)
> เวลาจริงตามนาฬิกาเครื่อง (`date`) ที่จดได้จริง: เริ่ม 17:28 · เริ่มแก้โค้ด 17:45 · gate ผ่านครบ 17:54 · architect ใช้ 6 นาที 45 วินาที (วัดโดย harness) — **ข้อ 3–12 จดได้เป็นช่วงรวมเท่านั้น ไม่ได้จับเวลารายข้อ** (ไม่ใส่ตัวเลขประมาณแทน)

| # | จุดผูก | ไฟล์ | แก้อย่างไร | เวลาจริง (นาฬิกา) |
|---|---|---|---|---|
| 1 | ตรวจแผนกับโค้ดจริง + เขียน spec Rule A–D (red) | architect · `architecture/{dormBusinessRemoved,baselineMigration}.*`, `prisma/seedCatalog.spec.ts`, `seeded*.int-spec.ts` | หยุดถามเจ้าของ 4 ข้อ (S-1, S-5/6, S-7, restore-test) | 17:28–ก่อน 17:44 (architect 17:29–17:36) |
| 2 | รอมติเจ้าของ | — | — | ถึง ~17:44 |
| 3 | schema ของหอ | `prisma/schema/{rooms,meter}.prisma` (ลบ), `billing.prisma`, `base.prisma` | เหลือ `PaymentMethod` + enum · `schemas` ไม่มี rooms/meter | (ในช่วง 17:45–17:54) |
| 4 | migration 45 ชุดของ Dorm → baseline เดียว | `prisma/migrations/**` | `migrate diff --from-empty` + prelude (sequence/function) + SQL ท้ายไฟล์ 4 รายการจาก 2 migration + 1 จาก `add_plan_purchase_review` | (ในช่วง 17:45–17:54) |
| 5 | seed ผูกกับหอ (feature/permission/menu/role) | `prisma/seed.ts`, `prisma/seedCatalog.ts` (ใหม่), `planCatalog.ts`, `menuIcons.ts` | data แยกเป็น `seedCatalog` · เมนู 2 รายการ · OWNER/OPERATOR ตามมติ · icon `store` | (ในช่วง 17:45–17:54) |
| 6 | สคริปต์ prisma ผูกประวัติ Dorm / data-ops | 20 ไฟล์ใน `prisma/`, `Makefile`, `scripts/data-ops/registry.ts`, `.gitignore`, `planPriceUpdate.ts` | ลบตามมติ 3 · ถอด `update-plan-prices` | (ในช่วง 17:45–17:54) |
| 7 | ขั้นข้ามช่องทางชำระ (K9) ของหอยังอยู่ใน billing + checklist | `server/billing/{applications/payment-setup-skip,…}`, containers, DTO, orchestrator, UI 4 ไฟล์, banner, `billingMonth.ts`, i18n `paymentSetup`, fixture spec 8 ไฟล์ | ลบทั้ง chain · `hasPaymentMethod = เคยมีช่องทาง` · checklist เหลือ 3 key | (ในช่วง 17:45–17:54) |
| 8 | bucket สลิปค่าเช่าใน storage (platform) | `storageBuckets.ts`, `storageScope.service.ts`, `storageUploadLimit.service.ts` + spec storage 14 ไฟล์, `e2e/support/slipUploadCleanup.spec.ts`, ลบ `uploadLimitFitsPlans.spec.ts` | ถอด `slips`/`change_billing` · spec ชี้ `platFormSlip` แทน + test ว่า `slips` ถูกปฏิเสธ | (ในช่วง 17:45–17:54) |
| 9 | backup สลิป + restore-test อ้างของหอ | `scripts/backup/{slips-lib.sh,create-slip-reader.sql,backup-slips.sh,slips-probe.sh,mint-slip-token.sh,restore-test-cli.ts,restoreTest.ts}` + spec 3 ไฟล์ | มติ 1/4 · `slips` เหลือเป็น "bucket อื่นที่ต้องอ่านไม่ได้" ใน docker spec | (ในช่วง 17:45–17:54) |
| 10 | reset staging อ้างตารางหอ | `scripts/staging/resetStagingPlan.ts` | ตัด 14 ตาราง | (ในช่วง 17:45–17:54) |
| 11 | seed/spec ของ e2e ผูก workspace "E2E Billing" + `/meter-record` | `prisma/seed-e2e-workspace.ts`, `e2eWorkspace.constants.ts`, `e2e/workspace/multiTabGuard.e2e-spec.ts`, `e2e/support/{replicaTracking,replicasWorkspaceGuard}.spec.ts` | เขียนใหม่สำหรับร้าน · ร้านที่ 2 · URL wait | (ในช่วง 17:45–17:54) |
| 12 | quality gates | — | lint · tsc · test · build · prisma validate ผ่าน · test:backup ไม่ได้รัน (Docker ปิด) | (ในช่วง 17:45–17:54) |
| 13 | code review + doc + CLAUDE.md (documenter) | doc นี้, `CLAUDE.md` | ดูหัวข้อถัดไป | 17:55–18:06 |

**สรุป:** งานโค้ด + gate (ข้อ 3–12) อยู่ในช่วงนาฬิกา 17:45–17:54 · ก่อนหน้านั้น ตรวจแผน + spec + รอมติ 17:28–17:44 — ส่วนที่ต้องใช้วิจารณญาณคือ S-1 (backup ผูก bucket platform) กับ S-4 (ลำดับ SQL ใน baseline) ไม่ใช่การลบ
