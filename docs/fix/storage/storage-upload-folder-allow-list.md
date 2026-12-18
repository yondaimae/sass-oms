# Fix: `folder` ของ storage upload ไม่ถูก validate — เขียนไฟล์ลงใต้ prefix ของ tenant อื่นได้ (T6)

> **สถานะ:** ✅ Implemented + merged เข้า `develop` (`66ba515`, `e73af30`) — ผล manual verification (หัวข้อ Verification)
> ยังไม่ได้บันทึกไว้ในเอกสารนี้ — ดู "ผลการ implement" ท้ายไฟล์
>
> ที่มา: `docs/fix/security/tenant-and-cross-domain-leak-audit.md` ข้อ T6 (🟢 ต่ำ) — เจอตอนตรวจซ้ำ 2026-09-30
> (`develop` @ `a6a5710`) ต่อจาก `docs/fix/storage/storage-path-ownership.md` (T1 + C1)

## บริบท/ปัญหา

### Flow ปัจจุบัน

1. Client เรียก `storageUploadAction({file, bucket, folder})`
   (`server/storage/infrastructure/actions/storageUpload.action.ts`) — action เติม `workSpaceId`/`actorId` จาก session
   แล้ว parse ด้วย `storageUploadSchema`
2. `storageUploadSchema` (`server/storage/applications/dto/storage.dto.ts:13-14`):
   - `bucket` ตรวจกับ `ALLOWED_STORAGE_BUCKETS` แล้ว (T1)
   - **`folder: z.string().min(1).default('uploads')` — รับ string อะไรก็ได้** (รวม `/` และ `..`)
3. `StorageUploadOrchestrator.execute()` (`server/storage/applications/storage-upload/storageUpload.orchestrator.ts:12-13`)
   หา `scopeId` ด้วย `resolveStorageScopeId(bucket, command)` แล้วส่ง `command.folder` ต่อให้ repository ตรงๆ
   **ไม่ตรวจ folder เลย**
4. `StorageSupabaseRepository.upload()` (`server/storage/infrastructure/supabase/storage.supabase.repository.ts:10`)
   สร้าง path `${folder}/${scopeId}/${Date.now()}-${uniqueId}.${ext}` แล้วอัปโหลดด้วย `supabaseAdmin` (service-role
   key ข้าม RLS)

### Root cause

ownership check ทั้งชุดจาก T1 ตั้งอยู่บน invariant เดียว: **"ไฟล์ที่อยู่ใต้ `<folder>/<scopeId>/` ถูกอัปโหลดโดยเจ้าของ
scope นั้นเท่านั้น"** —

- ตอนลบ: `isPathInScope()` (`server/storage/domain/services/storageScope.service.ts`) เช็ค segment ที่ 2 = scopeId
- ตอนบันทึก/อ่าน path: `isOwnedStoragePath(path, folder, scopeId)` (`server/share/libs/storagePath.ts`) เช็ค prefix
  `<folder>/<scopeId>/` — ใช้ใน avatar, workspace logo, payment method QR, billing slip; plan purchase ใช้
  `startsWith(\`${PLAN_PURCHASE_SLIP_FOLDER}/${workSpaceId}/\`)` แบบเดียวกัน
  (`server/tenant/applications/tenant-plan-purchase/tenantPlanPurchase.orchestrator.ts:37`)

แต่เพราะ `folder` มาจาก client และวาง**หน้า** `scopeId` ผู้ใช้จึงควบคุม segment แรกๆ ของ path ได้เอง:

| input จาก tenant A | path ที่ได้ | segment ที่ 2 |
|---|---|---|
| `bucket: 'slips', folder: 'payments'` (ปกติ) | `payments/<A>/…` | `<A>` ✅ |
| `bucket: 'slips', folder: 'payments/<B>'` | `payments/<B>/<A>/…` | **`<B>`** ❌ |
| `bucket: 'workspace', folder: 'logos/<B>'` | `logos/<B>/<A>/…` | **`<B>`** ❌ |
| `bucket: 'slips', folder: 'logos'` (folder ของ bucket อื่น) | `logos/<A>/…` ใน bucket `slips` | `<A>` (ไม่ข้าม tenant แต่ผิด layout) |

### ผลกระทบ

- **write-only ข้าม tenant** — A วางไฟล์ใต้ prefix ของ B ได้ (`payments/<B>/…`, `logos/<B>/…`, `avatars/<userB>/…`,
  `plan-purchases/<B>/…`)
- A **อ่าน/ลบไฟล์นั้นไม่ได้**: `isPathInScope` ของ A เช็ค segment ที่ 2 = `<A>` ไม่ผ่าน; record ของ A บันทึก path นั้น
  ไม่ได้เพราะ `isOwnedStoragePath` เช็ค prefix ของ A
- แต่ทำลาย invariant ข้างบน — ไฟล์ใต้ prefix ของ B ผ่าน `isOwnedStoragePath(…, <B>)` ได้ทั้งที่ B ไม่ได้อัปโหลด ถ้า
  ในอนาคตมี flow ใดที่เชื่อ "ไฟล์ใต้ prefix ของฉัน = ของฉัน" (เช่น list ไฟล์ใน folder, cleanup orphan) จะกลายเป็นช่องโหว่ทันที
- tenant หนึ่งยัด storage (quota/ค่าใช้จ่าย) ใต้ namespace ของอีก tenant ได้

**สิ่งที่บรรเทาอยู่:** ต้องรู้ `workSpaceId`/`profileId` ของเป้าหมาย และไม่มี flow ปัจจุบันไหน list ไฟล์ตาม prefix

### folder ที่ frontend ใช้จริง (ทั้งหมด 5 คู่)

| Feature | bucket | folder | ผู้เรียก |
|---|---|---|---|
| Profile avatar | `AVATAR_BUCKET` (`avatars`) | `AVATAR_FOLDER` (`avatars`) | `components/settings/profileInfoForm.tsx:57` |
| Workspace logo | `WORKSPACE_BUCKET` (`workspace`) | `WORKSPACE_LOGO_FOLDER` (`logos`) | `components/workspace/profileForm.tsx:61` |
| Payment method QR | `WORKSPACE_BUCKET` (`workspace`) | `PAYMENT_METHOD_QR_FOLDER` (`payment-method`) | `components/payment-method/form.tsx:54` |
| Billing slip | `SLIP_BUCKET` (`slips`) | `SLIP_FOLDER` (`payments`) | `app/(dashboard)/(protected)/billing/components/ConfirmPaymentDialog.tsx:53`, `ReplaceSlipDialog.tsx:78` |
| Plan purchase slip | `PLATFORM_SLIP_BUCKET` (`platFormSlip`) | `'plan-purchases'` **hardcode** (ควรเป็น `PLAN_PURCHASE_SLIP_FOLDER`) | `app/(dashboard)/settings/plan/components/PurchasePlanDialog.tsx:69` |

ไม่มีผู้เรียกไหนพึ่ง default `'uploads'` และ `'uploads'` ก็ไม่ใช่ folder ที่ orchestrator ของ feature ใดยอมรับตอนบันทึก path

## แนวทางแก้ไข

หลักการเดียวกับ bucket ใน T1: **folder ต้องเป็นค่าที่ server รู้จัก และต้องจับคู่กับ bucket ให้ถูก** — เทียบแบบ
exact match กับ allow-list ต่อ bucket (exact match ปิด `/` และ `..` ไปในตัว ไม่ต้องมี regex แยก)

### Backend — `server/share/constants/storageBuckets.ts`

เพิ่ม allow-list ต่อ bucket ไว้ข้าง `ALLOWED_STORAGE_BUCKETS` (ไฟล์เดียวกับที่ frontend ใช้อ้าง folder อยู่แล้ว):

```ts
// folder ที่แต่ละ bucket ยอมรับตอนอัปโหลด — exact match เท่านั้น (ห้ามมี `/` หรือ `..` เพราะ folder วางหน้า scopeId
// ใน path) ดู docs/fix/storage/storage-upload-folder-allow-list.md
export const ALLOWED_STORAGE_FOLDERS: Record<(typeof ALLOWED_STORAGE_BUCKETS)[number], readonly string[]> = {
    [AVATAR_BUCKET]: [AVATAR_FOLDER],
    [WORKSPACE_BUCKET]: [WORKSPACE_LOGO_FOLDER, PAYMENT_METHOD_QR_FOLDER],
    [SLIP_BUCKET]: [SLIP_FOLDER],
    [PLATFORM_SLIP_BUCKET]: [PLAN_PURCHASE_SLIP_FOLDER],
};
```

ใช้ `Record<bucket, …>` เพื่อให้ `tsc` บังคับว่าเพิ่ม bucket ใหม่ใน `ALLOWED_STORAGE_BUCKETS` แล้วต้องระบุ folder ด้วย

### Backend — storage domain service (`server/storage/domain/services/storageScope.service.ts`)

เพิ่มฟังก์ชันคู่กับ `assertAllowedBucket()`:

```ts
// folder ต้องอยู่ใน allow-list ของ bucket นั้นแบบ exact match — กัน client ใส่ `payments/<workSpaceId อื่น>` ให้ path
// ไปอยู่ใต้ prefix ของ tenant อื่น (T6)
export function assertAllowedFolder(bucket: string, folder: string): void {
    const folders = (ALLOWED_STORAGE_FOLDERS as Record<string, readonly string[]>)[bucket];
    if (!folders || !folders.includes(folder)) {
        throw new StorageAccessDeniedError();
    }
}
```

### Backend — `StorageUploadOrchestrator`

เรียก guard **ก่อน** resolve scope และก่อนเขียน storage:

```ts
async execute(command: StorageUploadCommand) {
    const file = command.file as File;
    assertAllowedFolder(command.bucket, command.folder);
    const scopeId = resolveStorageScopeId(command.bucket, command);
    const storage = await this.storageRepository.upload(file, command.bucket, command.folder, scopeId);
    ...
}
```

วาง guard ที่ orchestrator (ไม่ใช่ใน zod DTO) เพราะเป็น business rule ที่ขึ้นกับคู่ bucket+folder และให้มีผลกับทุกทางที่
เรียก upload orchestrator ไม่ใช่แค่ทางที่ผ่าน DTO — เหมือน `resolveStorageScopeId` ที่อยู่ใน domain service อยู่แล้ว

### Backend — `storage.dto.ts`

- ลบ `.default('uploads')` ออกจาก `folder` — ไม่มีผู้เรียกใช้ และ `'uploads'` ไม่อยู่ใน allow-list ของ bucket ไหน ถ้าคง
  default ไว้จะกลายเป็นค่าที่ parse ผ่านแต่ถูก orchestrator ปฏิเสธเสมอ (สับสน) — ให้ `folder` เป็น required ตรงๆ
- ไม่เพิ่ม allow-list ใน DTO (กันกติกาซ้ำ 2 ที่)

### Frontend — `PurchasePlanDialog.tsx`

เปลี่ยน `folder: 'plan-purchases'` เป็น `folder: PLAN_PURCHASE_SLIP_FOLDER` (จาก `@/server/share/constants/storageBuckets`)
ให้ทุกผู้เรียกอ้างค่าคงที่ชุดเดียวกับ allow-list — spec เดิม (`PurchasePlanDialog.spec.tsx:47`) ยังผ่านเพราะค่าเท่าเดิม

### นอกขอบเขต (ตรวจแล้ว ตั้งใจไม่ทำในแผนนี้)

- **`ext` จาก `file.name`** (`storage.supabase.repository.ts:8`) — `split('.').pop()` ตัด `.` ทิ้งหมด จึงมี `..` ไม่ได้
  ถึงจะมี `/` ก็เพิ่ม segment **หลัง** scopeId เท่านั้น ไม่หลุดออกจาก scope ตัวเอง — ไม่ใช่ช่องโหว่ข้าม tenant
  (sanitize ext เป็น `[a-z0-9]` ได้ภายหลังถ้าต้องการความเรียบร้อย)
- **Delete ไม่ตรวจ folder** — `StorageDeleteOrchestrator` เช็ค scope (segment ที่ 2) อยู่แล้ว ถ้าบังคับ folder ด้วยจะลบไฟล์
  legacy ที่อยู่นอก allow-list (เช่นที่เคยอัปโหลดด้วย default `'uploads'`) ไม่ได้
- **ไฟล์ที่ถูกวางไว้แล้วก่อน fix** — ไม่มี migration; DB ปัจจุบันเป็น dev project ไม่มีข้อมูลจริง ถ้าต้องการตรวจภายหลัง
  ให้ list object ในแต่ละ bucket แล้วหา path ที่ segment แรกไม่อยู่ใน allow-list หรือมีมากกว่า 3 segment
- **i18n ของ `error.storage.*`** — `StorageAccessDeniedError`/`StorageUploadError`/`StorageDeleteError` ยังไม่มี
  คำแปลใน `messages/` (เป็นช่องที่มีอยู่แล้วตั้งแต่ก่อน T6) ผู้ใช้ปกติไม่เจอ error นี้จาก T6 เพราะ frontend ส่งคู่ที่ถูกเสมอ
  — แยกทำตอนแตะ i18n

## Tests

### Business rule tests

**Rule A — folder ที่ไม่อยู่ใน allow-list ของ bucket ถูกปฏิเสธ และไม่มีการเขียน storage เกิดขึ้น**
(`storageUpload.orchestrator.spec.ts`)
- `it('rejects an upload whose folder points under another workspace prefix (payments/<other ws>) and writes nothing')`
  — `bucket: 'slips', folder: 'payments/ws-2', workSpaceId: 'ws-1'` → `StorageAccessDeniedError`,
  `repo.upload` not called
- `it('rejects an unknown folder for a known bucket')` — `bucket: 'workspace', folder: 'uploads'` → reject, not called

**Rule B — folder ต้องจับคู่กับ bucket ของตัวเอง ไม่ใช่แค่อยู่ใน allow-list ของ bucket ใดก็ได้**
(`storageScope.service.spec.ts`)
- `it('rejects a folder that is valid only for a different bucket')` — `assertAllowedFolder('slips', 'logos')` throws

**Rule C — folder ที่มี path separator หรือ traversal ถูกปฏิเสธ แม้จะขึ้นต้นด้วย folder ที่ถูกต้อง**
(`storageScope.service.spec.ts`)
- `it.each(['payments/ws-2', 'payments/', '../payments', 'payments/..', ''])('rejects folder %s for the slips bucket')`

**Rule D — ทุกคู่ bucket+folder ที่ frontend ใช้จริงยังอัปโหลดได้ (กัน regression)**
(`storageScope.service.spec.ts` + `storageUpload.orchestrator.spec.ts`)
- `it.each` 5 คู่ในตาราง "folder ที่ frontend ใช้จริง" → `assertAllowedFolder` ไม่ throw
- `it('uploads a plan purchase slip to plan-purchases in the platform slip bucket scoped by workSpaceId')` →
  `repo.upload` ถูกเรียกด้วย `(file, 'platFormSlip', 'plan-purchases', 'ws-1')`

**Rule E — folder เป็น required ไม่มี default ที่ server ไม่รู้จัก** (`storage.dto.spec.ts`)
- `it('rejects an upload without a folder instead of defaulting to an unlisted folder')` — ไม่ส่ง `folder` →
  `safeParseAsync` ได้ `success: false`

### Wiring/plumbing tests

- `storageUpload.orchestrator.spec.ts` — test เดิม (`calls repository.upload with the file, bucket, folder, and a scopeId…`,
  avatar scope ด้วย actorId, return entity) ยังผ่าน เพราะใช้คู่ `workspace/logos` และ `avatars/avatars` ที่อยู่ใน allow-list
- `storageUpload.orchestrator.spec.ts` — `it('checks the folder before resolving scope')`: `bucket: 'avatars',
  folder: 'logos', actorId: undefined` → ได้ `StorageAccessDeniedError` และ `repo.upload` not called (ยืนยันลำดับ guard
  ไม่พึ่งว่าอันไหน throw ก่อน — ทั้งสองเป็น access denied เหมือนกัน แต่ต้องไม่ถึง repository)
- `storage.dto.spec.ts` — test เดิม `keeps the existing buckets working` (ส่ง `folder: 'x'`) ยังผ่าน เพราะ DTO ไม่ตรวจ
  allow-list ของ folder (อยู่ที่ orchestrator)
- `PurchasePlanDialog.spec.tsx:47` — ยังคาดหวัง `folder: 'plan-purchases'` หลังเปลี่ยนเป็นค่าคงที่

## Verification

- `pnpm lint` — ไม่มี error ใหม่
- `tsc --noEmit` (หรือ `pnpm build`) — `Record<bucket, …>` ของ `ALLOWED_STORAGE_FOLDERS` ต้องครบทุก bucket
- `pnpm test` — ผ่านทั้งหมด

**Manual:**
1. อัปโหลด avatar (`/settings/profile`), workspace logo, QR ของช่องทางชำระเงิน, สลิปค่าเช่า (Confirm payment +
   Replace slip), สลิปซื้อแผน (`/settings/plan`) — ทั้ง 6 ทางยังทำงานปกติ
2. ใน devtools เรียก `storageUploadAction` ด้วย `{bucket: 'slips', folder: 'payments/<workSpaceId อื่น>'}` → ได้
   `error.storage.accessDenied` (403) และไม่มีไฟล์ใหม่ใน bucket `slips`
3. เรียกซ้ำด้วย `{bucket: 'slips', folder: 'logos'}` → ถูกปฏิเสธเหมือนกัน

## ผลการ implement

ทำตามแผนทุกข้อ ไม่มีดีไซน์เปลี่ยน:

- `server/share/constants/storageBuckets.ts` — เพิ่ม `ALLOWED_STORAGE_FOLDERS`
- `server/storage/domain/services/storageScope.service.ts` — เพิ่ม `assertAllowedFolder()`
- `server/storage/applications/storage-upload/storageUpload.orchestrator.ts` — เรียก `assertAllowedFolder()` ก่อน
  `resolveStorageScopeId()`
- `server/storage/applications/dto/storage.dto.ts` — ลบ `.default('uploads')`
- `app/(dashboard)/settings/plan/components/PurchasePlanDialog.tsx` — ใช้ `PLAN_PURCHASE_SLIP_FOLDER`

**TDD:** เขียน spec ก่อน — Rule A, B, C, D (`assertAllowedFolder` 5 คู่), E fail 15 ข้อด้วยเหตุผลที่ถูกต้อง
(`assertAllowedFolder` ยังไม่มี / orchestrator ส่ง folder ต่อให้ repository / DTO ยังเติม default) แล้วจึงแก้โค้ดจนผ่าน
— มี 2 ข้อที่ผ่านตั้งแต่ก่อนแก้ ตามที่คาด: Rule D ของ orchestrator (plan purchase เป็น regression guard ไม่ใช่ rule ใหม่)
และ `checks the folder before resolving scope…` (ก่อนแก้ผ่านเพราะ `resolveStorageScopeId` throw จาก `actorId` ที่หายไป —
หลังแก้ผ่านเพราะ folder guard throw ก่อน ทั้งสองแบบไม่ถึง repository ซึ่งคือสิ่งที่ test นี้ยืนยัน)

**ผล:** `pnpm lint` 0 error (34 warning เท่ากับ `develop`), `tsc --noEmit` ผ่าน, `pnpm test` 310 files / 1771 tests ผ่าน

**ยังเหลือ:** manual verification 3 ขั้นในหัวข้อ Verification
