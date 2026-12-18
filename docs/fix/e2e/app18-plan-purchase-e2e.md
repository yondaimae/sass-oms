# E2E — ซื้อแผนครบ flow (APP-18)

> **Status: ✅ Implemented** (branch `feature/app-18-purchase-e2e`, 21 ต.ค. 2569) — `pnpm test:e2e` ผ่านทั้ง suite 2 รอบ (27 passed, 1 skipped เดิม) และ tenant ของ E2E กลับเป็นค่าเดิมหลังทุกรอบ (Starter / ACTIVE / วันสิ้นสุดเดิม, ไม่มีใบค้าง)
> ที่มา: `docs/feature/launch/phase1-sales-launch.md` § Verification — "เพิ่ม e2e ซื้อแผน: ยืนยัน → ใบสั่งซื้อ → แนบสลิป → แอดมินอนุมัติ"

## บริบท/ปัญหา

- flow เงินของ APP-18 (ออกใบ → แนบสลิป → แอดมินตรวจ) มีแค่ unit/integration — ยังไม่มี E2E ที่เดินผ่าน UI จริงทั้ง 2 ฝั่ง (owner + platform admin)
- E2E ปัจจุบัน login ครั้งเดียวใน `e2e/global-setup.ts` ด้วย `E2E_EMAIL` (owner) — **ไม่มีบัญชี platform admin** ใน E2E และ `global-setup` ปฏิเสธถ้า `E2E_EMAIL` เป็น admin (หน้า (protected) redirect ไป `/admin`) → ต้องใช้บัญชีแยก
- การซื้อแผนเป็นระดับ tenant: อนุมัติแล้ว `Tenant.planId/status/currentPeriodEnd` เปลี่ยนจริง (`tenant.prisma.repository.ts` `approvePlanPurchase`) — tenant ของ `E2E_EMAIL` คือ tenant เดียวกับที่ E2E อื่นใช้ (meter/billing/settings) จึงต้องไม่ทิ้งผลไว้
- กติกา "1 ใบค้างต่อบัญชี" (`hasOpenPlanPurchase`) — ถ้ารันก่อนหน้าล้มกลางทาง ใบค้าง (รอชำระ/รอตรวจสอบ) จะบล็อกรันถัดไป
- ข้อมูล dev ตอนนี้ (อ่านอย่างเดียว 21 ต.ค. 2569): tenant ของ E2E = `Starter` / `ACTIVE` — ยังไม่มีใบค้าง

## แนวทางแก้ไข

### 1. บัญชีแอดมินของ E2E (เจ้าของทำเอง)
- สมัครบัญชีใหม่บน dev (เช่นอีเมลทดสอบแยก) → `pnpm exec tsx prisma/seed-platform-admin.ts <email>`
- เพิ่ม `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` ใน `.env` (Claude ไม่แก้ `.env`)
- `global-setup.ts` login แอดมินเพิ่มอีกรอบ → `e2e/.auth/admin.json` เฉพาะเมื่อมี env ครบ; spec ซื้อแผน `test.skip` พร้อมข้อความบอกวิธีตั้งถ้าไม่มี (spec อื่นไม่กระทบ)

### 2. ซื้อแผนที่ tenant ใช้อยู่ (ต่ออายุ `RENEWAL`) — ไม่เปลี่ยนแผน
- **เพิ่มระหว่าง implement:** ต่ออายุได้เฉพาะช่วง `PLAN_RENEWAL_WINDOW_DAYS` (7 วัน) ก่อนวันสิ้นสุด (`planChangePricing.service.ts`) — tenant E2E เหลือ ~30 วัน จึงตั้ง `currentPeriodEnd` = ตอนนี้ + 3 วันก่อนรัน (`purchaseTestPeriodEnd`) แล้ว restore ค่าเดิมหลังรัน; ค่าแผนไม่ถูก cache (อ่าน DB ตรง) แก้ DB ตรงแล้วหน้าเห็นทันที
- ซื้อ "ต่ออายุ" แผนปัจจุบันของ tenant (อ่านจาก DB ตอนเริ่ม ไม่ hardcode) → อนุมัติแล้ว `planId` เดิม, โควตาเดิม — ถ้า restore ล้มก็แค่วันหมดอายุยืดออก ไม่กระทบ E2E อื่น
- ถ้า tenant ไม่ได้ `ACTIVE` บนแผนที่ซื้อได้ (เช่นยังเป็น trial) → spec fail พร้อมข้อความ ไม่ซื้อแผนอื่นแทน

### 3. Support `e2e/support/planPurchase.ts` (prisma ตรง เหมือน `billingWorkspace.ts`)
- `resolvePurchaseTenant()` — หา tenant ของ `E2E_EMAIL` (membership เก่าสุด) + guard: ต้องเป็น tenant เดียวกับ workspace หลักของ E2E เท่านั้น
- `snapshotTenant()` → `{planId, status, trialEndsAt, currentPeriodEnd}` ก่อนรัน
- `cancelOpenOrders(tenantId)` ก่อนรัน — ใบรอชำระ/รอตรวจสอบที่ค้างจากรันก่อน → `CANCELED` (ไม่ลบ ประวัติ dev ยังอยู่)
- `restoreTenant()` ใน `afterAll` — คืนค่า 4 field + ลบ (hard delete) ใบที่ spec นี้สร้าง (จับด้วย id ที่ได้จากหน้าใบ) — **ไม่ลบใบอื่น**
- อีเมลแจ้งเตือนส่งจริงตาม flow (แอดมินได้อีเมล "มีสลิปใหม่", owner ได้ผลตรวจ) — ยอมรับได้บน dev

### 4. Spec `e2e/plan-purchase/planPurchase.e2e-spec.ts` (`test.describe.serial`)
owner ใช้ storageState เดิม, แอดมินเปิด browser context แยกด้วย `e2e/.auth/admin.json`

## Tests

### Business rule tests
- Rule A — `owner confirms the renewal price and lands on a new order awaiting payment`: ยอดในหน้ายืนยัน = ราคาแผน, หน้าใบมีเลข `PO…`, สถานะ "รอชำระ", ยอดรวม = ราคาแผน
- Rule B — `the plan page blocks a second order while one is open`: กลับ `/settings/plan` เห็นแจ้ง "รอชำระ" + ปุ่มซื้อ disabled
- Rule C — `attaching a slip sends the order to review and shows the slip`: แนบ `e2e/fixtures/slip.png` → "รอตรวจสอบ" + รูปสลิป
- Rule D — `admin rejects with a reason and the order returns to awaiting payment`: แอดมินแท็บ "รอตรวจสอบ" หาแถวด้วยเลขใบ → ไม่อนุมัติ + เหตุผล → owner เห็น "รอชำระ" + เหตุผล + ช่องแนบใหม่
- Rule E — `owner re-attaches and admin approves; the plan is renewed`: แนบใหม่ → แอดมินอนุมัติ → ใบ "อนุมัติแล้ว" + `/settings/plan` วันสิ้นสุดใหม่ = วันสิ้นสุดเดิม + 30 วัน (กติกา renewal)

### Wiring/plumbing tests
- `e2e/support/planPurchaseGuard.spec.ts` (Vitest, unit): guard ปฏิเสธ tenant ที่ไม่ใช่ของ E2E, `restore` ลบเฉพาะ id ที่ส่งมา
- global-setup: ไม่มี `E2E_ADMIN_*` → ไม่ login แอดมิน ไม่ error; spec ซื้อแผน skip พร้อมข้อความ

## Verification
- `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test`
- warm `pnpm dev` แล้ว `pnpm test:e2e` — ผ่านทั้ง suite (รวม billing/meter เดิม) และรันซ้ำ 2 รอบติดกันผ่าน (ไม่มีใบค้าง/แผนเพี้ยนจากรอบแรก)
- หลังรัน: tenant ของ E2E กลับเป็นค่าเดิม (ตรวจด้วย query อ่านอย่างเดียว)
