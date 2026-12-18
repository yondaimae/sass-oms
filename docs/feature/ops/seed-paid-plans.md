# seed-paid-plans — ทำแผนที่ซื้อได้ใน DB ให้ตรง `prisma/planCatalog.ts` ผ่าน data-ops runner

> **Status: ✅ Implemented** (14 พ.ย. 2569 — ยังไม่ commit) — user สั่ง implement ทันที ยังต้องรัน `make seed-paid-plans ENV=<env> [APPLY=1]` เอง

## บริบท/ปัญหา

- รัน `make update-plan-prices ENV=prod APPLY=1` แล้วหน้า `/settings/plan` บน prod ยังเป็นราคา/แพ็กเกจเดิม — หน้านี้อ่าน `Plan` จาก DB ตรงๆ
  (`tenantPlanListAction` → `listPurchasablePlans()`) ไม่มี cache
- `prisma/update-plan-prices-2026-11.ts` แก้แค่ `Plan.price` ของแถวที่มีอยู่ — ถ้าแผนในแคตตาล็อกตัวใดไม่มีแถว (`missing`) จะ**ไม่เขียนอะไรเลย**
  แม้แต่ราคาแผนที่มีอยู่ (`planPriceUpdate.ts:30` + เงื่อนไข `missing.length > 0` ก่อนเขียน) → อาการตรงกับ prod ที่ seed ก่อนมี Growth/Pro (APP-03)
- สคริปต์ที่เพิ่มแผน/feature/limit คือ `prisma/seed-tenant-plans-phase1.ts` แต่ไม่อยู่ใน `scripts/data-ops/registry.ts` และไม่ทำตามสัญญา
  `--dry-run`/`--expect-none` (docs/feature/ops/data-script-runner.md) → รันกับ prod ผ่าน `make` ไม่ได้ และดูก่อนว่าจะเปลี่ยนอะไรไม่ได้

## แนวทางแก้ไข

- `prisma/paidPlanSeed.ts` — pure function `planPaidPlanSeed(state, target)` เทียบแถวใน DB กับแคตตาล็อก คืนงานที่ต้องทำ:
  - `Plan`: สร้างแผนที่ไม่มี / แก้ `name`/`price`/`billingPeriodDays`/`isPurchasable` ที่ไม่ตรง / กู้แถวที่ถูก soft-delete
  - `PlanFeature`: สร้างที่ไม่มี / กู้ที่ถูก soft-delete
  - `FeatureLimit`: สร้างที่ไม่มี / แก้ `value`/`unit` ที่ไม่ตรง / กู้ที่ถูก soft-delete
  - `missingFeatures`: `Feature` ที่แคตตาล็อกต้องใช้แต่ไม่มี (หรือถูกลบ) — **ไม่สร้างเอง** (Feature ใหม่ต้องมาพร้อม Permission/Menu ตามกฎเหล็ก) → abort
  - `paidPlanSeedExitCode(work, {expectNone})` — `missingFeatures` = 1 เสมอ, `--expect-none` + มีงานค้าง = 1
- `prisma/seed-paid-plans.ts` — อ่านสถานะ → พิมพ์งาน → `--dry-run` จบ; ไม่มี flag = เขียนเฉพาะที่ต่างใน `$transaction` เดียว แล้วอ่านกลับยืนยัน
  - แตะเฉพาะแผนในแคตตาล็อก (Basic/Starter/Growth/Pro) — FreeTrial/Reference/Tenant/ใบสั่งซื้อไม่แตะ
  - loop bound = 4 แผน × 7 feature (ค่าคงที่เล็ก) ไม่ต้อง batch
- `registry.ts` + target `seed-paid-plans` ใน Makefile — `seed-tenant-plans-phase1.ts` คงไว้เป็นประวัติ (ใช้ตัวใหม่แทน)
- ลำดับบน env ที่ seed ไปแล้ว: `make backup ENV=prod` → `make seed-paid-plans ENV=prod` (ดู) → `APPLY=1` — ไม่ต้องรัน
  `update-plan-prices` ต่อ (ราคาอยู่ในชุดเดียวกันแล้ว)

## Tests

### Business rule tests (`prisma/paidPlanSeed.spec.ts`)

- Rule A — `it('Rule A: creates every catalog plan, plan feature and limit that the database does not have')`
- Rule B — `it('Rule B: updates only the plan fields and limits that differ from the catalog')`
- Rule C — `it('Rule C: restores soft-deleted plans, plan features and limits')`
- Rule D — `it('Rule D: plans no work when the database already matches the catalog')` (idempotent)
- Rule E — `it('Rule E: ignores plans outside the catalog (FreeTrial, Reference)')`
- Rule F — `it('Rule F: reports catalog features missing from the database instead of creating them')`
- สัญญา — `it('exits non-zero when a feature is missing, and on --expect-none when work is left')`

### Wiring/plumbing tests

- `scripts/data-ops/registry.spec.ts` (เดิม) — ไฟล์มีจริง + target ใน Makefile

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`
- user: `make seed-paid-plans ENV=dev` (ดูงาน) → `APPLY=1` → dry-run ซ้ำอัตโนมัติต้องไม่เหลืองาน → staging → prod (backup ก่อน)
