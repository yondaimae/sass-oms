# Feature: ใบเสร็จรับเงินค่าแผน + ข้อมูลครบบนใบสั่งซื้อ

> **สถานะ:** ✅ Implemented — migration `20261121090000_plan_purchase_receipt` รันบน dev แล้ว, gates ผ่านครบ (lint, tsc, test, test:int, build, test:e2e,
> `make e2e-prodlike` 15/15) 2026-11-21 — staging/prod: รัน migration ตอน release แล้วกรอกข้อมูลผู้ขายก่อนอนุมัติใบแรก (D5)
> (branch `feat/billing/plan-purchase-receipt` จาก `develop` @ 6c1882c) — D1-D5 ตัดสินแล้ว 2026-11-21 (ตารางด้านล่าง)
>
> โค้ดของการซื้อแผนอยู่ใน domain `tenant` (`server/tenant/`) จึงวางแผนไว้ที่ `docs/feature/tenant/` แม้ชื่อ branch จะเป็น `billing`

## Summary for owner

**ทำอะไร:** (1) หน้าใบสั่งซื้อ (PO) แสดงผู้ขาย ผู้ซื้อ (ชื่อหอ + ชื่อเจ้าของ) ช่วงวันที่ของแผนจริง วันที่แจ้งโอน วิธีชำระ (โอนเงิน)
และวันที่อนุมัติ พออนุมัติแล้ว "ยอดที่ต้องชำระ" เปลี่ยนเป็น "ยอดชำระแล้ว" (2) ระบบออก**ใบเสร็จรับเงิน** เลข `RC000001`, `RC000002`, …
ให้อัตโนมัติ**ใน transaction เดียวกับการอนุมัติ** — เลขไม่ซ้ำ ไม่ข้าม และไม่นำกลับมาใช้ใหม่ แม้มี 2 replica หรือแอดมินกดอนุมัติพร้อมกัน
(3) ใบเสร็จเก็บข้อมูลผู้ขาย/ผู้ซื้อแบบ snapshot ตอนออก แก้ไขไม่ได้ ลบไม่ได้ (DB บังคับเอง) ยกเลิก (void) ได้อย่างเดียว โดยต้องใส่เหตุผล
และมี audit log (4) ปุ่ม "ดูใบเสร็จรับเงิน" บนหน้า PO หลังอนุมัติแล้วเท่านั้น พิมพ์หรือบันทึกเป็น PDF ได้ ใช้วันที่แบบไทย

**ไม่มีคำว่า "บริษัท", "ใบกำกับภาษี", VAT** บน PO และใบเสร็จ มี test บังคับ — *นอกขอบเขตแต่ควรรู้:* หน้า PDPA และข้อกำหนดการใช้งาน
(`messages/locales/th/content/pdpa.ts`, `termAndCondition.ts`) ใช้คำว่า "บริษัท" อยู่ 10 จุด — แก้เป็น task แยกหลังงานนี้ พร้อมเพิ่มข้อความราคาสุทธิ (user ตรวจถ้อยคำเองก่อนปล่อย)

**การตัดสินใจ (user ตัดสินแล้ว 2026-11-21):**

| # | เรื่อง | ตัดสินใจ |
|---|---|---|
| D1 | ข้อมูลผู้ขายเก็บที่ไหน | **ตั้งค่าในหน้าแอดมิน** (`/admin/payment-settings` เพิ่มส่วน "ข้อมูลผู้ขาย") — แก้ได้โดยไม่ต้อง deploy |
| D2 | ออกใบเสร็จย้อนหลังให้ใบที่อนุมัติไปแล้วไหม (เช่น PO000001) | **ไม่ออก** — ใบที่อนุมัติแล้วบน prod เป็นการซื้อทดสอบของเราเอง ไม่ทำ data script และไม่ backfill ช่วงวันที่ของใบเก่า ใบเสร็จ/ช่วงวันที่เริ่มนับจาก deploy |
| D3 | ทำ PDF แบบไหน | **ใช้การพิมพ์ของเบราว์เซอร์** (หน้า A4 สำหรับพิมพ์ + "บันทึกเป็น PDF") ไม่ทำ PDF ฝั่ง server |
| D4 | "ยกเลิกการอนุมัติ" ยังไม่มีในระบบ | ทำแค่ **ยกเลิกใบเสร็จ (void) + ออกใบใหม่** สำหรับแอดมิน ไม่ย้อนแผน/วันหมดอายุของลูกค้า |
| D5 | ตั้งค่าผู้ขายยังไม่ครบตอนกดอนุมัติ | **ห้ามอนุมัติ** (แสดง error ให้แอดมินไปกรอกก่อน) ดีกว่าออกใบเสร็จที่ข้อมูลขาด |

**ความเสี่ยงหลัก:** เป็นเอกสารการเงิน — แก้ transaction อนุมัติที่ใช้งานจริงอยู่ (ต่ออายุแผน) จึงต้องมี integration test กับ DB จริงทุกกฎ
และ E2E บน prod-like (2 replica) ก่อนปล่อย ต้องมี migration 1 ตัว (user รันเอง)

---

## บริบท/ปัญหา (trace จากโค้ดจริง)

### หน้า PO วันนี้

- `app/(dashboard)/settings/plan/orders/[id]/page.tsx` — SSR-first เรียก `tenantPlanPurchaseReadAction` (gate `purchase_plan`, tenant-scoped,
  ใบของ tenant อื่น = 404) + sign URL สลิปเมื่อ `PENDING`/`APPROVED`
- `order-page-client.tsx` แสดงแค่ เลขที่ PO, วันที่ออก, วันหมดอายุ, ชื่อแผน + `orderPeriod` = "{n} วัน" (`billingPeriodDays`), ราคา/เครดิต,
  `orderTotal` ("ยอดที่ต้องชำระ") ทุกสถานะ — **ไม่มี** ผู้ขาย, ผู้ซื้อ, ช่วงวันที่จริง, วันที่แจ้งโอน, วิธีชำระ, วันที่อนุมัติ
- `PlanOrderDetail` (`tenantPlanPurchaseRead.orchestrator.ts:16-34`) มี `slipSubmittedAt`, `reviewedAt` อยู่แล้ว แต่ไม่มีชื่อหอ/เจ้าของ
  (ตั้งใจตัดข้อมูลภายในออก) และไม่มีวันเริ่ม/สิ้นสุดรอบ

### ช่วงวันที่ของแผนไม่ได้ถูกเก็บไว้ที่ใบ

- `TenantPlanPurchaseRepository.approvePlanPurchase` (`server/tenant/infrastructure/prisma/tenant.prisma.repository.ts:306-347`) คำนวณ
  `currentPeriodEnd` ด้วย `computeNextPeriodEnd` (RENEWAL ต่อท้ายวันสิ้นสุดเดิม, NEW/UPGRADE นับจากวันอนุมัติ) แล้วเขียนลง `Tenant` เท่านั้น
  — `TenantPlanPurchase` ไม่มี `periodStart`/`periodEnd` ใบเก่าจึงตอบไม่ได้ว่าจ่ายค่ารอบไหน (แถวของ Tenant ถูกเขียนทับทุกครั้งที่ต่ออายุ)
- ก่อนอนุมัติ ช่วงวันที่จริงยังไม่รู้ (ขึ้นกับวันอนุมัติ) — PO ที่ยังไม่อนุมัติแสดงได้แค่ "30 วัน นับจากวันที่อนุมัติ" (RENEWAL: "ต่อจาก {วันสิ้นสุดเดิม}" ใช้
  `fromPeriodEnd` ที่ snapshot ไว้)

### transaction อนุมัติ

- claim แถวด้วย `updateMany where status = PENDING` (`:326-330`) — แอดมินคนที่สองได้ `count 0` → ออกโดยไม่ทำอะไร; ตรวจ `PLAN_CHANGED` ก่อน claim
  (`:321`) — **จุดที่ต้องออกเลขใบเสร็จคือหลัง claim สำเร็จ ใน `tx` เดียวกันนี้** ใบเสร็จจึงเกิดพร้อมการอนุมัติหรือไม่เกิดเลย
- เลข PO ใช้ `SEQUENCE` (`prisma/migrations/20261020150000_plan_purchase_order/migration.sql`) — `nextval` ไม่ rollback ตาม transaction จึง
  **มีเลขข้ามได้** (PO ที่สร้างไม่สำเร็จ) ใช้ได้สำหรับ PO แต่ใบเสร็จควรเรียงต่อเนื่องไม่ข้าม (เลขที่หายไปตรวจสอบย้อนหลังลำบาก) → ใช้ counter row แทน
  (ดูแนวทางแก้ไข)
- `approvePlanPurchase` ไม่มีการย้อนกลับ — **ไม่มี flow "ยกเลิกการอนุมัติ" ในระบบ** (ค้น `revers|unapprove|revoke` ใน `server/tenant` ไม่พบ) → D4

### ข้อมูลผู้ขาย/ผู้ซื้อ

- `PlatformPaymentSetting` (`prisma/schema/platformAdmin.prisma`, domain `platformAdmin`, แถวเดียว `id = "default"`) มีบัญชีรับเงิน + `lineOaUrl`
  แอดมินแก้ที่ `/admin/payment-settings` — tenant อ่านผ่าน contract `IPlatformPaymentChannelRepository` → `PlatformAdminPublicService`
  **ยังไม่มี** ชื่อผู้ขายตามกฎหมาย / ที่อยู่ติดต่อ / อีเมล
- ชื่อหอ = `WorkSpaces.name` ของ `TenantPlanPurchase.workSpaceId` (tenant domain เอง) — **ห้ามใช้ `Tenant.name`** เพราะเป็น placeholder `'Default'`
  จาก signup (`profileContact.repository.ts:2`); `workSpaceId` เป็น nullable สำหรับแถวเก่า → fallback เป็น workspace แรกของ tenant
- ชื่อเจ้าของ = Profile ของ `TenantPlanPurchase.actorId` (owner ที่ออก PO — `purchase_plan` ให้เฉพาะ OWNER) ได้จาก contract
  `IProfileContactRepository.findContactsByIds` (users domain ผ่าน Public Service) ที่มีอยู่แล้ว
- ชื่อ/ที่อยู่/อีเมลเป็น PII → ต้อง `writePII`/`readPII` ตาม `docs/fix/security/encrypt-remaining-pii-f5.md`

### PDF วันนี้

- ไม่มี library PDF ใน `package.json`; เอกสารพิมพ์ทุกตัว (ใบแจ้งหนี้ผู้เช่า `docs/feature/billing/tenant-print-invoice.md`, รายงานบิล) ใช้
  `window.print()` + `print:` classes ของ Tailwind พร้อมฟอนต์ไทยของแอป

---

## การตัดสินใจ (D1-D5)

### D1 — ข้อมูลผู้ขายเก็บที่ไหน

| | Admin settings (แนะนำ) | env |
|---|---|---|
| เปลี่ยนตอนจดทะเบียนบริษัท | แอดมินแก้ในหน้าเว็บ มีผลใบถัดไปทันที | แก้ `.env` บน VPS + restart ทั้ง 2 replica (ลืม 1 ตัว = ใบเสร็จ 2 แบบสลับกันตาม round-robin) |
| audit | `updatedBy`/AuditLog เหมือน payment settings | ไม่มี |
| ความถูกต้องของใบเก่า | ไม่กระทบ (snapshot) | ไม่กระทบ (snapshot) |
| ต้นทุน | เพิ่ม field ในหน้า/ action ที่มีอยู่แล้ว | น้อยกว่าเล็กน้อย |

ตัดสินใจ **admin settings** — **เปลี่ยนจากแผนเดิมระหว่าง implement:** เพิ่ม 5 คอลัมน์ลง `PlatformPaymentSetting` (แถวเดียว `id = "default"`) แทนการสร้าง
model `PlatformSellerProfile` ใหม่ — หน้า/action/use case/audit/PII ของ payment settings ใช้ต่อได้ทั้งชุด (ไม่มี model + use case คู่ใหม่ที่ซ้ำกัน) และ
staging reset เก็บแถวนี้ไว้อยู่แล้ว (`KEEP_ALWAYS`): `sellerBrandName` (plaintext), `sellerLegalName`, `sellerAddress`, `sellerEmail`, `sellerLineId`
(เข้ารหัสด้วย `writePII`; `sellerLineId` = ข้อความที่พิมพ์บนใบ เช่น `@codenormal` — ไม่ใช้ `lineOaUrl` ที่เป็น URL) แก้ที่ `/admin/payment-settings`
section "ข้อมูลผู้ขายบนใบเสร็จรับเงิน" — tenant อ่านผ่าน `PlatformAdminPublicService.findSellerProfile()` (use case read เดิมของ payment setting)
— อ่านค่าสด ไม่ cache (กติกา cache ข้าม replica)

### D2 — ออกใบเสร็จย้อนหลัง

ตัดสินใจ **ไม่ออก** — ใบที่อนุมัติไปแล้วบน prod เป็นการซื้อทดสอบของเราเอง: ไม่มี data script, ไม่ backfill `periodStart/periodEnd` ของใบเก่า
(หน้า PO ของใบเก่าแสดง "{n} วัน …" แทนช่วงวันที่ และไม่มีปุ่มใบเสร็จ) — แอดมินออกใบใหม่ (reissue) ได้เฉพาะใบที่เคยมีใบเสร็จแล้วถูก void
(`PlanReceiptReissueNotAllowedError`) ไม่ใช่ช่องทางออกย้อนหลัง

### D3 — PDF

| | Browser print (แนะนำ) | Server-rendered PDF |
|---|---|---|
| ฟอนต์ไทย/ตัดคำ | ใช้ฟอนต์ของแอปที่พิสูจน์แล้วบนใบแจ้งหนี้ | ต้อง embed ฟอนต์ไทย + ตรวจสระ/วรรณยุกต์ซ้อนใน `@react-pdf` หรือใส่ Chromium ใน Docker image (~300 MB, RAM บน VPS) |
| ดาวน์โหลด PDF | "บันทึกเป็น PDF" จากหน้าพิมพ์ (ทุกเบราว์เซอร์/มือถือ) | ไฟล์ตรงๆ 1 คลิก |
| ความไม่เปลี่ยนแปลง | render จาก snapshot ใน DB — ได้หน้าเดิมทุกครั้ง | เหมือนกัน (ถ้าไม่เก็บไฟล์) |

แนะนำ **browser print**: หน้า `/settings/plan/orders/[id]/receipt` layout A4 1 หน้า + ปุ่ม "พิมพ์ / บันทึกเป็น PDF" (ตั้ง `document.title` =
`ใบเสร็จรับเงิน-RC000001` ให้ชื่อไฟล์ PDF ถูก) — ทำ server PDF ทีหลังได้โดยไม่ต้องแก้ข้อมูล เพราะทุกอย่างอยู่ใน snapshot แล้ว

### D4 — การย้อนการอนุมัติ / void

ไม่มี flow ยกเลิกการอนุมัติในระบบ การย้อนแผน/วันหมดอายุของลูกค้า (คืนเงิน, ตัดวัน) เป็นเรื่องใหญ่แยกต่างหาก แนะนำทำแค่:

- **ยกเลิกใบเสร็จ (void)** — แอดมินเท่านั้น, ต้องใส่เหตุผล, เก็บ `voidedAt`/`voidedBy`/`voidReason`, ลง AuditLog — ใบยังเปิดดูได้ พร้อมตรา "ยกเลิก" และเหตุผล
- **ออกใบใหม่ (reissue)** — หลัง void แอดมินกด "ออกใบเสร็จใหม่" ได้ (เช่น ชื่อหอผิด): เลขใหม่, snapshot ใหม่, อ้างถึงเลขใบเดิม (`replacesReceiptId`)
- แผนของลูกค้าไม่เปลี่ยนในทั้งสองกรณี — ถ้าในอนาคตมี "ยกเลิกการอนุมัติ" จริง flow นั้นเรียก void ตัวเดียวกันนี้

### D5 — ตั้งค่าผู้ขายไม่ครบ

แนะนำ **บล็อกการอนุมัติ** (`SellerProfileIncompleteError`, 409) จนกว่า `legalName`, `address` และช่องทางติดต่ออย่างน้อย 1 ทาง (email/LINE) ครบ —
ใบเสร็จที่ไม่มีชื่อผู้ขายใช้เป็นหลักฐานไม่ได้ และออกใหม่ต้อง void ทำให้เลขเปลือง

---

## แนวทางแก้ไข

### Database (migration 1 ตัว เขียนไว้แล้ว `prisma/migrations/20261121090000_plan_purchase_receipt/migration.sql` — user ตรวจ SQL → `make migrate` → `make prisma-generate`)

`tenant.prisma`:

```prisma
model TenantPlanPurchase {
  // ...เดิม
  periodStart DateTime? // snapshot ตอนอนุมัติ — null = ยังไม่อนุมัติ/แถวเก่า
  periodEnd   DateTime?
  receipts    PlanPurchaseReceipt[]
}

// ใบเสร็จรับเงินค่าแผน — แก้ไม่ได้/ลบไม่ได้ (trigger) ยกเลิกได้ด้วย void เท่านั้น
model PlanPurchaseReceipt {
  id                String    @id @default(cuid())
  receiptNo         String    @unique // RC + 6 หลัก (ยาวขึ้นเองเมื่อเกิน)
  purchaseId        String
  tenantId          String
  issuedAt          DateTime  @default(now())
  issuedBy          String    @db.Uuid // แอดมินที่อนุมัติ/ออกใบใหม่ หรือ system ของ script
  // snapshot ผู้ขาย (PII เข้ารหัส: legalName/address/email/lineId)
  sellerBrandName   String
  sellerLegalName   String
  sellerAddress     String
  sellerEmail       String?
  sellerLineId      String?
  // snapshot ผู้ซื้อ (ownerName เข้ารหัส)
  buyerDormName     String
  buyerOwnerName    String
  // snapshot รายการ
  orderNo           String
  planName          String
  kind              PlanPurchaseKind
  periodStart       DateTime?
  periodEnd         DateTime?
  billingPeriodDays Int
  listPrice         Decimal   @db.Decimal(10, 2)
  creditAmount      Decimal   @db.Decimal(10, 2)
  amount            Decimal   @db.Decimal(10, 2) // ยอดที่รับชำระจริง
  paymentMethod     String    @default("BANK_TRANSFER")
  slipSubmittedAt   DateTime? // วันที่แจ้งโอน
  paidAt            DateTime  // วันที่รับชำระ (= วันที่อนุมัติ)
  replacesReceiptId String?   // ใบที่ถูก void แล้วออกใบนี้แทน
  voidedAt          DateTime?
  voidedBy          String?   @db.Uuid
  voidReason        String?

  purchase TenantPlanPurchase @relation(fields: [purchaseId], references: [id])

  @@index([purchaseId])
  @@index([tenantId, issuedAt])
  @@schema("tenant")
}

// ตัวนับเลขใบเสร็จ แถวเดียว — UPDATE ... +1 ใน transaction อนุมัติ: row lock ทำให้การอนุมัติพร้อมกันเข้าคิว และ rollback ไปพร้อมกัน (ไม่มีเลขข้าม)
model PlanReceiptCounter {
  id     String @id @default("default")
  lastNo Int    @default(0)
  @@schema("tenant")
}
```

SQL ที่เขียนเพิ่มเองใน migration:

- `INSERT INTO "tenant"."PlanReceiptCounter" ("id","lastNo") VALUES ('default', 0);`
- partial unique: `CREATE UNIQUE INDEX ... ON "tenant"."PlanPurchaseReceipt"("purchaseId") WHERE "voidedAt" IS NULL;` — 1 PO มีใบเสร็จที่ใช้งานได้ไม่เกิน 1 ใบ
- trigger `BEFORE UPDATE`: อนุญาตเฉพาะเปลี่ยน `voidedAt`/`voidedBy`/`voidReason` จาก null → ค่า (ครั้งเดียว) นอกนั้น `RAISE EXCEPTION`; `BEFORE DELETE`: `RAISE
  EXCEPTION` เสมอ — กันทั้งโค้ดและ script/SQL มือ
- ตาราง/model อยู่ใน Postgres schema `tenant` (domain เดียวกับ `TenantPlanPurchase` → ไม่มี relation ข้าม domain, ผ่าน `schemaOwnership.spec.ts`)

`platformAdmin.prisma`: 5 คอลัมน์ `seller*` บน `PlatformPaymentSetting` ตาม D1 — counter seed แถว `'default'` ใน migration เดียวกัน

### Backend — platformAdmin

- ขยาย `PLATFORM_PAYMENT_SETTING_FIELDS`, DTO (trim, อีเมลว่างหรือถูกรูปแบบ, ความยาวสูงสุด), orchestrator update (อีเมลเป็นตัวเล็ก), prisma repository (PII)
- `PlatformAdminPublicService.findSellerProfile()` ผ่าน `PlatformPaymentSettingReadUseCase` เดิม (read → `logReadSuccess`) implement
  `IPlatformSellerRepository` ของ tenant — ไม่มี setting = `null`

### Backend — tenant

- contract `server/tenant/domain/contracts/platformSeller.repository.ts` → `ISellerProfileRepository.findSellerProfile(): Promise<SellerProfile | null>`
- domain service `domain/services/planReceipt.service.ts` (pure):
  - `formatReceiptNo(n)` → `RC` + `lpad(6)` ไม่ตัดหลัก
  - `assertSellerComplete(profile)` → `SellerProfileIncompleteError`
  - `buildReceiptSnapshot({seller, buyer, purchase, period, paidAt})` → DTO ที่จะเขียนลง DB
- `TenantPlanPurchaseApproveOrchestrator`:
  1. หา purchase + ตรวจ PENDING (เดิม)
  2. **ใหม่:** อ่านผู้ขาย (Public Service) → `assertSellerComplete`; อ่านชื่อเจ้าของ (`IProfileContactRepository`) — ก่อนเปิด transaction (อ่านข้าม domain ใน tx
     ไม่ได้และไม่ควรถือ lock ระหว่าง call)
  3. `approvePlanPurchase(id, reviewerId, receiptDraft)` — repository ใน `tx` เดียวกัน: claim → คำนวณช่วงวันที่ → อัปเดต Tenant →
     **เขียน `periodStart/periodEnd` ลงใบ** → `counter.update({lastNo: {increment: 1}})` → `receipt.create(...)` → คืน `{currentPeriodEnd, receiptNo}`
  4. publish `PlanPurchaseReviewedEvent` (เดิม)
- `periodStart` = RENEWAL: `max(วันสิ้นสุดเดิม, now)`; NEW/UPGRADE: `now` — ให้ `computeNextPeriodEnd` คืนทั้งคู่ (ฟังก์ชันเดียว ไม่คำนวณซ้ำ 2 ที่)
- use case ใหม่ (เขียนมือ — `gen:usecase` ไม่เขียนทับ spec ที่เขียนก่อน):
  - `tenant-plan-receipt-read` (owner, tenant-scoped ผ่าน workSpaceId เหมือน PO, คืนใบล่าสุด + ใบที่ void แล้ว) — read
  - `tenant-plan-receipt-void` (admin, reason 1-500 ตัวอักษรหลัง trim) — mutation, `logAuditSuccess` (entityId = receipt id, ไม่ log ชื่อ)
  - `tenant-plan-receipt-reissue` (admin, ใบเดิมต้อง void แล้วและ PO ยัง APPROVED) — mutation
  - `tenant-plan-receipt-admin-list` (admin ดูใบทั้งหมดของใบสั่งซื้อ ใบล่าสุดก่อน) — read
- `PlanOrderDetail` เพิ่ม: `seller`, `buyer {dormName, ownerName}`, `periodStart`, `periodEnd`, `fromPeriodEnd`, `paymentMethod`, `activeReceiptNo`
- actions: `tenantPlanReceiptRead.action.ts` (`purchase_plan`), `adminTenantPlanReceipt{List,Void,Reissue}.action.ts` (`getPlatformAdminContext`)
- error ใหม่: `SellerProfileIncompleteError` (409), `PlanReceiptNotFoundError` (404), `PlanReceiptAlreadyVoidError` (409), `PlanReceiptActiveExistsError` (409), `PlanReceiptReissueNotAllowedError` (409)

### Frontend

- **หน้า PO** (`order-page-client.tsx`) — ส่วน "ผู้ขาย" / "ผู้ซื้อ", บรรทัดช่วงวันที่ (`periodStart`–`periodEnd` เป็นวันที่ไทย พ.ศ.; ก่อนอนุมัติ: "30 วัน
  นับจากวันที่อนุมัติ" หรือ RENEWAL "ต่อจาก {fromPeriodEnd}"), ส่วนการชำระ (วันที่แจ้งโอน, วิธีชำระ "โอนเงินผ่านธนาคาร", วันที่อนุมัติ), `orderTotal` →
  `orderTotalPaid` ("ยอดชำระแล้ว") เมื่อ `APPROVED`, ปุ่ม "ดูใบเสร็จรับเงิน" เมื่อ `APPROVED && activeReceiptNo`
- **หน้าใบเสร็จ** `app/(dashboard)/settings/plan/orders/[id]/receipt/page.tsx` (SSR) + `receipt-page-client.tsx` + component `PlanReceiptSheet.tsx` (A4, ใช้ร่วมกับฝั่ง admin):
  หัว "ใบเสร็จรับเงิน", เลขที่, วันที่ออก, ผู้ขาย (brand + ชื่อผู้ขาย + ที่อยู่ + อีเมล + LINE), ผู้ซื้อ, ตาราง 1 แถว (แผน + ช่วงวันที่ | จำนวนเงิน) +
  ส่วนลดเครดิตถ้ามี, ยอดรับชำระ (+ ตัวอักษรไทย "...บาทถ้วน"), วิธีชำระ + วันที่, อ้างอิง PO, ตรา "ยกเลิก" + เหตุผล ถ้า void — ไม่มีบรรทัดภาษีใดๆ
- **แอดมิน** `/admin/plan-purchases` — ปุ่ม "ใบเสร็จ" บนใบที่อนุมัติแล้ว → `/admin/plan-purchases/[id]/receipts` (รายการใบ + ดู `PlanReceiptSheet`, void ด้วย dialog ใส่เหตุผล,
  "ออกใบเสร็จใหม่" เมื่อทุกใบถูก void แล้ว); `/admin/payment-settings` — section ข้อมูลผู้ขาย
- **staging reset** (`scripts/staging/resetStagingPlan.ts`): `PlanPurchaseReceipt` ถูก TRUNCATE พร้อม `TenantPlanPurchase`; `PlanReceiptCounter` อยู่ใน
  `KEEP_ALWAYS` — เลขใบเสร็จไม่ย้อนกลับแม้ล้าง staging
- วันที่ไทย: helper เดียว `formatThaiDate` (`th-TH`, ปฏิทินพุทธ, timezone `Asia/Bangkok` ตายตัว — server ใน Docker เป็น UTC ห้ามพึ่ง timezone ของเครื่อง)
- i18n keys ใหม่ใน `messages/locales/th` (`content/receipt.ts` ใหม่, `order.ts`, `payment.ts`, `error/tenant.ts`)

---

## Tests

### Business rule tests

- **Rule A — เลขใบเสร็จไม่ซ้ำ ไม่ข้าม แม้อนุมัติพร้อมกัน** (`tenant.prisma.repository.int-spec.ts`, DB จริง)
  - `it('serializes concurrent approvals on the receipt counter so two transactions can never read the same number')` — เปิด 2 transaction
    แยก connection (ทั้งคู่ rollback ตอนจบ ไม่ commit อะไรลง dev): tx1 ออกเลขแล้วค้างไว้ → assert ว่า tx2 ยัง block รอ row lock (ไม่ resolve ภายใน 1 วินาที) →
    tx1 rollback → tx2 ได้เลขเดียวกับที่ tx1 เคยได้ (พิสูจน์ทั้ง "ไม่ซ้ำ" และ "rollback แล้วไม่ข้าม")
  - `it('rejects a duplicate receiptNo at the database level')` — unique index เป็นด่านสุดท้าย
  - `it('issues exactly one receipt when two admins approve the same purchase at the same time')`
  - `it('does not consume a receipt number when approval fails with PLAN_CHANGED')` / `it('rolls back the receipt number when the approval transaction fails')`
  - `it('never reuses the number of a voided receipt')`
  - `formatReceiptNo`: `it('pads to six digits and grows past RC999999 without truncating')`
- **Rule B — ใบเสร็จเกิดเฉพาะตอนอนุมัติ**
  - `it('issues a receipt in the same transaction as plan activation')`
  - `it('does not issue a receipt on reject, cancel or slip attach')`
  - `it('refuses to approve when the seller profile is incomplete and leaves the purchase PENDING')` (D5)
- **Rule C — ใบเสร็จไม่เปลี่ยนตามข้อมูลภายหลัง**
  - `it('keeps the original seller details after the seller profile is edited')`
  - `it('keeps the original dorm and owner names after the workspace and profile are renamed')`
  - `it('keeps the original plan name, period and amount after the plan price or name changes')`
  - `it('rejects any UPDATE of snapshot columns at the database level')` / `it('rejects DELETE of a receipt at the database level')`
- **Rule D — void**
  - `it('voids a receipt with a reason, keeps the row and records who and when')`
  - `it('rejects voiding without a reason or voiding twice')`
  - `it('writes an AuditLog entry for void without names or address')`
  - `it('reissues a new number referencing the voided receipt and blocks a second active receipt for the same PO')`
  - `it('leaves the tenant plan and period end unchanged when a receipt is voided')`
- **Rule E — ช่วงวันที่จริง**
  - `it('stores period start = approval time for NEW and UPGRADE')`, `it('stores period start = previous end for RENEWAL within grace')`,
    `it('period end equals Tenant.currentPeriodEnd written in the same approval')`
- **Rule F — ห้ามคำต้องห้าม**
  - component spec ของ `order-page-client` (ทุกสถานะ) และ `PlanReceiptSheet` (ปกติ/void/มีเครดิต): `it('never renders บริษัท, ใบกำกับภาษี, VAT or ภาษีมูลค่าเพิ่ม')`
  - `architecture/receiptWording.spec.ts`: สแกน i18n keys + ไฟล์ของ PO/ใบเสร็จ ว่าไม่มีคำเหล่านี้ (กันข้อความใหม่หลุดเข้ามาทีหลัง)
- **Rule G — สิทธิ์และขอบเขต**
  - `it('returns 404 for a receipt of another tenant')`, `it('hides the receipt button until the PO is approved')`, `it('only platform admins can void or reissue')`
- **Rule H — ป้ายยอด**
  - `it('labels the total ยอดชำระแล้ว after approval and ยอดที่ต้องชำระ before')`

### Wiring/plumbing tests

- orchestrator ส่ง snapshot (seller/buyer/period) เข้า repository ครบ; use case approve log `receiptNo` + `purchaseId` (ไม่มีชื่อ) ผ่าน `useCaseLogPii.spec.ts`
- PII: `toPersistence` เข้ารหัส `sellerLegalName/Address/Email/LineId`, `buyerOwnerName`; `toDomain` ถอดกลับ
- `PlatformAdminPublicService.findSellerProfile` ผ่าน UseCase + อยู่ใน `readUseCaseLogging.spec.ts`; ไม่ cache (`publicServiceCache.spec.ts`)
- `formatThaiDate` ให้วันเดียวกันที่ 23:30 น. เวลาไทย ไม่ว่า `TZ` ของ process จะเป็นอะไร
- staging reset: counter ไม่ถูก TRUNCATE, ใบเสร็จถูก TRUNCATE (`resetStagingPlan.spec.ts`)

### E2E

- `e2e/plan-purchase/planPurchase.e2e-spec.ts` (อยู่ใน project `plan-purchase` ของทั้ง `pnpm test:e2e` และ `make e2e-prodlike` 2 replica — ไม่แนบสลิปเพิ่ม
  เพราะ limit 10/ชม.): หลังอนุมัติ หน้า PO แสดง "ยอดชำระแล้ว" + ช่วงวันที่จริง + วิธีชำระ → ปุ่ม "ดูใบเสร็จรับเงิน" → ใบเสร็จมีเลข `RC` ตรงกับแถวใน DB,
  ผู้ขาย/ผู้ซื้อ/แผน/ช่วงวันที่/ยอด/อ้างอิง PO ตรงกับ DB, ไม่มีคำต้องห้ามทั้งใบเสร็จและหน้า PO
- `e2e/support/planReceipt.ts`: เติมข้อมูลผู้ขายทดสอบเฉพาะเมื่อ dev ยังไม่ครบ (D5) แล้วคืนค่าเดิมหลังรัน; `restorePurchaseTenant` soft-delete ใบที่มีใบเสร็จ
  (ลบไม่ได้ — trigger + FK RESTRICT) และลบจริงเฉพาะใบที่ไม่มี — ใบเสร็จทดสอบสะสมบน DB dev (ทิ้งได้)

## Verification

1. user: ตรวจ `prisma/migrations/20261121090000_plan_purchase_receipt/migration.sql` (trigger, partial index, counter seed) → `make migrate` → `make prisma-generate`
2. user: กรอกข้อมูลผู้ขายใน `/admin/payment-settings` บน dev/staging/prod ก่อนอนุมัติใบใดๆ (D5 จะบล็อกถ้ายังไม่กรอก)
3. `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm test:int` · `pnpm build` · `pnpm test:e2e` · `make e2e-prodlike`
4. manual: เปิดใบเสร็จ → พิมพ์ → บันทึกเป็น PDF บน Chrome desktop + มือถือ ตรวจฟอนต์ไทย/วันที่ พ.ศ./1 หน้า A4; แก้ข้อมูลผู้ขายแล้วเปิดใบเดิมดูว่าไม่เปลี่ยน; void แล้วตรวจตราและ AuditLog
