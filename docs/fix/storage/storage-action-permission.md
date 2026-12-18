# permission ของ action อัปโหลด/ลบไฟล์ (storage)

> **Status: ✅ Implemented** — branch `fix/storage-action-permission`, 24 ต.ค. 2569 (ยังไม่ commit — รอ user review)
> ที่มา: security audit ทั้ง codebase 24 ต.ค. 2569 (finding #3)

## บริบท/ปัญหา

### action กลางของ storage ไม่เช็ค permission
- `server/storage/infrastructure/actions/storageUpload.action.ts:11` และ `storageDelete.action.ts:11` เรียก
  `getAuthorizedActionContext(traceId)` **ไม่ส่ง `requiredPermission`** — ผ่านแค่ "เป็นสมาชิกของ workspace"
- guard ที่มีอยู่ (`storageScope.service.ts`) ตรวจแค่ว่า path อยู่ใน scope ของผู้เรียก (`<folder>/<workSpaceId|actorId>/…`) ไม่ได้ตรวจว่า
  role ของผู้เรียก**ควร**แตะไฟล์ของ feature นั้นไหม

### ผลกระทบ
- สมาชิก role `USER` (role matrix ไม่ให้ permission ใดเลย) ทำได้:
  - **ลบโลโก้ workspace และรูป QR ของช่องทางชำระเงิน** (`workspace/logos/<ws>/…`, `workspace/payment-method/<ws>/…`) ด้วย
    `storageDeleteAction` → ผู้เช่าเห็น QR หาย/สแกนจ่ายไม่ได้ (path เดาได้จาก signed URL ที่หน้าตั้งค่าแสดง)
  - อัปโหลดไฟล์ลง bucket ของ feature ที่ไม่มีสิทธิ์ (มี rate limit A6 + job เก็บกวาดไฟล์ค้างอยู่แล้ว จึงเป็นแค่การใช้ quota)
- `EVIDENCE_BUCKETS` (`slips`, `platFormSlip`) ลบผ่าน action นี้ไม่ได้อยู่แล้ว (api-hardening) — เหลือแต่ `workspace` กับ `avatars`

### `storageDeleteAction` ไม่มี UI caller
- ไม่มีไฟล์ใน `app/`, `components/`, `hooks/` เรียก `storageDeleteAction` — การลบไฟล์เก่าทุกจุดทำผ่าน `StoragePublicService` ของ domain
  เจ้าของ (เช่น `ProfileUpdateOrchestrator` ลบ avatar เก่า, tenant/billing ลบสลิปตามกติกาของตัวเอง) ซึ่งตรวจกติกาธุรกิจก่อนเสมอ
- action นี้จึงเป็น attack surface ล้วนๆ

### upload — feature ไหนใช้ bucket/folder ไหน และ action ถัดไปต้องการ permission อะไร

| bucket / folder | UI caller | action ที่ใช้ไฟล์ต่อ (permission) |
|---|---|---|
| `avatars/avatars` | `components/settings/profileInfoForm.tsx` | `profileUpdateAction` (ไม่มี — self-service ทุก role) |
| `workspace/logos` | `components/workspace/profileForm.tsx` | `workSpaceProfileUpdateAction` (`change_setting`) |
| `workspace/payment-method` | `components/payment-method/form.tsx` | `paymentMethodCreateAction` (`add_setting`) / `paymentMethodUpdateAction` (`change_setting`) |
| `slips/payments` | `ConfirmPaymentDialog.tsx`, `ReplaceSlipDialog.tsx` | `slipCreate` (`add_billing`) + `invoiceMarkPaid` (`change_billing`) / `slipUpdate` (`change_billing`) |
| `platFormSlip/plan-purchases` | `OrderSlipForm.tsx` | `tenantPlanPurchaseSlipAttachAction` (`purchase_plan`) |

## แนวทางแก้ไข

### 1. ลบ `storageDeleteAction` ทิ้ง (แทนการใส่ permission)
- ลบ `server/storage/infrastructure/actions/storageDelete.action.ts`
- ลบ `storageDeleteUseCase` ออกจาก `storageContainer()` (`server/storage/di/storage.container.ts`) — `StorageDeleteOrchestrator`/`UseCase`
  ยังอยู่ เพราะ `storagePublic.container.ts` ใช้อยู่ (ไม่ส่ง `EVIDENCE_BUCKETS` ตามเดิม)
- `EVIDENCE_BUCKETS` ไม่มีผู้ใช้แล้ว → ลบ export **และพารามิเตอร์ `protectedBuckets` ของ `StorageDeleteOrchestrator`** (ใช้แค่กับ action ที่ถูกลบ
  — Public Service ไม่เคยส่ง) พร้อม test "refuses to delete payment evidence" ใน `storageDelete.orchestrator.spec.ts` — การกันลบหลักฐานจาก client
  ตอนนี้คุมด้วย Rule C (ไม่มี action ลบ) แทน
- แก้ `storageDeleteWiring.spec.ts` ให้ตรวจว่า `storageContainer()` ไม่มี `storageDeleteUseCase` + Public Service wiring เดิม
- เหตุผลที่ลบแทนใส่ permission: CLAUDE.md ให้ dead-code action มี permission กันไว้ — แต่ action นี้ไม่มีกติกาธุรกิจ (ไม่รู้ว่าไฟล์ยังถูกอ้างถึง
  ไหม) ถ้าวันหน้าต้องลบไฟล์จาก UI ควรทำผ่าน action ของ domain เจ้าของที่รู้กติกา ไม่ใช่ action กลาง

### 2. upload — permission ต่อ bucket/folder
- เพิ่ม map ใน storage domain (`server/storage/domain/services/storageScope.service.ts`) — **1 permission ต่อ folder** ใช้ verb `change_*`
  เพราะ flow ที่ใช้ไฟล์ต้องการ `change_*` อยู่แล้ว (mark paid ต้อง `change_billing`) และ role matrix ปัจจุบันคงที่จาก seed
  (`SUPER_ADMIN`/`OWNER`/`OPERATOR` ได้ทุก permission, `USER` ไม่ได้เลย — ไม่มี UI แก้ role permission) จึงไม่มี role ไหนที่มี `add_setting`
  แต่ไม่มี `change_setting`

```ts
// permission ที่ต้องมีก่อนอัปโหลดลง folder ของแต่ละ feature — ตรงกับ action ที่ใช้ไฟล์ต่อ ดู
// docs/fix/storage/storage-action-permission.md — null = self-service ของทุกสมาชิก (avatar: profileUpdateAction ไม่มี permission)
export const UPLOAD_PERMISSION_BY_FOLDER: Record<string, Record<string, string | null>> = {
    [AVATAR_BUCKET]: {[AVATAR_FOLDER]: null},
    [WORKSPACE_BUCKET]: {[WORKSPACE_LOGO_FOLDER]: 'change_setting', [PAYMENT_METHOD_QR_FOLDER]: 'change_setting'},
    [SLIP_BUCKET]: {[SLIP_FOLDER]: 'change_billing'},
    [PLATFORM_SLIP_BUCKET]: {[PLAN_PURCHASE_SLIP_FOLDER]: 'purchase_plan'},
};

// คืน undefined เมื่อ folder เป็น self-service — ไม่รู้จัก bucket/folder = throw (ไม่ fallback เป็น "ไม่ต้องมี permission")
// ใช้ Object.hasOwn ไม่ใช่ `in` — `'toString' in {}` เป็น true (มี test ครอบ)
export function resolveUploadPermission(bucket: string, folder: string): string | undefined {
    const folders = Object.hasOwn(UPLOAD_PERMISSION_BY_FOLDER, bucket) ? UPLOAD_PERMISSION_BY_FOLDER[bucket] : undefined;
    if (!folders || !Object.hasOwn(folders, folder)) throw new StorageAccessDeniedError();
    return folders[folder] ?? undefined;
}
```

- `storageUploadAction` resolve permission **ก่อน** authorize แล้วส่งเข้า `getAuthorizedActionContext()` — ได้ทั้ง permission check และ
  app-wide EXPIRED gate (`change_setting`/`change_billing` มี featureKey; `purchase_plan` featureKey null จึงไม่โดน gate และ avatar ไม่มี
  permission — tenant ที่หมดอายุยังเปลี่ยน avatar และแนบสลิปซื้อแผนได้ ตามที่ควร)

```ts
const requiredPermission = resolveUploadPermission(command.bucket, command.folder);
const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, requiredPermission);
```

- `assertAllowedFolder` ใน `StorageUploadOrchestrator` คงไว้ (defense in depth — map ข้างบนครอบชุดเดียวกัน)
- **ทำไม avatar ไม่ใช้ `change_profile`:** seed ให้ `change_profile` แค่ `SUPER_ADMIN`/`OWNER` (`prisma/seed.ts` ส่วน `rolePermissionData`) แต่
  `profileUpdateAction` ไม่เช็ค permission — `OPERATOR`/`USER` แก้โปรไฟล์ตัวเองได้วันนี้ ถ้า gate avatar ด้วย `change_profile` จะทำให้ 2 role นี้
  เปลี่ยนรูปไม่ได้ (avatar scope ด้วย `actorId` อยู่แล้ว แตะได้แค่ไฟล์ของตัวเอง)

### Frontend
- ไม่ต้องแก้ — ทุก caller ส่ง bucket/folder ตามตารางอยู่แล้ว ผู้ที่ไม่มีสิทธิ์จะได้ toast `PermissionDeniedError` ตามปกติ (หน้าเหล่านั้นมี route guard
  `view_*` อยู่แล้ว และปุ่ม mutation ซ่อนด้วย `hasPermission` เป็นส่วนใหญ่)

## Tests

### Business rule tests
- **Rule A — แก้ไฟล์ของ feature ได้เฉพาะ role ที่แก้ feature นั้นได้**
  - `it('requires change_setting to upload a workspace logo or payment QR')`
  - `it('requires change_billing to upload a rent slip')`
  - `it('requires purchase_plan to upload a plan-purchase slip')`
- **Rule B — bucket/folder ที่ไม่รู้จักต้องถูกปฏิเสธก่อนแตะ auth/storage** (ไม่ fallback เป็น "ไม่ต้องมี permission")
  - `it('rejects an unknown bucket/folder pair with StorageAccessDeniedError')`
- **Rule C — ไม่มีทางลบไฟล์ตรงจาก client อีก** (การลบทุกครั้งผ่านกติกาของ domain เจ้าของ)
  - `it('does not export a storage delete server action')` — architecture spec ตรวจว่าไม่มี `storageDelete.action.ts` / ไม่มี action ใน
    `server/storage/infrastructure/actions/` ที่เรียก `storageDeleteUseCase`
- **Rule D — ทุก folder ที่อัปโหลดได้ต้องตัดสินใจเรื่อง permission แล้ว** (กันเพิ่ม folder ใหม่แล้วลืม)
  - `it('maps every ALLOWED_STORAGE_FOLDERS entry to a permission or an explicit null')`
  - `it('lets any member upload their own avatar without a permission')`
- **Rule E — tenant หมดอายุยังทำ self-service ได้**
  - ครอบที่ระดับ map: `it('Rule A + E: requires purchase_plan (not feature-gated) …')` และ `it('Rule D + E: lets any member upload their own
    avatar without a permission')` — EXPIRED gate เองเป็นของ `AuthorizeOrchestrator` (featureKey null ไม่โดน gate) ซึ่งมี test ของตัวเองอยู่แล้ว

### ไฟล์ spec ที่ implement จริง
- `server/storage/domain/services/storageScope.service.spec.ts` — `resolveUploadPermission()` (Rule A, B, D, E)
- `server/storage/infrastructure/actions/storageUpload.action.spec.ts` (ใหม่) — wiring + bucket/folder ที่ไม่รู้จักถูกปฏิเสธก่อน authorize
- `architecture/storageNoDeleteAction.spec.ts` (ใหม่) — Rule C
- `server/storage/di/storageDeleteWiring.spec.ts`, `storageDelete.orchestrator.spec.ts` — แก้ตามการลบ action

### Wiring/plumbing tests
- `storageUpload.action.spec.ts` — ส่ง `requiredPermission` ที่ resolve จาก bucket/folder เข้า `getAuthorizedActionContext` ถูกตัว
- `storageDeleteWiring.spec.ts` — Public Service ยังลบได้ตามเดิม (ไม่ส่ง protected buckets)

## Verification
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`
- `pnpm test:e2e` — flow อัปโหลดที่มีอยู่: ซื้อแผน (แนบสลิป), billing (ยืนยันชำระ/แทนสลิป) ต้องยังผ่าน
- manual: login เป็นสมาชิก role `USER` → เรียก `storageUploadAction` ลง `workspace/logos` ต้องได้ `PermissionDeniedError`; OWNER อัปโหลดโลโก้/QR/
  avatar ได้ตามปกติ
