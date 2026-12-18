# Fix: Storage path/bucket ที่มาจาก client ไม่ถูกตรวจความเป็นเจ้าของ (T1 + C1)

> **สถานะ:** ✅ Implemented (2026-09-29) — ยังไม่ commit, รอ code review + manual verification
>
> ดู "ส่วนที่ implement ต่างจากแผนเดิม" ท้ายไฟล์
>
> ที่มา: `docs/fix/security/tenant-and-cross-domain-leak-audit.md` ข้อ T1 (🔴) และ C1 (🔴)

## บริบท/ปัญหา

### Flow ปัจจุบัน

1. Client อัปโหลดไฟล์ผ่าน `storageUploadAction` → `StorageSupabaseRepository.upload()`
   (`server/storage/infrastructure/supabase/storage.supabase.repository.ts:10`) สร้าง path
   `${folder}/${scopeId}/${Date.now()}-${random}.${ext}` (scopeId = `actorId` สำหรับ bucket `avatars`,
   `workSpaceId` สำหรับ bucket อื่น — `server/storage/domain/services/storageScope.service.ts:9`) แล้วคืน `path` ให้ client
2. Client ส่ง `path` (และบาง feature ส่ง `bucket`) กลับมาใน action ของ feature นั้นๆ → **บันทึกลง DB ตรงๆ ไม่มีการตรวจ**
3. ตอนอ่าน: orchestrator สร้าง signed URL จาก path/bucket ใน DB ด้วย `supabaseAdmin` (service-role, ข้าม RLS)
4. ตอนเปลี่ยนไฟล์: orchestrator ลบ path เก่าที่อยู่ใน DB

| Feature | upload (folder/bucket จาก frontend) | จุดบันทึก path (ไม่ตรวจ) | อ่าน (signed URL) | ลบไฟล์เก่า |
|---|---|---|---|---|
| Profile avatar | `avatars` / `avatars` (`components/settings/profileInfoForm.tsx:58`) | `server/users/applications/profile-update/profileUpdate.orchestrator.ts:28-29` — รับทั้ง `avatarPath` **และ `avatarBucket`** (`server/users/applications/dto/profile.dto.ts:11-12`) | `server/users/applications/profile-read/profileRead.orchestrator.ts:24` ใช้ bucket จาก DB | `profileUpdate.orchestrator.ts:39` ผ่าน `StorageSupabaseRepository` ตรง — **ไม่มี scope check** |
| Workspace logo | `logos` / `workspace` (`components/workspace/profileForm.tsx:62`) | `server/workSpaces/applications/workspace-profile-update/workSpaceProfileUpdate.orchestrator.ts:27` (`server/workSpaces/applications/dto/workSpace.dto.ts:8`) | `server/workSpaces/applications/workspace-profile-read/workSpaceProfileRead.orchestrator.ts:38` | `workSpaceProfileUpdate.orchestrator.ts:41` ผ่าน `StorageSupabaseRepository` ตรง — **ไม่มี scope check** |
| Payment method QR | `payment-method` / `workspace` (`components/payment-method/form.tsx:54`) | `PaymentMethodEntity.create(command)` ใน create/update orchestrator — รับทั้ง `qrImagePath` **และ `qrImageBucket`** (`server/billing/applications/dto/paymentMethod.dto.ts:13-14`) | `server/billing/applications/payment-method-list/paymentMethodList.orchestrator.ts:24` ใช้ bucket จาก DB | ผ่าน `StoragePublicService` (มี scope check) |
| Billing slip | `payments` / `slips` (`app/(dashboard)/(protected)/billing/components/ConfirmPaymentDialog.tsx:52`, `ReplaceSlipDialog.tsx:77`) | `server/billing/applications/slip-create/slipCreate.orchestrator.ts:23`, `slip-update/slipUpdate.orchestrator.ts:24` — รับ `bucket` ด้วย (`server/billing/applications/dto/slip.dto.ts:13,24`) | `server/billing/applications/slip-list/slipList.orchestrator.ts:18`, `billing-cycle/billingCycle.orchestrator.ts:134` | ผ่าน `StoragePublicService` (มี scope check) |

### Root cause

1. **(T1) ไม่มีการตรวจความเป็นเจ้าของตอนบันทึก path** — ทุก orchestrator ข้างบนเชื่อ path ที่ client ส่งมา
   ตัวอย่างที่ทำถูกแล้วมีอยู่จุดเดียว: `server/tenant/applications/tenant-plan-purchase/tenantPlanPurchase.orchestrator.ts:37-40`
   (`startsWith(\`${PLAN_PURCHASE_SLIP_FOLDER}/${workSpaceId}/\`)` + ปฏิเสธ `..`)
2. **(T1) client เลือก bucket เองได้** ใน avatar/QR/slip — ร่วมกับข้อ 1 ทำให้ขอ signed URL ของไฟล์ใน**ทุก bucket**
   ได้ (รวม bucket `platFormSlip` ของ platform) เพราะ `StorageCreateSignedUrlOrchestrator`
   (`server/storage/applications/storage-create-signed-url/storageCreateSignedUrl.orchestrator.ts:8`) ไม่มี allow-list
3. **(C1) `workSpace.container.ts:42` และ `user.container.ts:28` สร้าง `StorageSupabaseRepository` ตรง** (อยู่ใน
   `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS`) — ข้าม `StorageDeleteOrchestrator` ที่มี scope check → การลบ logo/avatar
   เก่าลบได้ทุก path
4. **Scope check ของ delete หลวมเกินไป** — `server/storage/applications/storage-delete/storageDelete.orchestrator.ts:13`
   ใช้ `path.split('/').includes(scopeId)` ซึ่งผ่านถ้า scopeId อยู่ segment ไหนก็ได้ (เช่น `x/<victim>/<mine>`)
   และไม่กัน `..`
5. **`StoragePublicService.delete()` ส่งแค่ `workSpaceId`** (`server/storage/infrastructure/services/storagePublic.service.ts:32`)
   ไม่ส่ง `actorId` — ถ้าย้าย avatar มาใช้ Public Service ตามข้อ 3 การลบ avatar จะโดน `StorageAccessDeniedError` ทุกครั้ง
   (bucket `avatars` scope ด้วย `actorId`) ต้องแก้ไปพร้อมกัน

### สถานการณ์โจมตี (ก่อนแก้)

1. ผู้ใช้ tenant A บันทึก `avatarPath = <path ของ tenant B>`, `avatarBucket = <bucket ใดก็ได้>`
2. เปิดหน้าโปรไฟล์ → ได้ signed URL ของไฟล์ tenant B (cross-tenant read)
3. อัปโหลด avatar ใหม่ → ขั้น "ลบไฟล์เก่า" ลบไฟล์ของ tenant B ทิ้งด้วย service-role (cross-tenant delete)

ข้อจำกัด: ต้องรู้ path เป้าหมาย (มี random 8 ตัวอักษร) — ปัจจุบันเป็นการป้องกันเดียว

### ข้อมูลเก่า (legacy path)

ก่อน `aa59ca2` (2026-08-16) path เป็น `${folder}/<ไฟล์>` ไม่มี scopeId — ตรวจความเป็นเจ้าของไม่ได้ DB ที่ใช้อยู่เป็น dev
Supabase ไม่มีข้อมูลลูกค้าจริง จึงเลือก**ไม่ทำ backfill** แต่ต้องไม่ทำให้ผู้ใช้ "บันทึกฟอร์มไม่ได้" เพราะมี legacy path ค้างอยู่
→ ดู Rule B (ยอมให้ path เดิมที่อยู่ใน DB อยู่แล้วผ่านได้) และ Rule E (ตอนอ่าน path ที่ไม่ผ่านการตรวจจะไม่ถูก sign)

## แนวทางแก้ไข

### Share (ใช้ร่วมทุก domain)

`server/share/libs/storagePath.ts` — pure function ไม่มี dependency (อยู่ใน `share` จึง import ได้ทุก domain
โดยไม่ผิด `ddd-boundaries`):

```ts
// path ที่ StorageSupabaseRepository.upload() สร้างคือ `${folder}/${scopeId}/<ไฟล์>` เสมอ
export function isOwnedStoragePath(path: string, folder: string, scopeId: string): boolean {
    if (!path || !scopeId || path.includes('..')) return false;
    return path.startsWith(`${folder}/${scopeId}/`) && path.length > `${folder}/${scopeId}/`.length;
}
```

`server/share/constants/storageBuckets.ts` — เพิ่มค่าคงที่ bucket/folder ที่ตอนนี้ hardcode กระจายอยู่ทั้ง frontend/backend:

```ts
export const AVATAR_BUCKET = 'avatars';          export const AVATAR_FOLDER = 'avatars';
export const WORKSPACE_BUCKET = 'workspace';     export const WORKSPACE_LOGO_FOLDER = 'logos';
                                                 export const PAYMENT_METHOD_QR_FOLDER = 'payment-method';
export const SLIP_BUCKET = 'slips';              export const SLIP_FOLDER = 'payments';
```

แล้วแทนที่ string literal ใน `workSpaceProfileUpdate/Read.orchestrator.ts` (`WORKSPACE_LOGO_BUCKET`),
`billingCycle.orchestrator.ts` (`SLIP_BUCKET`), `slipList.orchestrator.ts` และ frontend 5 ไฟล์ที่เรียก `storageUploadAction`

### Backend — `storage` domain (C1 + ข้อ 4, 5)

1. **`StorageDeleteOrchestrator`** — เปลี่ยนเป็น strict position check: segment ที่ 2 ต้องเท่ากับ scopeId พอดี
   และห้าม `..`
   ```ts
   const segments = command.path.split('/');
   if (command.path.includes('..') || segments.length < 3 || segments[1] !== scopeId) {
       throw new StorageAccessDeniedError();
   }
   ```
   (ไม่ใช้ `isOwnedStoragePath` ตรงนี้เพราะ storage domain ไม่รู้ว่า caller ใช้ folder อะไร — ตรวจแค่ตำแหน่ง scopeId)
2. **`StoragePublicService.delete()`** — ส่ง `actorId: audit?.actorId` เพิ่มจาก `workSpaceId`
3. **`StoragePublicService`** — เพิ่ม `implements` contract ของ `users` และ `workSpaces`
   (`server/users/domain/contracts/storage.repository.ts`, `server/workSpaces/domain/contracts/storage.repository.ts`
   — method signature `delete`/`createSignedUrl` ตรงกันอยู่แล้ว ไม่ต้องแก้ contract)
4. **`StorageCreateSignedUrlOrchestrator` / `StorageCreateSignedUrlsOrchestrator`** — ปฏิเสธ bucket ที่ไม่อยู่ใน
   allow-list (ย้าย `ALLOWED_STORAGE_BUCKETS` จาก `server/storage/applications/dto/storage.dto.ts:6` ไปเป็น
   domain constant ของ storage แล้วใช้ร่วมกัน) — ไม่ตรวจ scope ที่นี่เพราะ platform admin
   (`tenantPlanPurchaseReviewList.orchestrator.ts:44`) ต้อง sign สลิปของ tenant อื่นโดยชอบธรรม — ownership ตอนอ่าน
   ให้ caller แต่ละ domain ตรวจเอง (Rule E)

### Backend — `users` domain (avatar)

- `server/users/di/user.container.ts` — แทน `new StorageSupabaseRepository()` ด้วย `storagePublicService()`
- `server/users/applications/dto/profile.dto.ts` — ลบ `avatarBucket` ออกจาก input (zod strip key ที่ไม่รู้จักทิ้ง
  โดย default → frontend ที่ยังส่งมาไม่พัง)
- `ProfileUpdateOrchestrator`:
  ```ts
  const avatarChanged = command.avatarPath && command.avatarPath !== profile.avatarPath;
  if (avatarChanged && !isOwnedStoragePath(command.avatarPath!, AVATAR_FOLDER, profile.id)) {
      throw new ProfileAvatarInvalidError();
  }
  profile.updateProfile({..., avatarPath: command.avatarPath, avatarBucket: command.avatarPath ? AVATAR_BUCKET : null});
  // ลบไฟล์เก่าด้วย AVATAR_BUCKET (ไม่ใช่ bucket จาก DB) ผ่าน storagePublicService → scope check ใน storage domain
  ```
- `ProfileReadOrchestrator` — sign เฉพาะเมื่อ `isOwnedStoragePath(avatarPath, AVATAR_FOLDER, profile.id)`
  ด้วย `AVATAR_BUCKET` เสมอ ไม่งั้น `avatarUrl = null`
- error ใหม่ `ProfileAvatarInvalidError` (`error.users.avatarInvalid`, 400) ใน `server/users/domain/errors/user.error.ts`

### Backend — `workSpaces` domain (logo)

- `server/workSpaces/di/workSpace.container.ts` — แทน `new StorageSupabaseRepository()` ด้วย `storagePublicService()`
- `WorkSpaceProfileUpdateOrchestrator` — ถ้า `logoPath` เปลี่ยนต้องผ่าน
  `isOwnedStoragePath(logoPath, WORKSPACE_LOGO_FOLDER, workSpaceId)` ไม่งั้น throw `WorkSpaceLogoInvalidError`
  (`error.workSpace.logoInvalid`, 400)
- `WorkSpaceProfileReadOrchestrator` — sign เฉพาะ path ที่ผ่านการตรวจ ไม่งั้น `logoUrl = null`

### Backend — `billing` domain (payment method QR + slip)

- `paymentMethod.dto.ts` — ลบ `qrImageBucket` ออกจาก input; `PaymentMethodCreate/UpdateOrchestrator` ตรวจ
  `qrImagePath` (เฉพาะตอนเปลี่ยนจากค่าเดิม สำหรับ update) ด้วย
  `isOwnedStoragePath(path, PAYMENT_METHOD_QR_FOLDER, workSpaceId)` → throw `PaymentMethodQrImageInvalidError`;
  ตั้ง `qrImageBucket = WORKSPACE_BUCKET` ฝั่ง server
- `PaymentMethodListOrchestrator` — sign เฉพาะ path ที่ผ่านการตรวจ ด้วย `WORKSPACE_BUCKET`
- `slip.dto.ts` — ลบ `bucket` ออกจาก `SlipCreateSchema`/`SlipUpdateSchema`; `SlipCreateOrchestrator` และ
  `SlipUpdateOrchestrator` (เมื่อ `slipPath` เปลี่ยน) ตรวจ `isOwnedStoragePath(path, SLIP_FOLDER, workSpaceId)` →
  throw `SlipPathInvalidError`; `slipCreate.action.ts:22` และ `SlipUpdateOrchestrator.deleteSlip()` ใช้ `SLIP_BUCKET`
- `SlipListOrchestrator` / `BillingCycleOrchestrator.fetchSlipByInvoiceId` — sign เฉพาะ path ที่ผ่านการตรวจ
- error ใหม่ 2 ตัวใน `server/billing/domain/errors/billing.error.ts` (`error.billing.paymentMethodQrInvalid`,
  `error.billing.slipPathInvalid`, 400)

### ESLint

- ลบ `server/workSpaces/di/workSpace.container.ts` ออกจาก `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS`
- `server/users/di/user.container.ts` ยังต้องอยู่ใน allowlist ต่อ **ถ้า**ยังมี import infra อื่นข้าม domain เหลืออยู่
  (ตรวจตอน implement — ถ้า storage เป็นตัวสุดท้ายให้ลบออกด้วย)

### i18n

เพิ่ม key ใหม่ 4 ตัวใน `messages/` (ภาษาไทย + อังกฤษ): `error.users.avatarInvalid`, `error.workSpace.logoInvalid`,
`error.billing.paymentMethodQrInvalid`, `error.billing.slipPathInvalid`

### Frontend

- ไม่ต้องแก้ logic — ส่ง path ที่ได้จาก `storageUploadAction` กลับมาเหมือนเดิม ซึ่งจะผ่านการตรวจเสมอ
- เปลี่ยน bucket/folder string literal ใน 5 ไฟล์ที่เรียก `storageUploadAction` เป็นค่าคงที่จาก
  `server/share/constants/storageBuckets.ts` (กัน folder ฝั่ง frontend กับ backend ไม่ตรงกันในอนาคต)
- เลิกส่ง `avatarBucket`/`qrImageBucket`/`bucket` (optional cleanup — zod strip ให้อยู่แล้ว)

### นอกขอบเขต

- `avatarUrl`/`logoUrl`/`qrImageUrl` ที่ client ส่งมาเป็น URL string (ไม่ใช่ storage path) — ถูกเขียนทับด้วย signed URL
  ตอนอ่านอยู่แล้ว ไม่ใช่ช่องทางอ่านไฟล์ข้าม tenant แยกพิจารณาทีหลัง
- ไม่ทำ backfill/ย้ายไฟล์ legacy path (ดู "ข้อมูลเก่า")

## Tests

### Business rule tests

**Rule A — path ใหม่ต้องอยู่ใน namespace ของเจ้าของเท่านั้น** (`server/share/libs/storagePath.spec.ts`)
- `it('accepts a path under the owner folder and scope')`
- `it('rejects a path under another workspace or user scope')`
- `it('rejects a path whose scope id appears in a later segment instead of right after the folder')`
- `it('rejects a path containing ".." even if it starts with the owner prefix')`
- `it('rejects the bare prefix with no file name')`
- `it('rejects a path in the right scope but the wrong folder')` — เช่น logo path ใช้เป็น QR ไม่ได้

**Rule B — บันทึก path ของคนอื่นไม่ได้ แต่ path เดิมใน DB (รวม legacy) บันทึกซ้ำได้** (orchestrator spec ของแต่ละ feature)
- `ProfileUpdateOrchestrator`: `it('rejects saving an avatar path from another user')`,
  `it('keeps an unchanged legacy avatar path without rejecting the profile save')`
- `WorkSpaceProfileUpdateOrchestrator`: `it('rejects saving a logo path from another workspace')`,
  `it('keeps an unchanged logo path')`
- `PaymentMethodCreateOrchestrator`: `it('rejects a QR image path from another workspace')`
- `PaymentMethodUpdateOrchestrator`: `it('rejects changing the QR image to another workspace path')`,
  `it('keeps an unchanged QR image path')`
- `SlipCreateOrchestrator`: `it('rejects a slip path from another workspace')`
- `SlipUpdateOrchestrator`: `it('rejects replacing the slip with another workspace path')`

**Rule C — bucket ถูกกำหนดโดย server เสมอ ไม่ใช่ client**
- `ProfileUpdateOrchestrator`: `it('stores the avatars bucket regardless of client input')`
- `PaymentMethodCreateOrchestrator`: `it('stores the workspace bucket for the QR image')`
- `StorageCreateSignedUrlOrchestrator` / `StorageCreateSignedUrlsOrchestrator`:
  `it('refuses to sign a path in a bucket outside the allow-list')`

**Rule D — ลบไฟล์เก่าได้เฉพาะไฟล์ใน scope ของผู้เรียก** (`storageDelete.orchestrator.spec.ts`)
- `it('rejects a path where the caller scope id is not the second segment')` — `x/ws-OTHER/ws-MINE/a.png`
- `it('rejects a path containing ".."')`
- `it('allows deleting an avatar under the caller actorId')` (ต้องผ่านเมื่อ context มี `actorId`)
- test เดิม 3 ตัวต้องยังผ่าน

**Rule E — ไม่ sign path ที่ไม่ใช่ของเจ้าของ แม้จะค้างอยู่ใน DB แล้ว**
- `ProfileReadOrchestrator`: `it('returns a null avatarUrl for a stored path outside the user scope')`,
  `it('signs an owned avatar path with the avatars bucket, ignoring the stored bucket')`
- `WorkSpaceProfileReadOrchestrator`: `it('returns a null logoUrl for a stored path outside the workspace scope')`
- `PaymentMethodListOrchestrator`: `it('does not sign a QR path outside the workspace scope')`
- `SlipListOrchestrator`: `it('does not sign a slip path outside the workspace scope')`
- `BillingCycleOrchestrator`: `it('drops the slip of an invoice whose stored path is outside the workspace scope')`

### Wiring/plumbing tests

- `storagePublic.service.spec.ts`: `it('forwards actorId and workSpaceId from the audit context to delete')`
- `ProfileUpdateOrchestrator`: `it('deletes the previous avatar through the storage contract with the avatars bucket')`
- `WorkSpaceProfileUpdateOrchestrator`: `it('deletes the previous logo through the storage contract')`
- `SlipUpdateOrchestrator.deleteSlip`: `it('deletes using the slips bucket, not a client-supplied bucket')`
- DTO spec: `profile.dto`/`paymentMethod.dto`/`slip.dto` strip `avatarBucket`/`qrImageBucket`/`bucket` ออกจากผล parse
- `storage.dto.spec.ts` เดิมต้องยังผ่านหลังย้าย `ALLOWED_STORAGE_BUCKETS`

## Verification

- `pnpm lint` — ไม่มี error ใหม่ และ `workSpace.container.ts` ไม่อยู่ใน legacy allowlist แล้วยังผ่าน
- `pnpm exec tsc --noEmit` — `StoragePublicService` implements contract ของ `users`/`workSpaces` ครบ
- `pnpm test` — ผ่านทั้งหมด
- ไม่มี migration / `prisma generate` (ไม่แตะ schema)

**Manual (dev):**
1. อัปโหลด avatar ใหม่ → รูปแสดง และไฟล์เก่าหายจาก bucket `avatars`
2. อัปโหลด logo workspace / QR payment method / สลิปค่าเช่า (ยืนยันชำระ + เปลี่ยนสลิป) → แสดงผลปกติ ไฟล์เก่าถูกลบ
3. บันทึกฟอร์มโปรไฟล์/workspace โดยไม่เปลี่ยนรูป (รวมบัญชีที่มี legacy path) → บันทึกผ่าน
4. เรียก `profileUpdateAction` ด้วย `avatarPath` ของ user อื่น (ผ่าน devtools) → ได้ `error.users.avatarInvalid`
   และไฟล์ของ user นั้นยังอยู่
5. เรียก `paymentMethodUpdateAction` ด้วย `qrImageBucket: 'platFormSlip'` → bucket ที่บันทึกยังเป็น `workspace`

## ส่วนที่ implement ต่างจากแผนเดิม

1. **`ALLOWED_STORAGE_BUCKETS` อยู่ใน `server/share/constants/storageBuckets.ts`** ร่วมกับค่าคงที่ bucket/folder อื่น
   (ไม่ได้แยกเป็น domain constant ของ storage) — storage domain ใช้ผ่าน helper ใหม่ใน
   `server/storage/domain/services/storageScope.service.ts`: `assertAllowedBucket()` (guard ของ signed URL) และ
   `isPathInScope()` (strict position check ของ delete)
2. **`StorageCreateSignedUrl(s)Orchestrator.execute()` เปลี่ยนเป็น `async`** เพื่อให้ guard ที่ throw กลายเป็น rejected
   promise เหมือน orchestrator อื่น
3. **i18n เพิ่มเฉพาะภาษาไทย** — โปรเจกต์มีแค่ `messages/locales/th/` (ไม่มี locale อังกฤษ)
4. **billing แยก domain service เล็กๆ 2 ไฟล์** แทนการเรียก `isOwnedStoragePath` ตรงในทุก orchestrator:
   `server/billing/domain/services/paymentMethodQrImage.service.ts` (`resolveQrImageBucket`, `isSignableQrImagePath`)
   และ `server/billing/domain/services/slipPath.service.ts` (`isOwnedSlipPath`)
5. **`SlipListOrchestrator` คืน `slipUrl: ''`** (ไม่ใช่ `null`) สำหรับ path ที่ไม่ผ่านการตรวจ เพราะ `IResponseSlip.slipUrl`
   เป็น `string` — ไม่เปลี่ยน public type ในรอบนี้
6. **`PaymentMethodDeleteOrchestrator` ใช้ `WORKSPACE_BUCKET` ตอนลบ QR ด้วย** (เดิมใช้ bucket จาก DB) — ให้สอดคล้องกับ
   update/list
7. **ลบ `logoBucket` ออกจาก `WorkSpaceProfileUpdateSchema` ด้วย** (แผนเดิมไม่ได้ระบุ แต่เป็น field ที่ client ส่งมาเหมือนกัน
   และ orchestrator ไม่ได้ใช้อยู่แล้ว) — แก้ `app/(dashboard)/settings/information/page.tsx` ที่ยังส่ง field นี้
8. **ลบทั้ง `workSpace.container.ts` และ `user.container.ts` ออกจาก `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS`** — ตรวจแล้วว่า
   storage เป็น infra import ข้าม domain ตัวสุดท้ายของทั้งสองไฟล์
9. **Fixture ใน spec เดิมถูกอัปเดตเป็น path รูปแบบจริง** (`<folder>/<scopeId>/<ไฟล์>`) — เช่น `avatars/new.png` →
   `avatars/profile-1/new.png`, `workspace/payment-method/*` → `payment-method/ws-1/*`, `payments/invoice-1/*` →
   `payments/ws-1/invoice-1/*` เพราะ fixture เดิมไม่ใช่ path ที่ `upload()` สร้างได้จริง

## ผล Verification (2026-09-29)

- `pnpm exec tsc --noEmit` — ผ่าน
- `pnpm lint` — 0 errors (34 warnings เดิมทั้งหมด ไม่มี warning ใหม่จากไฟล์ที่แก้)
- `pnpm test` — 308 files / 1723 tests ผ่านทั้งหมด (red ยืนยันแล้วก่อน implement ทุกกลุ่ม: share/storage, users,
  workSpaces, billing)
- Manual verification ข้อ 1-5 — **ยังไม่ได้ทำ** (ต้องรันกับ dev Supabase)
