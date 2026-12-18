# Fix: Cross-tenant IDOR ใน Storage Delete/Upload Action

> **สถานะ:** ✅ **Implemented** — ตาม TDD ทุกไฟล์ (เขียน spec ก่อน confirm red แล้วค่อยแก้โค้ดให้ผ่าน)
> `pnpm lint`/`tsc --noEmit`/`pnpm test` (131 files / 734 tests) ผ่านครบ (ดู Verification)

รายละเอียดเต็มของช่องโหว่ (root cause, exploit scenario) อยู่ที่ `docs/risk/security.md` (Vuln 1) แล้ว —
เอกสารนี้โฟกัสที่แนวทางแก้ไขและ test plan เท่านั้น

## บริบท/ปัญหา (สรุปจาก security review)

`storageDeleteAction`/`storageUploadAction` (`server/storage/infrastructure/actions/`) เรียก
`authorizedHelper()` เพื่อพิสูจน์แค่ว่ามี user login อยู่ แต่ทิ้งค่า `{workSpaceId}` ที่ได้กลับมาไปเลย —
`path`/`bucket`/`folder` เป็น string ที่ client กำหนดเองได้ทั้งหมด ไม่มี ownership check ใดๆ ก่อน
delete/upload ผ่าน `supabaseAdmin` (service-role client, bypass RLS)

## แนวทางแก้ไข

**หลักการ:** namespace ทุก object path ด้วย `scopeId` (workSpaceId สำหรับ bucket `slips`/`workspace`,
actorId สำหรับ bucket `avatars` เพราะ avatar ผูกกับ user ไม่ใช่ workspace) ที่ฝั่ง server เป็นคน derive เอง
ไม่รับจาก client แล้วบังคับว่า delete ต้องระบุ path ที่มี `scopeId` ของตัวเองอยู่ใน path เท่านั้น

### 1. Domain layer — `server/storage/`

- **`domain/services/storageScope.service.ts`** (ใหม่) — pure function `resolveStorageScopeId(bucket, {workSpaceId, actorId})`
  คืน `workSpaceId` หรือ `actorId` ตาม bucket, throw `StorageAccessDeniedError` ถ้าไม่มีค่าที่ต้องการ
- **`domain/errors/storage.error.ts`** — เพิ่ม `StorageAccessDeniedError` (403)
- **`domain/repositories/storage.repository.ts`** — `upload()` เพิ่มพารามิเตอร์ `scopeId: string`
- **`applications/dto/storage.dto.ts`** — เพิ่ม `workSpaceId`/`actorId` (optional, server เป็นคนเติมเสมอ ไม่ใช่
  client) และ `.refine()` จำกัด `bucket` ให้อยู่ใน allowlist (`slips`, `workspace`, `avatars`)
- **`applications/storage-upload/storageUpload.orchestrator.ts`** — resolve `scopeId` แล้วส่งเข้า
  `repository.upload()`
- **`applications/storage-delete/storageDelete.orchestrator.ts`** — resolve `scopeId` แล้วตรวจว่า
  `command.path` มี `scopeId` เป็น path segment ก่อนเรียก `repository.delete()` ถ้าไม่มี throw
  `StorageAccessDeniedError`

### 2. Infrastructure layer

- **`infrastructure/supabase/storage.supabase.repository.ts`** — path ที่ generate เปลี่ยนจาก
  `${folder}/${timestamp}-${uniqueId}.${ext}` เป็น `${folder}/${scopeId}/${timestamp}-${uniqueId}.${ext}`
- **`infrastructure/actions/storageUpload.action.ts`**/**`storageDelete.action.ts`** — เปลี่ยนมาใช้
  `getAuthorizedActionContext(traceId)` (ตาม pattern มาตรฐานของ CLAUDE.md) แทน
  `getRequestMeta()+cookies()+getSupabaseServer()+authorizedHelper()` แยกทีละขั้นตอน แล้ว
  `.parseAsync({...command, workSpaceId, actorId})`

### 3. Cross-domain propagation — `server/share/libs/withTrace.ts` + `actionContext.ts`

`StoragePublicService.delete()` (เรียกจาก billing domain ตอนลบ/แทนที่ QR code หรือ slip) ไม่มี `workSpaceId`
ส่งมาตรงๆ (รับแค่ `path`/`bucket` ตาม contract `IPaymentMethodStorageRepository`/`ISlipStorageRepository`
เดิม) และ audit context ผ่าน ALS ก็เก็บแค่ `{ip, userAgent, actorId}` ไม่มี `workSpaceId` — ต้องขยาย
`TraceContext`/`setAuditContext()`/`getAuditContext()` ให้เก็บ `workSpaceId` เพิ่มด้วย (pattern เดียวกับที่
`actorId` ถูกเพิ่มไว้แล้วตอนทำ Public Service Layer) แล้วให้ `getAuthorizedActionContext()` เซ็ตค่านี้เข้า ALS
ตั้งแต่ต้น request — `StoragePublicService.delete()` จะอ่าน `workSpaceId` ออกมาจาก ALS ได้เองโดยไม่ต้องแก้
`IPaymentMethodStorageRepository`/`ISlipStorageRepository` contract เลย (เพราะ path ที่ domain เหล่านี้ส่งมา
ลบ ผ่าน ownership check ของตัวเองอยู่แล้วก่อนหน้า — เป็น trusted caller ไม่ใช่ external input — จุดประสงค์แค่
ให้ `StorageDeleteOrchestrator` มี `scopeId` พอจะ verify path ที่ถูกต้องได้)

### ขอบเขตที่ไม่แตะ

- `storageCreateSignedUrlUseCase`/`StorageCreateSignedUrlOrchestrator` — ไม่มี Server Action ตรงๆเรียกได้จาก
  ภายนอกเลย (grep ยืนยันแล้ว) เรียกได้แค่ผ่าน `StoragePublicService.createSignedUrl()` ซึ่งเป็น trusted
  caller ที่ path มาจาก record ที่ ownership-check แล้วเสมอ ไม่ใช่ external input โดยตรง จึงไม่อยู่ใน scope ของ
  HIGH-severity finding นี้

## Tests

### Business rule tests

- **Rule A — `resolveStorageScopeId()` เลือก scope ให้ถูก bucket:** bucket `avatars` ต้องใช้ `actorId` เป็น
  scope, bucket `slips`/`workspace` ต้องใช้ `workSpaceId` เป็น scope
- **Rule B — `resolveStorageScopeId()` ปฏิเสธเมื่อไม่มี scope ที่ต้องการ:** throw `StorageAccessDeniedError`
  ถ้า bucket ต้องการ `workSpaceId` แต่ context ไม่มี (หรือ `actorId` สำหรับ `avatars`)
- **Rule C — `StorageDeleteOrchestrator` บล็อก cross-tenant delete:** ถ้า `path` ไม่มี `scopeId` ของผู้เรียก
  เป็น path segment (เช่น เดา/รู้ path ของ workspace อื่น) ต้อง throw `StorageAccessDeniedError` และ **ห้าม**
  เรียก `repository.delete()` เลย
- **Rule D — `StorageDeleteOrchestrator` อนุญาต delete เมื่อ path เป็นของตัวเองจริง:** `path` มี `scopeId`
  ของผู้เรียกอยู่ → เรียก `repository.delete()` สำเร็จ
- **Rule E — `StorageUploadOrchestrator` namespace path ด้วย scope เสมอ:** เรียก
  `repository.upload(file, bucket, folder, scopeId)` โดย `scopeId` มาจาก context ไม่ใช่จาก client โดยตรง

### Wiring/plumbing tests

- `storagePublic.service.spec.ts` — `delete()` อ่าน `workSpaceId` จาก `getAuditContext()` แล้วส่งต่อเข้า
  usecase command
- `withTrace.spec.ts` — `setAuditContext({workSpaceId})` แล้ว `getAuditContext()` คืนค่ากลับมาถูกต้อง รวมถึง
  จาก nested async call (เหมือน `actorId` เดิม)

## Verification

- ✅ `pnpm lint` — ไม่มี error ใหม่ (34 error/33 warning เดิมทั้งหมดเป็น pre-existing ไม่เกี่ยวกับไฟล์ที่แก้)
- ✅ `tsc --noEmit` — ไม่มี type error ใหม่ (error ที่เหลือเป็น pre-existing Decimal type mismatch ใน spec
  ไฟล์ domain อื่น ไม่เกี่ยวกับการแก้นี้)
- ✅ `pnpm test` — 131 test files / 734 tests ผ่านทั้งหมด (รวม 5 spec ไฟล์ที่แก้/เพิ่มใหม่ในรอบนี้)
- **Manual verification ที่ยังไม่ได้ทำ** (แนะนำให้ทำก่อน deploy จริง): เรียก `storageDeleteAction`/
  `storageUploadAction` ตรงๆ ด้วย path/bucket ของ workspace อื่นผ่าน dev tools หรือ integration test จริงกับ
  Supabase Storage local เพื่อยืนยันว่าถูกปฏิเสธจริงในสภาพแวดล้อมจริง (unit test ครอบคลุมแค่ orchestrator
  logic ด้วย mock repository)

## หมายเหตุสำคัญสำหรับ production

การแก้นี้เปลี่ยนรูปแบบ path ที่ generate ตอน upload จาก `${folder}/${timestamp}-${uniqueId}.${ext}` เป็น
`${folder}/${scopeId}/${timestamp}-${uniqueId}.${ext}` — ไฟล์ที่ถูกอัปโหลดไปแล้ว **ก่อน** การแก้นี้จะไม่มี
`scopeId` อยู่ใน path จึงจะถูก `storageDeleteAction` ปฏิเสธไม่ให้ลบ (fail-safe แบบปลอดภัย ไม่ใช่ fail-open)
ถ้าจำเป็นต้องลบไฟล์เก่าเหล่านั้นในอนาคต ต้องทำผ่านช่องทางอื่น (เช่น Supabase dashboard ตรงๆ) — ระบบนี้ยังไม่มี
migration script ย้ายไฟล์เก่าเข้า namespace ใหม่ (dev environment ปัจจุบันเป็น Supabase ที่ไม่มีข้อมูลจริง
รีเซ็ตได้ ผลกระทบจึงต่ำ)
