# Audit: Tenant Leak & Cross-Domain Leak

> **สถานะ:** ผลการตรวจ (audit) เท่านั้น — ยังไม่มีโค้ดถูกแก้ แต่ละ finding ที่ต้องแก้ต้องเขียนแผนแยกตาม workflow
> Trace → Plan → Approve → TDD ใน `docs/fix/<domain>/` ก่อน implement
>
> วันที่ตรวจ: 2026-09-29 (branch `develop` @ `2dc8801`) — ตรวจซ้ำ 2026-09-30 (`develop` @ `a6a5710`) ดู
> "ผลการตรวจซ้ำ 2026-09-30" ด้านล่าง

## สรุป

| # | ระดับ | หัวข้อ | ประเภท |
|---|---|---|---|
| T1 | 🔴 สูง | storage path/bucket มาจาก client โดยไม่ตรวจความเป็นเจ้าของ → อ่าน/ลบไฟล์ข้าม tenant ได้ — ✅ แก้แล้ว (`docs/fix/storage/storage-path-ownership.md`) | Tenant leak |
| T2 | 🟡 กลาง | `previousId` ของ adjustment-create ไม่ถูก validate → ล็อกการแก้ไข adjustment ของ tenant อื่นได้ — ✅ แก้แล้ว (`docs/fix/billing/adjustment-previous-id-unvalidated.md`, `cc37d2f`) | Tenant leak |
| T3 | 🟢 ต่ำ | `findFirst` membership fallback ไม่กรอง workspace ที่ถูก soft-delete — ✅ แก้แล้ว (`docs/fix/security/list-scope-and-membership-fallback.md`) | Scoping |
| T4 | 🟢 ต่ำ | list repository ใช้ `filter?.workSpaceId` แบบ optional (defense-in-depth) — ✅ แก้แล้ว (`docs/fix/security/list-scope-and-membership-fallback.md`; root cause จริงคือ `filter.optional()` ใน `RequestListSchema` กระทบ list ทั้ง 12 ตัว) | Scoping |
| T5 | 🟡 กลาง | meter update path ทับแถวเดิม/เชื่อยอดเงินจาก client/ข้าม billing lock ได้ และ create ตรวจ lock แค่ cycle ของแถวแรก — ✅ แก้แล้ว (`docs/fix/meter/meter-record-write-integrity.md`, `0987618`) | Integrity (เจอระหว่างทำ T2) |
| T6 | 🟢 ต่ำ | `folder` ของ storage upload เป็น free-form → เขียนไฟล์ลงใต้ prefix ของ tenant อื่นได้ (write-only) — ✅ แก้แล้ว (`docs/fix/storage/storage-upload-folder-allow-list.md`) | Tenant leak |
| C1 | 🔴 สูง (ต้นเหตุของ T1) | `workSpace.container`/`user.container` ใช้ `StorageSupabaseRepository` ตรงๆ ข้าม scope check ของ storage domain — ✅ แก้แล้ว (`docs/fix/storage/storage-path-ownership.md`) | Cross-domain |
| C2 | 🟡 กลาง | `auth.container`/`authorize.container` ยัง import Prisma repo ของ domain อื่นตรงๆ (legacy allowlist) — ✅ แก้แล้ว (`docs/fix/architecture/auth-cross-domain-public-services.md`) | Cross-domain |
| C3 | 🟡 กลาง | ช่องโหว่ใน ESLint rule `ddd-boundaries` — ✅ แก้แล้ว (`docs/fix/architecture/ddd-boundaries-lint-gaps.md`) | Cross-domain |
| C4 | 🟢 ต่ำ | `billingConfigRead.action.ts` ยังใช้ pattern เก่า ไม่ `setAuditContext` — ✅ แก้แล้ว (`docs/fix/architecture/ddd-boundaries-lint-gaps.md`) | Cross-domain |

## สิ่งที่ตรวจแล้ว **ไม่พบปัญหา**

- **Server actions ทั้ง 104 ตัว** — ได้ `workSpaceId` จาก `getAuthorizedActionContext()`/`getPlatformAdminContext()` และ
  spread input ของ client **ก่อน** เติม `workSpaceId` เสมอ (`{...command, workSpaceId}`) — client override ไม่ได้
  list action ทุกตัว inject `filter: {...command.filter, workSpaceId}` ถูกต้อง
- **Update/delete ทุกตัวใน repository** — `findFirst({id, workSpaceId})` เป็น guard ก่อน แล้วจึง `update({where: {id}})`
- **Foreign ID ที่ client ส่งมา** — `roomId` (adjustment/specialCharge/roomSubscription create/update, `createMany`),
  `invoiceId` (slip create, invoice item revise), meter record `roomId` (`findExistByIds`), `membershipId`
  (role change/remove), workspace `id` (update/delete เช็ค `tenantId` ตรงกัน) — ตรวจกับ workspace/tenant ของผู้เรียกทั้งหมด
- **Invoice item revise** — ทุก strategy ใช้ `invoice.roomId` จาก invoice ที่โหลดด้วย `workSpaceId` แล้ว ไม่ใช่จาก client
- **Role escalation** — `assignableRoleSchema` จำกัดแค่ `OWNER/OPERATOR/USER`, user management gate ด้วย
  `*_user` ที่มีเฉพาะ `SUPER_ADMIN/OWNER`
- **Workspace switch** — `findByProfileAndWorkspace` กรอง `deletedAt` ทั้ง membership และ workspace
- **ไม่มี** `route.ts`/API route และไม่มีการใช้ Prisma/container ตรงๆ ใน `app/`, `components/`, `hooks/`
- **Cache** — `unstable_cache` ทั้ง 2 จุด (`workspace-profile`, `billing-config`) key ด้วย `workSpaceId`
- **Event bus** — `createEventBus()` สร้างใหม่ต่อ container call ไม่มี subscription สะสมข้าม request
- **Platform admin actions** — gate ด้วย `getPlatformAdminContext()` ทั้งหมด, `reviewerId` มาจาก session
- **`pnpm lint`** — ไม่มี error `ddd-boundaries`

---

## Tenant Leak

### T1 🔴 storage path/bucket มาจาก client โดยไม่ตรวจความเป็นเจ้าของ

4 feature บันทึก storage path ที่ client ส่งมาลง DB โดยตรง แล้วนำไปสร้าง signed URL หรือลบไฟล์ด้วย **service-role key**
(`supabaseAdmin`) โดยไม่ตรวจว่า path นั้นเป็นของผู้เรียกจริง

| Feature | ค่าที่ client ส่งมา | อ่าน (signed URL) | ลบไฟล์เก่า |
|---|---|---|---|
| Profile avatar | `avatarPath` **+ `avatarBucket`** (`server/users/applications/dto/profile.dto.ts:11-12`) | `server/users/applications/profile-read/profileRead.orchestrator.ts:24` | `server/users/applications/profile-update/profileUpdate.orchestrator.ts:39` — ผ่าน `StorageSupabaseRepository` ตรง **ไม่มี scope check → ลบได้ทุกไฟล์ทุก bucket** |
| Payment method QR | `qrImagePath` **+ `qrImageBucket`** (`server/billing/applications/dto/paymentMethod.dto.ts:13-14`) | `server/billing/applications/payment-method-list/paymentMethodList.orchestrator.ts:24` — bucket ใดก็ได้ | ผ่าน `StoragePublicService` → scope check กันไว้ |
| Workspace logo | `logoPath` (`server/workSpaces/applications/dto/workSpace.dto.ts:8`) | `server/workSpaces/applications/workspace-profile-read/workSpaceProfileRead.orchestrator.ts:38` | `server/workSpaces/applications/workspace-profile-update/workSpaceProfileUpdate.orchestrator.ts:41` — ผ่าน `StorageSupabaseRepository` ตรง **ไม่มี scope check** |
| Billing slip | `slipPath` (`server/billing/applications/dto/slip.dto.ts:12`) | `server/billing/applications/slip-list/slipList.orchestrator.ts:18` | ผ่าน `StoragePublicService` → scope check กันไว้ |

**สถานการณ์โจมตี:**
1. ผู้ใช้ tenant A บันทึก `avatarPath`/`logoPath`/`qrImagePath`/`slipPath` เป็น path ไฟล์ของ tenant B
2. อ่านโปรไฟล์/รายการ → ได้ signed URL ของไฟล์ tenant B (cross-tenant read) — avatar และ payment method QR
   เลือก bucket เองได้ด้วย รวมถึง bucket slip ของ platform (plan purchase)
3. อัปเดต avatar/logo อีกครั้งเป็นค่าอื่น → ขั้น "ลบไฟล์เก่า" ลบไฟล์ของ tenant B ทิ้ง (cross-tenant delete)

**สิ่งที่บรรเทาอยู่:** path รูปแบบ `<folder>/<scopeId>/<timestamp>-<random 8 ตัว>.<ext>` (`storage.supabase.repository.ts:10`)
ผู้โจมตีต้องรู้ path ที่รั่วมาก่อน — ปัจจุบันความลับของชื่อไฟล์คือการป้องกันเดียว (security by obscurity)

**ตัวอย่างที่ทำถูกแล้วในโปรเจกต์:** `server/tenant/applications/tenant-plan-purchase/tenantPlanPurchase.orchestrator.ts:38`
— บังคับ `startsWith(ownSlipPrefix)` และปฏิเสธ `..`

**แนวทางแก้ (ต้องเขียนแผนแยก):**
- ตรวจ path ใน orchestrator ของทั้ง 4 feature ด้วย prefix ของ scope ตัวเอง (`<folder>/<workSpaceId>/` หรือ
  `<folder>/<actorId>/` สำหรับ avatar) + ปฏิเสธ `..` — แยกเป็น domain service ที่ใช้ร่วมกัน
- ตัด `avatarBucket`/`qrImageBucket`/`bucket` ออกจาก input ของ client — ให้ server กำหนด bucket เอง
- เปลี่ยนเงื่อนไขใน `server/storage/applications/storage-delete/storageDelete.orchestrator.ts:13`
  (`path.split('/').includes(scopeId)`) เป็น strict prefix check
- พิจารณาให้ `StorageCreateSignedUrl(s)Orchestrator` ตรวจ bucket allow-list + scope ด้วย (ตอนนี้ไม่มีเลย)

### T2 🟡 `previousId` ของ adjustment-create ไม่ถูก validate

- `server/billing/applications/dto/adjustment.dto.ts:22` รับ `previousId` จาก client
- `server/billing/applications/adjustment-create/adjustmentCreate.orchestrator.ts:30` บันทึกเป็น `referenceId` ตรงๆ
- guard "แถวนี้ถูกแทนที่แล้วหรือยัง" ใน `server/billing/infrastructure/prisma/adjustment.prisma.repository.ts:125`
  (`where: {referenceId: existing.id, deletedAt: null}`) **ไม่ scope ด้วย workspace**

**ผลกระทบ:** tenant A สร้าง adjustment โดยตั้ง `previousId` = id adjustment ของ tenant B → tenant B แก้ไข adjustment
นั้นไม่ได้อีก (ได้ `Failed to update adjustment`) — ต้องรู้ id เป้าหมาย

**แนวทางแก้:** frontend ไม่ได้ส่ง field นี้เลย (grep ใน `app/`/`components/`/`hooks/` ไม่พบ) → ลบ `previousId`
ออกจาก DTO และ orchestrator; เพิ่ม `workSpaceId` ใน guard superseded ของ adjustment/specialCharge/roomSubscription
เป็น defense-in-depth

### T5 🟡 meter record write integrity (✅ แก้แล้ว)

เจอระหว่างทำ T2 — ไม่ใช่ tenant leak โดยตรง แต่เป็นช่องที่ client ข้ามกติกา "lineage + ล็อกหลังออกบิล + ยอดเงินคำนวณฝั่ง
server" ได้ภายใน workspace ตัวเอง:

- `meterRecordUpdateAction` (ไม่มี UI ใช้) ทับแถวเดิม เชื่อ `totalAmount` จาก client และตรวจ billing lock ด้วย cycle
  ที่ client ส่งมา
- `meterRecordCreate` ตรวจ billing lock เฉพาะ cycle ของ `commands[0]` → batch ที่ผสมหลาย cycle ข้าม lock ได้

**แก้แล้ว** (`0987618`): ลบ update/delete path ของ meter record ทิ้ง และ create ปฏิเสธ batch ที่มีหลาย cycle —
รายละเอียดใน `docs/fix/meter/meter-record-write-integrity.md`

### T6 🟢 `folder` ของ storage upload ไม่ถูก validate

- `server/storage/applications/dto/storage.dto.ts:14` รับ `folder` เป็น string อะไรก็ได้
- `server/storage/infrastructure/supabase/storage.supabase.repository.ts` สร้าง path เป็น
  `${folder}/${scopeId}/<timestamp>-<random>.<ext>` แล้วอัปโหลดด้วย service-role key (`supabaseAdmin`)
- ผู้ใช้ tenant A ส่ง `folder: "slips/<workSpaceId ของ B>"` → ไฟล์ไปอยู่ที่ `slips/<B>/<A>/...` คือ**ใต้ prefix ของ tenant B**

**ผลกระทบ:** write-only — A อ่าน/ลบไฟล์นั้นไม่ได้ (`isPathInScope` เช็ค segment ที่ 2 = scope ของ A) และ record ของ A
บันทึก path นั้นไม่ได้ (`isOwnedStoragePath` เช็ค prefix ของ A) แต่ทำลาย invariant ที่ ownership check ทั้งชุดพึ่งพาอยู่
("ไฟล์ใต้ `<folder>/<scopeId>/` ถูกอัปโหลดโดย scope นั้นเท่านั้น") และทำให้ tenant หนึ่งยัด storage ของอีก tenant ได้

**แก้แล้ว:** `docs/fix/storage/storage-upload-folder-allow-list.md` — จำกัด `folder` เป็น allow-list ต่อ bucket (frontend ใช้แค่ค่าคงที่ 5 ตัว:
`plan-purchases`, `SLIP_FOLDER`, `AVATAR_FOLDER`, `WORKSPACE_LOGO_FOLDER`, `PAYMENT_METHOD_QR_FOLDER`) หรืออย่างน้อย
ปฏิเสธ `/` และ `..` ใน `folder`

### T3 🟢 membership fallback ไม่กรอง workspace ที่ถูก soft-delete

- `server/users/infrastructure/memberShip.prisma.repository.ts:47` (`findFirst`) กรองแค่ `membership.deletedAt`
  ไม่มี `workspace: {deletedAt: null}` เหมือน `findByProfileAndWorkspace` (บรรทัด 38)
- `server/workSpaces/infrastructure/prisma/workSpace.prisma.repository.ts:63` (`softDelete`) ไม่ลบ membership ตาม
- ผล: ถ้าไม่มี/cookie workspace เพี้ยน ผู้ใช้อาจถูก resolve เข้า workspace ที่ถูกลบไปแล้ว (อยู่ใน tenant เดียวกัน ไม่ข้าม tenant)

### T4 🟢 list repository ใช้ `filter?.workSpaceId` แบบ optional

repository ของ adjustment/specialCharge/roomSubscription/commonExpense/utilitySetting/meterRecord ฯลฯ ใช้
`where: {workSpaceId: filter?.workSpaceId}` — ถ้าผู้เรียกในอนาคตลืมส่ง Prisma จะตัดเงื่อนไขทิ้ง (`undefined`)
และคืนข้อมูล**ทุก tenant** ปัจจุบันผู้เรียกทุกตัวส่งค่าครบ — แนะนำบังคับ `workSpaceId` เป็น required ใน filter schema
หรือ throw ใน repository ถ้าไม่มีค่า

---

## Cross-Domain Leak

### C1 🔴 container ใช้ `StorageSupabaseRepository` ตรงๆ ข้าม storage domain

- `server/workSpaces/di/workSpace.container.ts:4` และ `server/users/di/user.container.ts` (อยู่ใน
  `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS`) `new StorageSupabaseRepository()` ตรง แทนที่จะใช้ `storagePublicService()`
- เลยข้าม `StorageDeleteOrchestrator` ที่มี scope check → **เป็นต้นเหตุที่ delete ของ logo/avatar ใน T1 ไม่ถูก scope**
- แก้พร้อม T1: ย้ายไปใช้ `StoragePublicService` (ประกาศ contract ใน `workSpaces`/`users` แล้วให้ `StoragePublicService`
  implement) แล้วลบทั้งสองไฟล์ออกจาก legacy allowlist

### C2 🟡 auth containers import Prisma repo ของ domain อื่นตรงๆ

- `server/auth/di/auth.container.ts` → `tenant`, `users`, `workSpaces` `infrastructure/prisma/*`
- `server/auth/di/authorize.container.ts` → `users/infrastructure/memberShip.prisma.repository`,
  `users/infrastructure/prisma/profile.prisma.repository`
- อยู่ใน legacy allowlist ทั้งหมด — ยังไม่ migrate เป็น Public Service ตาม CLAUDE.md

### C3 🟡 ช่องโหว่ใน ESLint rule `eslint-rules/ddd-boundaries.mjs`

1. **ไฟล์ repository ผิดที่หลุดจาก regex** — `server/users/infrastructure/memberShip.prisma.repository.ts` ไม่ได้อยู่ใน
   `infrastructure/prisma/` จึงไม่ match `/\/infrastructure\/(prisma|supabase)\//` — container ใหม่ใดๆ import
   ไฟล์นี้ได้โดยไม่โดน error (แก้: ย้ายไฟล์ไป `infrastructure/prisma/` หรือขยาย regex เป็น `\.prisma\.repository`)
2. **DI container import container ใดๆ ของ domain อื่นได้** ไม่ใช่เฉพาะ `*Public.container` ตามที่ CLAUDE.md ระบุ —
   เช่น `server/tenant/di/tenant.container.ts` → `server/notification/di/notification.container.ts`
3. **Action import `auth/di/*` ได้ทุกไฟล์** ไม่ใช่เฉพาะ `authorize.container` — เช่น
   `server/platformAdmin/infrastructure/actions/platformAdminSignOut.action.ts` → `auth/di/auth.container`

### C4 🟢 `billingConfigRead.action.ts` ใช้ pattern เก่า

`server/billing/infrastructure/actions/billingConfigRead.action.ts` เรียก `getRequestMeta` + `cookies` +
`getSupabaseServer` + `authorizedHelper` เองแทน `getAuthorizedActionContext()` → ไม่ได้เรียก `setAuditContext()`
ถ้าในอนาคต path นี้เรียก Public Service ข้าม domain จะไม่มี `workSpaceId`/`actorId` ใน ALS (storage delete จะ fail-closed
แต่ audit log จะขาดข้อมูล) — แก้เป็น `getAuthorizedActionContext(traceId)` (ไม่ใส่ permission เพราะเป็น action กลาง)

---

## ลำดับความสำคัญที่แนะนำ

1. ~~**T1 + C1**~~ ✅ — `docs/fix/storage/storage-path-ownership.md`
2. ~~**T2**~~ ✅ — `docs/fix/billing/adjustment-previous-id-unvalidated.md` (+ ~~**T5**~~ ✅ ที่เจอระหว่างทาง)
3. ~~**C3**~~ ✅ (+ ~~**C4**~~ ✅) — `docs/fix/architecture/ddd-boundaries-lint-gaps.md`
4. ~~**T6**~~ ✅ — allow-list `folder` ของ storage upload — `docs/fix/storage/storage-upload-folder-allow-list.md`
5. ~~**T3, T4**~~ ✅ — `docs/fix/security/list-scope-and-membership-fallback.md`
6. ~~**C2**~~ ✅ — `docs/fix/architecture/auth-cross-domain-public-services.md` — audit นี้ปิดครบทุกข้อแล้ว

## ผลการตรวจซ้ำ 2026-09-30 (`develop` @ `a6a5710`)

ตรวจซ้ำหลัง merge T1/C1, T2, T5, C3/C4:

- **Server actions 102 ตัว** — ทุกตัวได้ `workSpaceId`/`actorId` จาก `getAuthorizedActionContext()`/
  `getPlatformAdminContext()` ยกเว้น auth flow ก่อน login 5 ตัว (signIn/signup/forgot/reset/verify — ถูกต้องตามบริบท)
  ไม่มี action ไหนวาง `workSpaceId` ก่อน spread input ของ client และไม่มี action ไหนใช้ `authorizedHelper`/
  `getRequestMeta` แยกเองแล้ว
- **Write by id ใน repository 27 ไฟล์** — ทุกจุดมี `findFirst({id, workSpaceId})` guard ก่อน หรือ orchestrator ตรวจ
  ความเป็นเจ้าของก่อนเรียก (workspace update/delete เทียบ `tenantId`, membership role change/remove ผ่าน
  `findById(membershipId, workSpaceId)`, profile update บังคับ `profileId = actorId`, meter `deactivateByIds` ได้ id
  จาก `findActiveByCycle(workSpaceId)`)
- **Read ที่รับ id จาก client** — invoice preview/regenerate: `findByCycle([command.roomId])` ของ meter ไม่ scope
  แต่ผลถูก merge เข้า `data.rooms` ที่กรอง `workSpaceId` แล้วเท่านั้น ห้องของ tenant อื่นจึงถูกทิ้ง; plan purchase
  cancel/slip-read หาแบบ tenant-scoped (`findPlanPurchaseByWorkSpaceId`/`findPlanPurchaseSlipByWorkSpaceId`);
  `findPlanPurchaseById` (ไม่ scope) ถูกเรียกเฉพาะ platform-admin approve/reject และหลังสร้างรายการของตัวเอง
- **Storage** — bucket allow-list, strict scope check ตอนลบ (`isPathInScope`), `isOwnedStoragePath` ตอนบันทึก
  avatar/logo/QR/slip ครบ — เจอช่องใหม่ **T6** (`folder` free-form)
- **ยังเปิดอยู่:** T3, T4 (`filter?.workSpaceId` ยังเหลือ 17 จุด — ผู้เรียกปัจจุบันส่งครบทุกตัว), C2 (legacy allowlist
  เหลือ `auth/di/auth.container.ts`, `auth/di/authorize.container.ts`), T6
- `pnpm lint` — 0 error (34 warning); spec ของ `eslint-rules` + `server/storage` ผ่าน 76/76

## Verification (ของ audit นี้)

- `pnpm lint` — ไม่มี error `ddd-boundaries`
- grep ครบทุก `*.action.ts` (104 ไฟล์) และ `infrastructure/prisma/*.ts` (23 ไฟล์)
- อ่าน orchestrator ของทุก use-case ที่รับ foreign ID หรือ storage path จาก client
