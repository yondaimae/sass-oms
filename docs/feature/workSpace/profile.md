# Feature: WorkSpace Profile (name, logo, address, mobile, phone)

> สถานะ: **Align แล้ว — พร้อม breakdown เป็น task list** (ดูส่วน "Task Breakdown" ท้ายไฟล์)

## บริบทปัจจุบัน

- `server/workSpaces/` ตอนนี้มีแค่ `domain/entities`, `domain/repositories`, `domain/errors`,
  `infrastructure/prisma` — **ยังไม่มี `applications/`, `di/`, `infrastructure/actions/` เลย**
  ที่มีอยู่ถูกใช้เป็น cross-domain contract ตอน signup (`server/auth/.../signupEmail.orchestrator.ts`)
  เพื่อสร้าง workspace ใหม่ตอน sign up เท่านั้น ยังไม่เคยมี use-case "read/update" ของ workspace เอง
  → งานนี้คือการสร้าง module ให้ครบตาม pattern ใน `CLAUDE.md` เป็นครั้งแรก ไม่ใช่แค่เพิ่ม field
- Prisma model `WorkSpaces` (`prisma/schema/workspaces.prisma`) ตอนนี้มีแค่ `name`, `description`
  ต้องเพิ่ม field ใหม่สำหรับ `logoUrl`, `address`, `mobile`, `phone`
- มี `server/storage` (Supabase Storage) พร้อมใช้แล้ว — เห็น pattern upload จริงใน
  `app/billing/components/ReplaceSlipDialog.tsx`: เลือกไฟล์ → preview ฝั่ง client (`URL.createObjectURL`)
  → ตอน submit ค่อยเรียก `storageUploadAction({file, bucket, folder})` แล้วเอา URL/ path ที่ได้ไปแนบกับ
  form อื่นในคำขอเดียวกัน — เอา pattern นี้มาใช้กับ logo ได้เลย ไม่ต้องสร้าง storage logic ใหม่
- ไม่มีระบบ role/permission (Owner/Admin) ในโปรเจกต์ตอนนี้ — `authorizedHelper()` คืนแค่ `{id, workSpaceId}`
  ไม่มี role ฉะนั้นตอนนี้ทุก member ของ workspace แก้ profile ได้หมด (เหมือน billing-config)

## Decision (confirmed โดย user)

1. **เก็บ field ทั้งหมดที่ `WorkSpaces` model ตรงๆ** — ไม่แยก `WorkSpaceProfile` table ใหม่ ✅
2. **ต้องลบ logo ไฟล์เก่าตอนเปลี่ยนใหม่** → ต้องเก็บ `logoPath` (+ `logoBucket` ถ้าจำเป็น) คู่กับ
   `logoUrl` เพื่อให้รู้ path เดิมพอจะเรียก `storageDeleteAction` ได้ ✅
3. **`mobile`** validate เป็น pattern เบอร์มือถือไทย (`0[689]\d{8}`), **`phone`** ปล่อย free-text
   ไม่บังคับ pattern (เบอร์บ้าน/สำนักงานรูปแบบหลากหลายกว่า) ✅
4. **ใช้ `name` column เดิม** ของ `WorkSpaces` รวมในฟอร์มเดียวกันเลย (ไม่แยกฟีเจอร์เปลี่ยนชื่อออกไป) ✅
5. หน้าอยู่ที่ **`app/settings/information/page.tsx`** ✅ (เปลี่ยนจาก `/settings/workspace` เดิม — พบว่า
   `components/dashboard/sidebar.tsx` มี nav item "ข้อมูลหอพัก" ชี้ไปที่ `/settings/information` อยู่แล้ว
   จึงใช้ path นี้แทนเพื่อไม่ต้องแก้ sidebar เพิ่ม)

**หมายเหตุเพิ่ม:** repo แก้ path แล้วให้ตรง `CLAUDE.md` — `infrastructure/repositories/` →
`infrastructure/prisma/` (`server/workSpaces/infrastructure/prisma/workSpace.prisma.repository.ts`)
และอัปเดต import ใน `server/auth/di/auth.container.ts` ตามแล้ว → แผนด้านล่างอ้างอิง path ใหม่นี้ ไม่ต้องสร้าง
`infrastructure/repositories/` ซ้ำอีก

## แผนสุดท้าย

### Data Model — เพิ่มใน `prisma/schema/workspaces.prisma`

```prisma
model WorkSpaces
{
...
logoUrl     String?
logoPath    String?   // path ใน Supabase Storage ของ logo ปัจจุบัน — เก็บไว้เพื่อลบไฟล์เก่าตอนเปลี่ยน logo ใหม่
logoBucket  String?   // ชื่อ bucket ที่ใช้เก็บ logo — เก็บคู่กับ path แทนการ hardcode ชื่อ bucket ไว้ในโค้ด
address     String?   @db.Text
mobile      String?
phone       String?
...
}
```

`logoPath` + `logoBucket` เป็น field เพิ่มจากแผนเดิม (เดิมมีแค่ `logoUrl`) — เพราะ decision ข้อ 2 ต้องลบ
ไฟล์เก่า ต้องมี path เดิมไว้เรียก `IStorageRepository.delete()` (ดูหัวข้อ Cross-Domain DI ด้านล่าง)
เก็บ `logoBucket` แยกเป็น column (ตาม feedback ล่าสุด) แทนการ hardcode string `'workspace'` ในโค้ด —
เผื่ออนาคตเปลี่ยนชื่อ/แยก bucket โดยไม่ต้อง migrate ข้อมูลเก่า และ `IStorageRepository.delete()` จะได้
ใช้ bucket ที่ persist ไว้จริงเสมอ ไม่ต้อง assume ว่า bucket คงที่

### โครงสร้าง module (เติมของที่ขาดใน `server/workSpaces/` ให้ครบตาม `CLAUDE.md`)

```
server/workSpaces/
├── di/workSpace.container.ts                                   [ใหม่]
├── domain/
│   ├── entities/workSpace.entity.ts                             [แก้: เพิ่ม field + updateProfile()]
│   ├── repositories/workSpace.repository.ts                     [แก้: เพิ่ม findById(), update()]
│   ├── contracts/storage.repository.ts                          [ใหม่: IStorageRepository (delete เท่านั้น)]
│   └── errors/workSpace.error.ts                                [แก้: เพิ่ม WorkSpaceNotFoundError,
│                                                                        WorkSpaceProfileUpdateError]
├── applications/
│   ├── dto/workSpace.dto.ts                                     [ใหม่: workSpaceProfileUpdateSchema]
│   ├── workspace-profile-read/
│   │   ├── workSpaceProfileRead.orchestrator.ts                 [ใหม่]
│   │   └── workSpaceProfileRead.usecase.ts                      [ใหม่]
│   └── workspace-profile-update/
│       ├── workSpaceProfileUpdate.orchestrator.ts               [ใหม่]
│       └── workSpaceProfileUpdate.usecase.ts                    [ใหม่]
└── infrastructure/
    ├── prisma/workSpace.prisma.repository.ts                    [แก้: เพิ่ม findById(), update()]
    └── actions/
        ├── workSpaceProfileRead.action.ts                       [ใหม่]
        └── workSpaceProfileUpdate.action.ts                     [ใหม่]
```

### Cross-Domain DI — ลบ logo เก่าผ่าน `server/storage`

ตาม `CLAUDE.md` ส่วน Cross-Domain Dependency Injection: `workSpaces` (ผู้เรียก) ต้องการแค่ "ลบไฟล์"
จาก `storage` (เจ้าของ) และต้องรอผลลัพธ์ก่อนถือว่าจบงาน (จะ log ว่าลบสำเร็จ/ไม่สำเร็จ) — เข้าเกณฑ์
**Cross-Domain DI Contract แบบ synchronous** ไม่ใช่ Domain Event (ไม่ใช่ eventual consistency แบบ
"แจ้งแล้วไม่สนใจผล")

```ts
// server/workSpaces/domain/contracts/storage.repository.ts
export interface IStorageRepository {
    delete(path: string, bucket: string): Promise<void>;
}

// server/workSpaces/di/workSpace.container.ts
import {StorageSupabaseRepository} from "@/server/storage/infrastructure/supabase/storage.supabase.repository";

const storageRepo = new StorageSupabaseRepository(...); // implements IStorageRepository (มีแค่ delete ที่ใช้)
const orchestrator = new WorkSpaceProfileUpdateOrchestrator(workSpaceRepo, storageRepo);
```

**นโยบายเมื่อลบไฟล์เก่าล้มเหลว:** ไม่ throw กลับ ไม่ rollback การอัปเดตโปรไฟล์ — DB อัปเดต logo ใหม่
สำเร็จแล้วคือ source of truth ไฟล์เก่าที่ลบไม่สำเร็จเป็นแค่ orphan file ใน storage (เคสน้อย ไม่คุ้ม
ที่จะทำให้ user เห็น error ทั้งที่ profile จริงๆ อัปเดตสำเร็จ) → ใน orchestrator ห่อ
`storageRepository.delete()` ด้วย `try/catch` เงียบๆ (หรือ log warning ผ่าน logger ถ้ามี inject เข้ามา)
แล้วไม่ throw ต่อ

### Entity behavior (`WorkSpaceEntity`)

เพิ่ม `updateProfile({name, logoUrl, logoPath, logoBucket, address, mobile, phone})` เป็น method เดียว
ที่รวมทุก field แทนที่จะแยก setter ทีละตัว (ต่างจาก `updateName()`/`updateDescription()` เดิม) เพราะฟอร์มนี้
submit ทุก field พร้อมกันครั้งเดียว → audit log ได้ 1 action ต่อ 1 การ submit

### DTO / Validation (`applications/dto/workSpace.dto.ts`)

```ts
export const workSpaceProfileUpdateSchema = z.object({
    workSpaceId: z.string().min(1),
    name: z.string().min(3, MessageKeyMap.validate.required),
    logoUrl: z.string().url().optional().nullable(),
    logoPath: z.string().optional().nullable(),
    logoBucket: z.string().optional().nullable(),
    address: z.string().optional().nullable(),
    mobile: z.string().regex(/^0[689]\d{8}$/, MessageKeyMap.validate.invalidFormat).optional().or(z.literal('')),
    phone: z.string().optional(), // free-text ตาม decision ข้อ 3 ไม่บังคับ pattern
});
export type WorkSpaceProfileUpdateCommand = z.infer<typeof workSpaceProfileUpdateSchema>;
```

(ชื่อ key `MessageKeyMap.validate.invalidFormat` เป็นตัวอย่าง — เช็คว่ามี key นี้อยู่แล้วหรือต้องเพิ่มใหม่
ตอน implement จริง)

### Orchestrator flow (`workSpaceProfileUpdate.orchestrator.ts`)

1. `repository.findById(workSpaceId)` → ถ้าไม่เจอ throw `WorkSpaceNotFoundError`
2. เก็บ `previousLogoPath = existing.logoPath`, `previousLogoBucket = existing.logoBucket` ไว้เทียบก่อนแก้ entity
3. `entity.updateProfile({name, logoUrl, logoPath, logoBucket, address, mobile, phone})`
4. `repository.update(workSpaceId, entity)` → คืน entity ที่อัปเดตแล้ว; ถ้า fail throw `WorkSpaceProfileUpdateError`
5. ถ้า `previousLogoPath` มีค่า และต่างจาก `logoPath` ใหม่ → เรียก
   `storageRepository.delete(previousLogoPath, previousLogoBucket)` ภายใน `try/catch`
   (ตามนโยบายด้านบน — ไม่ throw ถ้าล้มเหลว) — ใช้ `previousLogoBucket` ที่ persist ไว้จริง ไม่ hardcode string
6. return entity ที่อัปเดตแล้ว ให้ UseCase ทำ audit log (`before` = ค่าก่อนแก้ทั้งก้อน, `after` = ค่าหลังแก้)

### UI Flow (`app/settings/information/page.tsx`)

- fetch-on-flag ปกติ ดึงข้อมูลผ่าน `workSpaceProfileReadAction()` มา prefill ฟอร์ม (name, logoUrl,
  address, mobile, phone) — เก็บ `logoPath`/`logoBucket` เดิมไว้ใน state เผื่อต้อง diff ตอน submit (แต่
  backend ไม่ต้องพึ่ง client ส่ง `previousLogoPath`/`previousLogoBucket` มา เพราะ orchestrator fetch เองจาก
  DB อยู่แล้ว — client แค่ส่ง `logoPath`/`logoBucket` ใหม่จาก upload ล่าสุดเท่านั้น)
- ฟอร์มเดียว ไม่มี list/table (singleton ต่อ workspace) มีแค่ read + update ไม่มี create/delete เหมือน
  billing-config เพราะ record มีอยู่แล้วเสมอตั้งแต่ signup
- bucket ที่ใช้ตอน upload เป็นค่าคงที่ระดับ frontend `const WORKSPACE_LOGO_BUCKET = 'workspace'`
  (ยังกำหนดจาก client ตอนอัปโหลดเหมือนเดิม เพราะ `storageUploadAction` ต้องรู้ bucket ปลายทางอยู่แล้ว)
  แต่ค่านี้จะถูก **persist กลับเป็น column `logoBucket`** แทนที่จะ hardcode ฝั่ง backend ตอนลบไฟล์เก่า
- ช่อง logo ใช้ pattern เดียวกับ `ReplaceSlipDialog.tsx`: เลือกไฟล์ → preview local ด้วย
  `URL.createObjectURL` → ตอนกด "บันทึก" ค่อย
  `storageUploadAction({file, bucket: WORKSPACE_LOGO_BUCKET, folder: 'logos'})` แล้วเอา
  `{path, publicUrl}` ที่ได้ไปรวมกับ field อื่นเรียก
  `workSpaceProfileUpdateAction({..., logoUrl: publicUrl, logoPath: path, logoBucket: WORKSPACE_LOGO_BUCKET})`
  ในคำขอเดียว (ถ้า user ไม่เปลี่ยนไฟล์ ก็ส่ง `logoUrl`/`logoPath`/`logoBucket` เดิมไปตรงๆ ไม่ต้อง upload ซ้ำ)
- ใช้ `useFormAction` + `zodResolver` ตามมาตรฐาน, toast ผ่าน `MessageKeyMap`

## Error Codes ที่จะเพิ่ม

| Error Class                   | Code                            | Status |
|-------------------------------|---------------------------------|--------|
| `WorkSpaceNotFoundError`      | `error.workSpace.notFound`      | 404    |
| `WorkSpaceProfileUpdateError` | `error.workSpace.profileUpdate` | 500    |

---

## Task Breakdown

### 1. Prisma Schema ✅

- [x] เพิ่ม `logoUrl`, `logoPath`, `logoBucket`, `address`, `mobile`, `phone` ใน `WorkSpaces` model (
  `prisma/schema/workspaces.prisma`)
- [x] `make migrate-dev name=add-workspace-profile-fields` (รันโดย user เอง)
- [x] `make prisma-generate` (รันโดย user เอง)
- [x] Quality Gates check

### 2. Domain Layer ✅

- [x] แก้ `WorkSpaceEntity`: เพิ่ม field `logoUrl`, `logoPath`, `logoBucket`, `address`, `mobile`, `phone` + method
  `updateProfile()` + `toJSON()` (เพิ่งเพิ่มใหม่ — entity นี้ไม่เคยมี `toJSON()` มาก่อน)
- [x] แก้ `IWorkSpaceRepository`: เพิ่ม `findById()`, `update()`
- [x] เพิ่ม `IStorageRepository` contract ใน `domain/contracts/storage.repository.ts` (มีแค่ `delete()`)
- [x] เพิ่ม `WorkSpaceNotFoundError`, `WorkSpaceProfileUpdateError` ใน `domain/errors/workSpace.error.ts`
- [x] Quality Gates check

### 3. Application Layer + DTO ✅

- [x] สร้าง `WorkSpaceProfileUpdateSchema` ใน `applications/dto/workSpace.dto.ts` (mobile ใช้ regex เดียวกับ
  `MobileSchema` ที่มีอยู่แล้วใน `server/share/zod/schema.ts`)
- [x] สร้าง `workspace-profile-read/` (orchestrator + usecase) — คืนข้อมูล profile ปัจจุบัน
- [x] สร้าง `workspace-profile-update/` (orchestrator + usecase) — ตาม flow ที่ระบุด้านบน (รวม logic ลบ logo เก่า)
- [x] Unit test: `workSpaceProfileUpdate.orchestrator.spec.ts` — 5 cases (not found, update fail,
  delete-on-replace, no-delete-when-unchanged, delete-failure-doesn't-block-update) ผ่านทั้งหมด
- [x] Quality Gates check

### 4. Infrastructure Layer ✅

- [x] แก้ `WorkSpacePrismaRepository`: เพิ่ม `findById()`, `update()`
- [x] สร้าง `di/workSpace.container.ts` (ประกอบ orchestrator/usecase ทั้งสอง use-case +
  inject `StorageSupabaseRepository` จาก `server/storage`)
- [x] สร้าง `infrastructure/actions/workSpaceProfileRead.action.ts`
- [x] สร้าง `infrastructure/actions/workSpaceProfileUpdate.action.ts` (`revalidatePath("/settings/information")`
  หลังสำเร็จ)
- [x] Quality Gates check

### 5. Frontend ✅

- [x] สร้างหน้า `app/settings/information/page.tsx` — fetch-on-flag + form (react-hook-form + zod)
- [x] Logo upload ตาม pattern `ReplaceSlipDialog.tsx` (bucket `'workspace'`, folder `'logos'`)
- [x] ไม่ต้องเพิ่มลิงก์ใหม่ — `components/dashboard/sidebar.tsx` มี nav item "ข้อมูลหอพัก" ชี้ไปที่ path นี้อยู่แล้ว
- [x] ใช้ `MessageKeyMap.success.save` ที่มีอยู่แล้วสำหรับ toast สำเร็จ ไม่ต้องเพิ่ม key ใหม่
- [x] Quality Gates check (lint, tsc, 217 tests ผ่านหมด)
- [x] Manual verify ด้วย Playwright headless: หน้าโหลดถูกต้อง, sidebar highlight ถูก, ฟอร์ม fill/submit ได้
  (ดู "Known Issues" ด้านล่าง สำหรับปัญหาที่เจอระหว่างทดสอบ)

---

## Bugs found & fixed along the way (นอกเหนือจาก scope เดิมของฟีเจอร์นี้)

- **i18n key nesting mismatch** — `messages/locales/th/error/index.ts` เดิม export กลุ่ม error ของ
  workspace ภายใต้ key `workSpaces` (พหูพจน์) แต่ `DomainError.code` ทุกตัวใน `workSpace.error.ts` ใช้
  path `error.workSpace.*` (เอกพจน์) — ทำให้ `create` error ไม่เคย translate สำเร็จมาก่อน (`t()` คืน raw
  key กลับมาแทนข้อความไทย) แก้โดยเปลี่ยน key เป็น `workSpace` (เอกพจน์) ให้ตรงกับ code จริง แล้วเพิ่ม
  คำแปลของ `notFound`/`profileUpdate` เข้าไปด้วย

## Known Issues (พบระหว่าง manual verify ด้วย Playwright — ไม่เกี่ยวกับโค้ดที่เพิ่มใน Task 2-5)

- Test account (`E2E_EMAIL`/`E2E_PASSWORD` ใน `.env`) เจอ error **"Profile not found"** (raw ภาษาอังกฤษ
  ไม่ผ่านการแปล) ทุกครั้งที่เรียก server action ที่ต้องใช้ `authorizedHelper()` — ทดสอบแล้วว่าเกิดกับ
  action เดิมที่มีอยู่ก่อนแล้วด้วย (เช่น `billingConfigListAction`) ไม่ใช่แค่ action ใหม่ในฟีเจอร์นี้ แปลว่า
  Supabase Auth user ของ test account นี้ไม่มี `Profile` row ที่ match กันในฐานข้อมูล dev ปัจจุบัน —
  เป็นปัญหาของ environment/seed data ไม่ใช่บั๊กจากงานในนี้ ต้อง seed/ผูก Profile ให้ตรงกับ user นี้ หรือ
  เปลี่ยนไปใช้ account ที่มีข้อมูลครบ ถึงจะ verify การบันทึกข้อมูลจริงผ่าน UI ได้
- เกี่ยวเนื่องกัน: `AuthorizeOrchestrator.execute()`
  (`server/auth/applications/authorize/authorize.orchestrator.ts`) throw เป็น native
  `Error('Profile not found')` (ไม่ใช่ `DomainError` subclass) ทำให้ตอนแสดง toast ผู้ใช้เห็นข้อความ raw
  ภาษาอังกฤษไม่ผ่าน i18n — เป็น pre-existing issue เช่นกัน ถ้าต้องการแก้ควรทำเป็น `DomainError` แยก
  ต่างหาก (นอก scope ของฟีเจอร์นี้)

---

ทุก Task เสร็จแล้ว — เหลือแค่ verify การบันทึกข้อมูลจริงผ่าน UI เมื่อ test account มี Profile ที่ใช้งานได้
