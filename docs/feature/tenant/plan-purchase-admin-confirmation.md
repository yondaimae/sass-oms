# Feature: Super Admin ยืนยันการซื้อแผน (Plan Purchase Confirmation) + Admin Layout

> **สถานะ:** ✅ **Implemented (backend + frontend, TDD)** — ทุก layer ตามแผนนี้ทำแล้ว spec เขียนก่อน confirm red แล้วค่อยเขียน
> implementation; `pnpm test` 290 files / 1559 tests ผ่าน, `pnpm lint` 0 errors (warning เดิม 34 รายการ ไม่ใช่ของงานนี้)
> **ยัง `tsc --noEmit`/`pnpm build` ไม่ผ่านสนิทจนกว่า user จะรัน migration + `make prisma-generate`** (ไฟล์ที่รอ Prisma client ใหม่:
> `tenant.prisma.repository.ts`, `platformAdmin.prisma.repository.ts`, `planPurchaseStatusBackfill.ts`, `prisma/seed-platform-admin.ts`)
> ยังไม่เคยรันกับ DB จริง/ส่ง email จริง — ดู "Implementation notes" และ Verification ด้านล่าง ยังไม่ commit (รอ user review)
>
> Decision ที่ user ยืนยันแล้ว (2026-09-24):
> 1. ซื้อแผนต้องรอ Super Admin ยืนยัน — submit สลิป = `PENDING` แผนของ tenant **ยังไม่เปลี่ยน** จนกว่าจะ approve
>    (กลับ decision เดิมของ `plan-purchase-self-service.md` ที่ activate ทันที)
> 2. Super Admin ระบุตัวตนด้วยตาราง `PlatformAdmin` แยกต่างหาก ไม่ใช้ `Membership`/role `SUPER_ADMIN`
> 3. (user ตอบ open question รอบแรก) เก็บ **tenant + workspace** ไว้ในบันทึกการซื้อและ audit log; สลิปเก็บใน bucket ใหม่
>    `platFormSlip` แยกจากสลิปค่าเช่า (`slips`); ตั้ง notification เป็น **layer กลาง** — ตอนนี้ส่ง **email** (ใช้ nodemailer/`EmailService`
>    เดิม) และเผื่อให้เพิ่มช่องทาง **LINE** ภายหลังได้โดยไม่แก้ handler/business logic
>
> การตีความที่ user ควรแก้ถ้าผิด: (ก) "keep tenant and workspace" = บันทึก `tenantId`+`workSpaceId` (workspace ที่ owner อยู่ตอน submit) บนแถวการซื้อ
> และใส่ทั้งสองใน `metadata` ของ audit log (ข) "email in next … Line" = email เดี๋ยวนี้ + LINE ทีหลังผ่าน layer เดียวกัน

## บริบท/ปัญหา

- `TenantPrismaRepository.recordPlanPurchase` (`server/tenant/infrastructure/prisma/tenant.prisma.repository.ts:109-147`)
  อัปเดต `Tenant` เป็น `ACTIVE` + `currentPeriodEnd` และ insert `TenantPlanPurchase` ใน `$transaction` เดียวกันทันทีที่ owner
  แนบสลิป — **ไม่มีใครตรวจว่าเงินเข้าจริง** สลิปปลอม/สลิปเปล่าก็ได้แผนจ่ายเงิน (ช่องโหว่รายได้)
- `TenantPlanPurchase` (`prisma/schema/tenant.prisma`) ไม่มี status/ผู้ตรวจ/เวลาตรวจ จึงไม่มีอะไรให้ "ยืนยัน" หรือ "ปฏิเสธ"
- Super Admin ใช้แอปปัจจุบันไม่ได้:
    - `AuthorizeOrchestrator.execute` (`server/auth/applications/authorize/authorize.orchestrator.ts`) throw `MemberShipNotFound`
      ถ้าไม่มี membership และ `Membership.workspaceId` เป็น required (`prisma/schema/users.prisma`) — platform admin ไม่ได้สังกัด
      workspace ใด
    - `app/(dashboard)/layout.tsx` ผูกกับ workspace เดียว (profile/workSpace/menu/permission ของ workspace นั้น)
    - role `SUPER_ADMIN` ไม่ถูกใช้ที่ไหนเลยยกเว้น seed (`prisma/seed.ts`) และถูกตั้งใจตัดออกจาก tenant-facing permission
      (`prisma/fix-purchase-plan-owner-only.ts`)
- `docs/feature/tenant/plan-purchase-self-service.md` ระบุ "Super Admin UI อยู่คนละ project" — แผนนี้ **เปลี่ยน scope**: ทำเฉพาะ
  หน้ายืนยันการซื้อแผนใน project นี้ (route group แยก) ส่วน tooling ฝั่ง ops อื่นๆ (จัดการ tenant, override feature, ฯลฯ) ยังคง
  ไม่อยู่ใน scope

## ขอบเขต (Scope)

- ✅ Owner submit สลิป → `PENDING` (ไม่เปลี่ยนแผน)
- ✅ Super Admin ดูรายการ, เปิดดูสลิป, approve/reject (reject ต้องมีเหตุผล)
- ✅ Approve = activate แผน (`planId`, `ACTIVE`, `currentPeriodEnd` ตามกติกา grace เดิม)
- ✅ Admin route group + layout แยก (`/admin/...`) พร้อม guard `PlatformAdmin`
- ✅ หน้า `/settings/plan` ฝั่ง owner แสดงสถานะ "รอตรวจสอบ"/"ถูกปฏิเสธ (เหตุผล)"
- ✅ แจ้งเตือนทาง **email** ผ่าน Notification layer กลาง: admin ทุกคนเมื่อมี PENDING ใหม่, owner ผู้ส่งเมื่อถูก approve/reject
- ✅ สลิปการซื้อแผนเก็บใน bucket `platFormSlip` (แยกจาก `slips` ที่เป็นสลิปค่าเช่าของผู้เช่า)
- ❌ ไม่ทำ: ช่องทาง LINE (แต่ layer ออกแบบให้เสียบเพิ่มได้ — ดูหัวข้อ Notification layer), owner ยกเลิก pending เอง, refund, downgrade, payment gateway
- ❌ ไม่ทำ: tooling ฝั่ง admin อื่นนอกจากยืนยันการซื้อแผน (จัดการ tenant/feature override ฯลฯ)
- ❌ ไม่ทำ: UI จัดการรายชื่อ `PlatformAdmin` — เพิ่มผ่านสคริปต์ที่ user รันเอง

## แนวทางแก้ไข

### Schema (`prisma/schema/`) — migration user รันเอง

**1. `tenant.prisma`** — เพิ่ม status + review fields บน `TenantPlanPurchase`:

```prisma
enum PlanPurchaseStatus {
  PENDING
  APPROVED
  REJECTED

  @@schema("tenant")
}

model TenantPlanPurchase {
  // ...field เดิมทั้งหมด
  billingPeriodDays Int      @default(30) // ★ snapshot ตอน submit — ระยะเวลาที่ลูกค้าถูกแจ้งตอนจ่าย ไม่ผันตามการแก้ Plan ทีหลัง (default 30 แค่ให้ migrate ผ่าน แถวเก่าถูกแก้เป็นค่าของ plan)
  workSpaceId       String?            // ★ workspace ที่ owner อยู่ตอน submit (tenant มีหลาย workspace ได้) — nullable เพราะแถวเก่าไม่มีข้อมูลนี้
  slipBucket        String   @default("platFormSlip") // ★ แถวเก่าที่ backfill ต้องตั้งเป็น 'slips' (สลิปเดิมอยู่ bucket นั้น)
  status            PlanPurchaseStatus @default(PENDING)
  reviewedBy        String?            @db.Uuid   // profileId ของ admin
  reviewedAt        DateTime?
  rejectReason      String?

  @@index([tenantId, status])
  @@index([status, createdAt])
  @@schema("tenant")
}
```

- แถวเดิมที่ซื้อไปแล้วภายใต้ระบบ activate ทันที → ต้องกลายเป็น `APPROVED` (+ `billingPeriodDays` จาก `Plan`, `slipBucket = 'slips'`) —
  **ทำในไฟล์ migration เองก่อนสร้าง unique index** (ดู SQL ด้านล่าง) เพราะ column ใหม่ default เป็น `PENDING` ทำให้แถวเก่าของ tenant
  เดียวกันหลายแถวกลายเป็น PENDING พร้อมกันแล้ว unique index สร้างไม่ผ่าน; สคริปต์ `prisma/backfill-plan-purchase-status.ts` (idempotent)
  คงไว้เป็น safety net เผื่อแก้ SQL ไม่ครบ/ต้องรันแยก — ตรวจแถวเก่าด้วย `workSpaceId IS NULL` (แถวใหม่มี workSpaceId เสมอ)
- **Storage bucket ใหม่ `platFormSlip`** — user สร้างเองใน Supabase (แบบ private) ทั้ง dev และ prod ก่อนใช้งาน (ชื่อ bucket เก็บเป็นค่าคงที่
  `PLATFORM_SLIP_BUCKET` จุดเดียว) — ต้องเช็คตอนสร้างว่า Supabase รับชื่อตัวพิมพ์ใหญ่ผสมตามที่ตั้งไว้ ถ้าไม่รับให้เปลี่ยนแค่ค่าคงที่นี้
  ไม่มี RLS policy ที่ต้องเขียนเพราะ `StorageSupabaseRepository` ทุก method ใช้ `supabaseAdmin` (service role) อยู่แล้ว
  (`storage.supabase.repository.ts:4-56`)
- Postgres partial unique index กัน PENDING ซ้อน (1 tenant ต่อ 1 PENDING) ต้องเขียนใน migration SQL ด้วยมือ (Prisma schema ประกาศ partial
  index ไม่ได้) — หลัง `make migrate-create name=add-plan-purchase-review` ให้ **ต่อท้ายไฟล์ SQL ที่ generate** ด้วย (ลำดับสำคัญ: UPDATE ก่อน index):

  ```sql
  -- แถวเดิมทุกแถว ณ ตอนนี้คือรายการที่ activate ทันที (ก่อนมีระบบตรวจสอบ) → APPROVED + สลิปอยู่ bucket เดิม + ระยะเวลาตาม plan
  UPDATE "tenant"."TenantPlanPurchase" AS tpp
  SET "status" = 'APPROVED', "slipBucket" = 'slips', "billingPeriodDays" = p."billingPeriodDays"
  FROM "tenant"."Plan" AS p
  WHERE p."id" = tpp."planId";

  -- safety net ระดับ DB ควบคู่กับ guard ใน orchestrator (Rule B)
  CREATE UNIQUE INDEX "TenantPlanPurchase_one_pending_per_tenant"
  ON "tenant"."TenantPlanPurchase" ("tenantId")
  WHERE "status" = 'PENDING' AND "deletedAt" IS NULL;
  ```

  ข้อควรระวัง: Prisma อาจพยายาม drop index นี้ใน `migrate dev` รอบถัดไป (มองไม่เห็นใน schema) — ถ้า migration ที่ generate มี `DROP INDEX
  "TenantPlanPurchase_one_pending_per_tenant"` ให้ลบบรรทัดนั้นออก

**2. ไฟล์ใหม่ `platformAdmin.prisma`** (schema `users`):

```prisma
model PlatformAdmin {
  profileId String    @id @db.Uuid
  createdAt DateTime  @default(now())
  deletedAt DateTime?
  profile   Profile   @relation(fields: [profileId], references: [id], onDelete: Cascade)

  @@schema("users")
}
```

(เพิ่ม back-relation `platformAdmin PlatformAdmin?` บน `Profile`) — Admin ต้อง sign up ปกติก่อนเพื่อให้มี `Profile` (ได้ trial tenant
ติดมาด้วยแต่ไม่เป็นอันตราย) แล้วเพิ่มแถวผ่าน `prisma/seed-platform-admin.ts <email>` (upsert, idempotent, user รันเอง)

### Backend

**A. Domain ใหม่ `server/platformAdmin/`** (guard สำหรับ admin route ทั้งหมด — โครงสร้างตาม CLAUDE.md)

- `domain/repositories/platformAdmin.repository.ts` — `IPlatformAdminRepository { isPlatformAdmin(profileId): Promise<boolean> }`
- `domain/errors/platformAdmin.error.ts` — `NotPlatformAdminError` (code `error.platformAdmin.forbidden`, 403)
- `applications/platform-admin-check/platformAdminCheck.{orchestrator,usecase}.ts` — throw `NotPlatformAdminError` ถ้าไม่ใช่ admin
- `infrastructure/prisma/platformAdmin.prisma.repository.ts`, `di/platformAdmin.container.ts`
- `server/share/libs/adminActionContext.ts` — `getPlatformAdminContext(traceId)`: `getRequestMeta()` + `getSupabaseServer(cookies())` →
  `supabaseServer.auth.getUser()` → `platformAdminCheckUseCase.handle(user.id)` → `setAuditContext({ip, userAgent, actorId})` →
  คืน `{ip, userAgent, actorId}` — **ไม่แตะ membership/workspace เลย**
  (ไฟล์นี้เป็น composition helper แบบเดียวกับ `actionContext.ts`; ไม่ import ข้าม domain นอกจาก `platformAdmin` ของตัวเอง)

**B. Tenant domain (`server/tenant`) — เปลี่ยนการซื้อเป็น PENDING + เพิ่ม use-case ของ admin**

- `ITenantRepository.recordPlanPurchase` → เปลี่ยนเป็น `createPendingPlanPurchase(workSpaceId, props)`: insert แถว `PENDING` เท่านั้น
  (**ไม่ update `Tenant`**) พร้อม `billingPeriodDays` snapshot, `workSpaceId`, `slipBucket`; ใหม่: `hasPendingPlanPurchase(workSpaceId)`
- `TenantPlanPurchaseOrchestrator` (submit): เดิม + เช็ค pending ซ้ำ → `TenantPlanPurchasePendingExistsError` (400,
  `error.tenant.planPurchasePendingExists`); return `{id}` เหมือนเดิม — และเพิ่ม 2 ข้อที่**ปิดช่องโหว่เดิม**:
    - **bucket ฝั่ง server กำหนดเอง** = `PLATFORM_SLIP_BUCKET` เสมอ — ตัด field `bucket` ออกจาก `TenantPlanPurchaseSchema`
      (`tenantPlanPurchase.dto.ts:8` เดิมรับ `bucket` จาก client, default `'slips'`) และเพิ่ม `'platFormSlip'` เข้า
      `ALLOWED_STORAGE_BUCKETS` (`server/storage/applications/dto/storage.dto.ts:5`) เพื่อให้ `storageUploadAction` อัปโหลดได้
    - **`slipPath` ต้องเป็นไฟล์ของ workspace ผู้เรียกเอง** — path ที่ upload สร้างคือ `${folder}/${scopeId}/...`
      (`storage.supabase.repository.ts:8`) จึงเช็ค `slipPath.startsWith('plan-purchases/' + workSpaceId + '/')` ไม่ผ่าน →
      `TenantPlanPurchaseSlipInvalidError` (400) — กัน owner ส่ง path ของ tenant อื่นแล้วให้ admin เปิดดู/ลบไฟล์คนอื่นตอน reject-rollback
- `ITenantRepository` เพิ่ม `findPurchaseWithContext(id)` (คืนแถวการซื้อ + `tenantName` + workspace names ทั้งหมดของ tenant +
  `submitterProfileId`) ใช้ใน approve/reject/list ให้ได้ **tenant + workspace** ครบทั้งเพื่อแสดงผล, ใส่ audit และ payload ของ event
- Use-case ใหม่ (โฟลเดอร์ `applications/`):
    - `tenant-plan-purchase-review-list/` — รับ `RequestListSchema({status})` คืนรายการ `{id, tenantId, tenantName, workSpaceId,
      workSpaceNames, planName, amount, billingPeriodDays, status, note, createdAt, reviewedAt, rejectReason, slipSignedUrl}`; sign URL
      ด้วย **`slipBucket` ของแต่ละแถว** (แถวเก่า = `slips`, แถวใหม่ = `platFormSlip`) ผ่าน `IStorageRepository` — contract ฝั่ง tenant มีแค่
      `createSignedUrl` (ทีละ path) ส่วน `createSignedUrls` (batch) มีอยู่ใน `IStorageRepository` ของ storage domain แล้ว →
      เพิ่ม `createSignedUrls` เข้า contract ฝั่ง tenant (ตาม pattern contract ที่ระบุแค่ method ที่ใช้จริง) และเรียกแบบ batch ต่อ bucket
      แทน loop ทีละแถว; page size จำกัด (take ≤ 50)
    - `tenant-plan-purchase-approve/` — `ApproveOrchestrator`: โหลดแถว → ต้องเป็น `PENDING` (ไม่งั้น
      `TenantPlanPurchaseNotPendingError` 409) → ตรวจ plan ยังมี → **ธุรกรรมเดียว**: `updateMany({where:{id, status:'PENDING'}, data:{status:'APPROVED', reviewedBy, reviewedAt}})`
      (count = 0 → not pending, กัน 2 admin กดพร้อมกัน) + update `Tenant` (`planId`, `status:'ACTIVE'`, `currentPeriodEnd`)
      ด้วยกติกาต่อท้าย/grace เดิมที่ย้ายมาจาก `recordPlanPurchase` (อ่าน `currentPeriodEnd` ใน tx เดียวกัน) โดยใช้
      `billingPeriodDays` จาก snapshot
    - `tenant-plan-purchase-reject/` — `RejectOrchestrator`: ต้อง `PENDING`, `reason` ไม่ว่าง → `updateMany` เป็น `REJECTED` +
      `rejectReason`/`reviewedBy`/`reviewedAt`; **ไม่แตะ `Tenant`, ไม่ลบไฟล์สลิป** (เก็บเป็นหลักฐาน)
    - `tenant-plan-purchase-latest-read/` — สำหรับหน้า owner: คืนแถวล่าสุดของ tenant (สถานะ + เหตุผลปฏิเสธ)
- ทุกตัวมี `*.usecase.ts` ที่ audit log (`actorId` = admin `profileId`); errors ใหม่ map ใน `messages/key|locales/th/error/tenant.ts`
- **Audit เก็บ tenant + workspace:** ตาราง `AuditLog` (`prisma/schema/logger.prisma`) **ไม่มีคอลัมน์ `workSpaceId`** (ตรวจแล้ว — ตอบ open
  question เดิมว่าไม่ต้องแก้ schema) และ admin ไม่มี workspace ของตัวเอง จึงใส่ `metadata: {tenantId, tenantName, workSpaceId,
  workSpaceNames, purchaseId, planId, amount, decision, rejectReason?}` ใน `logAuditSuccess`/`logAuditFail` ของ approve/reject
  (และของ submit ใส่ `tenantId`+`workSpaceId` เช่นกัน) — `AuditLogParams.metadata` รองรับอยู่แล้ว (`logging.helper.ts`)

**B2. Notification layer (`server/notification/`) — ช่องทางแจ้งเตือนเสียบเพิ่มได้ (email ตอนนี้, LINE ทีหลัง)**

เลือกใช้ **Domain Event** ตามเกณฑ์ใน CLAUDE.md: การแจ้งเตือนเป็น side-effect ที่ผู้เรียกไม่สนผลลัพธ์และไม่ต้อง rollback เมื่อส่งไม่สำเร็จ
(ต่างจาก Cross-Domain DI ที่ใช้เมื่อต้องรอผล/atomic) — ตัวอย่างต้นแบบคือ `MeterRecordSavedEvent` ↔ handler ของ billing

- **Events (`server/tenant/domain/events/`):** `PlanPurchaseSubmittedEvent` (`purchaseId, tenantId, tenantName, workSpaceId, workSpaceName,
  planName, amount`) และ `PlanPurchaseReviewedEvent` (`purchaseId, tenantId, decision: 'APPROVED'|'REJECTED', planName, currentPeriodEnd?,
  rejectReason?, submitterProfileId`) — orchestrator ของ submit/approve/reject รับ `IEventBus` ผ่าน constructor แล้ว `publish` **หลัง**
  ธุรกรรมสำเร็จเท่านั้น; `tenantContainer()` เป็น composition root: `createEventBus()` + `eventBus.subscribe(...)` handler จาก notification
- **Channel abstraction (`server/notification/domain/`):**
  ```ts
  export interface NotificationRecipient { name?: string; email?: string; lineUserId?: string /* เผื่อ LINE — ยังไม่มีข้อมูลจริง */ }
  export interface Notification { title: string; lines: string[]; link?: { label: string; url: string } }  // channel-agnostic ไม่มี HTML
  export interface INotificationChannel {
      readonly name: 'email' | 'line';
      canReach(recipient: NotificationRecipient): boolean;      // email → มี email, line → มี lineUserId
      send(notification: Notification, recipient: NotificationRecipient): Promise<void>;
  }
  ```
- **`NotificationDispatcher.notify(notification, recipients)`** (domain service, รับ `INotificationChannel[]`): ส่งทุก recipient ผ่านทุก channel ที่
  `canReach` ได้ — **จับ error ทีละ channel/recipient แล้ว log ไม่ throw** (Rule J) → **เพิ่ม LINE = สร้าง `LineNotificationChannel` 1 class +
  เพิ่มเข้า array ที่ composition root — ไม่แก้ handler/event/orchestrator เลย** (ทดสอบด้วย fake channel ตัวที่ 2 — Rule K)
- **Email channel (`infrastructure/channels/emailNotification.channel.ts`):** ห่อ `IEmailRepository` (`NodemailerRepository`) +
  `EmailService` เดิมของ `server/share/email` (template.html, ใช้ env `EMAIL_*` ที่มีอยู่แล้ว ไม่ต้องเพิ่ม env) แปลง `Notification` → HTML
- **Handlers (`server/notification/applications/...`)** implements `IEventHandler<...>`:
    - `planPurchaseSubmitted.handler.ts` → ผู้รับ = platform admin ทุกคน (email จาก `PlatformAdmin`→`Profile`); เนื้อหา: tenant, workspace, แผน,
      ยอด, ลิงก์ `${NEXT_PUBLIC_BASE_URL}/admin/plan-purchases?status=PENDING` — **ไม่ใส่ signed URL ของสลิป** (ต้อง login เข้า admin เพื่อดู)
    - `planPurchaseReviewed.handler.ts` → ผู้รับ = owner ผู้ส่ง (`submitterProfileId`→`Profile.email`); approved: แผน + ใช้งานได้ถึงวันที่;
      rejected: เหตุผล + ลิงก์ `/settings/plan`
    - ทั้งสอง handler `try/catch` ครอบทั้งหมด (InMemoryEventBus `await` handler ทีละตัวและปล่อย error ทะลุไปถึง publisher —
      `inMemory.eventBus.ts:16-21` — จึงต้องกันไม่ให้ handler พังแล้วทำให้ action approve/reject ล้มหลัง commit ไปแล้ว)
- **หา recipient ข้าม domain** ผ่าน contract ของ notification (`domain/contracts/recipient.repository.ts`: `listPlatformAdminRecipients()`,
  `findRecipientByProfileId(id)`) ที่ implement ด้วย Public Service ของ `platformAdmin`/`users` (ต้องผ่าน UseCase ตามกฎ Public Service —
  ห้าม import Prisma repo ข้าม domain; `pnpm lint` ต้องผ่าน `ddd-boundaries`)

**C. Server Actions** (`server/tenant/infrastructure/actions/`)

- `adminTenantPlanPurchaseList/Approve/Reject.action.ts` — ใช้ `getPlatformAdminContext(traceId)` **แทน**
  `getAuthorizedActionContext`, `withTrace` + `mapErrorToResponse` เหมือนเดิม, mutation ทั้งสอง `revalidatePath('/admin/plan-purchases')`
  และ `revalidatePath('/', 'layout')` (banner ฝั่ง tenant)
- `tenantPlanPurchaseLatestRead.action.ts` — `getAuthorizedActionContext(traceId)` ไม่ใส่ permission (read; owner/ทุก role เห็นสถานะได้
  เหมือน `tenantSummaryReadAction`)
- `tenantPlanPurchaseAction` เดิม: เปลี่ยนแค่ผลลัพธ์ (PENDING) และ rollback ไฟล์สลิปเมื่อ throw เหมือนเดิม

### Frontend

**D. Admin route group `app/(admin)/admin/`**

- `layout.tsx` (Server Component): เรียก guard ฝั่ง server — ไม่ใช่ platform admin → `notFound()` (ไม่เผยว่ามีหน้านี้); admin →
  `AdminShell` เรียบๆ (header + nav "การซื้อแผน") **ไม่ใช้** `DashboardShell`/sidebar ที่ผูก workspace/Menu table
  (ไม่ใช้ระบบ Feature/Menu/Permission เพราะเป็นคนละ layer — CLAUDE.md "กฎเหล็ก Feature" ใช้กับฟีเจอร์ tenant ไม่ใช่ admin)
- `admin/plan-purchases/page.tsx` — **SSR-first** (มาตรฐานใหม่ของ CLAUDE.md): async Server Component เรียก
  `adminTenantPlanPurchaseListAction` แล้วส่ง `initialData` ให้ `plan-purchases-page-client.tsx` (`"use client"`)
- Client: tab `PENDING`/`APPROVED`/`REJECTED` (เปลี่ยน tab = `router.push` ด้วย search param `?status=` เพื่อให้ SSR ดึงใหม่),
  ตาราง desktop / card mobile, ปุ่มดูสลิป (dialog รูปจาก signed URL), `ApproveDialog` (ยืนยัน), `RejectDialog` (`useForm` + zod
  บังคับเหตุผล + `useFormAction`), สำเร็จแล้ว `router.refresh()`
- `admin` ไม่อยู่ใน `proxy.ts` allowlist → ต้อง login อยู่แล้ว (เดิม) — ไม่ต้องแก้ proxy; guard จริงคือ layout + ทุก action

**E. หน้า owner `/settings/plan`**

- โหลด `tenantPlanPurchaseLatestReadAction` เพิ่ม: `PENDING` → การ์ด "ส่งสลิปแล้ว รอตรวจสอบ" + disable ปุ่มซื้อทุกแผน;
  `REJECTED` (แถวล่าสุด) → แสดงเหตุผล + ซื้อใหม่ได้; `PurchasePlanDialog` toast สำเร็จเปลี่ยนเป็น "ส่งสลิปแล้ว รอเจ้าหน้าที่ตรวจสอบ"
  และเปลี่ยน `storageUploadAction({bucket: 'slips', ...})` (`PurchasePlanDialog.tsx:45`) เป็น `PLATFORM_SLIP_BUCKET` พร้อมเลิกส่ง `bucket`
  ให้ `tenantPlanPurchaseAction` (server กำหนดเอง)
- tenant `EXPIRED` ยังส่งสลิปได้ตามเดิม (`purchase_plan` ไม่ผูก feature) แต่ยังถูก block จนกว่าจะ approve — banner หมดอายุคงเดิม

## Tests

### Business rule tests (ออกแบบก่อน)

- **Rule A** — ซื้อแผนสร้างแถว `PENDING` เท่านั้น **ห้ามเปลี่ยน** `planId`/`status`/`currentPeriodEnd` ของ tenant
  → `it('records a PENDING purchase without touching the tenant plan, status or period')`
- **Rule B** — tenant หนึ่งมี PENDING ได้ครั้งละหนึ่งรายการ → `it('rejects a new purchase while another is still pending review')` (+ integration: partial unique index)
- **Rule C** — `amount` มาจาก `plan.price` ใน DB และ `billingPeriodDays` snapshot จาก plan ตอน submit เสมอ (คงกติกา Rule D/E/F เดิมของ
  self-service: ไม่รับ amount จาก client, plan ไม่มี/ซื้อไม่ได้ต้อง throw โดยไม่เขียน)
- **Rule D** — approve/reject ได้เฉพาะแถว `PENDING`; แถวที่ตัดสินไปแล้วต้อง throw `TenantPlanPurchaseNotPendingError`; approve ซ้ำ/พร้อมกัน
  2 ครั้ง ต้องสำเร็จครั้งเดียว (conditional `updateMany` count = 0 ครั้งที่สอง และ tenant ไม่ถูกต่ออายุซ้ำ)
  → `it('approves a pending purchase only once even when two admins confirm concurrently')`
- **Rule E** — approve = activate: `planId` ใหม่, `status: 'ACTIVE'`, `currentPeriodEnd` = ต่อท้ายวันเดิมถ้ายังไม่พ้น grace ไม่งั้นนับจากวัน
  approve, ด้วย `billingPeriodDays` ของ snapshot (ไม่ใช่ 30 hardcode, ไม่ใช่ค่าปัจจุบันของ plan) — ย้ายเทสต์ Rule G/grace เดิมของ
  `recordPlanPurchase` มาที่ approve
- **Rule F** — reject ต้องมีเหตุผล (ว่าง/เว้นวรรค → error), tenant ไม่ถูกแก้, ไฟล์สลิปไม่ถูกลบ
  → `it('rejects with a reason, leaves the tenant untouched and keeps the slip file')`
- **Rule G** — action ของ admin ทุกตัวต้อง block ผู้ที่ไม่ใช่ `PlatformAdmin` — รวมถึง `OWNER` ทุก tenant และผู้ถือ role
  `SUPER_ADMIN` ใน `Membership` (role นั้นไม่ให้สิทธิ์ admin) → `it('denies OWNER and membership SUPER_ADMIN; only PlatformAdmin passes')`
- **Rule H** — รายการที่ให้ admin เห็นต้องมี signed URL ของสลิปเฉพาะแถวที่ list คืนเท่านั้น (ไม่มี action รับ path อิสระจาก client
  มา sign) และ sign ด้วย `slipBucket` ของแถวนั้น (แถวเก่า `slips`, แถวใหม่ `platFormSlip`)
  → `it('signs only the slip paths of the returned rows using each row's own bucket')`
- **Rule I** — สลิปการซื้อแผนต้องอยู่ใน bucket `platFormSlip` ที่ server กำหนดเอง (ค่า `bucket` จาก client ไม่มีผล) และ `slipPath` ต้องขึ้นต้นด้วย
  `plan-purchases/<workSpaceId ของผู้เรียก>/` ไม่งั้น `TenantPlanPurchaseSlipInvalidError` โดยไม่เขียนอะไร
  → `it('rejects a slip path that does not belong to the caller workspace')`, `it('always stores the slip in the platform slip bucket')`
- **Rule J** — การแจ้งเตือนต้องไม่ทำให้ business action ล้ม: ส่งหลัง commit เท่านั้น (submit/approve/reject ที่ throw ก่อน commit ไม่ส่งอะไรเลย),
  และถ้า channel ส่งไม่สำเร็จ approve/reject/submit ยังสำเร็จ (error ถูก log ไม่ throw)
  → `it('still approves the purchase when the notification channel throws')`, `it('sends no notification when the purchase is not pending')`
- **Rule K** — ช่องทางแจ้งเตือนเสียบเพิ่มได้โดยไม่แก้ handler: dispatcher ส่งผ่านทุก channel ที่ `canReach` recipient ได้ และข้าม channel ที่ไปไม่ถึง
  (เช่น recipient ไม่มี `lineUserId`) — ทดสอบด้วย fake channel ตัวที่สอง
  → `it('delivers through every channel that can reach the recipient and skips the rest')`, `it('continues with other channels when one channel fails')`
- **Rule L** — audit ของ submit/approve/reject ต้องมี `tenantId` และ `workSpaceId` ใน `metadata` (admin ไม่มี workspace ของตัวเอง)
  → `it('records tenant and workspace in the audit metadata of approve and reject')`
- **Rule M** — เนื้อหาแจ้งเตือนถึง admin ต้องไม่มี signed URL ของสลิป (มีแค่ลิงก์หน้า admin) และแจ้ง owner ตามผล: approved มีวันใช้งานถึง,
  rejected มีเหตุผล → `it('links to the admin page without embedding the slip url')`

### Wiring/plumbing tests

- `getPlatformAdminContext` เรียก `setAuditContext` ด้วย `actorId` ของ admin และไม่เรียก membership/workspace resolver
- admin actions เรียก `getPlatformAdminContext` (ไม่ใช่ `getAuthorizedActionContext`) และ `revalidatePath` ที่ถูกต้อง
- `tenantPlanPurchaseAction` ยัง rollback ไฟล์สลิปเมื่อ use-case throw (รวมกรณี pending ซ้ำ)
- Repository integration (`*.int-spec.ts`, DB จริงตามแผน Testing): approve อัปเดตแถว + `Tenant` ใน `$transaction` เดียว (fail → rollback ทั้งคู่)
- Component: `/admin/plan-purchases` client (approve/reject dialog, บังคับกรอกเหตุผล), `/settings/plan` (PENDING → ปุ่มซื้อ disabled;
  REJECTED → เห็นเหตุผล), `admin/layout` (ไม่ใช่ admin → `notFound`)
- backfill script: แถวเดิมกลายเป็น `APPROVED` + `billingPeriodDays` ถูกต้อง, รันซ้ำไม่เปลี่ยนแถวที่ตัดสินแล้ว (idempotent)

## Verification

ผลที่รันแล้วโดย Claude: `pnpm test` ✅ (290 files, 1559 tests), `pnpm lint` ✅ (0 errors), `pnpm exec tsc --noEmit` ⚠️ — error ที่เกี่ยวกับงานนี้เหลือ
เฉพาะที่รอ Prisma client ใหม่ (ไฟล์ 4 ไฟล์ข้างบน) ส่วน error อื่นเป็น type error ใน spec เดิมที่มีอยู่ก่อน (Decimal mock ฯลฯ) ไม่ใช่ของงานนี้

ที่ **user ต้องทำเอง** (ตาม [[feedback_prisma_migration_commands]]):

1. สร้าง bucket `platFormSlip` (private) ใน Supabase ทั้ง dev/prod → `make migrate-create name=add-plan-purchase-review` →
   ต่อท้ายไฟล์ SQL ด้วย UPDATE + unique index (ดูหัวข้อ Schema) → `make migrate` → `make prisma-generate`
2. `pnpm exec tsx prisma/backfill-plan-purchase-status.ts` (safety net — ถ้า SQL ข้อ 1 ทำ UPDATE แล้วจะรายงานว่าไม่มีแถวให้แก้) และ
   `pnpm exec tsx prisma/seed-platform-admin.ts <admin-email>` (บัญชีต้อง sign up ไว้ก่อน)
3. `pnpm lint`, `pnpm build` (`tsc --noEmit`), `pnpm test`
4. Manual: owner ซื้อแผน → หน้า plan ขึ้น "รอตรวจสอบ", แผนยังเดิม → เข้า `/admin/plan-purchases` ด้วยบัญชี admin เห็นรายการ+สลิป →
   approve → แผน/สถานะ/วันหมดอายุของ tenant เปลี่ยน, reject อีกรายการ → owner เห็นเหตุผลและซื้อใหม่ได้; ตรวจว่า admin ได้ email ตอนมี
   PENDING ใหม่ และ owner ได้ email ตอนถูก approve/reject (env `EMAIL_*` ต้องตั้งไว้); ตรวจไฟล์สลิปใหม่อยู่ใน bucket `platFormSlip` และแถวเก่ายังเปิดดูได้จาก
   `slips`; ตรวจแถว `AuditLog` ของ approve/reject มี `tenantId`/`workSpaceId` ใน `metadata`; ล็อกอินด้วยบัญชี OWNER ธรรมดาเปิด
   `/admin/plan-purchases` ต้องเจอ 404 และเรียก admin action ตรงๆ ต้องได้ `error.platformAdmin.forbidden`; admin กด "ออกจากระบบ" ต้องออกได้

## Implementation notes (ที่ต่างจาก/เพิ่มเติมจากแผนข้างบน)

- **Submit คืน `{id, tenantId}`** (ไม่ใช่แค่ id) — เพื่อใส่ `tenantId` ใน audit metadata ของ submit (Rule L); `createPendingPlanPurchase`
  คืน `{id, tenantId}` จาก workspace lookup ที่มีอยู่แล้ว
- **`server/share/events/publishSafely.ts`** — orchestrator ทั้ง 3 (submit/approve/reject) publish ผ่าน helper นี้ที่ครอบ try/catch (log ด้วย
  `console.error`) เป็นชั้นป้องกันที่สอง (ชั้นแรกคือ handler/dispatcher ที่ไม่ throw) เพราะ `InMemoryEventBus` ปล่อย error ทะลุกลับไปผู้ publish
  ทั้งที่ commit ไปแล้ว (Rule J) — งานนี้คือการใช้ Domain Event bus ครั้งแรกจริงใน codebase (ก่อนหน้ามีแต่ infra)
- **Notification contracts แยกเป็น 2 ตัว** ตามที่ Public Service แต่ละ domain ทำได้จริง: `IPlatformAdminRecipientRepository` (implement โดย
  `PlatformAdminPublicService`) และ `IProfileRecipientRepository` (implement โดย `ProfilePublicService.findRecipientByProfileId` ที่เพิ่มใหม่)
  ทั้งคู่ผ่าน UseCase ตามกฎ Public Service และ **ไม่ log ชื่อ/อีเมล (PII) ลง audit log** (log แค่จำนวน/found) — และ `Profile.firstName/lastName`
  ถูกเข้ารหัส PII ใน DB จึงถอดรหัสก่อนคืนเป็นชื่อผู้ติดต่อ (`decryptPII` ใน `PlatformAdminPrismaRepository.listContacts`; ฝั่ง users ผ่าน
  `findProfileById` ที่ถอดให้แล้ว) — `email` ไม่ได้เข้ารหัส
- **Email channel escape HTML** ทุกข้อความ (ชื่อหอพัก/เหตุผลที่ปฏิเสธมาจาก tenant/admin) และอ่าน template แบบ lazy (ไม่อ่านไฟล์ทุกครั้งที่ประกอบ
  `tenantContainer()`); เพิ่ม `ErrorDomain.PLATFORM_ADMIN`/`NOTIFICATION`
- **บั๊กที่เจอระหว่างทำ:** `signOutAction` เดิมผ่าน `getAuthorizedActionContext` ที่ต้องมี membership → platform admin (ไม่มี membership) ออกจากระบบ
  ไม่ได้ จึงเพิ่ม `platformAdminSignOutAction` + ให้ `getPlatformAdminContext` คืน `supabaseServer` ด้วย (เหมือน `getAuthorizedActionContext`)
- **`platformAdminCheckAction`** ให้ `app/(admin)/admin/layout.tsx` ใช้ตัดสิน render/`notFound()` (layout ไม่มี traceId ให้เรียก context ตรงๆ)
- **หน้า `/settings/plan` ยังเป็น fetch-on-flag เดิม** (เพิ่มแค่ `tenantPlanPurchaseLatestReadAction` ใน `Promise.all`) — ไม่ migrate เป็น SSR-first ตามกติกา
  "migrate เมื่อต้องแก้ใหญ่เท่านั้น"; ส่วนหน้า admin ใหม่ใช้ SSR-first (`searchParams` `?status=&page=`) ตามมาตรฐานใหม่
- Storage: `ALLOWED_STORAGE_BUCKETS` เพิ่ม `platFormSlip` (ใช้ค่าคงที่ `PLATFORM_SLIP_BUCKET` จาก `server/share/constants/storageBuckets.ts` จุดเดียว);
  `storageDelete` เดิมตรวจ path ต้องมี workspaceId ของผู้เรียก จึง rollback สลิปที่ upload ไปแล้วได้ตามเดิม
- ลบ `recordPlanPurchase` ออกจาก `ITenantRepository` (แทนด้วยชุด `createPendingPlanPurchase`/`approvePlanPurchase`/…) และแก้ mock ใน spec ของ orchestrator อื่นๆ ที่
  สร้าง `ITenantRepository` ทั้งก้อน 8 ไฟล์

- **บั๊กหลัง implement (เจอตอนใช้จริง 2026-09-25): หน้า `/admin/plan-purchases` ขึ้น "Validation error"** — สาเหตุคือ `page.tsx` (Server Component) import ค่าคงที่
  `PLAN_PURCHASES_PAGE_SIZE` จากไฟล์ `"use client"`; Next แปลง export ที่ไม่ใช่ component จากไฟล์ client เป็น client reference ไม่ใช่ตัวเลขจริง ทำให้
  `take`/`skip` เป็นขยะและ zod ปฏิเสธ (vitest ไม่มี boundary นี้ เทสต์เดิมจึงไม่เจอ) — แก้โดยย้ายค่าไป `TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE` ใน
  `tenantPlanPurchaseReview.dto.ts` และเพิ่มเทสต์ `page.spec.tsx` ที่เช็ค source ว่า import จากไฟล์ client เฉพาะ component
- **Redirect admin จากหน้าแรก:** `app/(dashboard)/(protected)/page.tsx` เรียก `platformAdminStatusAction()` (boolean ไม่ throw — ไม่ใช้ `platformAdminCheckAction` เพราะจะ
  เขียน error log ทุกครั้งที่ผู้ใช้ปกติเปิดหน้าแรก) ถ้าเป็น platform admin → `redirect('/admin/plan-purchases')` ก่อนโหลดข้อมูลแดชบอร์ด; ผิดพลาด/ไม่ใช่ admin = แดชบอร์ดปกติ
  (fail-open) — เป็นแค่การนำทาง หน้า/action ของ admin ยัง guard เองทุกตัว; ทุกทางเข้าที่ผ่าน `/` (login, `/signin` ตอน login แล้ว) จึงถึงหน้า admin อัตโนมัติ
  และ**ไม่ต้องทำ setup checklist** ของ tenant ที่ติดมาตอน sign up (แก้คำอธิบายเดิมของแผนที่ว่า `/` จะขึ้น error — จริงๆ คือหน้า setup)

- **แก้รอบ 2 (2026-09-25): login แล้วยังเด้งไป `/settings`** — redirect ที่หน้าแรกอย่างเดียวไม่พอ เพราะ `app/(dashboard)/(protected)/layout.tsx` (ครอบหน้าแรก) `redirect("/settings")`
  เมื่อ setup checklist ของ workspace ยังไม่ครบ และบัญชี admin ที่ sign up ตามปกติมี workspace ที่ยังไม่ได้ตั้งค่า layout จึงเด้งก่อน — แก้ให้ layout เช็ค
  `platformAdminStatusAction()` **เฉพาะตอน checklist ยังไม่ครบ** (ผู้ใช้ปกติที่ตั้งค่าครบแล้วไม่มี query เพิ่ม) ถ้าเป็น platform admin ไม่บังคับ setup; lookup พัง = ถือเป็นผู้ใช้
  ปกติ (บังคับ setup ตามเดิม) — ตรวจแล้วว่านี่เป็นทางเดียวที่พา user ไป `/settings` หลัง login (grep redirect/router.push ทั้ง `app`, `components`, `hooks`)

- **ต่ออายุแผนปัจจุบันได้เสมอ (Rule N, 2026-09-25):** เดิมปุ่มของแผนที่ tenant ใช้อยู่ถูก disable (`disabled={isCurrentPlan || …}`) ทำให้แผนที่หมดอายุแล้วต่ออายุแผนเดิมไม่ได้
  ทั้งที่ banner "ต่ออายุแผน" พามาหน้านี้ และขัดกับดีไซน์ที่ tenant หมดอายุยังจ่ายเงินปลดล็อกได้ — backend รองรับอยู่แล้ว (submit ไม่ block แผนเดิม, approve ต่อท้ายวันเดิม/นับจากวัน
  อนุมัติตาม `computeNextPeriodEnd`) จึงแก้เฉพาะ UI: การ์ดแผนปัจจุบันเป็นปุ่ม "ต่ออายุแผนนี้" กดได้ทุกสถานะ (ACTIVE/PAST_DUE/EXPIRED), `PurchasePlanDialog` รับ `isRenewal`
  แสดงหัวข้อ/ปุ่ม "ต่ออายุ" และหมายเหตุวิธีนับระยะเวลา; มีรายการรอตรวจสอบอยู่ยัง disable ทุกการ์ดเหมือนเดิม (Rule B) — ไม่มีการเปลี่ยน backend/migration

  > **แก้ไข 2026-09-27 (supersede):** "ต่ออายุได้เสมอ" ข้างต้นถูกแทนที่แล้วด้วยหน้าต่างต่ออายุ 7 วัน (renew ได้เฉพาะเหลือ ≤7 วันหรือหมดอายุแล้ว)
  > พร้อมเพิ่มคิดราคาสำหรับอัปเกรด/บล็อกดาวน์เกรด — ดู `docs/feature/tenant/plan-change-pricing.md` (สาเหตุ: ต่ออายุได้ทุกเมื่อ + ต่อท้ายวันเดิม
  > เปิดช่องโหว่ให้ซื้อแผนถูกสะสมวันไว้ก่อนอัปเกรดทีเดียวได้ราคาถูกกว่าซื้อตรง) `isRenewal` prop ของ `PurchasePlanDialog` ถูกแทนด้วย `quote`
  > (ผลจาก `evaluatePlanChange()`) ที่บอกทั้ง kind และยอดที่ต้องโอนหลังหักส่วนลด

- **ระบุลูกค้าด้วยผู้ส่ง ไม่ใช่ชื่อ tenant (Rule S, 2026-09-25):** `signupEmail.orchestrator.ts:53,64` ตั้งชื่อ tenant และ workspace เป็น `'Default'` ตอน signup, ชื่อ workspace ถูกแก้
  ตอน first-time setup แต่ไม่มีที่ไหนแก้ชื่อ tenant — หน้า admin/dialog/อีเมลที่ใช้ชื่อ tenant จึงขึ้น "Default" ทุกราย จึงเปลี่ยนไปแสดง **ชื่อ+อีเมลผู้ส่งสลิป + ชื่อ workspace** (ผู้ส่งคือคนที่ชื่อ
  ตรงกับสลิปโอนเงินและติดต่อลูกค้าได้): ผู้ส่งค้นผ่าน `IProfileContactRepository` (contract ฝั่ง tenant → `ProfilePublicService.findContactsByIds` ผ่าน UseCase, batch เดียวต่อหน้า,
  ไม่ log ชื่อ/อีเมลลง audit) หาไม่เจอ/ล้มเหลว = แสดง "ไม่ทราบผู้ส่ง" ไม่ทำให้ทั้งรายการพัง; `PlanPurchaseSubmittedEvent` เพิ่ม `submitterProfileId` ให้อีเมลถึง admin มีบรรทัด "ผู้ส่ง";
  อีเมลถึง owner ตัดวลี "ของ {ชื่อ tenant}" ออก — ไม่มี migration/backfill; **ต้นเหตุ (ตั้งชื่อ tenant จากชื่อ workspace ตอน setup + backfill tenant เดิม) แยกเป็นงานอื่น ไม่อยู่ใน branch นี้**
  (`tenantName` ยังอยู่ใน audit metadata คู่กับ `tenantId` เท่านั้น)

ไฟล์หลักที่เพิ่ม/แก้: `prisma/schema/{tenant,platformAdmin,users}.prisma`, `server/platformAdmin/**`, `server/notification/**`,
`server/tenant/{domain/events,domain/services/planPeriod.service.ts,applications/tenant-plan-purchase-*,infrastructure/actions/*}`,
`server/share/{libs/adminActionContext.ts,events/publishSafely.ts,constants/storageBuckets.ts}`, `app/(admin)/admin/**`, `components/admin/admin-shell.tsx`,
`app/(dashboard)/settings/plan/**`, `prisma/{backfill-plan-purchase-status,seed-platform-admin}.ts`

## ข้อสรุปจาก open question รอบแรก + ที่ยังเหลือ

ตอบแล้ว (user + ตรวจโค้ด):

1. **AuditLog ไม่บังคับ workspace** — ตาราง `AuditLog` ไม่มีคอลัมน์ `workSpaceId` เลย ไม่ต้องแก้ schema; เก็บ tenant + workspace ใน `metadata` (Rule L)
2. **bucket ใหม่ `platFormSlip`** — service role ใน `StorageSupabaseRepository` ข้าม RLS อยู่แล้ว admin sign URL ได้โดยไม่ต้องเขียน policy; แถวเก่าเก็บ
   `slipBucket = 'slips'` (Rule H, I)
3. **admin หลัง login** — เดิมต้องพิมพ์ `/admin` เอง ตอนนี้หน้าแรกส่งไป `/admin/plan-purchases` ให้อัตโนมัติแล้ว (ดู Implementation notes)
4. **notification: email ตอนนี้ + LINE ทีหลังผ่าน layer** — หัวข้อ B2, Rule J/K/M

ที่ยังเหลือ / follow-up:

- LINE channel จริง: ต้องมีแหล่งเก็บ `lineUserId`/token ของ admin และ owner (ยังไม่มีในระบบ) + เลือก LINE Messaging API — แยกเป็นแผนของตัวเอง
  (LINE Notify ปิดบริการไปแล้ว) ตอนนี้ `NotificationRecipient.lineUserId` เป็นแค่ช่องเผื่อ ไม่มีโค้ดใช้
- นโยบาย SLA: tenant ที่ EXPIRED ระหว่างรอ approve ยังถูก block ต่อไป (ผลของ decision ข้อ 1) — email แจ้ง admin ช่วยลดเวลารอ
- Vercel: ส่ง email ใน request เดียวกับ action ผ่าน `after()` ของ `NodemailerRepository` เดิม; ถ้าจำนวน admin เยอะมากค่อยพิจารณา queue
  (`EVENT_BUS_DRIVER=queue` มีให้แล้ว)
