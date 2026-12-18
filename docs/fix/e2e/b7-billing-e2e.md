# B7: E2E happy path ของบิล (มิเตอร์ → สร้าง Invoice → เผยแพร่ → ยืนยันชำระ)

> **สถานะ:** ✅ Implemented (2026-10-04) — เหลือ review ของผู้ใช้ก่อน commit — branch `test/billing/b7-billing-e2e` แตกจาก `develop`
>
> ที่มา: ข้อ B7 ของ `docs/release/production-readiness-2026-10-03.md`

## บริบท/ปัญหา

- E2E ปัจจุบันมีแค่ `e2e/meter-record/meterRecord.e2e-spec.ts` และ `e2e/settings/profile.e2e-spec.ts` — flow ที่เกี่ยวกับเงิน
  (สร้าง Invoice → เผยแพร่ → ยืนยันชำระ) มีแค่ unit/integration ไม่มีอะไรยืนยันว่าหน้า `/billing` ต่อกับ server action ครบจริง
- **E2E ทุกตัวใช้ workspace เดียวกันของบัญชี `E2E_EMAIL`** (`prisma/seed-e2e-workspace.ts`) และไม่ล้างข้อมูล — billing ทำแบบนั้นไม่ได้:
  - **รอบบิลต่อกันเป็นสาย:** `BillingPeriodCalculationService.compute()` (`server/billing/domain/services/billingPeriod.service.ts`) เอา
    `startDate` = `endDate` ของรอบล่าสุด + 1 วัน และ `findOrCreateForPeriod()` (`billingCycle.prisma.repository.ts:132`) หา cycle ด้วย
    `startDate/endDate` — รันครั้งที่ 2 ในเดือนเดียวกันจะเจอ cycle เดิมที่ห้องมี invoice/จ่ายแล้ว → ไม่มีห้องให้เลือก (`eligibleIds` ว่าง,
    `BillingPageClient.tsx:271`) ผลลัพธ์ขึ้นกับว่ารันมาแล้วกี่รอบ
  - **กระทบ E2E ของมิเตอร์:** cycle ที่ PUBLISHED/PAID ล็อกการบันทึกมิเตอร์ของรอบนั้น (`MeterEditableGuardService` → `error.meter.billingCycleLocked`)
    — ถ้า billing E2E เผยแพร่รอบของเดือนนี้ใน workspace เดียวกัน test ของหน้า meter จะพังในเดือนนั้น
  - **ยอดเงินไม่แน่นอน:** ห้อง/อัตราค่าน้ำไฟ/ค่าส่วนกลางของ workspace นั้นถูกแก้ผ่าน UI และ E2E ของมิเตอร์กรอก `999999` ทิ้งไว้ — assert
    ยอดบิลเป็นตัวเลขแน่นอนไม่ได้
- guard ที่ต้องผ่าน: `InvoiceBatchCreateOrchestrator` ปฏิเสธถ้า `วันนี้ < cutOffDay` (`BillingWindowNotOpenError`) — workspace ทดสอบต้อง
  `cutoffDay = 1`
- การเลือก workspace: `getAuthorizedActionContext()` อ่าน cookie `active_workspace_id` (`server/share/libs/actionContext.ts:17`) — cookie ที่ชี้
  workspace ที่ไม่ได้เป็นสมาชิกจะ fallback — spec จึงสลับไป workspace ทดสอบได้ด้วยการตั้ง cookie ใน context ของ Playwright

## การตัดสินใจ (approved 2026-10-04 — reset อัตโนมัติ)

| คำถาม | เสนอ |
|---|---|
| แยกข้อมูลยังไง | **workspace เฉพาะของ billing E2E** ชื่อ `E2E Billing` ใน tenant เดียวกับบัญชี `E2E_EMAIL` (membership `OWNER`) — สร้างโดย `prisma/seed-e2e-workspace.ts` (ผู้ใช้รันเอง ครั้งเดียว) ไม่แตะ workspace หลักที่ E2E อื่นใช้ |
| ล้างข้อมูลยังไง | **spec ล้างเองก่อนรันทุกครั้ง** (`test.beforeAll` → `e2e/support/billingWorkspace.ts`) — **hard delete** ใน workspace `E2E Billing` เท่านั้น: `BillingCycleEvent`, `Slip`, `InvoiceItem`, `Invoice`, `BillingCycle`, `MeterReading` แล้วตั้งค่าคงที่กลับ (cutoffDay 1, ค่าน้ำ 20/ไฟ 8 ต่อหน่วย, ค่าเช่า 3,000, ค่าส่วนกลาง 100 แบบ FIXED ตัวเดียว, 2 ห้องสถานะ OCCUPIED ไม่มี subscription/adjustment/special charge) — ทุกรันเริ่มจาก "ยังไม่มีรอบบิลเลย" เหมือนกัน |
| ⚠️ ทำไมยอมให้ test ลบข้อมูล | ปกติขั้นที่แก้ DB ผู้ใช้รันเอง — แต่ข้อนี้เป็นส่วนหนึ่งของ `pnpm test:e2e` (DB dev ทิ้งได้ — `.env` ชี้ Supabase dev) และจำกัดด้วย guard: ลบได้เฉพาะ workspace ที่ **ชื่อ `E2E Billing` + บัญชี `E2E_EMAIL` เป็นสมาชิก + tenant เดียวกับ workspace หลักของ E2E** ไม่ครบ = โยน error ไม่ลบอะไร — ถ้าไม่ต้องการ ทางเลือกคือสคริปต์ reset แยกให้ผู้ใช้รันก่อน E2E ทุกครั้ง (ลืมรัน = test fail) |
| ข้อมูลมิเตอร์ | **กรอกผ่านหน้า `/meter-record` ใน spec เดียวกัน** (ไม่ insert ตรง) — เป็น flow จริงของเจ้าของหอ: จดมิเตอร์ → ออกบิล |
| เผยแพร่ | ปุ่ม "เผยแพร่ทั้งหมด" ของรอบ (cycle publish) — เส้นหลักที่ใช้ทุกเดือน |
| ยืนยันชำระ | ต่อห้องผ่าน `ConfirmPaymentDialog` พร้อมแนบสลิป (PNG จริงเล็กๆ ใน `e2e/fixtures/`) — ผ่าน upload guard ของ B1 ด้วย — ไม่ใช้ "ยืนยันชำระแล้วทั้งหมด" เพราะเส้นจริงคือจ่ายทีละห้อง |
| ไฟล์สลิปใน Storage | ไม่ลบ (สะสมใน bucket `slips` ของ dev ทีละไฟล์เล็ก) — reset ลบแค่แถว `Slip` |

## แนวทางแก้ไข

### Seed (ผู้ใช้รันเอง)

- `prisma/seed-e2e-workspace.ts`: แยกส่วน "ทำ workspace ให้ผ่าน onboarding" เป็นฟังก์ชันรับ `workSpaceId` แล้วเรียก 2 ครั้ง — workspace หลัก (เหมือนเดิม)
  และ `E2E Billing` (สร้าง `WorkSpaces` + `Membership` role `OWNER` ใน tenant เดียวกันถ้ายังไม่มี, ห้อง `E2E-B1`/`E2E-B2`) — idempotent เหมือนเดิม
- ข้ามการตรวจ limit จำนวน workspace ของแผน (เขียน DB ตรงเหมือน seed อื่น) — dev เท่านั้น

### E2E

- `e2e/support/billingWorkspace.ts` (ใหม่): `resolveBillingWorkspace()` (หา + ตรวจ guard), `resetBillingWorkspace(id)` (ลบ + ตั้งค่าคงที่ ใน `$transaction`
  เดียว), ค่าคงที่ของยอดที่คาด
- `e2e/billing/billing.e2e-spec.ts` (ใหม่) — `test.describe.serial`, `beforeAll` reset + ตั้ง cookie `active_workspace_id`:
  1. `/meter-record`: กรอก E2E-B1 น้ำ 0→10, ไฟ 0→50 และ E2E-B2 น้ำ 0→5, ไฟ 0→20 → บันทึก
  2. `/billing` (เดือนปัจจุบัน): เลือกทั้งหมด → สร้าง Invoice → ตรวจยอด
  3. เผยแพร่ทั้งหมด → ทั้ง 2 ห้อง "ส่งบิลแล้ว"
  4. E2E-B1: ยืนยันการชำระเงิน + สลิป → "ชำระแล้ว"
- `e2e/global-setup.ts`: precondition เพิ่ม — มี workspace `E2E Billing` แล้ว ไม่งั้นบอกให้รัน seed (แบบเดียวกับ `assertWorkspaceReady`)
- `e2e/fixtures/slip.png` (ใหม่, PNG จริงไม่กี่ byte)

ไม่มีการแก้โค้ดของแอป

## Tests

### Business rule tests (`e2e/billing/billing.e2e-spec.ts`)

- **Rule A — ยอดบิล = ค่าเช่า + ค่าน้ำ + ค่าไฟ + ค่าส่วนกลาง** —
  `test('invoice total is rent + water + electric + common expense for each room')`: E2E-B1 = 3,000 + 10×20 + 50×8 + 100 = **3,700.00**,
  E2E-B2 = 3,000 + 5×20 + 20×8 + 100 = **3,360.00** (เห็นในรายการห้องและใน preview ใบแจ้งหนี้)
- **Rule B — ออกบิลซ้ำห้องเดิมไม่ได้** — `test('a billed room can no longer be selected and the generate bar disappears')`
- **Rule C — ยืนยันชำระได้หลังเผยแพร่เท่านั้น** — `test('payment can only be confirmed after the invoice is published')`: ก่อนเผยแพร่เมนูไม่มี
  "ยืนยันการชำระเงิน", หลังเผยแพร่มี
- **Rule D — บิลที่ชำระแล้วแก้ไม่ได้** — `test('a paid invoice shows as paid and can no longer be edited')`: badge "ชำระแล้ว", เมนูไม่มี "แก้ไขบิล"
  (เหลือ "แทนที่สลิป")
- **Rule E — การชำระเป็นรายห้อง** — `test('paying one room leaves the other room published')`: E2E-B2 ยัง "ส่งบิลแล้ว"
- **Rule F — สถานะคงอยู่หลังโหลดหน้าใหม่** — `test('statuses and totals survive a page reload')` (ยืนยันว่ามาจาก server ไม่ใช่ state ในหน้า)

### Wiring/plumbing tests

- `e2e/support/billingWorkspace.spec.ts` (vitest, ไม่ต่อ DB): guard ปฏิเสธ workspace ที่ชื่อไม่ใช่ `E2E Billing` / บัญชีไม่ได้เป็นสมาชิก / tenant ต่างกัน
  — ตรวจก่อนลบเสมอ (เพิ่ม `e2e/**/*.spec.ts` เข้า `include` ของ `vitest.config.ts`)
- reset 2 ครั้งติดกันได้ผลเหมือนกัน (idempotent) — ครอบโดยการรัน `pnpm test:e2e` 2 รอบติดกัน

## Verification

1. ผู้ใช้รัน `pnpm exec tsx prisma/seed-e2e-workspace.ts` แล้ว restart `pnpm dev`
2. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:e2e` (warm `pnpm dev` ก่อน) **2 รอบติดกัน** — รอบ 2 ต้องผ่านเหมือนรอบแรก
3. E2E ของ meter ยังผ่าน (workspace หลักไม่ถูกแตะ)

## ผลการ implement

ทำตามแผน — ไม่มีการแก้โค้ดของแอป ต่างจากแผน/เจอระหว่างทาง:

- **ห้องต้องเป็น `OCCUPIED`:** หน้า `/meter-record` กรอง "มีผู้เช่า" เป็นค่าเริ่มต้น — ห้องที่ seed สร้างเป็น `VACANT` ตารางจึงว่าง (รันแรก fail ที่กรอกมิเตอร์)
  → reset ตั้ง `status: OCCUPIED` ให้ 2 ห้อง (ห้องที่ออกบิลจริงคือห้องที่มีคนอยู่)
- **timeout:** DB dev อยู่ Sydney (~250ms/round trip) — transaction ของ reset (~20 query) เกิน default 5s ของ Prisma (rollback ทั้งก้อน ไม่มีอะไรถูกลบครึ่งๆ)
  → `{timeout: 30000, maxWait: 10000}` และหลังสร้าง Invoice หน้ายัง refetch รอบบิลอยู่ตอนครบ 30s ของ Playwright → ไฟล์นี้ใช้ 120s ต่อ test และ 30s ต่อ
  การรอแถว/toast (production อยู่ Singapore ไม่ได้ช้าแบบนี้)
- **global-setup** หา + ตรวจ guard ของ workspace `E2E Billing` (ไม่ลบอะไร) — ไม่มี = บอกให้รัน seed
- seed: แยกเป็น `seedWorkspace(workspace, roomNames)` เรียก 2 ครั้ง + `ensureBillingWorkspace()` (membership `OWNER`)

ไฟล์: `e2e/billing/billing.e2e-spec.ts`, `e2e/support/billingWorkspace.ts`, `e2e/support/billingWorkspaceGuard.ts` + spec, `e2e/fixtures/slip.png` (PNG 1×1),
`e2e/global-setup.ts`, `prisma/seed-e2e-workspace.ts`, `vitest.config.ts` (`e2e/**/*.spec.ts`)

**TDD:** guard — red ก่อน (ไม่มี module) → green 5 test — spec E2E ทดสอบพฤติกรรมของแอปที่มีอยู่แล้ว จึงไม่มี red จากตัวแอป; fail ที่เจอระหว่างทาง
(ห้อง VACANT, timeout) เป็นของข้อมูลทดสอบ/สภาพแวดล้อม

**ผล:** `tsc --noEmit` 0 error, `pnpm lint` 0 error, `pnpm test` 392 files / 2216 tests, `pnpm exec playwright test e2e/billing` 7 passed (3.3 นาที), `pnpm test:e2e` ทั้งชุด **2 รอบติดกัน: 20 passed, 1 skipped ทั้งสองรอบ**
(~7 นาที/รอบ) — reset ทำให้รันซ้ำได้ และ E2E ของ meter/profile ใน workspace หลักไม่กระทบ
