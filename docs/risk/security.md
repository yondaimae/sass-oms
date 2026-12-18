# Security Risk Review — ตรวจสอบความเสี่ยงด้านความปลอดภัยของโปรเจกต์

> **สถานะ:** 🟢 **Vuln 1 (HIGH) แก้ไขแล้ว** — ตรวจสอบทั้งโปรเจกต์ (ไม่ใช่แค่ diff ที่กำลังแก้อยู่) วันที่ตรวจ:
> 2026-08-14, วันที่แก้ไข Vuln 1: 2026-08-14 — รายละเอียดการแก้ดู
> `docs/fix/storage/cross-tenant-storage-idor.md`

## ขอบเขตการตรวจสอบ

ตรวจทั้ง 67 ไฟล์ `*.action.ts` และ repository ของทุก domain หลัก (`rooms`, `billing`, `meter`, `users`,
`workSpaces`, `auth`, `storage`) โดยเน้น:

1. **Authorization / IDOR / cross-tenant data leakage** — เช็คว่าทุก action derive `workSpaceId` จาก session
   ผ่าน `getAuthorizedActionContext()`/`authorizedHelper()` จริง ไม่ใช่เชื่อค่าที่ client ส่งมาตรงๆ, และทุก
   repository's `update`/`softDelete`/`findById` scope ด้วย `workSpaceId` ใน `where` clause
2. Raw SQL / Prisma injection (`$queryRaw`, `$executeRaw`, `$queryRawUnsafe`)
3. File upload handling (path traversal, ownership check)
4. Authentication / session / middleware
5. Hardcoded secrets ในซอร์สโค้ด
6. Unsafe rendering (`dangerouslySetInnerHTML`, `eval`)
7. Server action ที่ข้าม zod validation
8. CORS / open redirect

---

## สรุปผล

| # | หัวข้อ | Severity | สถานะ |
|---|--------|----------|--------|
| 1 | Cross-tenant IDOR ใน Storage Delete/Upload Action | **HIGH** | ✅ แก้แล้ว |

ไม่พบ raw SQL, hardcoded secret, unsafe rendering, หรือ middleware/CORS bypass ที่เป็นช่องโหว่จริง (ดูหัวข้อ
"สิ่งที่ตรวจแล้วไม่พบปัญหา" ท้ายเอกสาร)

---

## Vuln 1: Cross-tenant Broken Access Control (IDOR) ใน Storage Delete/Upload — ✅ แก้แล้ว

* **Severity:** HIGH
* **Category:** `broken_access_control` / `idor`
* **สถานะ:** แก้ไขแล้วผ่าน TDD — namespace ทุก storage path ด้วย `workSpaceId`/`actorId` ที่ server derive เอง
  (ไม่รับจาก client) แล้วบังคับ ownership check ก่อน delete/upload เสมอ ดูแผน+การแก้แบบเต็มที่
  `docs/fix/storage/cross-tenant-storage-idor.md`
* **ไฟล์ที่เกี่ยวข้อง:**
  - `server/storage/infrastructure/actions/storageDelete.action.ts:11-24`
  - `server/storage/infrastructure/actions/storageUpload.action.ts:11-24`
  - `server/storage/applications/storage-delete/storageDelete.orchestrator.ts:6-10`
  - `server/storage/infrastructure/supabase/storage.supabase.repository.ts:8-35`
  - `server/storage/applications/dto/storage.dto.ts:1-17`

### รายละเอียด

`storageDeleteAction`/`storageUploadAction` เรียก `authorizedHelper(supabaseServer, traceId)` เพื่อพิสูจน์แค่
ว่า **"มี user ที่ login อยู่จริง"** เท่านั้น — แต่ **ทิ้งค่าที่ return กลับมาไปเลย** (`await authorizedHelper(...)`
โดยไม่ destructure):

```ts
// storageDelete.action.ts:17
await authorizedHelper(supabaseServer, traceId);   // ← return value {id, workSpaceId} ถูกทิ้งไป
const newCommand = await storageDeleteSchema.parseAsync(command);
const {storageDeleteUseCase} = storageContainer();
await storageDeleteUseCase.handle(newCommand, traceId, {ip, userAgent});
```

แต่จริงๆ `authorizedHelper()` (`server/auth/di/authorize.container.ts:23-26` →
`server/auth/applications/authorize/authorize.orchestrator.ts:14-28`) **คืนค่า `{id, workSpaceId}` มาให้อยู่
แล้ว** — ทุก action อื่นในโปรเจกต์ (rooms, billing, meter, ฯลฯ) destructure `workSpaceId` ตัวนี้มาใช้ scope
query เสมอ มีแค่ 2 action นี้เท่านั้นที่ไม่ทำ

`StorageDeleteCommand`/`StorageUploadCommand` (`storage.dto.ts:1-17`) รับ `path`/`bucket`/`folder` เป็น
**string ธรรมดาที่ client กำหนดเองได้ทั้งหมด** validate แค่ "ห้ามว่าง" ไม่มีการตรวจว่า path/bucket นั้นเป็นของ
workspace ตัวเองจริงหรือไม่:

```ts
export const storageDeleteSchema = z.object({
    path: z.string().min(1, MessageKeyMap.validate.required),
    bucket: z.string().min(1, MessageKeyMap.validate.required),
});
```

`StorageDeleteOrchestrator.execute()` (`storageDelete.orchestrator.ts:8-10`) ส่ง `path`/`bucket` ตรงไปที่
repository โดยไม่มี ownership check ใดๆ ก่อนเลย — ต่างจากทุก domain อื่นในโปรเจกต์ที่ทำ
`findFirst({where: {id, workSpaceId, deletedAt: null}})` เช็คก่อนเสมอ ก่อนจะ mutate:

```ts
// storageDelete.orchestrator.ts
async execute(command: StorageDeleteCommand) {
    await this.storageRepository.delete(command.path, command.bucket);   // ← ไม่มี ownership check
}
```

และ repository (`storage.supabase.repository.ts:24-27`) ใช้ `supabaseAdmin` — Supabase **service-role
client** ที่ bypass RLS ของ Supabase Storage ไปเลย จึงไม่มี safety net ชั้นที่สองด้วย:

```ts
async delete(path: string, bucket: string): Promise<void> {
    const {error} = await supabaseAdmin.storage.from(bucket).remove([path]);   // ← ไม่ผ่าน RLS
    if (error) throw new StorageDeleteError();
}
```

ตรวจ `prisma/schema/*.prisma` แล้วยืนยันว่า **ไม่มีตาราง Storage/file-ownership ใดๆ เก็บว่า path ไหนเป็นของ
workspace ไหน** — ทุก bucket (`slips`, `workspace`, `avatars`) เป็น bucket กลางที่ทุก workspace share กัน
แยกกันแค่ด้วย path prefix (`folder/timestamp-random.ext`) ซึ่งเป็น convention ล้วนๆ ไม่มีการบังคับจริง

### Exploit Scenario

ผู้เช่า/ผู้ดูแลของ Workspace A (บัญชี authenticated ปกติ ไม่ต้องมีสิทธิ์พิเศษ) เรียก Server Action
`storageDeleteAction` ตรงๆ ด้วย path/bucket ของ Workspace B:

```ts
await storageDeleteAction({
    path: "payments/<known-or-observed-path-of-workspace-B>",
    bucket: "slips",
});
```

Next.js Server Action ถูก compile เป็น POST endpoint จริงเสมอ (มี action id คงที่) **ไม่ว่าจะมี UI ปุ่มเรียกมัน
อยู่หรือไม่** — ปัจจุบันไม่มีหน้าไหนเรียก `storageDeleteAction` เลย (grep ไม่เจอ call site ในฝั่ง UI) แต่นั่น
ไม่ได้ป้องกันการเรียกตรงจาก HTTP request ที่สร้างขึ้นเองเลย เพราะ authorization check ข้างในไม่ผูกกับ workspace

**ผลกระทบ:** ลบไฟล์หลักฐานการชำระเงิน (payment slip), โลโก้/QR พร้อมเพย์ของหอพักอื่น, หรือ avatar ของผู้ใช้อื่น
ได้ข้ามหอพัก — โดยไม่ต้องเป็นสมาชิกของ workspace นั้นเลย เพียงแค่มีบัญชี login ในระบบและรู้/เดา path ได้
(`storageUploadAction` มีปัญหาเดียวกันฝั่งเขียน — bucket/folder เป็น string ที่ client กำหนดเองได้ทั้งหมด แม้
ชื่อไฟล์ปลายทางจะสุ่มจึงเขียนทับไฟล์เดิมยาก แต่ก็อัปโหลดเข้า bucket ของ workspace อื่นได้โดยไม่ผูก ownership)

### คำแนะนำการแก้ไข

ใช้ pattern เดียวกับทุก domain อื่นในโปรเจกต์ — derive `workSpaceId` จาก session แล้วตรวจ ownership ก่อน mutate:

1. **`storageDeleteAction`/`storageUploadAction`** — เปลี่ยนจาก `getRequestMeta()+cookies()+getSupabaseServer()+authorizedHelper()`
   แยกทีละขั้นตอน ให้เป็น `getAuthorizedActionContext(traceId)` (ตาม pattern มาตรฐานของโปรเจกต์ในCLAUDE.md)
   แล้ว destructure `workSpaceId` ออกมาใช้จริง แทนที่จะทิ้งไป
2. **เพิ่ม ownership check ก่อน delete** — เนื่องจากไม่มีตาราง Storage ผูก path กับ workspace โดยตรง ให้ตรวจสอบ
   ว่า `path` ตรงกับ field ที่เก็บไว้จริงในตารางที่ scope ด้วย `workSpaceId` แล้ว (เช่น
   `PaymentMethod.qrImagePath`, `Slip.slipUrl`, `WorkSpaces.logoPath`, `Profile.avatarPath`) — ถ้าไม่ตรง ให้
   throw `DomainError` ปฏิเสธ ก่อนเรียก `storageRepository.delete()`
3. **จำกัด `bucket`/`folder` ที่รับได้จาก client** — เปลี่ยนจาก free-text `z.string()` เป็น enum ที่ระบบกำหนดไว้
   ล่วงหน้า (เช่น `z.enum(['slips', 'workspace', 'avatars'])`) และ derive `folder` ฝั่ง server จาก
   `workSpaceId`/`actorId` แทนที่จะรับจาก client ตรงๆ เพื่อตัดโอกาส path traversal/collision ข้าม workspace
   ตั้งแต่ต้นทาง

---

## สิ่งที่ตรวจแล้วไม่พบปัญหา

- **`PaymentMethodPrismaRepository.update()`** และ **`BillingCyclePrismaRepository.publish()`/`markAllWithStatus()`**
  ไม่ scope `workSpaceId` ใน `where` clause ของตัวเอง แต่ทุก caller ปัจจุบัน
  (`PaymentMethodUpdateOrchestrator`, `BillingCyclePublishOrchestrator`, `BillingCycleMarkPaidOrchestrator`)
  ทำ `findById`/`detail()` แบบ scope ด้วย `workSpaceId` ก่อนเสมอและ throw ถ้าไม่เจอ — ปัจจุบันจึงยังไม่ถูก
  exploit ข้าม tenant ได้จริง **แต่เปราะบาง** (ถ้ามี caller ใหม่ในอนาคตเรียก repository ตรงๆ โดยข้าม
  orchestrator เดิม จะกลับมาเป็น IDOR ทันที) — แนะนำให้เพิ่ม `workSpaceId` เข้า `where` clause ของตัว
  repository เองด้วย เป็น defense-in-depth แม้จะไม่ใช่ช่องโหว่ที่ exploit ได้ ณ ตอนนี้
- Domain อื่นทั้งหมด (`rooms`, `adjustment`, `commonExpense`, `specialCharge`, `roomSubscription`, `slip`,
  `billingConfig`, `invoice`, `meterRecord`) scope ทั้ง ownership pre-check และ/หรือ `where` clause ของ
  mutation เองด้วย `workSpaceId` ถูกต้อง
- ไม่มีการใช้ `$queryRaw`/`$executeRaw`/`$queryRawUnsafe` ที่ไหนใน `server/` หรือ `prisma/`
- ไม่พบ hardcoded secret ในซอร์สโค้ด
- `dangerouslySetInnerHTML` มีที่เดียวใน shadcn `chart.tsx` boilerplate ที่ไม่ได้ถูกเรียกใช้จริงในหน้าไหนเลย
  และต่อให้เรียกใช้ ค่าที่ใส่ก็มาจาก config ที่ developer กำหนดเอง ไม่ใช่ user input
- ไม่มี `middleware.ts` — การป้องกัน route ทำผ่าน Server Action ที่ authorize ทุกครั้งแทน (หน้า client เป็น
  แค่ shell ที่ fetch ผ่าน action ที่ authorize แล้ว) สอดคล้องกับ trust model ของ framework ไม่ใช่ช่องโหว่
- ไม่พบปัญหา CORS/header misconfiguration ใน `next.config.js` และไม่พบ open-redirect pattern

## Verification

หลังแก้ไข Vuln 1 แล้ว ต้อง:

1. เขียน orchestrator/usecase test มัน mock ownership check ทั้งกรณีผ่านและกรณี path ไม่ใช่ของ workspace ตัวเอง
   (ต้อง throw error ไม่ลบ/ไม่อัปโหลด)
2. Manual verify: login เป็น workspace A แล้วลองเรียก `storageDeleteAction`/`storageUploadAction` ด้วย path
   ของ workspace B (จำลองผ่าน dev tools หรือ integration test) → ต้องถูกปฏิเสธด้วย error ที่เหมาะสม ไม่ใช่ลบสำเร็จ
3. รัน `pnpm lint`, `tsc --noEmit`, `pnpm test` ให้ผ่านทั้งหมดตามมาตรฐานโปรเจกต์
