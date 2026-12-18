# Phase 1 — เปิดขาย (แผน implement ฝั่ง App)

> **Status: ✅ Implemented ครบทุก story ฝั่ง App** (รอ deploy/สคริปต์ของเจ้าของตามข้อ 8) — APP-19 ✅ Implemented (20 ต.ค. 2569, branch `feature/app-19-signup-confirm-password`) · APP-03 ✅ Implemented (20 ต.ค. 2569, branch `feature/app-03-growth-pro-plans` — รอเจ้าของรันสคริปต์) · APP-20 ✅ Implemented (20 ต.ค. 2569, branch `feature/app-20-room-batch-after-setup` — รอเจ้าของรัน migration + สคริปต์) · APP-04a ✅ Implemented (20 ต.ค. 2569, branch `feature/app-04a-common-expense-per-room`) · APP-01 ✅ Implemented (20 ต.ค. 2569, branch `feature/app-01-platform-payment-channel` — รอเจ้าของรัน migration + generate แล้วกรอกบัญชีที่ `/admin/payment-settings`) · APP-18 ✅ Implemented (20 ต.ค. 2569, branch `feature/app-18-plan-purchase-order` — รอเจ้าของรัน migration + generate)
> ที่มา: `docs/backlog/backlog.md` § Phase 1 — trace จากโค้ดจริงบน `develop` @ `5f3e887`
> ขอบเขต: เฉพาะ story ของ repo นี้ (APP-01, APP-18, APP-03, APP-20, APP-19, APP-04a) — LP-01..04 อยู่ repo `cms-landing-p1` ไม่อยู่ในแผนนี้
> แต่ละ story approve/implement/commit แยกกันได้ — ลำดับ implement อยู่ท้ายเอกสาร

---

## 0. คำตอบคำถาม architect (Q1–Q4) จากโค้ดจริง

| # | คำตอบ | หลักฐาน |
|---|---|---|
| Q1 | ช่องทาง `PROMPTPAY_QR` ของหอ **บังคับอัปโหลดรูป QR** (`qrImagePath`) ส่วนเลขพร้อมเพย์ (`promptPayId`) เป็น optional — ถ้ากรอกเลข ใบแจ้งหนี้จะสร้าง QR ใส่ยอดเองแทนรูป ไม่อยู่ใน Phase 1 (เสนอทำเป็น story แยก: ให้เลขพร้อมเพย์เป็นทางหลัก รูป QR เป็นทางเลือก) | `server/billing/applications/dto/paymentMethod.dto.ts:21`, `app/(dashboard)/(protected)/billing/components/InvoicePrintSheet.tsx:133-135` |
| Q2 | **ใช่ พิมพ์บรรทัด 0 บาท** — การคำนวณใส่ทุกรายการค่าส่วนกลางที่ active โดยไม่ดูยอด และหน้าพิมพ์ map ทุก item (หน้า preview แค่ทำตัวจาง) | `server/billing/domain/services/billingCalculation.service.ts:116-125`, `InvoicePrintSheet.tsx:73`, `InvoicePreviewDialog.tsx:98` |
| Q3 | ฟอร์มค่าส่วนกลาง **ไม่มีช่องเลือกวิธีคิดเลย** — hardcode `FIXED` และ DTO default `FIXED` ดังนั้นทุกแถวที่สร้างจาก UI เป็น `FIXED` (ป้าย "เหมา") แต่คำนวณแบบต่อห้อง และตารางแสดงคำว่า `FIXED` ดิบๆ — ไม่น่ามี `PER_PERSON` จริง แต่ต้องยืนยันด้วย query Q-a (ข้อ 8.1) | `components/common-expense/form.tsx:29`, `app/(dashboard)/settings/common-expenses/page.tsx:47,202`, `server/billing/applications/dto/commonExpense.dto.ts:12` |
| Q4 | **มีทางเพิ่มทีละห้องอยู่แล้ว** ที่ `/rooms` (`components/rooms/form.tsx` → `roomCreateAction`) — กันชื่อซ้ำที่ระดับแอป (`findByName`/`findExistByNames`, ไม่นับห้องที่ลบแล้ว) ทั้ง create, batch, update แต่ **ไม่มี unique constraint ใน DB** (`Room` มีแค่ index) → 2 request พร้อมกันสร้างชื่อซ้ำได้ | `server/rooms/applications/room-create/roomCreate.orchestrator.ts:30`, `room-batch-create/roomBatchCreate.orchestrator.ts:87`, `room-update/roomUpdate.orchestrator.ts:11`, `prisma/schema/rooms.prisma` |

---

## 1. การตัดสินใจ (✅ ตัดสินแล้ว 20 ต.ค. 2569 — ใช้ข้อเสนอแนะนำทั้ง D1–D5; D1 = A เพราะยังไม่มีลูกค้าจ่ายเงิน แก้ราคาแถวเดิมได้เลย)

| # | เรื่อง | ข้อเสนอ (แนะนำ) | ทางเลือก |
|---|---|---|---|
| D1 | "ลูกค้าเดิมคงราคาเดิม" (APP-03) — ราคาอยู่บน `Plan.price` แถวเดียว แก้ราคาแล้วทุกคนที่ต่ออายุโดนราคาใหม่ | **A:** รัน query Q-b (ข้อ 8.1) ก่อน — ถ้า production ยังไม่มี tenant ที่จ่ายเงินแผน Basic/Starter (เพิ่งขึ้น 18 ต.ค.) แก้ราคาแถวเดิมได้เลย ไม่ต้องสร้างกลไก grandfather (ไม่ over-engineer) | **B:** มีลูกค้าจ่ายแล้ว → สร้างแถวแผนใหม่ (ราคาใหม่) + ปิดขายแถวเดิม + คอลัมน์ `Plan.isRenewable` ให้ผู้ถือแผนเดิมต่ออายุได้ (ออกแบบละเอียดเพิ่มถ้าเลือก B) |
| D2 | วันเริ่ม-หมดอายุในใบสั่งซื้อ (APP-18 "ล็อกตอนออก") | **ล็อกราคา/ยอด/ระยะวัน** ตอนออกใบ แต่ **วันเริ่มยังคิดตอนอนุมัติ** ตามกติกาเดิม (`computeNextPeriodEnd`) — หน้ายืนยันแสดงเป็น "โดยประมาณ ถ้าอนุมัติวันนี้" กันลูกค้าเสียวันระหว่างรอแอดมินตรวจ | ล็อกวันที่ตายตัวตอนออกใบ (ลูกค้าเสียวันถ้าแอดมินตรวจช้า) |
| D3 | แอดมินปฏิเสธสลิปแล้วใบสั่งซื้อหมดอายุไปแล้ว | ปฏิเสธ → กลับเป็น "รอชำระ" และ **ขยายวันหมดอายุของใบเป็น `max(เดิม, ตอนนี้ + 3 วัน)`** ให้ลูกค้าแนบใหม่ได้เสมอ | ไม่ขยาย — ใบหมดอายุก็ต้องออกใบใหม่ |
| D4 | เงื่อนไข "ตั้งค่าครั้งแรกครบแล้ว" ของ APP-20 | ใช้ **"หอนี้มีห้องที่ยังไม่ถูกลบอย่างน้อย 1 ห้อง"** (= ขั้น 6 เสร็จ) — อยู่ใน domain `rooms` เอง ไม่ต้องข้าม domain และกันตรงต้นเหตุ (ชื่อชนห้องเดิม) | ใช้ `isOnboardingComplete` ครบ 6 ขั้น (ต้องเรียก billing ข้าม domain จาก rooms) |
| D5 | รายการค่าส่วนกลางยอด 0 บาทที่มีอยู่แล้ว (Q2) | **ไม่สร้างบรรทัดค่าส่วนกลางที่ยอด 0** ใน `BillingCalculationService` — แก้หอเดิมได้โดยไม่ต้องแก้ข้อมูล | สคริปต์แปลงหอที่มีแต่รายการ 0 บาทเป็น "ไม่เก็บค่าส่วนกลาง" (เจ้าของรันเอง) |

---

## 2. APP-01 — ช่องทางรับเงินของแพลตฟอร์มในหน้าซื้อแผน (P0 · S) — ✅ Implemented

### บริบท/ปัญหา
- `PurchasePlanDialog.tsx` แสดงแค่ยอด + ช่องแนบสลิป ไม่มีบัญชีปลายทาง
- ยังไม่มีที่เก็บช่องทางรับเงินของแพลตฟอร์ม — domain `platformAdmin` มีแค่ `PlatformAdmin` (`prisma/schema/platformAdmin.prisma`, Postgres schema `users`)

### แนวทางแก้ไข

**Backend — `server/platformAdmin` (เจ้าของข้อมูล: ค่าตั้งระดับแพลตฟอร์ม ไม่ใช่ของ tenant ใด)**
- Schema (`platformAdmin.prisma`) — แถวเดียวทั้งระบบ:
  ```prisma
  model PlatformPaymentSetting {
    id            String   @id @default("default") // แถวเดียว
    accountName   String?
    bankName      String?
    accountNumber String?
    promptPayId   String?  // สร้าง QR ใส่ยอดฝั่ง client ด้วย promptpay-qr (มีใน package.json แล้ว)
    lineOaUrl     String?
    updatedBy     String?  @db.Uuid
    updatedAt     DateTime @updatedAt
    @@schema("users")
  }
  ```
- Use case (`pnpm gen:usecase`):
  - `platform-payment-setting-read` (read → `logReadSuccess`)
  - `platform-payment-setting-update` (mutation → `AuditLog`) — **log แค่ชื่อ field ที่เปลี่ยน ห้าม log เลขบัญชี/เลขพร้อมเพย์** (DoD: ไม่มีเลขบัญชีจริงใน log)
- Action ฝั่งแอดมิน: `adminPlatformPaymentSettingRead/Update.action.ts` ใช้ `getPlatformAdminContext()`
- Public Service: เพิ่ม `findPaymentSetting()` ใน `PlatformAdminPublicService` (ผ่าน read use case) — **ไม่ cache** (กติกา `publicServiceCache.spec.ts`)
- DTO: zod — `promptPayId` เป็นเบอร์มือถือ 10 หลักหรือเลขผู้เสียภาษี 13 หลัก, `lineOaUrl` ต้องเป็น `https://`

**Backend — `server/tenant` (ผู้ใช้ข้อมูล)**
- Contract `server/tenant/domain/contracts/platformPaymentSetting.repository.ts` (`findPaymentSetting()`) → inject ใน `tenant.container.ts`
- ใช้ใน use case อ่านใบสั่งซื้อของ APP-18 (คืนใบ + ช่องทางชำระในคำตอบเดียว)

**Frontend**
- หน้าแอดมิน `app/(admin)/admin/payment-settings/` (SSR-first) + ลิงก์จาก `app/(admin)/admin/page.tsx`
- คอมโพเนนต์ `PlatformPaymentChannel` (บัญชี, ธนาคาร, เลขบัญชี, QR จาก `generatePayload(promptPayId, {amount})`, ปุ่ม LINE OA, รหัสอ้างอิง = เลขที่ใบสั่งซื้อ) — ใช้ในหน้าใบสั่งซื้อของ APP-18
- ยังไม่ได้ตั้งค่า → แสดง "ติดต่อเจ้าหน้าที่" (+ LINE ถ้ามี) แทน ไม่ทำให้หน้าพัง

**Seed:** ไม่ใส่แถวใน seed (กันเลขบัญชีจริงใน repo) — แอดมินกรอกผ่านหน้าจอ

### Tests
**Business rule tests**
- Rule A — `it('QR payload carries the exact order amount, including upgrade credit')` (component: ยอดใน QR = `order.amount` ไม่ใช่ราคาแผน)
- Rule B — `it('platform admin update takes effect on the next read without deploy or cache')`
- Rule C — `it('non platform-admin cannot read or update the payment setting')` (action)
- Rule D — `it('audit log of an update never contains accountNumber or promptPayId')`
- Rule E — `it('rejects promptPayId that is not 10 or 13 digits')`

**Wiring/plumbing tests**
- Public Service เรียก read use case (ไม่เรียก repository ตรง), container ฉีด contract เข้า tenant orchestrator, `readUseCaseLogging.spec.ts` มี use case ใหม่

**สิ่งที่ทำจริง:**
- Schema `PlatformPaymentSetting` (`platformAdmin.prisma`, Postgres schema `users`, แถวเดียว `id = "default"`) — migration `20261020140000_platform_payment_setting`; ไม่ seed
- `IPlatformPaymentSettingRepository` (`find`/`save` = upsert) + `PlatformPaymentSettingPrismaRepository`; use case `platform-payment-setting-read` (read) และ `platform-payment-setting-update` (mutation)
- DTO `platformPaymentSetting.dto.ts`: ทุกช่องเป็น string ไม่บังคับ (ฟอร์มส่ง `''` ได้) — `promptPayId` ตัดขีด/ช่องว่างแล้วต้องเป็น 10 หรือ 13 หลัก (`validate.invalidPromptPayId`), `lineOaUrl` ต้อง `https://` (`validate.invalidHttpsUrl`) — orchestrator แปลงค่าว่างเป็น `null` และเก็บพร้อมเพย์เป็นตัวเลขล้วน
- Rule D: orchestrator คืน **แค่ชื่อ field ที่เปลี่ยน** (`changedFields`) use case log เฉพาะค่านั้น (`input` = `{actorId}` ไม่ใช่ command) ทั้งตอนสำเร็จและล้มเหลว; read use case log แค่ `{configured}`
- Action แอดมิน `adminPlatformPaymentSettingRead/Update.action.ts` (`getPlatformAdminContext`) — update `revalidatePath('/admin/payment-settings')` + `revalidatePath('/settings/plan')`
- `PlatformAdminPublicService.findPaymentSetting()` ผ่าน read use case (ไม่ cache) implements contract ของ tenant `platformPaymentChannel.repository.ts`
- Tenant: use case `tenant-payment-channel-read` + `tenantPaymentChannelRead.action.ts` (gate `purchase_plan`) — **APP-01 ใช้ใน `PurchasePlanDialog` ไปก่อน** (ยังไม่มีใบสั่งซื้อของ APP-18) ยอดใน QR = `amountDue` ของ quote (หลังหักส่วนลดอัปเกรด); APP-18 ย้ายไปหน้าใบสั่งซื้อและใช้ `order.amount` + เลขที่ใบสั่งซื้อเป็นรหัสอ้างอิง
- UI: `PlatformPaymentChannel.tsx` (ธนาคาร/ชื่อบัญชี/เลขบัญชี, QR พร้อมเพย์, ปุ่ม LINE) — ไม่มีเลขบัญชีและไม่มีพร้อมเพย์ = "ยังไม่ได้ตั้งช่องทางชำระเงิน — กรุณาติดต่อเจ้าหน้าที่ก่อนโอน" (ไม่บล็อกการแนบสลิป); หน้าแอดมิน `/admin/payment-settings` (SSR-first) + ลิงก์ใน `AdminShell`; ข้อความผ่าน `MessageKeyMap.content` (`messages/*/content/payment.ts`)
- Tests: DTO (Rule E), update orchestrator/usecase (Rule D), action แอดมิน (Rule C), tenant orchestrator + repository int-spec (Rule B), `PlatformPaymentChannel.spec.tsx` + `PurchasePlanDialog.spec.tsx` (Rule A), page/public service wiring, `readUseCaseLogging.spec.ts` เพิ่ม 2 read

---

## 3. APP-18 — ยืนยันราคา → ใบสั่งซื้อ → ชำระ → แนบสลิป (P0 · M) — ✅ Implemented

### บริบท/ปัญหา
- `TenantPlanPurchase` คือ "คำขอซื้อที่แนบสลิปมาแล้ว" — `slipUrl` บังคับ (`tenant.prisma`), `TenantPlanPurchaseOrchestrator` รับสลิปตั้งแต่ขั้นแรก
- สถานะมี `PENDING / APPROVED / REJECTED / CANCELED` — `REJECTED` เป็นสถานะสุดท้าย แนบใหม่ไม่ได้
- ราคา/ส่วนลดมีที่เดียวคือ `evaluatePlanChange()` (`planChangePricing.service.ts`) และ snapshot `amount/creditAmount/billingPeriodDays/fromPlanId/fromPeriodEnd` อยู่แล้ว → **ต่อยอด model เดิมเป็นใบสั่งซื้อ ไม่สร้างตารางใหม่**

### แนวทางแก้ไข

**Schema (`tenant.prisma`)**
```prisma
enum PlanPurchaseStatus {
  AWAITING_PAYMENT // ใหม่: ออกใบแล้ว ยังไม่แนบสลิป
  PENDING          // ความหมายเดิม = แนบสลิปแล้ว "รอตรวจสอบ" — แถวเดิมทั้งหมดใช้ต่อได้ไม่ต้องย้ายข้อมูล
  APPROVED
  REJECTED         // คงไว้ให้แถวเก่า — flow ใหม่ไม่เขียนสถานะนี้
  CANCELED
}
model TenantPlanPurchase {
  orderNo   String    @unique @default(dbgenerated(...)) // เช่น PO000123 จาก Postgres SEQUENCE (raw SQL ใน migration) — แถวเดิมได้เลขอัตโนมัติ
  slipUrl   String?   // เดิม NOT NULL
  expiresAt DateTime? // วันหมดอายุของใบ (null = แถวเก่า)
  listPrice Decimal?  @db.Decimal(10, 2) // snapshot ราคาเต็มของแผนตอนออกใบ
  slipSubmittedAt DateTime?
  ...
}
```
- **คำขอที่ค้างอยู่เดิม:** แถว `PENDING` เดิมมีสลิปแล้ว = "รอตรวจสอบ" ตรงความหมายใหม่พอดี → **ไม่ต้องมีสคริปต์ย้ายสถานะ** แถว `REJECTED` เดิมแสดงในประวัติตามเดิม

**Domain service ใหม่ `server/tenant/domain/services/planPurchaseOrder.service.ts`** (pure)
- `PLAN_ORDER_TTL_DAYS = 3` (ค่าตั้งที่เดียว)
- `orderExpiresAt(issuedAt)`, `isOrderExpired(order, now)` — `AWAITING_PAYMENT` ที่เลย `expiresAt` = หมดอายุ (ประเมินตอนอ่าน ไม่ต้องมี cron)
- `extendOnReject(expiresAt, now)` ตาม D3

**Use cases (`server/tenant/applications/`)**
| Use case | การเปลี่ยนแปลง |
|---|---|
| `tenant-plan-quote` | คืนข้อมูลหน้ายืนยันเพิ่ม: โควตาห้อง/หอ/ผู้ใช้ (`FeatureLimit`), วันเริ่ม-สิ้นสุดโดยประมาณ (`computeNextPeriodEnd`) — ไม่เขียน DB |
| `tenant-plan-purchase` → **ออกใบสั่งซื้อ** | ตัดเรื่องสลิปออก สร้างแถว `AWAITING_PAYMENT` + `expiresAt` + `listPrice` — ยังใช้ `evaluatePlanChange` ตัวเดิม; ไม่ publish `PlanPurchaseSubmittedEvent` แล้ว |
| `tenant-plan-purchase-slip-attach` (ใหม่) | ตรวจ path สลิป (ย้าย guard `PLAN_PURCHASE_SLIP_FOLDER` เดิมมา) → `AWAITING_PAYMENT` ที่ยังไม่หมดอายุเท่านั้น → `PENDING` แบบมีเงื่อนไข (`updateMany where status`) → publish `PlanPurchaseSubmittedEvent` (แจ้งแอดมินเหมือนเดิม) |
| `tenant-plan-purchase-read` (ใหม่) | อ่านใบของ tenant ตัวเอง (`findPlanPurchaseByWorkSpaceId` มีอยู่แล้ว) + ช่องทางชำระผ่าน contract ของ APP-01 |
| `tenant-plan-purchase-reject` | `PENDING` → `AWAITING_PAYMENT` + `rejectReason` + ขยาย `expiresAt` (D3), ล้าง `slipUrl` |
| `tenant-plan-purchase-cancel` | ยกเลิกได้ทั้ง `AWAITING_PAYMENT` และ `PENDING` |
| `tenant-plan-purchase-approve` | ไม่เปลี่ยนกติกา (ยังกัน `PLAN_CHANGED` และคิดวันตอนอนุมัติ) |
| repository `hasPendingPlanPurchase` → `hasOpenPlanPurchase` | นับ `PENDING` + `AWAITING_PAYMENT` ที่ยังไม่หมดอายุ (กติกา "1 ใบค้างต่อบัญชี") |

- ทุกการเปลี่ยนสถานะผ่าน UseCase → `AuditLog` (ไม่มี PII — log แค่ id/สถานะ/orderNo)
- Error ใหม่: `PlanOrderExpiredError`, `PlanOrderNotAwaitingPaymentError`

**Frontend (`app/(dashboard)/settings/plan/`)**
- `PurchasePlanDialog.tsx` → เหลือ **ขั้นยืนยันราคา**: แผน, โควตา, วันเริ่ม-สิ้นสุด (ประมาณ), ราคา, ส่วนลด, ยอดสุทธิ → ปุ่ม "ยืนยันและออกใบสั่งซื้อ" → ไปหน้าใบ
- หน้าใหม่ `/settings/plan/orders/[id]` (SSR-first): เลขที่ใบ, สถานะ, รายการ, ยอด, วันหมดอายุใบ, `PlatformPaymentChannel` (APP-01), ช่องแนบสลิป (ย้ายจาก dialog เดิม), เหตุผลที่ถูกปฏิเสธ, ปุ่มยกเลิก, ปุ่มพิมพ์ (`window.print()` + CSS print)
- `PlanPurchaseHistory.tsx`: แสดงเลขที่ใบ + สถานะใหม่ + ลิงก์เข้าใบ, `PlanPurchaseStatusNotice.tsx`: แจ้ง "มีใบรอชำระ"
- หน้าแอดมิน `plan-purchases`: แสดง `orderNo`; คิวยังเป็น `PENDING` เหมือนเดิม; ข้อความอีเมลปฏิเสธเปลี่ยนเป็น "แนบสลิปใหม่ได้ที่ใบสั่งซื้อ"

### Tests
**Business rule tests** (จากเกณฑ์ยอมรับ)
- Rule A — `it('quote never creates an order until the owner confirms')`
- Rule B — `it('upgrade confirmation shows credit and net amount equal to evaluatePlanChange')`
- Rule C — `it('owner can attach a slip later to an AWAITING_PAYMENT order')`
- Rule D — `it('rejects slip attach on an expired order and a new order re-prices from today')`
- Rule E — `it('rejects issuing a second order while one is AWAITING_PAYMENT or PENDING')`
- Rule F — `it('admin reject returns the order to AWAITING_PAYMENT with the reason and allows re-attach')`
- Rule G — `it('approve activates the plan immediately using the existing period rules')`
- Rule H — `it('changing Plan.price after issue does not change the issued order amount')`
- Rule I — `it('slip path from another workspace is rejected')` (ย้ายจาก test เดิม)
- Rule J — `it('expired AWAITING_PAYMENT order no longer blocks issuing a new one')`

**Wiring/plumbing tests**
- action ส่ง `workSpaceId/actorId` จาก context, event publish ตอนแนบสลิป (ไม่ใช่ตอนออกใบ), repository int-spec: `orderNo` ไม่ซ้ำ + update แบบมีเงื่อนไขสถานะ (แข่ง reject/cancel ชนะคนเดียว)

**สิ่งที่ทำจริง (ต่างจากแผนตรงที่ระบุ):**
- Migration `20261020150000_plan_purchase_order` (เขียนเอง): `ALTER TYPE … ADD VALUE 'AWAITING_PAYMENT'`, SEQUENCE + function `tenant.next_plan_purchase_order_no()` (`PO` + 6 หลัก ยาวขึ้นเองเมื่อเกิน — ไม่ใช้ `lpad` ตรงๆ เพราะจะตัดหลักแล้วเลขซ้ำ), คอลัมน์ `orderNo` (unique, แถวเดิมได้เลขอัตโนมัติ), `listPrice`, `slipSubmittedAt`, `expiresAt`, `slipUrl` nullable — default ของ `status` ยังเป็น `PENDING` (ใช้ enum value ใหม่ใน migration เดียวกันไม่ได้) repository ใส่ `AWAITING_PAYMENT` เอง
- Domain service `planPurchaseOrder.service.ts`: `PLAN_ORDER_TTL_DAYS = 3`, `orderExpiresAt`, `isOrderExpired` (เฉพาะ `AWAITING_PAYMENT`), `extendOnReject` (D3)
- Repository: `createPendingPlanPurchase` → `createPlanOrder` (คืน `orderNo`), `hasPendingPlanPurchase` → `hasOpenPlanPurchase(ws, now)`, ใหม่ `attachPlanPurchaseSlip(id, slip, now)` (เงื่อนไขสถานะ + ยังไม่หมดอายุอยู่ใน `updateMany` เดียว), `rejectPlanPurchase(..., expiresAt)` → `AWAITING_PAYMENT`, `cancelPlanPurchase(..., fromStatus)` (ยกเลิกแบบมีเงื่อนไขตามสถานะที่อ่านมา)
- **ต่างจากแผน:** ปฏิเสธแล้ว **ไม่ล้าง `slipUrl`** — เก็บไฟล์/ตำแหน่งสลิปเดิมไว้เป็นหลักฐาน (แนบใหม่จะเขียนทับ) UI ดูจากสถานะไม่ใช่จาก `slipUrl`
- Use case: `tenant-plan-purchase` = ออกใบ (ไม่มี eventBus แล้ว), ใหม่ `tenant-plan-purchase-slip-attach` (ย้าย guard path สลิปมา + publish `PlanPurchaseSubmittedEvent`), ใหม่ `tenant-plan-purchase-read` (ใบ + `PlatformPaymentChannel` ผ่าน contract ของ APP-01, ไม่คืน slip path/bucket/ผู้ส่ง), `reject`/`cancel` ตามข้างบน (ยกเลิกใบที่ยังไม่แนบสลิปไม่แจ้งแอดมิน), `tenant-plan-quote` คืน `estimatedPeriodEnd` (กติกาเดียวกับ approve)
- **ต่างจากแผน (APP-01):** ลบ `tenant-payment-channel-read` + `tenantPaymentChannelRead.action.ts` — กล่องช่องทางชำระย้ายจาก `PurchasePlanDialog` ไปหน้าใบสั่งซื้อ ข้อมูลมากับ `tenantPlanPurchaseReadAction` แล้ว
- Error ใหม่ `PlanOrderExpiredError` / `PlanOrderNotAwaitingPaymentError` (409); ข้อความ `planPurchasePendingExists` เปลี่ยนเป็น "มีใบสั่งซื้อที่ยังไม่เสร็จอยู่แล้ว…"
- Action: `tenantPlanPurchaseAction` รับแค่ `planId` คืน `{id, orderNo}`, ใหม่ `tenantPlanPurchaseSlipAttachAction` (ลบไฟล์ที่อัปโหลดถ้าแนบไม่สำเร็จ), ใหม่ `tenantPlanPurchaseReadAction` — ทั้งหมด gate `purchase_plan`
- อีเมลปฏิเสธ: "แนบสลิปใหม่ได้ที่ใบสั่งซื้อ" + ลิงก์ `/settings/plan/orders/{id}`
- Frontend: `PurchasePlanDialog` = ขั้นยืนยันราคา (โควตา, ราคา, ส่วนลด, ยอดสุทธิ, วันสิ้นสุดโดยประมาณ) → `router.push` ไปหน้าใบ; หน้าใหม่ `settings/plan/orders/[id]` (SSR-first, ใบของ tenant อื่น = 404) + `OrderSlipForm` (ย้ายช่องแนบสลิปมาจาก dialog เดิม) + ปุ่มพิมพ์ (`print:hidden` ซ่อนฟอร์ม/ปุ่ม); `PlanPurchaseHistory` แสดงเลขที่ใบ/สถานะ "รอชำระ"/"หมดอายุ" + ลิงก์เข้าใบ; `PlanPurchaseStatusNotice` แจ้ง "ใบสั่งซื้อ … รอชำระ" + ลิงก์; หน้าการ์ดแผน disable ปุ่มเมื่อมีใบรอชำระที่ยังไม่หมดอายุ; หน้าแอดมินแสดง `orderNo` + เวลาแนบสลิป + แท็บ "รอชำระ" (`AWAITING_PAYMENT` — ดูอย่างเดียว ไม่มีปุ่มอนุมัติ/ปฏิเสธ, ใบที่เลยกำหนดแสดง "หมดอายุ", ใบที่สลิปถูกตีกลับยังเปิดดูสลิปเดิม+เหตุผลได้); หน้าใบสั่งซื้อที่ "รอตรวจสอบ"/"อนุมัติแล้ว" แสดงรูปสลิปที่แนบ (sign ใน `page.tsx` ผ่าน `tenantPlanPurchaseSlipReadAction` ครั้งเดียวต่อการเปิดหน้า — ลง AuditLog, sign ไม่ได้แสดงข้อความแทน); แท็บแอดมินไฮไลต์สีเตือน (รอตรวจสอบ/รอชำระ) และสีอัปเกรด; ลิงก์ LINE OA ของเจ้าหน้าที่ (`SupportLineLink`) แสดงในกล่องช่องทางชำระ, ใบที่รอตรวจสอบ และหน้าแผน (ผ่าน `tenantSupportContactReadAction` — ไม่ gate permission, คืนแค่ `lineOaUrl` ไม่คืนบัญชี/พร้อมเพย์); หน้าใบสั่งซื้อซ่อนปุ่ม "จัดการพื้นที่ทำงานทั้งหมด" ของ settings layout และปุ่มยกเลิกใบเป็นสีแดง — `planLimitLines` แยกเป็น `components/planLimitLines.ts` ใช้ร่วมการ์ด/หน้ายืนยัน; ข้อความหน้าใบผ่าน `MessageKeyMap.content` (`messages/*/content/order.ts`)
- แท็บ "ไม่อนุมัติ" ของแอดมินจะเหลือแค่แถวก่อน APP-18 (flow ใหม่ไม่เขียน `REJECTED`)
- Tests: `planPurchaseOrder.service.spec.ts`, orchestrator specs (issue/attach/read/reject/cancel/quote — Rule A–J), `tenantPlanOrder.prisma.repository.int-spec.ts` (orderNo ไม่ซ้ำ, Rule C/D/E/F/H/J, ยกเลิกแข่งกับแนบสลิป), action specs, component specs (`PurchasePlanDialog`, `order-page-client`, `PlanPurchaseHistory`, `PlanPurchaseStatusNotice`, `plan-page-client`, admin)

---

## 4. APP-03 — แผน Growth 50 ห้อง / Pro 100 ห้อง (P0 · S) — ✅ Implemented

### บริบท/ปัญหา
- แผนกับโควตาเป็นข้อมูลใน DB: `Plan` + `PlanFeature` + `FeatureLimit` (`prisma/seed.ts:5-99`) — ไม่ต้องแก้โค้ด limit (`tenantLimitEvaluation.service.ts` อ่าน `FeatureLimit` อยู่แล้ว)
- เพดานรอบบิล `MAX_ROOMS_PER_GENERATION = 100` เช็ค `> 100` (`billingCycleGenerate.orchestrator.ts:17,41`) → Pro 100 ห้องผ่านพอดี

### แนวทางแก้ไข
- `prisma/seed.ts` + สคริปต์ idempotent **`prisma/seed-tenant-plans-phase1.ts`** (upsert ทั้งหมด):
  | แผน | price | ห้อง | หอ | ผู้ใช้ |
  |---|---|---|---|---|
  | Basic | 120 (ตาม D1) | 10 | 1 | 3 |
  | Starter | 240 (ตาม D1) | 20 | 1 | 3 |
  | Growth | 540 | 50 | 2 | 5 |
  | Pro | 950 | 100 | 5 | 10 |

  > ราคาชุดนี้เป็นประวัติของ APP-03 — ปรับเป็น 99/199/499/899 เมื่อ 6 พ.ย. 2569 ดู `docs/feature/tenant/plan-price-charm-2026-11.md`
- `PlanFeature` ของ Growth/Pro **ครบทั้ง 7 feature** (กฎเหล็กข้อ 2) — สคริปต์ copy จาก `Starter` เพื่อไม่ตกหล่นถ้าเพิ่ม feature ในอนาคต
- รอบ 30 วัน (รายปีอยู่ APP-02)
- FreeTrial/Reference ไม่แตะใน story นี้ (เป็นของ APP-17/APP-08)
- หน้า `/settings/plan` ไม่ต้องแก้ (`listPurchasablePlans()` อ่านจาก DB) — ตรวจ layout การ์ด 4 แผนบนมือถือ

### Tests
**Business rule tests**
- Rule A — `it('Growth and Pro have every feature that Starter has')` (int-spec อ่านจาก DB หลังรัน seed หรือ test ของ seed data)
- Rule B — `it('tenant on Growth with 35 rooms can create the 50th room but not the 51st')` (`tenantLimitEvaluation`)
- Rule C — `it('Pro generates a billing cycle of exactly 100 rooms')` และ `it('101 rooms is rejected')`
- Rule D — `it('Growth can open a 2nd workspace, Basic cannot')`
- Rule E — `it('upgrade Starter → Growth is allowed and Growth → Starter is a downgrade')` (`evaluatePlanChange`)

**Wiring:** สคริปต์รันซ้ำได้ไม่ error ไม่เกิดแถวซ้ำ

**สิ่งที่ทำจริง (ต่างจากแผนเล็กน้อย):**
- เพิ่ม `prisma/planCatalog.ts` เป็นแหล่งเดียวของ `FEATURES` + แผนที่ซื้อได้ (ราคา/ห้อง/หอ/ผู้ใช้) — `seed.ts` และ `seed-tenant-plans-phase1.ts` อ่านจากที่นี่ (backlog: "ราคา/โควตาต้องไม่ hard-code กระจายหลายที่") แทนการ copy feature จาก `Starter` ใน DB
- Rule A/B/D/E + ตารางราคา/โควตา อยู่ใน `prisma/planCatalog.spec.ts` (เพิ่ม `prisma/**/*.spec.ts` ใน `vitest.config.ts`) — ทดสอบกับตัวเลขใน catalog ผ่าน `TenantLimitEvaluationService`/`evaluatePlanChange` ตัวจริง ไม่ต้องยิง DB
- Rule C (100 ห้องผ่านพอดี) เพิ่มใน `billingCycleGenerate.orchestrator.spec.ts` — ผ่านตั้งแต่ก่อนแก้ (เป็น regression guard เพราะโค้ดเดิมถูกอยู่แล้ว)
- limit/ราคา/รายการแผนอ่านจาก DB ทั้งหมด; หน้า `/settings/plan` แสดง 4 การ์ดเป็น 2×2 (`sm:grid-cols-2`)
- **เพิ่มตามที่เจ้าของขอ (20 ต.ค.):** การ์ดแผนแสดงโควตา — ห้องพักสูงสุด / หอพัก / ผู้ใช้งาน (null = "ไม่จำกัด") + "ใช้ได้ทุกฟีเจอร์"
  - `TenantPlanSummary.limits: PlanLimits` (`tenant.repository.ts`), `listPurchasablePlans()` include `featureLimits` (model ใน domain tenant เดียวกัน ไม่ข้าม domain)
  - ข้อความผ่าน `MessageKeyMap.content.planLimit*`/`planAllFeatures` (`messages/key/content/plan.ts`, `messages/locales/th/content/plan.ts`) — ไม่เก็บข้อความแสดงผลใน `Feature` (Feature เป็น key คุมสิทธิ์ ไม่ใช่ copy)
  - tests: `tenant.prisma.repository.spec.ts` (map limit + null เมื่อไม่มี row), `plan-page-client.spec.tsx` (ข้อความบนการ์ด + "ไม่จำกัด")

---

## 5. APP-20 — ปิดวิซาร์ดสร้างห้องหลังตั้งค่าครั้งแรก + กันชื่อห้องซ้ำ (P0 · S) — ✅ Implemented

### บริบท/ปัญหา
- `/settings/rooms` (`app/(dashboard)/settings/rooms/page.tsx`) เข้าได้ตลอด และมีเมนู "สร้างห้องพัก" ใต้ตั้งค่า (`prisma/seed.ts:471`)
- `roomBatchCreateAction` gate แค่ `add_room` — ไม่มีเงื่อนไขสถานะหอ
- ไม่มี unique constraint ชื่อห้อง (Q4)

### แนวทางแก้ไข
**Backend — `server/rooms`**
- `RoomBatchCreateOrchestrator`: ก่อนเช็ค limit เรียก `roomRepository.existsByWorkSpaceId(workSpaceId)` (มีอยู่แล้ว) → ถ้ามีห้อง throw `RoomBatchAfterSetupError` (`error.room.batchAfterSetup`, 409) — ตาม D4, นับต่อหอ
- Partial unique index (raw SQL ใน migration แบบ create-only — แบบเดียวกับ `20260709034610_utility_setting_partial_unique_index`):
  ```sql
  CREATE UNIQUE INDEX "Room_workSpaceId_name_live_key"
  ON "rooms"."Room" ("workSpaceId", "name") WHERE "deletedAt" IS NULL;
  ```
  - **ก่อน migrate ต้องรัน query Q-c (ข้อ 8.1)** ถ้ามีชื่อซ้ำอยู่แล้ว migration จะ fail
- Repository: จับ Prisma `P2002` → `RoomNameExistError` (create/update) / `RoomBatchNameExistError` (createMany) — กัน race ที่ check ระดับแอปไม่ครอบ
- DTO: `name: z.string().trim().min(1)` ทั้ง create/update/batch (กัน "A101 " ≠ "A101")

**Frontend**
- `/settings/rooms/page.tsx` → Server Component: อ่าน `onboardingChecklistReadAction()` ถ้า `hasRoom` → `redirect('/rooms')` (ค่าสำหรับแสดงผลเท่านั้น — ด่านจริงอยู่ฝั่ง server ด้านบน)
- เมนู: soft-delete `Menu` url `/settings/rooms` (ใน `prisma/seed.ts` + **`prisma/seed-settings-rooms-menu-phase1.ts`**) — เช็คลิสต์ตั้งค่าครั้งแรกลิงก์ตรงไปที่ `/settings/rooms` อยู่แล้ว (`components/settings/forced-setup-checklist.tsx:27`) ไม่ต้องพึ่ง Menu
- ข้อความ error ชื่อซ้ำของ batch บอกรายชื่อห้องที่ซ้ำ (`RoomBatchNameExistError` มีรายชื่ออยู่แล้ว — ตรวจว่าแสดงใน toast)

### Tests
**Business rule tests**
- Rule A — `it('rejects batch create when the workspace already has a live room')`
- Rule B — `it('allows batch create for a new workspace of the same tenant that has no rooms')`
- Rule C — `it('rejects single create with a name already used in the same workspace')` + batch ที่ชนห้องเดิม (คืนรายชื่อ)
- Rule D — `it('allows the same room name in a different workspace')` (int-spec กับ index จริง)
- Rule E — `it('allows reusing the name of a soft-deleted room')` (int-spec)
- Rule F — `it('owner can still add a single room after setup')`
- Rule G — `it('maps a unique violation from a concurrent insert to RoomNameExistError')` (int-spec)

**Wiring:** page redirect เมื่อ `hasRoom`, action คืน error code ที่ map แล้ว

**สิ่งที่ทำจริง:**
- `RoomBatchAfterSetupError` (`error.room.batchAfterSetup`, 409) — เช็ค `existsByWorkSpaceId` เป็นอย่างแรกใน `RoomBatchCreateOrchestrator`
- migration `20261020120000_room_name_partial_unique` (raw SQL) + comment ใน `rooms.prisma`; repository แปลง `P2002` → `RoomNameExistError` (create/update) / `RoomBatchNameExistError` (createMany)
- `roomSchema.name` และ `roomBatchCreateBuildingSchema.name` → `.trim()`
- `/settings/rooms/page.tsx` เป็น Server Component (redirect `/rooms` เมื่อ `hasRoom`, fail-open) + `settings-rooms-page-client.tsx`
- เมนู: เอาออกจาก `seed.ts` และ `seed-settings-phase5.ts` (สคริปต์เดิมตั้ง `deletedAt: null` ถ้ายังมีแถวนี้จะชุบเมนูกลับ) + `prisma/seed-settings-rooms-menu-phase1.ts` soft-delete บน DB เดิม
- Rule C/D/E/G แบบ DB จริงอยู่ที่ `roomNameUnique.int-spec.ts` — **Rule C/G แดงจนกว่าจะรัน migration บน dev DB**
- **ต่างจากเกณฑ์ยอมรับ:** "ข้อความบอกว่าห้องไหนซ้ำ" — ทีละห้องคือชื่อที่ผู้ใช้พิมพ์เอง (ข้อความเดิม "ชื่อ ห้อง นี้มีอยู่แล้ว"); แบบ batch หลัง APP-20 ชนห้องเดิมไม่ได้แล้ว (วิซาร์ดใช้ได้เฉพาะหอที่ไม่มีห้อง) จึงไม่ได้เพิ่มรายชื่อลง response

---

## 6. APP-19 — ช่องยืนยันรหัสผ่านหน้าสมัคร (P0 · S) — ✅ Implemented

### บริบท/ปัญหา
- `signUpEmailSchema` ไม่มี `confirmPassword` (`server/auth/applications/dto/signup.dto.ts`) — reset/change password มีแล้ว (`resetPassword.dto.ts:8-11`, `passwordChange.dto.ts:8-11`)
- `signupEmailAction` parse แล้ว**ทิ้งผลลัพธ์** ส่ง `command` ดิบเข้า use case (`signupEmail.action.ts:20-21`)
- `logRedaction.ts:6` ปิดเฉพาะ key `password` แบบตรงตัว — `confirmPassword` ไม่ถูกปิด (use case ปัจจุบัน log แค่ `emailHash` จึงยังไม่รั่ว แต่ไม่มีด่านสำรอง)

### แนวทางแก้ไข
- DTO: เพิ่ม `confirmPassword` + `.refine(... path: ['confirmPassword'])` ด้วย `MessageKeyMap.validate.invalidPasswordAndConfirmPassword` (ข้อความเดิม)
- Action: ใช้ผล parse และตัด `confirmPassword` ออกก่อนส่ง use case (`const {confirmPassword: _, ...input} = await signUpEmailSchema.parseAsync(command)`) — type ของ use case ไม่มี field นี้
- `logRedaction.ts`: ปิดทุก key ที่ **ลงท้ายด้วย** `password` (รวม `newPassword`, `confirmPassword`) — **เปลี่ยนจากแผนเดิม "มีคำว่า"** เพราะไปปิดตัวเลขนับ `passwordResetAttempt`/`passwordResetToken` ใน audit ของ auth-retention (`authRetentionRun.usecase.spec.ts` จับได้)
- `app/signup/page.tsx`: ช่อง "ยืนยันรหัสผ่าน" ใต้รหัสผ่าน (`autoComplete="new-password"`) ปุ่มสมัคร disable จนกว่าตรงกัน
- หน้า reset/change password มีช่องยืนยันแล้ว — ไม่ต้องแก้

### Tests
**Business rule tests**
- Rule A — `it('schema rejects mismatched confirmPassword on the server')`
- Rule B — `it('confirmPassword is never passed to the signup use case')` (action spec)
- Rule C — `it('redacts any key ending with password, case-insensitive')` + `it('keeps counts whose key only starts with password ...')`
- Rule D — component: ช่องยืนยันถูกทำเครื่องหมาย error เมื่อไม่ตรง (ไม่ส่ง action) + ปุ่ม disable

**ไฟล์ที่แก้:** `server/auth/applications/dto/signup.dto.ts` (+`SignUpEmailInput`; `SignUpEmailCommand` = ไม่มี `confirmPassword`), `signupEmail.action.ts`, `server/logger/logRedaction.ts`, `app/signup/page.tsx` + spec 4 ไฟล์ — ไม่มี E2E ของหน้าสมัคร (ไม่ได้เพิ่ม)

---

## 7. APP-04a — ค่าส่วนกลางเฉพาะ "ต่อห้อง" + ตัวเลือกไม่เก็บ + คำเตือนขั้น 4 (P0 · S) — ✅ Implemented

### บริบท/ปัญหา
- ดู Q2, Q3 — UI บันทึก `FIXED` แต่คำนวณต่อห้อง, ตารางแสดง `FIXED` ดิบ
- ขั้น 3 บังคับมีรายการ (`commonExpense.prisma.repository.ts:131` + `isOnboardingComplete`) → หอที่ไม่เก็บต้องสร้าง 0 บาท → บิลพิมพ์บรรทัด 0 บาท
- ขั้น 4 ผ่านเมื่อมีอัตราอย่างเดียว (`utilitySetting.prisma.repository.ts:126`)

### แนวทางแก้ไข
**Backend — `server/billing`**
- DTO: `method` รับเฉพาะ `PER_ROOM` (default `PER_ROOM`) จนกว่า APP-04b เปิด `PER_PERSON` — enum ใน schema ไม่แตะ
- ข้อมูลเดิม: สคริปต์ idempotent `prisma/fix-common-expense-method-per-room.ts` แปลง `FIXED` → `PER_ROOM` (ผลการคำนวณเท่าเดิม 100% เพราะ service ไม่ดู method) — **เจ้าของรันเองหลัง approve**
- "หอนี้ไม่เก็บค่าส่วนกลาง" — ตารางใหม่ของ billing:
  ```prisma
  model CommonExpenseSetting {
    workSpaceId  String   @id
    notCollected Boolean  @default(false)
    updatedBy    String?  @db.Uuid
    updatedAt    DateTime @updatedAt
    @@schema("billing")
  }
  ```
  (ไม่ใส่ใน `BillingConfig` เพราะการมีแถว `BillingConfig` = ขั้น 5 เสร็จ ใน `findWorkSpaceExist`)
  - use case `common-expense-not-collected-set` — ตั้งได้เฉพาะเมื่อไม่มีรายการ active (กันความกำกวม)
  - `CommonExpenseCreate` ล้าง `notCollected` อัตโนมัติ (เปลี่ยนใจภายหลังได้)
  - `OnboardingChecklistReadOrchestrator`: `hasCommonExpense = มีรายการ || notCollected` + `updateTag('onboarding-checklist:…')` ใน action
- `BillingCalculationService`: ข้ามรายการค่าส่วนกลางยอด 0 (D5) — **ตรวจตอน TDD ว่า flow revise/correction ไม่อ้าง item ค่าส่วนกลางทุกตัวตาม `sourceId`**

**Frontend**
- ฟอร์ม/ตารางค่าส่วนกลาง: ป้าย "บาท ต่อห้อง ต่อเดือน", แสดงวิธีคิดเป็น "ต่อห้อง", คำอธิบาย "ค่าใช้จ่ายนี้ควรระบุในสัญญาเช่าด้วย", ปุ่ม "หอนี้ไม่เก็บค่าส่วนกลาง" (แสดงเมื่อไม่มีรายการ)
- `/settings/utility-rates`: ตั้งไม่ครบ 2 ชนิด → แถบเตือน "หน้าจดมิเตอร์และบิลต้องใช้ทั้งสองอัตรา" (เตือน ไม่บล็อก)
- `MeterRecordTable.tsx` (ช่อง `prevWaterInput`/`prevElectricInput` ตอน `isPrev*Editable`): คำอธิบาย "ใส่เลขมิเตอร์ที่จดไว้เดือนก่อน หรือเลขตอนผู้เช่าเข้าห้อง" — ทำใน `MeterMobileList.tsx` ด้วย
- อัปเดต `docs/manual/workspace-setup.md` ขั้น 3–4 หลัง implement

### Tests
**Business rule tests**
- Rule A — `it('common expense create accepts only PER_ROOM')`
- Rule B — `it('not-collected marks step 3 complete with no common expense rows')`
- Rule C — `it('a workspace marked not-collected gets invoices without any common expense line')`
- Rule D — `it('adding an expense after not-collected clears the flag and the next cycle includes it')`
- Rule E — `it('zero-amount common expense produces no invoice line')` (D5)
- Rule F — `it('per-room calculation is unchanged for non-zero expenses')` (regression — fixture เดิม)
- Rule G — component: เตือนขั้น 4 เมื่อมีแค่ค่าไฟ

**สิ่งที่ทำจริง:**
- DTO: `method` default `PER_ROOM` + refine รับเฉพาะ `SUPPORTED_EXPENSE_METHODS` (ประกาศเป็น `string[]` กัน TS แคบ type ของแถวเก่า `FIXED` ที่อ่านกลับมา) — ข้อความ `validate.commonExpenseMethodNotSupported`
- ตาราง `billing.CommonExpenseSetting` (PK `workSpaceId`) — migration `20261020130000_common_expense_setting`; `ICommonExpenseSettingRepository` (`isNotCollected`/`setNotCollected`) — ล้างสถานะด้วย `updateMany` (ไม่สร้างแถวให้หอที่ไม่เคยตั้ง)
- use case ใหม่ `common-expense-not-collected-set` (`CommonExpenseNotCollectedConflictError` 409 ถ้ายังมีรายการ) + `commonExpenseNotCollectedSet.action.ts` (`add_setting`, `updateTag onboarding-checklist`)
- `CommonExpenseCreateOrchestrator` ล้างสถานะหลังสร้างสำเร็จ, `OnboardingChecklistReadOrchestrator` = มีรายการ **หรือ** ไม่เก็บ, `CommonExpenseListOrchestrator` คืน `notCollected` ไปกับรายการ (ไม่เพิ่ม read action แยก)
- `BillingCalculationService` ข้ามรายการยอด 0 (D5) — ตรวจแล้วไม่มี flow ไหนอ้าง item ค่าส่วนกลางตาม `sourceId` นอกจากการคำนวณ (`invoiceItemRevise` แค่ใช้ category)
- UI: ฟอร์มบังคับ `PER_ROOM` (แถวเก่าแก้แล้วบันทึกกลับเป็น PER_ROOM), ป้าย "ราคา (บาท ต่อห้อง ต่อเดือน)" + "ค่าใช้จ่ายนี้ควรระบุในสัญญาเช่าด้วย", ตารางแสดง "ต่อห้อง" (แก้สัญลักษณ์ ₱ เดิมด้วย), `CommonExpenseNotCollected`, `UtilityRateCoverageWarning`, `PrevReadingHint` (แสดงครั้งเดียวเหนือรายการมิเตอร์ ไม่ใส่ทุกช่อง) — ข้อความทั้งหมดผ่าน `MessageKeyMap.content` (`messages/*/content/setup.ts`)
- สคริปต์ `prisma/fix-common-expense-method-per-room.ts` (FIXED → PER_ROOM, ยอดบิลไม่เปลี่ยน)
- หน้า `/settings/common-expenses` และ `/settings/utility-rates` ยังเป็น legacy fetch-on-flag (แก้เล็ก ไม่ migrate เป็น SSR ตามกติกา "migrate เมื่อแก้ครั้งใหญ่")

**บั๊กลบหลังแก้ไข (เจอระหว่างทดสอบ APP-04a, 20 ต.ค. 2569 — มีมาก่อน APP-04a):**
- อาการ: แก้ค่าส่วนกลางแล้วลบ → รายการเดิมโผล่กลับมาเป็น `isActive=false` (ลบซ้ำก็เจอเวอร์ชันเก่ากว่าอีก) → `total > 0` ปุ่ม "หอนี้ไม่เก็บค่าส่วนกลาง" ไม่แสดง, server ตอบ 409 และ checklist ขั้น 3 ผ่านผิดๆ (บิลไม่กระทบ เพราะคิดเฉพาะแถว active)
- Root cause: `update()` เก็บประวัติเป็น chain (แถวเก่า `isActive=false` + แถวใหม่ `referenceId` ชี้แถวเก่า) และ `list()` ซ่อนแถวที่ถูกแถว live อ้างถึง แต่ `softDelete()` ลบแค่แถวหัว → แถวเก่าไม่มีใครอ้างถึงแล้วจึงกลับมาเป็นหัว (`commonExpense.prisma.repository.ts`)
- แก้: `softDelete()` อ่านแถว live ของ workspace ครั้งเดียว เดิน chain ผ่าน `referenceId` ในหน่วยความจำ แล้ว `updateMany` ทั้ง chain; ลบแถวเก่าที่ถูกแทนที่แล้วแยกเดี่ยวไม่ได้ (คืน `null` เหมือน `update()`)
- Tests: `commonExpenseDeleteChain.int-spec.ts` — Rule A ลบรายการที่แก้แล้วหายจากรายการ, Rule B หลังลบ `existsByWorkSpaceId` = false (กดไม่เก็บได้), Rule C ไม่กระทบรายการอื่น, Rule D ลบแถวเก่าแยกไม่ได้ + unit spec ใน `commonExpense.prisma.repository.spec.ts`
- ข้อมูลเดิม: `prisma/fix-common-expense-orphan-history.ts` (dry-run เป็นค่าเริ่มต้น, `--apply` แก้จริง) soft-delete แถวที่ถูกแทนที่โดยแถวที่ลบไปแล้วเท่านั้น — dev = 0 แถว (เจ้าของแก้มือแล้ว)

---

## 8. ลำดับ implement + DB steps ที่เจ้าของต้องรัน

| ลำดับ | Story | Migration (เจ้าของรัน) | Script (เจ้าของรัน) |
|---|---|---|---|
| 1 | APP-19 | — | — |
| 2 | APP-03 | — | `pnpm exec tsx prisma/seed-tenant-plans-phase1.ts` (หลังตอบ D1) |
| 3 | APP-20 | `make migrate-create name=room_name_partial_unique` → ใส่ SQL ข้อ 5 → `make migrate` | query Q-c (ข้อ 8.1) ก่อน, `pnpm exec tsx prisma/seed-settings-rooms-menu-phase1.ts` |
| 4 | APP-04a | `make migrate-dev name=common_expense_setting` | `pnpm exec tsx prisma/fix-common-expense-method-per-room.ts`, `pnpm exec tsx prisma/fix-common-expense-orphan-history.ts` (ดูก่อน แล้วค่อย `--apply`) |
| 5 | APP-01 | `make migrate` (ไฟล์ `20261020140000_platform_payment_setting` มีแล้ว) + `make prisma-generate` | — (กรอกผ่าน `/admin/payment-settings`) |
| 6 | APP-18 | `make migrate` (ไฟล์ `20261020150000_plan_purchase_order` มีแล้ว) + `make prisma-generate` | — |

- เรียง S ที่ไม่มี dependency ก่อน (APP-19, APP-03, APP-20, APP-04a) ให้ได้ของขึ้น staging เร็ว แล้วค่อย APP-01 → APP-18 (APP-18 ใช้ของ APP-01) — ต่างจากลำดับใน backlog ที่เริ่ม APP-01 เพราะ APP-01/18 รอบัญชีรับเงินของบริษัท (งานเจ้าของ) อยู่แล้ว
- ทุก migration รันกับ staging (workflow `Migrate Staging Database`) ก่อน production

### 8.1 Query อ่านอย่างเดียวที่เจ้าของรันเอง (production/staging)
- **Q-a (Q3)** `SELECT method, count(*) FROM billing."CommonExpense" WHERE "deletedAt" IS NULL GROUP BY method;`
- **Q-b (D1)** `SELECT "planId", status, count(*) FROM tenant."Tenant" WHERE "deletedAt" IS NULL GROUP BY 1,2;`
- **Q-c (APP-20)** `SELECT "workSpaceId", name, count(*) FROM rooms."Room" WHERE "deletedAt" IS NULL GROUP BY 1,2 HAVING count(*) > 1;`

---

## Verification (ทุก story)
- `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` (รวม `architecture/*.spec.ts`) · `pnpm test:int` (APP-03/18/20/04a แตะ repository/schema) · `pnpm build` · `pnpm test:e2e` (ทุก story แตะ UI — เพิ่ม e2e ซื้อแผน: ยืนยัน → ใบสั่งซื้อ → แนบสลิป → แอดมินอนุมัติ)
- Manual บน staging: ซื้อแผนครบ flow (รวมปฏิเสธ/แนบใหม่/ใบหมดอายุ), หอ 35 ห้องซื้อ Growth, เข้า `/settings/rooms` หลังตั้งค่าแล้วถูก redirect, สมัครด้วยรหัสยืนยันไม่ตรง, ตั้ง "ไม่เก็บค่าส่วนกลาง" แล้วออกบิล
- หลังจบ: status banner → `✅ Implemented`, อัปเดต `docs/manual/workspace-setup.md` (และเอกสารสรุปฟีเจอร์ตาม DoD)
