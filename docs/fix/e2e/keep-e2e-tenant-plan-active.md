# E2E: คงแผนของ tenant E2E ให้ active บน dev/local เท่านั้น (release v0.10.0 ข้อ 5)

> **สถานะ:** ✅ Implemented 2026-11-30 (ยังไม่ commit) — branch `fix/billing/confirm-payment-full-amount` (ตามที่ user สั่งให้รวมไว้ branch เดียว)

## บริบท/ปัญหา

- แผนของ tenant บัญชี E2E (`E2E_EMAIL`) มีวันสิ้นสุด (`currentPeriodEnd`/`trialEndsAt`) — เลยวัน + ผ่อนผัน 3 วัน = `EXPIRED`
  (`evaluateTenantEffectiveStatus`) → app-wide gate บล็อกทุก mutation → spec ล้มกระจายทั้ง suite โดยไม่บอกสาเหตุ
- spec ซื้อแผน (`e2e/support/planPurchase.ts`) snapshot/restore tenant รอบตัวเอง ไม่ได้ต่ออายุให้
- `e2e/global-setup.ts` ไม่ตรวจว่า `.env` ชี้ DB ไหน — E2E เขียนข้อมูลจริง (reset workspace, แก้ tenant) จึงต้องไม่รันกับ staging/prod

## แนวทางแก้ไข

### `e2e/support/e2eTenantPlanGuard.ts` (pure — unit test ได้)

- `assertE2eDatabase({databaseUrl, supabaseUrl, refs})` → `'local'` | `'dev'` หรือโยน error:
  - `DATABASE_URL` และ `NEXT_PUBLIC_SUPABASE_URL` เป็น loopback ทั้งคู่ → `local`
  - project ref (`supabaseProjectRef` ตัวเดียวกับ data-ops) ตรง `DATA_OPS_PROJECT_REF` ของ `.env.staging`/`.env.prod` → หยุด บอกชื่อ environment
  - ไม่มี `.env.dev` ให้ยืนยัน หรือ ref ไม่ตรง dev → หยุด
  - ข้อความมีแค่ project ref ไม่มีรหัสผ่าน/URL เต็ม
- `keepPlanActiveUpdate(tenant, now)` → ค่าที่ต้องเขียน หรือ `null`:
  - แผนจ่ายเงินเหลือ < 7 วัน / `PAST_DUE` / `EXPIRED` → `ACTIVE` + `currentPeriodEnd = now + 30 วัน`
  - trial เหลือ < 7 วัน → `trialEndsAt = now + 30 วัน` (ยังเป็น trial — ไม่เปลี่ยนแผน)
  - ไม่มีวันสิ้นสุด → ไม่แตะ; `CANCELED` → หยุดพร้อมข้อความ (ไม่ปลุก tenant ที่ยกเลิก)
  - ไม่เปลี่ยน `planId` เสมอ

### `e2e/support/e2eTenantPlan.ts` + `e2e/global-setup.ts`

- ขั้นแรกของ global setup (ก่อน import Prisma และก่อนเปิด browser): `assertE2eEnvironment()` → `keepE2eTenantPlanActive()`
  (tenant ของ membership เก่าสุดของ `E2E_EMAIL` — เหมือน `billingWorkspace.ts`/`planPurchase.ts`)
- spec ซื้อแผน snapshot หลัง global setup → restore กลับเป็นค่าที่ต่อแล้ว ไม่ชนกัน
- ใช้กับทั้ง `pnpm test:e2e` และ `make e2e-prodlike` (global setup เดียวกัน, prod-like ต่อ Supabase dev)

## Tests

### Business rule tests (`e2e/support/e2eTenantPlanGuard.spec.ts`, อยู่ใน `pnpm test`)

- **Rule A — dev/local ผ่าน:** `it('Rule A: allows the dev Supabase project named in .env.dev')`, `it('Rule A: allows a local database (local Supabase on loopback)')`
- **Rule B — ที่อื่นหยุดทันที:** staging/prod บอกชื่อ, project ไม่รู้จัก, ไม่มี `.env.dev`, DB local แต่ Supabase remote, ข้อความไม่มีรหัสผ่าน
- **Rule C — แผนยัง active ตลอด suite:** เหลือพอไม่แตะ; ใกล้หมด/ผ่อนผัน/หมดแล้ว → `ACTIVE` ไม่มี banner; ไม่มีวันสิ้นสุดไม่แตะ;
  trial ต่อเป็น trial; `CANCELED` หยุด

### Wiring/plumbing

- `pnpm test:e2e` / `make e2e-prodlike` พิมพ์ `✓ E2E database is dev` และ `✓ E2E tenant plan …` ก่อน login

## Verification

`pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm test:e2e` · `caffeinate -i make e2e-prodlike`
