# แก้ตามผลตรวจ Business Rules ก่อนเปิดขาย (BR-60, 37, 25, 14, 80, 51, 40)

> **สถานะ:** ✅ Implemented (27 ต.ค. 2569) — branch `fix/business-rules-phase1` (ยังไม่ commit — รอ user review)
> `pnpm lint` / `pnpm test` ผ่าน — `tsc`/`pnpm build`/`pnpm test:int`/`pnpm test:e2e` รอ user รัน migration 2 ตัว + `make prisma-generate` ก่อน
> (Prisma client ยังไม่มี `Tenant.planPrice`) — ดู "ส่วนที่ต่างจากแผน" ท้ายไฟล์
>
> อ้างอิง: `docs/Business Rules CodeNormal Dorm (Phase 1 เปิดขาย).md`, `docs/backlog/backlog.md` § "แก้ตามผลตรวจ Business Rules (27 ต.ค. 2569)"

## บริบท/ปัญหา (trace จากโค้ดจริง)

### BR-60 — รอบบิลซ้ำในเดือนเดียวกันได้
- หน้าเว็บเรียก `invoiceBatchCreateAction({cycleMonth, cycleYear, roomIds})` เท่านั้น (`BillingPageClient.tsx:483`) — server คำนวณวันเองแล้ว
- แต่ `InvoiceBatchCreateOrchestrator` หา/สร้างรอบด้วย **วันเริ่ม+วันสิ้นสุด** (`billingCycle.prisma.repository.ts#findOrCreateForPeriod`) และวันคำนวณจาก
  `findLastBillingCycle` ที่ดูแค่รอบ **PAID** ล่าสุด → เดือนเดียวกันได้วันต่างกันตามว่ารอบไหนจ่ายแล้ว
  (ทดสอบแล้ว: วันตัดรอบ 25, ตุลาคมจ่ายครบ → ตุลาคมคำนวณได้ 26 ต.ค. → 25 ต.ค.) → เพิ่มห้องตกหล่นเข้ารอบที่จ่ายครบแล้ว = **สร้างรอบตุลาคมที่ 2** ที่ช่วงวันกลับหัว
- unique constraint เดียวคือ `@@unique([workSpaceId, startDate, endDate, dueDate])` (`billing.prisma`) ไม่กันเดือนซ้ำ และไม่สนใจ `deletedAt`
  (ลบรอบฉบับร่างแล้วสร้างใหม่วันเดียวกันชน constraint)
- `billingCycleGenerateAction` รับวันจาก client ตรงๆ (`BillingCycleGenerateSchema`) และ **ไม่มี UI เรียก** — dead code ที่เป็นช่องโหว่

### BR-37 — ซื้อแผนเล็กกว่าการใช้งานจริงได้
- `TenantPlanQuoteOrchestrator` / `TenantPlanPurchaseOrchestrator` เช็คแค่ `evaluatePlanChange` (ราคา/ประเภท) ไม่มีที่ไหนเทียบจำนวนห้อง/หอ/ผู้ใช้กับโควตาแผนปลายทาง
  → หอ 18 ห้องที่รอบหมดแล้วซื้อ Basic (10 ห้อง) ได้; trial (ห้องไม่จำกัด) 30 ห้องซื้อ Basic ได้

### BR-25 — ยกเลิกใบที่แนบสลิปแล้วได้
- `tenantPlanPurchaseCancel.orchestrator.ts` ยอมทั้ง `AWAITING_PAYMENT` และ `PENDING` (แนบสลิปแล้ว รอตรวจ) — กติกาบอกยกเลิกได้เฉพาะก่อนแนบสลิป

### BR-14 — ต่ออายุใช้ราคาปัจจุบันของแผน
- `evaluatePlanChange` RENEWAL คืน `amountDue: target.price` = `Plan.price` ปัจจุบัน — `Tenant` ไม่มี field เก็บราคาที่ลูกค้าซื้อ

### BR-80 — แผน Reference ตั้งไม่ตรง
- `prisma/seed.ts`: Reference `billingPeriodDays: 30`, ไม่มี FeatureLimit ห้อง/หอ (= ไม่จำกัด), ผู้ใช้ 3
- `TenantPlanUpdateOrchestrator` (ทางตั้งแผนให้ tenant ฝั่งแอดมิน ยังไม่มี UI — APP-08) ตั้ง `currentPeriodEnd: null` ให้แผน non-purchasable = ไม่หมดอายุ และไม่จำกัดจำนวนหอ Reference

### BR-51 — คำเตือนตั้งอัตราอย่างเดียว
- คำเตือน **มีแล้ว** ใน APP-04a: `app/(dashboard)/settings/utility-rates/components/UtilityRateCoverageWarning.tsx` (+ spec)
- **แก้ไขหลัง trace ระหว่าง implement:** การบล็อก `MeterUtilityRateNotConfiguredError` มีแค่ทางเพิ่มมิเตอร์จากหน้าแก้บิล (`meterRecordCreateForInvoice`)
  — ทางจดมิเตอร์หลัก `meterRecordCreate.orchestrator.ts` ใช้ `utilityPriceMap.get(type) ?? cmd.unitPrice` = **ใช้ราคาที่หน้าเว็บส่งมา** เมื่อไม่มีอัตรา
  (หน้าเว็บส่ง "0" หรือราคาครั้งล่าสุด) → จดได้และราคามาจาก client

### BR-40 — ข้ามการตั้งค่าครั้งแรกได้ที่ server
- กันแค่ `app/(dashboard)/(protected)/layout.tsx` (redirect `/settings`) — `meterRecordCreateAction`, `invoiceBatchCreateAction`, `invoiceRegenerateAction`
  ไม่เช็ค checklist → เรียก action ตรงได้แม้ยังไม่มีช่องทางรับเงิน/ข้อมูลหอ

## แนวทางแก้ไข

### 1. BR-60 (billing)
- **Repository** (`IBillingCycleRepository`):
  - `findByMonth(workSpaceId, cycleMonth, cycleYear)` — รอบที่ยังไม่ลบของเดือนนั้น
  - `findPreviousCycle(workSpaceId, cycleMonth, cycleYear)` — รอบล่าสุดที่**ก่อน**เดือนนั้น ทุกสถานะ (แทน `findLastBillingCycle` ที่ดูแค่ PAID)
  - `findOrCreateForMonth(workSpaceId, cycleMonth, cycleYear, period, actorId)` — หาด้วยเดือนก่อน ไม่มีค่อยสร้าง; ชน unique (P2002, คำขอพร้อมกัน) → อ่านแถวที่ชนะกลับมา
  - ลบ `findByCyclePeriod`, `findOrCreateForPeriod`, `findLastBillingCycle`
- **`InvoiceBatchCreateOrchestrator`** — มีรอบของเดือนแล้วใช้รอบนั้น (วันไม่ถูกคำนวณใหม่); ยังไม่มี → คำนวณวันจากรอบก่อนหน้า (`BillingPeriodCalculationService` เดิม)
- **`BillingCyclePeriodPreviewOrchestrator`** — มีรอบแล้วคืนวันของรอบนั้น; ไม่มี → คำนวณแบบเดียวกับตอนสร้าง (preview = สิ่งที่จะสร้างจริง)
- **ลบ** `billingCycleGenerate` (action/usecase/orchestrator/specs + container) — ไม่มี UI เรียก และรับวันจาก client
- **Migration** (raw SQL — Prisma ไม่รองรับ partial unique ตาม pattern `20261020120000_room_name_partial_unique`):
  ลบ `BillingCycle_workSpaceId_startDate_endDate_dueDate_key` แล้วสร้าง
  `UNIQUE ("workSpaceId","cycleMonth","cycleYear") WHERE "deletedAt" IS NULL` (มี query ตรวจแถวซ้ำก่อน deploy ในไฟล์)
- วันตัดรอบเปลี่ยนกลางเดือน → รอบที่มีอยู่แล้วไม่เปลี่ยนวัน มีผลกับรอบใหม่เท่านั้น (และ C2 ล็อกการเปลี่ยนวันตัดรอบหลังออกบิลอยู่แล้ว)

### 2. BR-37 (tenant + rooms + users)
- **Domain service** `planQuotaFit.service.ts` (pure): `findQuotaOverages(usage, limits)` → `[{feature: 'rooms'|'workspaces'|'users', current, limit}]` (limit `null` = ไม่จำกัด)
- `PlanChangeQuote` เพิ่ม `{allowed: false; reason: 'OVER_QUOTA'; overages}` — quote/purchase เรียก `evaluatePlanChange` แล้ว ถ้า allowed แต่ใช้เกินโควตา → OVER_QUOTA
- `TenantPlanPurchaseOrchestrator` → `PlanQuotaExceededError` (`error.tenant.planQuotaExceeded`)
- **การนับ:** หอ = `workSpaceRepository.countByTenantId` (tenant เอง); ห้อง = `RoomPublicService.countByTenantId` (usecase ใหม่ `room-count-by-tenant`);
  ผู้ใช้ = `ProfilePublicService.countSeatsByTenantId` (usecase ใหม่ `membership-count-seats`, ใช้ `countDistinctProfilesByTenantId` เดิม) — contract ใหม่ฝั่ง tenant
  `domain/contracts/tenantUsage.repository.ts`
- **โควตาแผนปลายทาง:** repository ใหม่ `findPlanLimitsForTenant(workSpaceId, planId)` = override ของ tenant (ถ้ามีค่า) มาก่อนโควตาแผน — กติกาเดียวกับ `TenantLimitEvaluationService`
- **UI** `plan-page-client.tsx#blockedReasonText` — OVER_QUOTA แสดง "ใช้งานเกินโควตาของแผนนี้: ห้อง 18/10 — ลดให้อยู่ในโควตาก่อน"

### 3. BR-25 (tenant)
- `TenantPlanPurchaseCancelOrchestrator` ยกเลิกได้เฉพาะ `AWAITING_PAYMENT`; `PENDING` → `TenantPlanPurchaseNotPendingError` (ข้อความเดิม "ถูกตรวจสอบ แนบสลิป หรือยกเลิกไปแล้ว")
- ไม่มีใบ PENDING ที่ถูกยกเลิกแล้ว → event `PlanPurchaseCanceledEvent` (แจ้งแอดมิน) ไม่มีทางเกิด: ลบ publish + `eventBus` ออกจาก orchestrator, ลบ subscription/handler
  ของ event นี้ (dead code)
- `cancelPlanPurchase(purchaseId, actorId)` — เงื่อนไข status คงที่ `AWAITING_PAYMENT`
- UI: ปุ่มยกเลิกแสดงเฉพาะใบ "รอชำระ"

### 4. BR-14 (tenant)

> **Addendum 6 พ.ย. 2569:** ราคาต่ออายุ = `min(ราคาที่ล็อก, ราคาปัจจุบัน)` — แผนลดราคาแล้วลูกค้าเดิมไม่จ่ายแพงกว่าลูกค้าใหม่ ดู `docs/feature/tenant/plan-price-charm-2026-11.md` D1
- `Tenant.planPrice Decimal? @db.Decimal(10,2)` — ราคาต่อรอบที่ลูกค้าซื้อแผนปัจจุบัน (null = ยังไม่เคยจ่าย/แผน internal) — migration เพิ่มคอลัมน์ ไม่มี backfill (ยังไม่มีลูกค้าจ่ายเงิน)
- `approvePlanPurchase` ตั้ง `planPrice = TenantPlanPurchase.listPrice` ของใบที่อนุมัติ; `updatePlan` (แอดมินตั้งแผนเอง) ล้างเป็น null
- **Pure:** `evaluatePlanChange` รับ `current.lockedPrice` — RENEWAL ที่ยังไม่พ้นช่วงผ่อนผัน (`now < currentPeriodEnd + 3 วัน`) คิด `lockedPrice`; พ้นแล้ว/ไม่มี → ราคาปัจจุบัน
  ส่วนลดอัปเกรดคิดจากราคาที่จ่ายจริง (`lockedPrice ?? price`)
- `TenantSummary` เพิ่ม `planPrice`; quote/purchase ส่งเข้า `evaluatePlanChange` — ใบสั่งซื้อ snapshot `listPrice` = ราคาที่ล็อก

### 5. BR-80 (tenant + seed)
- Seed: Reference `billingPeriodDays: 365`, FeatureLimit ห้อง 100 / หอ 5 / ผู้ใช้ 10 — แก้ `prisma/seed.ts` + สคริปต์ idempotent `prisma/seed-reference-plan-phase1.ts` ให้ user รันเอง
- `TenantPlanUpdateOrchestrator`: แผน Reference → รอบ = `plan.billingPeriodDays` (12 เดือน มีวันหมดอายุ); tenant ที่ใช้ Reference อยู่ (ไม่นับตัวเอง) ≥ 10 → `ReferencePlanCapReachedError`
  (`REFERENCE_PLAN_TENANT_CAP = 10`) — repository `countTenantsOnPlan(planId, excludeTenantId)`

### 6. BR-51 (meter)
- `MeterRecordCreateOrchestrator` — ประเภทใดในคำขอที่ไม่มีอัตรา → `MeterUtilityRateNotConfiguredError` ทั้งคำขอ (ไม่บันทึกอะไรเลย) และไม่ใช้ `cmd.unitPrice` อีก
- ผูก test เดิมของ `UtilityRateCoverageWarning` เข้ารหัส BR-51

### 7. BR-40 (billing + meter)
- **billing:** `SetupCompleteGuard.assertComplete(workSpaceId)` (`applications/setup-complete-guard/`) อ่าน checklist **สด** (`OnboardingChecklistReadOrchestrator` ตัวไม่ห่อ cache — guard ห้ามอ่าน cache ตาม
  `docs/fix/cache/a2-uncache-guard-reads.md`) → `BillingSetupIncompleteError` — ใช้ใน `InvoiceBatchCreateOrchestrator`, `InvoiceRegenerateOrchestrator`
- **meter:** contract `domain/contracts/setupStatus.repository.ts` `isSetupComplete(workSpaceId)` ← `BillingConfigPublicService.isSetupComplete` (usecase ใหม่ `onboarding-setup-complete-read`,
  read → `logReadSuccess`) → `MeterRecordCreateOrchestrator` throw `MeterSetupIncompleteError` ก่อนเขียน
- ข้อความ `error.billing.setupIncomplete` / `error.meter.setupIncomplete`: "ตั้งค่าหอพักให้ครบทุกขั้นก่อน จึงจะจดมิเตอร์และออกบิลได้"

## ไม่อยู่ในขอบเขต
- `InvoiceBatchCreateOrchestrator` ตั้ง `dueDate = วันที่สร้างรอบ` → บิลที่ยังไม่จ่ายนับเป็น "ค้างชำระ" ตั้งแต่วันถัดไป (BR-65) — แก้แล้วใน `docs/fix/billing/due-date-plus-ten-days.md`
- ตรวจโควตาซ้ำตอนแอดมินอนุมัติ (ใช้งานอาจเพิ่มระหว่างรอตรวจ) — ตอนนี้เช็คตอนออกใบ

## Tests

### Business rule tests
- **BR-60** (`invoiceBatchCreate.orchestrator.spec.ts`, `billingCyclePeriodPreview.orchestrator.spec.ts`, `billingCycleMonthUnique.int-spec.ts`)
  - `it('BR-60: adding a missed room to a fully paid month reuses that month\'s cycle instead of creating a second one')`
  - `it('BR-60: a new month starts the day after the previous cycle ends, whatever that cycle\'s status')`
  - `it('BR-60: preview shows the existing cycle\'s dates when the month already has one')`
  - int: `it('BR-60: the database rejects a second live cycle for the same dorm and month, but allows one after the first is deleted')`
- **BR-37** (`planQuotaFit.service.spec.ts`, `tenantPlanPurchase.orchestrator.spec.ts`, `tenantPlanQuote.orchestrator.spec.ts`)
  - `it('BR-37: lists every quota the current usage exceeds on the target plan')`, `it('BR-37: unlimited quotas never overflow')`
  - `it('BR-37: refuses an order for a plan smaller than current usage and creates nothing')`
  - `it('BR-37: the quote says which quota is over and by how much')`
- **BR-25** (`tenantPlanPurchaseCancel.orchestrator.spec.ts`)
  - `it('BR-25: cannot cancel an order once a slip is attached — it waits for review')`
  - `it('BR-25: cancels an order that has no slip yet')`
- **BR-14** (`planChangePricing.service.spec.ts`)
  - `it('BR-14: renewing the same plan charges the price the customer bought at, even after the list price rises')`
  - `it('BR-14: renewing during grace still keeps the locked price')`, `it('BR-14: letting the plan lapse past grace loses the locked price')`
  - `it('BR-14: an upgrade credits the unused days at the price actually paid')`
- **BR-80** (`tenantPlanUpdate.orchestrator.spec.ts`, `prisma/planCatalog.spec.ts`)
  - `it('BR-80: a Reference tenant gets a 12-month period that expires')`, `it('BR-80: refuses an 11th Reference tenant')`
  - `it('BR-80: Reference allows 100 rooms, 5 dorms and 10 users')`
- **BR-51** (`meterRecordCreate.orchestrator.spec.ts`, `meterRecordCreate.int-spec.ts`, `UtilityRateCoverageWarning.spec.tsx`)
  - `it('BR-51: refuses to record a meter type that has no rate set, and saves nothing')`
  - `it('BR-51: a batch mixing a rated type and an unrated type is refused as a whole')`
- **BR-40** (`setupCompleteGuard.service.spec.ts`, `invoiceBatchCreate`/`invoiceRegenerate`/`meterRecordCreate` orchestrator specs)
  - `it('BR-40: refuses to bill a dorm whose setup is incomplete, and writes nothing')`
  - `it('BR-40: refuses to record meters for a dorm whose setup is incomplete')`

### Wiring/plumbing tests
- `RoomPublicService.countByTenantId`, `ProfilePublicService.countSeatsByTenantId`, `BillingConfigPublicService.isSetupComplete` ส่ง argument ถูก
- repository: `findOrCreateForMonth` (P2002 → อ่านซ้ำ), `approvePlanPurchase` ตั้ง `planPrice`, `findPlanLimitsForTenant` (override มาก่อน)
- `architecture/readUseCaseLogging.spec.ts` เพิ่ม read usecase ใหม่ 3 ตัว

## Verification
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e`
- **user รันเอง:** `make migrate-create` ไม่ต้อง (migration เขียนให้แล้ว: `20261027120000_billing_cycle_month_unique`, `20261027130000_tenant_plan_price`)
  → `make migrate` → `make prisma-generate` → `pnpm exec tsx prisma/seed-reference-plan-phase1.ts`
- Manual: เพิ่มห้องตกหล่นเข้ารอบที่จ่ายครบแล้ว → ไม่เกิดรอบที่ 2; หอ 18 ห้อง (รอบหมด) เลือก Basic → ปุ่มซื้อถูกบล็อกพร้อมเหตุผล; แนบสลิปแล้วไม่มีปุ่มยกเลิก;
  หอที่ตั้งค่าไม่ครบเรียกจดมิเตอร์ → error

## ส่วนที่ต่างจากแผน (ตามที่ implement จริง)
- **BR-51 แก้โค้ด** (แผนเดิมว่าไม่ต้องแก้) — ดู "บริบท/ปัญหา" ด้านบน: ทางจดมิเตอร์หลักไม่บล็อกและใช้ราคาจาก client; ตอนนี้บล็อกทั้งคำขอ
- **BR-37** — โควตาเช็คผ่าน `PlanQuotaFitChecker` (`server/tenant/applications/plan-quota-fit/`) ที่ quote และ purchase ใช้ร่วมกัน; `tenantId` มาจาก
  `getAuthorizedActionContext()` ใส่ลง command (ไม่ resolve จาก workspace ใน orchestrator); `findPlanLimitsForTenant(tenantId, planId)` รับ `tenantId`
  (แผนเขียน `workSpaceId`); เช็คเฉพาะการเปลี่ยนแผน (NEW/UPGRADE) — **ต่ออายุแผนเดิม (RENEWAL) ไม่เช็คโควตา** (user ตัดสินหลัง E2E พบ tenant ที่ใช้เกิน
  โควตาแผนเดิมต่ออายุไม่ได้: ต่ออายุไม่ใช่การเปลี่ยนแผน และไม่ควรล็อกลูกค้าเดิมออกจนหมดอายุ); ถ้าแผนปลายทางไม่จำกัดทุกโควตา ข้ามการนับ
- **BR-25** — นอกจาก orchestrator/UI ปุ่มในประวัติและ notice แล้ว หน้าใบสั่งซื้อ (`orders/[id]/order-page-client.tsx`) ก็ซ่อนปุ่มยกเลิกของใบ PENDING ด้วย;
  ลบ `PlanPurchaseCanceledEvent` + `PlanPurchaseCanceledHandler` (+ spec) ทั้งหมด; ข้อความใน dialog ยกเลิกตัด "หากแนบสลิปแล้ว…" ออก
- **BR-14** — `TenantSummary.planPrice` เป็น optional (`planPrice?: number | null`) เพื่อไม่ต้องแก้ mock summary ทุกตัว; ใบต่ออายุ snapshot
  `listPrice = amountDue` (= ราคาที่ล็อก) ใบเปลี่ยนแผน snapshot ราคาปัจจุบันของแผนใหม่; หน้ายืนยันราคาแสดงบรรทัด "ราคาเดิมที่คุณซื้อไว้" เมื่อยอดต่ออายุ
  ไม่เท่าราคาแผน; ส่วนลดอัปเกรดและการเทียบอัตรา (กันดาวน์เกรด) ใช้ราคาที่จ่ายจริงทั้งคู่; ไม่มี int-spec ของ `approvePlanPurchase`
  (เปิด `$transaction` เองจึงรันใน transaction ที่ rollback ไม่ได้) — unit spec ครอบแทน
- **BR-80** — ค่าแผน Reference ย้ายไป `prisma/planCatalog.ts` (`REFERENCE_PLAN`, `referencePlanRow`, `referencePlanLimitRows`) ใช้ทั้ง `seed.ts` และสคริปต์
  phase; เพดาน/ID อยู่ที่ `server/tenant/domain/services/referencePlan.policy.ts`; error `ReferencePlanCapReachedError` (409); สคริปต์ไม่แตะ tenant ที่ใช้
  Reference อยู่แล้ว (วันหมดอายุ `null` เดิมคงไว้จนกว่าแอดมินจะตั้งแผนให้ใหม่) แค่พิมพ์จำนวน; แผน internal อื่น (ไม่ใช่ Reference) ยังไม่หมดอายุเหมือนเดิม
- **BR-40** — checklist สดมาจาก factory `createOnboardingChecklistReader()` ใน `server/billing/di/onboardingChecklist.container.ts` (ตัวที่หน้าเว็บอ่านยังห่อ
  cache เหมือนเดิม) ใช้ทั้ง `invoice.container.ts` และ `billingConfigPublic.container.ts`; status 403
- **BR-60** — `persistGeneration` (+ helper) ไม่มีผู้เรียกแล้วหลังลบ `billingCycleGenerate` แต่ยังคงไว้ (helper มี test ใน `billingCycle.deferredCarryOver.spec.ts`)
  — ลบเป็นงานแยก

