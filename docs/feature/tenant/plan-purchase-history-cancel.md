# Feature: ประวัติการซื้อแผน + ยกเลิกรายการที่รอตรวจสอบ (Plan Purchase History & Cancel)

> **สถานะ:** ✅ **Implemented (TDD) 2026-09-28 — ยังไม่ commit (รอ user review)** — spec เขียนก่อน confirm red แล้วค่อยเขียนโค้ดทุก layer;
> `pnpm test` 1674/1675 ผ่าน (ที่ fail 1 ตัวคือ `tenantSummaryRead.orchestrator.spec.ts` ซึ่ง fail อยู่แล้วก่อนงานนี้ — hardcode
> `currentPeriodEnd` 2026-10-01 ที่ตอนนี้เหลือ 3 วันจึงมี notice `PLAN_ENDING` ไม่เกี่ยวกับงานนี้), `pnpm lint` 0 errors (warning เดิม 34),
> user รัน migration + `make prisma-generate` แล้ว → `tsc --noEmit` ไม่มี error ใน source (error ที่เหลืออยู่ใน spec เดิมเท่านั้น) และ
> `pnpm build` ผ่าน; manual verification ยังไม่ครบ (ยังไม่ได้ทดสอบส่ง email จริง)
>
> Decision ที่ user ตอบ open questions แล้ว (2026-09-28):
> 1. ประวัติให้เห็นเฉพาะ OWNER (`purchase_plan`)
> 2. Owner เปิดดูสลิปของตัวเองจากประวัติได้ (signed URL แบบ tenant-scoped, sign ตอนกดดูเท่านั้น)
> 3. แจ้ง platform admin ทาง email เมื่อ owner ยกเลิก (`PlanPurchaseCanceledEvent` ผ่าน notification layer เดิม)
> 4. Migrate `/settings/plan` เป็น SSR-first ในงานนี้เลย
>
> ต่อยอดจาก `plan-purchase-admin-confirmation.md` (ซื้อแผน = `PENDING` รอ platform admin) และ `plan-change-pricing.md`
> (`kind`/`creditAmount`/`fromPlanId`)

## บริบท/ปัญหา

Trace จากโค้ดจริง:

- หน้า `/settings/plan` (`app/(dashboard)/settings/plan/page.tsx`) เห็นแค่ **รายการซื้อล่าสุดรายการเดียว** ผ่าน
  `tenantPlanPurchaseLatestReadAction` → `TenantPrismaRepository.findLatestPlanPurchaseByWorkSpaceId`
  (`server/tenant/infrastructure/prisma/tenant.prisma.repository.ts:246-265`, `findFirst ... orderBy createdAt desc`)
  — ไม่มีทางดูว่าเคยซื้อ/ต่ออายุ/อัปเกรดอะไรไปบ้าง ยอดเท่าไร ถูกปฏิเสธเพราะอะไร (เห็นแค่เหตุผลของรายการล่าสุดใน
  `PlanPurchaseStatusNotice.tsx`)
- `PlanPurchaseLatest` (`server/tenant/domain/repositories/tenant.repository.ts`) มีแค่ `id/status/planName/rejectReason/createdAt`
  ไม่มียอดเงิน/ประเภท (`kind`)/ส่วนลด (`creditAmount`) ทั้งที่ข้อมูลอยู่ในแถว `TenantPlanPurchase` ครบแล้ว
- **Owner ยกเลิกรายการที่ส่งไปแล้วไม่ได้เลย** — ถ้าส่งสลิปผิดใบ/เลือกแผนผิด ต้องรอ admin reject อย่างเดียว เพราะ:
    - `TenantPlanPurchaseOrchestrator` block การซื้อซ้ำด้วย `hasPendingPlanPurchase` → `TenantPlanPurchasePendingExistsError`
      (`tenant.prisma.repository.ts:158-168`)
    - หน้า plan disable ทุกปุ่มเมื่อ `latestPurchase?.status === 'PENDING'` (`page.tsx`, `hasPendingPurchase`)
    - `enum PlanPurchaseStatus` (`prisma/schema/tenant.prisma`) มีแค่ `PENDING/APPROVED/REJECTED` ไม่มีสถานะ "ยกเลิก"
- Transition ของแถวการซื้อทุกตัวในปัจจุบันเป็น **conditional update บน `status: 'PENDING'`** อยู่แล้ว
  (`approvePlanPurchase` `:215-219`, `rejectPlanPurchase` `:238-244`) — ถ้าการยกเลิกใช้ pattern เดียวกัน race ระหว่าง owner
  กดยกเลิก กับ admin กด approve/reject จะมีผู้ชนะคนเดียวเสมอ โดยไม่ต้องแก้ approve/reject เลย (อีกฝั่งได้
  `TenantPlanPurchaseNotPendingError` 409 ตามเดิม)

## ขอบเขต (Scope)

- ✅ Owner (permission `purchase_plan`) เห็น **ประวัติการซื้อทั้งหมดของ tenant** ในหน้า `/settings/plan` (แบ่งหน้า เรียงล่าสุดก่อน)
- ✅ Owner **ยกเลิกรายการที่ยัง `PENDING`** ได้ → สถานะ `CANCELED` แล้วซื้อใหม่ได้ทันที
- ✅ Owner **เปิดดูสลิปของรายการตัวเอง** จากประวัติ (ทุกสถานะ)
- ✅ **แจ้ง platform admin ทาง email** เมื่อ owner ยกเลิก
- ✅ หน้า admin `/admin/plan-purchases` มี tab "ยกเลิกแล้ว" (จำเป็นเพราะ type `PlanPurchaseStatusValue` ขยาย)
- ❌ ยกเลิกรายการที่ `APPROVED` แล้ว (= ขอคืนเงิน/ยกเลิก subscription) — คนละเรื่อง ต้องมีนโยบาย refund ก่อน
- ❌ แจ้ง owner ทาง email เมื่อยกเลิกเอง (owner เป็นคนกดเอง เห็นผลบนหน้าจออยู่แล้ว)

## Business rules

- **Rule A — ยกเลิกได้เฉพาะ `PENDING`:** `APPROVED`/`REJECTED`/`CANCELED` ยกเลิกไม่ได้ → `TenantPlanPurchaseNotPendingError` (409)
- **Rule B — race กับ admin มีผู้ชนะคนเดียว:** ยกเลิกเป็น conditional `updateMany where {id, status: 'PENDING'}` — ถ้า admin
  approve/reject ไปก่อน (count 0) ต้อง throw `TenantPlanPurchaseNotPendingError` ไม่ใช่ถือว่าสำเร็จ; ถ้า owner ยกเลิกก่อน admin จะได้
  409 จาก approve/reject เดิม **และ Tenant ต้องไม่ถูก activate**
- **Rule C — tenant-scoped:** owner ยกเลิก/เห็นได้เฉพาะรายการของ tenant ตัวเอง (resolve tenant จาก `workSpaceId` ของ session ไม่รับ
  `tenantId` จาก client) — รายการของ tenant อื่นตอบ `TenantPlanPurchaseNotFoundError` (404) ไม่บอกว่ามีอยู่จริง
- **Rule D — ยกเลิกแล้วซื้อใหม่ได้:** หลังยกเลิก `hasPendingPlanPurchase` ต้องเป็น `false` (ไม่ต้องแก้ query เดิม เพราะนับเฉพาะ
  `PENDING` อยู่แล้ว — แต่ต้องมี test คุ้มครอง)
- **Rule E — ยกเลิกไม่แตะ Tenant และไม่ลบสลิป:** แผน/สถานะ/`currentPeriodEnd` ของ tenant ไม่เปลี่ยน; ไฟล์สลิปเก็บไว้เป็นหลักฐาน
  (เหตุผลเดียวกับ reject)
- **Rule F — บันทึกผู้ยกเลิก:** เก็บ `canceledBy` (profileId) + `canceledAt` แยกจาก `reviewedBy/reviewedAt` (ซึ่งหมายถึง platform
  admin เท่านั้น — ห้ามปน)
- **Rule G — ประวัติไม่รั่วข้อมูลภายใน:** item ที่คืนให้ owner ไม่มี `slipPath/slipBucket/reviewedBy/submitterProfileId/tenantName`
  มีแค่ข้อมูลที่ owner ควรเห็น (แผน, ประเภท, ยอดโอน, ส่วนลด, ระยะเวลา, สถานะ, วันที่, เหตุผลที่ปฏิเสธ)
- **Rule I — ดูสลิปได้เฉพาะของ tenant ตัวเอง:** client ส่งแค่ `purchaseId` (ไม่มี path/bucket จาก client) → server หาแถวแบบ
  tenant-scoped (Rule C) แล้ว sign `slipPath` ใน `slipBucket` ของแถวนั้นเอง อายุสั้น (5 นาที) — sign ตอนกดดูเท่านั้น ไม่ sign ทั้งหน้าประวัติ
  (ไม่ต้องยิง storage ทุกครั้งที่เปิดหน้า และลิงก์ในหน้าไม่หมดอายุค้าง); sign ไม่สำเร็จ → `TenantPlanPurchaseSlipUnavailableError`
- **Rule J — แจ้ง admin เมื่อยกเลิก แต่แจ้งไม่สำเร็จไม่ทำให้ยกเลิกล้ม:** publish `PlanPurchaseCanceledEvent` **หลัง** ยกเลิกสำเร็จเท่านั้น
  (แพ้ race = ไม่ publish) ผ่าน `publishSafely`; handler ห้าม throw (pattern เดียวกับ `PlanPurchaseSubmittedHandler`) — ไม่มี admin
  ในระบบ = ไม่ส่ง
- **Rule H — permission:** cancel, history และดูสลิป ใช้ `purchase_plan` (OWNER เท่านั้นตาม seed) — ประวัติมียอดเงินที่ tenant จ่าย
  platform ซึ่งไม่ใช่ข้อมูลที่ OPERATOR/USER ควรเห็น (ต่างจาก `tenantPlanPurchaseLatestReadAction` ที่ไม่ gate เพราะไม่มียอดเงิน)

## แนวทางแก้ไข

### 1. Prisma schema (`prisma/schema/tenant.prisma`) — user รัน migrate/generate เอง

```prisma
enum PlanPurchaseStatus {
  PENDING
  APPROVED
  REJECTED
  CANCELED // owner ยกเลิกเองก่อน admin ตรวจ — ดู docs/feature/tenant/plan-purchase-history-cancel.md

  @@schema("tenant")
}

model TenantPlanPurchase {
  // ...
  canceledBy String?   @db.Uuid // profileId ของ owner ที่ยกเลิก (แยกจาก reviewedBy ของ admin)
  canceledAt DateTime?
  @@index([tenantId, createdAt]) // query ประวัติต่อ tenant เรียงล่าสุดก่อน
}
```

User รัน: `make migrate-dev name=add_plan_purchase_cancel` แล้ว `make prisma-generate` — **ไม่ต้อง backfill** (แถวเดิมไม่มีแถวไหน
เป็น CANCELED และคอลัมน์ใหม่ nullable)

### 2. Backend — `server/tenant`

**Domain (`domain/repositories/tenant.repository.ts`)**

```ts
export type PlanPurchaseStatusValue = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELED';

// แถวประวัติสำหรับ owner — ไม่มีข้อมูลภายใน (slip path, reviewer, submitter) ตาม Rule G
export interface PlanPurchaseHistoryItem {
    id: string;
    planName: string;
    fromPlanName: string | null;
    kind: PlanChangeKind;
    amount: number;
    creditAmount: number;
    billingPeriodDays: number;
    status: PlanPurchaseStatusValue;
    rejectReason: string | null;
    createdAt: Date;
    reviewedAt: Date | null;
    canceledAt: Date | null;
}

interface ITenantRepository {
    // ...
    // tenant-scoped: คืน null ถ้าไม่มีหรือเป็นของ tenant อื่น (Rule C)
    findPlanPurchaseByWorkSpaceId(workSpaceId: string, purchaseId: string): Promise<PlanPurchaseRecord | null>
    // PENDING → CANCELED แบบ conditional (Rule B) ไม่แตะ Tenant (Rule E) — false ถ้าแถวไม่ใช่ PENDING แล้ว
    cancelPlanPurchase(purchaseId: string, actorId: string): Promise<boolean>
    listPlanPurchaseHistoryByWorkSpaceId(workSpaceId: string, query: { skip: number; take: number }): Promise<{
        items: PlanPurchaseHistoryItem[]; total: number;
    }>
}
```

**Infrastructure (`infrastructure/prisma/tenant.prisma.repository.ts`)**

- `findPlanPurchaseByWorkSpaceId`: `findFirst({where: {id, deletedAt: null, tenant: {workspaces: {some: {id: workSpaceId}}}}, include: PURCHASE_INCLUDE})`
  → `toPurchaseRecord`
- `cancelPlanPurchase`: `updateMany({where: {id, status: 'PENDING', deletedAt: null}, data: {status: 'CANCELED', canceledBy: actorId, canceledAt: new Date()}})`
  → `count > 0` (pattern เดียวกับ `rejectPlanPurchase`)
- `listPlanPurchaseHistoryByWorkSpaceId`: resolve `tenantId` จาก workspace (แบบเดียวกับ `findLatestPlanPurchaseByWorkSpaceId`)
  แล้ว `Promise.all([findMany({where, select: {...เฉพาะ field ของ PlanPurchaseHistoryItem, plan/fromPlan name}, orderBy: {createdAt: 'desc'}, skip, take}), count({where})])`
  — `select` แทน `include` เพื่อไม่ดึงข้อมูลภายในขึ้นมาเลย (Rule G), แปลง `Decimal` → `number` ที่นี่

**Storage contract** — ใช้ `IStorageRepository.createSignedUrl` (`server/tenant/domain/contracts/storage.repository.ts`) ที่มีอยู่แล้ว
ไม่ต้องเพิ่ม method (`storagePublicService()` ใน `tenant.container.ts` implement อยู่แล้ว)

**Event (`domain/events/planPurchaseCanceled.event.ts`)**

```ts
export const PLAN_PURCHASE_CANCELED_EVENT = 'tenant.planPurchase.canceled';

// owner ยกเลิกรายการ PENDING เอง — ใช้แจ้ง platform admin ว่าไม่ต้องตรวจรายการนี้แล้ว
export class PlanPurchaseCanceledEvent extends DomainEvent {
    readonly eventName = PLAN_PURCHASE_CANCELED_EVENT;
    constructor(
        readonly purchaseId: string,
        readonly tenantId: string,
        readonly workSpaceNames: string[],
        readonly planName: string,
        readonly amount: number,
        readonly cancelerProfileId: string, // ระบุตัวลูกค้าด้วยคนกดยกเลิก (ชื่อ tenant เป็น 'Default' เสมอ)
    ) { super(); }
}
```

**Errors** — เพิ่ม `TenantPlanPurchaseSlipUnavailableError` (`error.tenant.planPurchaseSlipUnavailable`, 502 —
"ไม่สามารถเปิดสลิปได้ในขณะนี้ กรุณาลองใหม่") ที่เหลือใช้ของเดิม (`TenantPlanPurchaseNotFoundError`, `TenantPlanPurchaseNotPendingError`) แต่ข้อความ i18n ของ
`planPurchaseNotPending` ตอนนี้คือ "รายการนี้ถูกตรวจสอบไปแล้ว" ซึ่งไม่ถูกต้องเมื่อรายการถูกยกเลิก → เปลี่ยนเป็น
"รายการนี้ถูกตรวจสอบหรือยกเลิกไปแล้ว" (`messages/locales/th/error/tenant.ts`)

**DTO (`applications/dto/tenantPlanPurchaseHistory.dto.ts`)**

```ts
export const TENANT_PLAN_PURCHASE_HISTORY_PAGE_SIZE = 10;
export const TenantPlanPurchaseHistoryListSchema = z.object({
    workSpaceId: z.string().optional(),
    skip: z.number().int().min(0).default(0),
    take: z.number().int().min(1).max(50).default(TENANT_PLAN_PURCHASE_HISTORY_PAGE_SIZE),
});
export const TenantPlanPurchaseCancelSchema = z.object({
    workSpaceId: z.string().optional(),
    purchaseId: z.string().min(1, MessageKeyMap.validate.required),
});
export const TenantPlanPurchaseSlipReadSchema = TenantPlanPurchaseCancelSchema; // shape เดียวกัน {workSpaceId, purchaseId}
```

และเพิ่ม `'CANCELED'` ใน `TenantPlanPurchaseReviewListSchema.status` (`tenantPlanPurchaseReview.dto.ts`)

**Use cases ใหม่**

- `applications/tenant-plan-purchase-cancel/`
    - `tenantPlanPurchaseCancel.orchestrator.ts`:
      ```ts
      async execute({workSpaceId, purchaseId, actorId}) {
          const purchase = await repo.findPlanPurchaseByWorkSpaceId(workSpaceId, purchaseId);
          if (!purchase) throw new TenantPlanPurchaseNotFoundError();          // Rule C
          if (purchase.status !== 'PENDING') throw new TenantPlanPurchaseNotPendingError(); // Rule A
          const canceled = await repo.cancelPlanPurchase(purchaseId, actorId);
          if (!canceled) throw new TenantPlanPurchaseNotPendingError();        // Rule B (แพ้ race) — ไม่ publish
          await publishSafely(this.eventBus, new PlanPurchaseCanceledEvent(
              purchase.id, purchase.tenantId, purchase.workSpaceNames, purchase.planName, purchase.amount, actorId,
          ));                                                                   // Rule J
          return {id: purchase.id, planName: purchase.planName};
      }
      ```
      constructor รับ `(tenantRepository, eventBus)` แบบเดียวกับ `TenantPlanPurchaseRejectOrchestrator`; ไม่มี storage dependency (Rule E)
    - `tenantPlanPurchaseCancel.usecase.ts`: audit `action: 'TenantPlanPurchaseCancel'`, `entityType: 'TenantPlanPurchase'`,
      `before: {status: 'PENDING'}`, `after: {status: 'CANCELED'}`
- `applications/tenant-plan-purchase-history-list/`
    - orchestrator: pass-through ไป `listPlanPurchaseHistoryByWorkSpaceId` (ไม่มี business rule — ต้องมี UseCase เพื่อ audit ตาม pattern)
    - usecase: audit `action: 'TenantPlanPurchaseHistoryList'` (log แค่ `{total}` ใน `result` ไม่ log item ทั้งหมด)

- `applications/tenant-plan-purchase-slip-read/`
    - `tenantPlanPurchaseSlipRead.orchestrator.ts`: `findPlanPurchaseByWorkSpaceId` → null = `TenantPlanPurchaseNotFoundError` (Rule C)
      → `storageRepository.createSignedUrl(purchase.slipPath, purchase.slipBucket, 5 * 60)` → error/ค่าว่าง =
      `TenantPlanPurchaseSlipUnavailableError` → คืน `{signedUrl}` (Rule I)
    - `tenantPlanPurchaseSlipRead.usecase.ts`: audit `action: 'TenantPlanPurchaseSlipRead'` (**ไม่ log signed URL** ใน `result`
      — log แค่ `{purchaseId}` เพราะ URL เปิดไฟล์ได้จริงจนกว่าจะหมดอายุ)

**DI (`di/tenant.container.ts`)** — ประกอบ `tenantPlanPurchaseCancelUseCase` (ส่ง `eventBus` เดิมที่ subscribe handler ของ
notification ไว้แล้ว), `tenantPlanPurchaseHistoryListUseCase`, `tenantPlanPurchaseSlipReadUseCase` (ส่ง `storageRepository` เดิม) และ
`eventBus.subscribe(PLAN_PURCHASE_CANCELED_EVENT, planPurchaseCanceledHandler)`

**Server actions (`infrastructure/actions/`)**

- `tenantPlanPurchaseCancel.action.ts`: `getAuthorizedActionContext(traceId, 'purchase_plan')` → parse → usecase →
  `revalidatePath("/", "layout")` (เหมือน `tenantPlanPurchaseAction` — layout มี banner ที่อ่านสถานะ)
- `tenantPlanPurchaseHistoryList.action.ts`: `getAuthorizedActionContext(traceId, 'purchase_plan')` → parse → usecase
- `tenantPlanPurchaseSlipRead.action.ts`: `getAuthorizedActionContext(traceId, 'purchase_plan')` → parse `{purchaseId}` → usecase →
  คืน `{signedUrl}` (ไม่ revalidate — read-only)

### 2.1 Backend — `server/notification`

- `applications/plan-purchase-canceled/planPurchaseCanceled.handler.ts` — `PlanPurchaseCanceledHandler implements IEventHandler<PlanPurchaseCanceledEvent>`
  โครงเดียวกับ `PlanPurchaseSubmittedHandler` ทุกอย่าง (รับ `dispatcher, adminRecipients, profileRecipients, baseUrl, logger`, ครอบ
  `try/catch` ห้าม throw, ไม่มี admin = return, หา profile ผู้ยกเลิกไม่เจอ = ส่งโดยไม่มีบรรทัดผู้ยกเลิก)
  ```ts
  await this.dispatcher.notify({
      title: 'ลูกค้ายกเลิกรายการซื้อแผน',
      lines: [
          ...(canceler ? [`ผู้ยกเลิก: ${canceler.name ?? '-'} (${canceler.email ?? '-'})`] : []),
          ...(event.workSpaceNames.length > 0 ? [`Workspace: ${event.workSpaceNames.join(', ')}`] : []),
          `แผนที่ซื้อ: ${event.planName}`,
          `ยอดชำระ: ${event.amount.toLocaleString('th-TH')} บาท`,
          'ไม่ต้องตรวจสอบรายการนี้แล้ว',
      ],
      link: {label: 'ดูรายการที่ยกเลิก', url: `${this.baseUrl}/admin/plan-purchases?status=CANCELED`},
  }, recipients);
  ```
- `di/notification.container.ts` — `planPurchaseNotificationHandlers()` คืน `planPurchaseCanceledHandler` เพิ่ม

### 3. Frontend — `/settings/plan`

หน้านี้ยังเป็น legacy fetch-on-flag และงานนี้แก้หน้านี้ครั้งใหญ่ (เพิ่ม section ใหม่ + mutation) → **migrate เป็น SSR-first**
ตามกฎใน CLAUDE.md (อัปเดต 2026-09-13):

- `page.tsx` → async Server Component: `Promise.all([tenantSummaryReadAction(), tenantPlanListAction(), tenantPlanPurchaseLatestReadAction(), tenantPlanPurchaseHistoryListAction({skip: 0})])`
  แล้ว quote ต่อแผน (`Promise.all(plans.map(tenantPlanQuoteAction))` fail-open เหมือนเดิม) → ส่งเป็น prop เข้า `plan-page-client.tsx`
  - history action ตอบ 403 สำหรับ role ที่ไม่มี `purchase_plan` → server ส่ง `initialHistory = null` = ไม่แสดง section
- `plan-page-client.tsx` (`"use client"`) — ย้าย render เดิมทั้งหมดมา, `onSuccess` ของ `PurchasePlanDialog` เปลี่ยนจาก
  `setIsFetch(true)` เป็น `router.refresh()`; skeleton เดิมย้ายไปเป็น `loading.tsx`
- `PlanPurchaseStatusNotice.tsx`
  - `CANCELED` → ไม่แสดง notice (เหมือน `APPROVED`)
  - `PENDING` → เพิ่มปุ่ม "ยกเลิกรายการ" (แสดงเมื่อ `hasPermission('purchase_plan')`) → เปิด `PlanPurchaseCancelDialog`
- `components/PlanPurchaseCancelDialog.tsx` — dialog ยืนยัน ("ยกเลิกรายการซื้อแผน X? สลิปที่ส่งแล้วจะไม่ถูกตรวจสอบ คุณสามารถส่งรายการใหม่ได้")
  มี `isCanceling`, เรียก action ใน `try/catch/finally`, toast ผ่าน `handleActionResponse` → `router.refresh()`
- `components/PlanPurchaseHistory.tsx` — Card "ประวัติการซื้อแผน"
  - desktop table (`hidden sm:block`) / mobile card (`sm:hidden`) ตามมาตรฐาน UI
  - คอลัมน์: วันที่ส่ง, แผน (+ "จาก X" ถ้า UPGRADE), ประเภท (ซื้อใหม่/ต่ออายุ/อัปเกรด), ยอดโอน (+ ส่วนลด ถ้า `creditAmount > 0`),
    ระยะเวลา, สถานะ badge (รอตรวจสอบ/อนุมัติแล้ว/ไม่อนุมัติ/ยกเลิกแล้ว), หมายเหตุ (เหตุผลที่ปฏิเสธ หรือวันที่ยกเลิก/อนุมัติ)
  - แถว `PENDING` มีปุ่ม "ยกเลิก" ด้วย (ใช้ dialog เดียวกัน)
  - ทุกแถวมีปุ่ม "ดูสลิป" → เรียก `tenantPlanPurchaseSlipReadAction({purchaseId})` ตอนกด (มี loading ต่อแถว) แล้ว
    `window.open(signedUrl, '_blank', 'noopener')` — error → toast ข้อความจาก `handleActionResponse`
    (เปิด tab ก่อน await แล้วค่อยตั้ง `location` เพื่อไม่ให้ popup blocker บล็อก)
  - ปุ่ม "โหลดเพิ่ม" เรียก `tenantPlanPurchaseHistoryListAction({skip: items.length})` ฝั่ง client แล้ว append (ไม่ refresh ทั้งหน้า)
  - empty state "ยังไม่มีประวัติการซื้อแผน"

### 4. Admin — `/admin/plan-purchases`

- `plan-purchases-page-client.tsx`: เพิ่ม tab `{value: "CANCELED", label: "ยกเลิกแล้ว"}` + `STATUS_BADGE.CANCELED = {label: "ยกเลิกแล้ว", variant: "outline"}`
  (ต้องมีอยู่แล้วเพราะเป็น `Record<PlanPurchaseStatusValue, ...>` — ไม่เพิ่ม tsc จะ error)
- `listPlanPurchases` ใช้ `orderBy desc` สำหรับทุกสถานะที่ไม่ใช่ PENDING อยู่แล้ว ไม่ต้องแก้

### 5. ลำดับ commit (user approve 2026-09-28)

แยกเป็น 2 ก้อนเพื่อให้ review ง่าย (commit หลัง user review + สั่งเท่านั้น):

1. **`refactor(tenant): render /settings/plan server-side`** — refactor ล้วน **ไม่มีฟีเจอร์ใหม่**: แยก `page.tsx` (Server
   Component) / `plan-page-client.tsx` / `loading.tsx`, port เทสต์เดิมใน `page.spec.tsx` ทุกข้อ 1:1 ไป `plan-page-client.spec.tsx`
   (Rule B/U/V/W เดิมต้องผ่านครบ) + spec ของ server page — ต้องเขียวทั้งหมดก่อนเริ่มก้อนที่ 2
2. **`feat(tenant): plan purchase history, owner cancel and slip view`** — schema, backend, notification, frontend ตามหัวข้อ 1-4

ผลกระทบของการ migrate (ข้อ 4) ที่ต้องระวัง:

- ข้อมูลเดิมทั้งหมด (summary/plans/latest/quote ต่อแผน + history) ถูกดึงฝั่ง server ก่อนส่งหน้า — quote ต้องรอ plan list (2 round trip)
  `loading.tsx` แสดง skeleton เดิมระหว่างรอ UX จึงเท่าเดิม
- `router.refresh()` หลัง mutation re-run ทุก call รวม quote — ต้นทุนเท่ากับ `setIsFetch(true)` เดิม
- **Footgun:** หน้าที่ "โหลดเพิ่ม" ของประวัติเป็น client state — หลัง `router.refresh()` ต้อง reset กลับหน้าแรกที่ได้จาก server ใหม่
  (key component ตาม `initialHistory`) ไม่งั้นแถวที่เพิ่งยกเลิกจะยังแสดง "รอตรวจสอบ" — มีเทสต์คุ้มครอง

## Tests

### Business rule tests

**`tenantPlanPurchaseCancel.orchestrator.spec.ts`** (mock `ITenantRepository`)

- Rule A: `it('refuses to cancel a purchase that was already APPROVED')` / `REJECTED` / `CANCELED` → `TenantPlanPurchaseNotPendingError`
  และไม่เรียก `cancelPlanPurchase`
- Rule B: `it('reports not-pending when an admin decided the purchase between the read and the cancel')` — `find` คืน PENDING
  แต่ `cancelPlanPurchase` คืน `false` → `TenantPlanPurchaseNotPendingError`
- Rule C: `it('treats a purchase of another tenant as not found')` — `findPlanPurchaseByWorkSpaceId` คืน null → `TenantPlanPurchaseNotFoundError`
- `it('cancels a pending purchase of the caller tenant and records the actor')` — เรียก `cancelPlanPurchase(purchaseId, actorId)`

**`tenant.prisma.repository.spec.ts`** (integration — test DB จริง)

- Rule B: `it('cancel wins only while PENDING: a later approve returns null and never activates the tenant')`
- Rule B: `it('cancel after approve returns false and leaves the purchase APPROVED')`
- Rule C: `it('findPlanPurchaseByWorkSpaceId does not return another tenant\'s purchase')`
- Rule D: `it('hasPendingPlanPurchase is false after the only pending purchase is canceled')`
- Rule E: `it('cancel leaves tenant plan, status and currentPeriodEnd untouched')`
- Rule F: `it('cancel stores canceledBy/canceledAt and leaves reviewedBy/reviewedAt null')`
- Rule G: `it('history items expose no slip path, reviewer or submitter')` (ตรวจ key ของ object)
- `it('history lists only the caller tenant purchases newest first with total for paging')`

**`tenantPlanPurchaseCancel.action.spec.ts` / `tenantPlanPurchaseHistoryList.action.spec.ts`**

- Rule H: `it('requires purchase_plan permission')` — assert `getAuthorizedActionContext` ถูกเรียกด้วย `'purchase_plan'`
  (ทั้ง 3 action: cancel, history, slip read)

**`tenantPlanPurchaseCancel.orchestrator.spec.ts`** (เพิ่ม — Rule J)

- `it('notifies admins with a canceled event after a successful cancel')` — publish `PlanPurchaseCanceledEvent` พร้อม plan/amount/actor
- `it('does not publish when the cancel lost the race to an admin decision')`
- `it('still cancels when publishing the event fails')` (eventBus.publish reject → orchestrator คืนผลสำเร็จ)

**`tenantPlanPurchaseSlipRead.orchestrator.spec.ts`** (mock repo + storage — Rule I)

- `it('signs the slip stored on the purchase row, in that row\'s bucket')` — `createSignedUrl(slipPath, slipBucket, 300)`
- `it('treats a purchase of another tenant as not found and signs nothing')`
- `it('raises slip-unavailable when storage cannot sign the file')`
- `it('lets the owner view the slip of a canceled or rejected purchase too')`

**`planPurchaseCanceled.handler.spec.ts`** (Rule J)

- `it('emails every platform admin with plan, amount and a link to the canceled tab')`
- `it('sends nothing when there is no platform admin')`
- `it('never throws when the dispatcher fails')`
- `it('still notifies without the canceler line when the profile lookup fails')`

**Frontend (`*.spec.tsx`, jsdom)**

- `PlanPurchaseStatusNotice.spec.tsx`: `it('shows a cancel button on the pending notice for a purchase_plan holder')`,
  `it('hides the cancel button without purchase_plan')`, `it('shows no notice when the latest purchase was canceled')`
- `plan-page-client.spec.tsx` (ย้ายจาก `page.spec.tsx` เดิม — Rule B/U/V/W ทุกข้อเดิมต้องยังผ่าน):
  `it('after canceling the pending purchase the buy buttons are enabled again')` (refresh ด้วย latest = CANCELED)
- `PlanPurchaseHistory.spec.tsx`: `it('resets to the fresh first page after a router refresh')`,
  `it('opens the signed slip url when view slip is clicked')`,
  `it('shows an error toast when the slip cannot be opened')`, `it('labels every status including canceled')`, `it('shows the discount on an upgrade row')`,
  `it('shows the reject reason on a rejected row')`, `it('offers cancel only on pending rows')`, `it('load more appends the next page')`

### Wiring/plumbing tests

- `tenantPlanPurchaseCancel.usecase.spec.ts` — log success พร้อม before/after, re-throw error จาก orchestrator
- `tenantPlanPurchaseSlipRead.usecase.spec.ts` — audit ไม่มี signed URL ใน `result`, re-throw error
- `tenant.container` wiring — `PLAN_PURCHASE_CANCELED_EVENT` ถูก subscribe กับ `planPurchaseCanceledHandler`
- `tenantPlanPurchaseHistoryList.orchestrator.spec.ts` / `.usecase.spec.ts` — ส่ง `workSpaceId/skip/take` ต่อถูก, re-throw error
- action specs — parse `purchaseId`, ใช้ `workSpaceId` จาก context ไม่ใช่จาก client, cancel เรียก `revalidatePath("/", "layout")`
- `adminTenantPlanPurchase.action.spec.ts` — list รับ `status: 'CANCELED'` ได้
- `page.spec.tsx` (server) — ส่ง `initialHistory = null` เมื่อ history action ตอบ error (role ไม่มีสิทธิ์)

## Verification

1. **(user)** `make migrate-dev name=add_plan_purchase_cancel` → `make prisma-generate`
2. `pnpm lint` — ไม่มี error ใหม่
3. `pnpm exec tsc --noEmit` / `pnpm build`
4. `pnpm test`
5. Manual:
    - Owner ส่งสลิป → เห็นแถว "รอตรวจสอบ" ในประวัติ + ปุ่มยกเลิกใน notice → ยกเลิก → notice หาย ปุ่มซื้อกดได้ แถวเป็น "ยกเลิกแล้ว"
    - ส่งสลิปใหม่ได้ทันที; admin เห็นรายการใหม่ใน PENDING และรายการเก่าใน tab "ยกเลิกแล้ว"
    - Admin ได้อีเมล "ลูกค้ายกเลิกรายการซื้อแผน" ลิงก์ไป tab ยกเลิกแล้ว
    - กด "ดูสลิป" ในประวัติ → เปิดสลิปใน tab ใหม่; เอา `purchaseId` ของ tenant อื่นยิง action ตรงๆ → 404
    - Race: admin เปิดหน้ารายการค้างไว้ → owner ยกเลิก → admin กด approve → toast "ถูกตรวจสอบหรือยกเลิกไปแล้ว" และแผน tenant ไม่เปลี่ยน
    - Login เป็น OPERATOR → หน้า plan ไม่มี section ประวัติ และไม่มีปุ่มยกเลิก
    - เช็ค `AuditLog` มี `TenantPlanPurchaseCancel` พร้อม before/after

## Implementation notes (สิ่งที่ต่างจากแผนเดิม)

- **Repository tests เป็น mocked Prisma ไม่ใช่ test DB จริง** — ตาม style เดิมของ `tenant.prisma.repository.spec.ts` (approve/reject
  ก็ mock) และ migration ยังไม่ถูกรัน; Rule B (race) คุ้มครองด้วย assert `where: {status: 'PENDING'}` ของ `cancelPlanPurchase`
  + เทสต์ approve เดิม (`count 0` → ไม่ activate tenant) แทนการยิงสองฝั่งจริงกับ DB
- **ดูสลิปเปิดใน dialog (`PlanPurchaseSlipDialog`) แทน `window.open`** — เหมือนหน้า admin, ไม่ติด popup blocker
- **แก้ความช้าตอนกด "ดูสลิป" (2026-09-28 หลัง user ทดสอบ)** — วัดกับ dev Supabase Cloud: DB round trip ละ ~300-400ms ต่อกันเป็นลำดับ
  และมี 2 จุดที่เป็นความผิดของโค้ดงานนี้เอง แก้แล้วทั้งคู่ (TDD):
    1. orchestrator เดิมใช้ `findPlanPurchaseByWorkSpaceId` (`PURCHASE_INCLUDE` = 5 query ต่อกัน) ทั้งที่ต้องการแค่ path/bucket →
       เพิ่ม `findPlanPurchaseSlipByWorkSpaceId` (tenant-scoped เหมือนเดิม, `select` 2 คอลัมน์ = 1 query) วัดได้ avg 830ms → 232ms
    2. เดิม sign ใน `useEffect` ของ dialog — dev (StrictMode) รัน effect 2 รอบ และ Next รัน server action ทีละตัว จึงรอ 2 เท่า →
       ย้ายไป sign ใน click handler (`viewSlip` ใน `plan-page-client.tsx`, กันกดซ้ำด้วย `useRef`, ปุ่มแถวนั้น disabled + spinner)
       dialog กลายเป็น display-only รับ `signedUrl` เป็น prop
  ที่เหลือ (auth check ~1.6s ที่ทุก action จ่ายร่วมกัน, Storage sign 0.5-2.7s, ระยะ network ถึง region ของ Supabase) ไม่ใช่ของงานนี้
  — แยกเป็นงานต่างหากถ้าต้องการ; ข้อสังเกต: สลิปใน dev DB 2 จาก 3 รายการล่าสุดเป็นไฟล์ 0 KB (น่าจะมาจากการทดสอบอัปโหลด)
- **Error ของ slip-unavailable เป็น 502** — `handleActionResponse` แสดง `message` เฉพาะ status ≠ 500 จึงเห็นข้อความจริง
- DTO ใช้ `TenantPlanPurchaseTargetSchema` ตัวเดียวสำหรับ cancel + slip read (`{workSpaceId, purchaseId}`) แทน 2 schema ที่ shape เดียวกัน
- เทสต์ Rule B เดิมของหน้า plan ("ทุกปุ่ม disabled ตอน PENDING") ปรับเป็น "ทุกปุ่มซื้อ disabled" (`buyButtons()`) เพราะ notice มีปุ่ม
  "ยกเลิกรายการ" ของ owner ที่ต้องกดได้ตอน PENDING — กติกาธุรกิจเดิมไม่เปลี่ยน
- `PlanPurchaseHistory` reset หลัง `router.refresh()` ด้วย `key={historyKey(initialHistory)}` (id+status+total ของหน้าแรก)
- ข้อความ `error.tenant.planPurchaseNotPending` เปลี่ยนเป็น "รายการนี้ถูกตรวจสอบหรือยกเลิกไปแล้ว" (admin เห็นข้อความนี้ด้วยตอนกด
  approve/reject รายการที่ owner ยกเลิกไปแล้ว)

- **ยอดอัปเกรดหลังยกเลิกไม่เท่ารายการเดิม (2026-09-28 user ถาม)** — ไม่ใช่ bug: `evaluatePlanChange` คิด credit จาก *วันเต็ม* ที่เหลือ
  (Rule C/G ใน `plan-change-pricing.md`) และรายการที่ยกเลิกไม่ล็อกยอดไว้ (กันส่งแล้วยกเลิกเพื่อจองส่วนลด) — ข้อมูลจริงใน dev: ยกเลิก
  05:20 UTC เหลือ 27 วัน → credit 90 → ฿110; ส่งใหม่ 10:58 UTC ผ่านจุดตัดวัน 07:29:40 UTC (`currentPeriodEnd`) เหลือ 26 วัน → credit 86
  → ฿114. แก้ที่ UX (TDD): `PurchasePlanDialog` แสดง "ส่วนลดจากวันที่เหลือ N วัน" + หมายเหตุว่าส่วนลดลดลงทุกวัน, และ
  `PlanPurchaseCancelDialog` เตือนว่ารายการใหม่จะคำนวณยอดใหม่ตามวันที่เหลือ ณ วันที่ส่ง

## ขั้นตอนที่ user ต้องรันเอง

1. `make migrate-dev name=add_plan_purchase_cancel` (enum `CANCELED` + `canceledBy`/`canceledAt` + index `[tenantId, createdAt]`)
2. `make prisma-generate` แล้ว `pnpm exec tsc --noEmit` / `pnpm build` ต้องผ่าน
3. Manual verification ตามหัวข้อ Verification ด้านบน

## Open questions

ไม่มี — ตอบครบแล้ว (ดู Decision ที่ status banner ด้านบน)
