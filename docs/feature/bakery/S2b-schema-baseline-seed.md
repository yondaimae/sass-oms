# S2b · Schema + baseline migration ใหม่ + seed ของร้าน — ปิดงานลบหอ

> **สถานะ: ดราฟต์แผนเท่านั้น — ยังไม่มีโค้ดถูกแก้** · ขอบเขตเจ้าของ OK 19 ธ.ค. 2569 14:57 (แชต dev · Crumb)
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
- **⚠️ SQL เขียนมือที่ Prisma schema แสดงไม่ได้:** ไล่ migration เดิมทุกไฟล์ หา partial unique index / CHECK / function / trigger / GRANT / policy ของตารางที่ยังเหลือ แล้ว**ต่อท้าย baseline ให้ครบ** — ที่เห็นแล้ว: `20261020150000_plan_purchase_order`, `20261121090000_plan_purchase_receipt` (ระบบซื้อแผน = platform ต้องคงไว้) · ของหอ (`room_name_partial_unique`, `billing_cycle_month_unique`) ไม่ต้องย้าย · จดรายการที่ย้ายไว้ใน doc นี้
- คอมเมนต์หัวไฟล์ baseline: มาจากไหน + รายการ SQL เขียนมือที่ต่อท้าย

### 3) Seed (`prisma/seed.ts` เขียนใหม่ เป็น fresh-seed path ตามเดิม)
- Plan: FreeTrial + แผนจาก `prisma/planCatalog.ts` + Reference (ตามเดิม ไม่มีโควตาห้อง)
- Feature/PlanFeature/FeatureLimit: ตัด `room_management`, `meter_management`, `billing_management` และ feature ของ dashboard ออก · คง feature ของ platform (setting/user/workspace/…) — ลบแถว `room_management` ออกจาก `planCatalog.FEATURES` ด้วย
- Permission/RolePermission: ตัดของหอ (`view/add/change/delete_room|meter|billing`, `view_dashboard`) · คงของ platform
- Menu: ตามตารางมติข้างบน
- สคริปต์ prisma อื่น: **ลบ** phase/fix/check/backfill ที่ผูกกับประวัติ migration เดิมหรือข้อมูลหอ (เช่น `seed-*-phase*.ts`, `fix-*.ts`, `check-*.sql`, `backfill-plan-purchase-status.ts`, `Membership.sql`, `update-plan-prices-2026-11.ts`) — **คง** `seed.ts`, `seed-platform-admin.ts`, `planCatalog.ts`, `paidPlanSeed.ts`/`seed-paid-plans.ts`/`planPriceUpdate.ts` ถ้ายังถูกอ้างใน `scripts/data-ops/registry.ts`/Makefile (platform ops) · ไม่แน่ใจตัวไหน → ถามก่อนลบ · Makefile target ที่ชี้ไฟล์ที่ลบ ต้องเอาออกด้วย

### 4) ปิดงานค้างจาก S2a
- **bucket สลิปค่าเช่า:** `SLIP_BUCKET` (`server/share/constants/storageBuckets.ts`), scope `change_billing` (`storageScope.service.ts`), `storageUploadLimit.service.ts`, job slips ใน backup workflow + `architecture/backupWorkflow.spec.ts` · **ลบ** `architecture/uploadLimitFitsPlans.spec.ts`
- **โค้ดข้ามขั้นช่องทางชำระที่ไม่มีใครใช้:** `payment-setup-skip` use case, `PaymentSetupSkip.tsx`, `paymentSetupSkipNext.ts`, `payment-info-banner.tsx`, field `paymentSetupSkipped` ใน checklist DTO · `billingMonth.ts` ถ้าไม่มีผู้ใช้ — ลบ
- **`prisma/seed-e2e-workspace.ts`:** เขียนใหม่ให้ workspace ของ `E2E_EMAIL` ผ่าน checklist ของร้าน (ข้อมูลร้าน) · ไม่สร้างห้อง/ค่าน้ำไฟ/workspace "E2E Billing" · คง "E2E Replicas" · ลบ `E2E_BILLING_WORKSPACE_NAME` ใน `e2eWorkspace.constants.ts`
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

## 📏 บันทึกผล (ต่อจากตารางของ S2a)
| # | จุดผูก | ไฟล์ | แก้อย่างไร | เวลาจริง (นาฬิกา) |
|---|---|---|---|---|
| | | | | |
> ใช้เวลาจริงตามนาฬิกา (เริ่ม–จบ) ไม่ใช่ค่าประมาณของ session
