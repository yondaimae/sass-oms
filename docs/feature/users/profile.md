# Feature: User Profile (My Account — name, avatar, phone, change password)

> สถานะ: **Quality Gates ผ่านหมดแล้ว (lint/build/test)** — เหลือแค่ manual verify ผ่าน dev server จริง
> (ดูส่วน "Task Breakdown" ท้ายไฟล์)

## บริบทปัจจุบัน

Workspace-level profile (name, logo, address, mobile, phone ของ "หอพัก") เพิ่งเสร็จใน
`docs/feature/workSpace/profile.md`. งานนี้คือคนละเรื่อง — เป็นโปรไฟล์ของ **ผู้ใช้ที่ login เข้ามาเอง**
(`Profile` model ใน `prisma/schema/users.prisma`) ซึ่งก่อนงานนี้มีแค่ `email`, `firstName`, `lastName`
และมีเพียง `domain/entities`, `domain/repositories`, `infrastructure/*.prisma.repository.ts` แบบเปลือย — ยังไม่มี
`applications/`, `di/`, `infrastructure/actions/` เลย (เหมือนสถานะ `server/workSpaces` ก่อนหน้านี้)

Entry point ของฟีเจอร์นี้คือปุ่ม avatar ที่ TopBar (`components/dashboard/top-bar.tsx`) — dropdown มี item
"Profile Settings" อยู่แล้วแต่ยังไม่ผูก action ใดๆ ตอนเริ่มงาน

**พบระหว่าง implement (เปลี่ยนจากแผนตั้งต้น):** `app/settings/page.tsx` มี UI mockup พร้อมอยู่แล้ว (tab "Profile" +
"Security" ผูกกับ mock data/schema ทั้งหมด, มี tab "Notifications" เป็น mock เฉยๆ) — แทนที่จะสร้างหน้าใหม่ที่
`app/settings/profile/page.tsx` ตามแผนเดิม จึงเลือก **wire หน้า
`app/settings/page.tsx` ที่มีอยู่แล้วแทน** เพื่อไม่ให้เกิด UI ซ้ำซ้อน — `top-bar.tsx` เลยชี้ไปที่ `/settings`
(เปิดมาที่ tab Profile เป็นค่าเริ่มต้นอยู่แล้ว) ไม่ใช่ `/settings/profile`

## Decisions (confirmed โดย user)

1. **Field ที่แก้ได้**: `firstName`, `lastName`, `phone`, avatar (`avatarUrl`/`avatarPath`/`avatarBucket`)
   — เก็บลง `Profile` model ตรงๆ เหมือน workspace (ไม่แยกตาราง) ✅
2. **Avatar**: reuse `server/storage` เหมือน workspace logo เป๊ะๆ — เก็บ `avatarPath`+`avatarBucket`
   คู่กับ `avatarUrl` เพื่อลบไฟล์เก่าตอนเปลี่ยนใหม่ (Cross-Domain DI Contract `IStorageRepository` ที่มีแค่
   `delete()` + `createSignedUrl()` — เหมือน `server/workSpaces/domain/contracts/storage.repository.ts`) ✅
3. **Phone**: validate ด้วย `MobileSchema` ที่มีอยู่แล้วใน `server/share/zod/schema.ts` (เบอร์มือถือไทย
   `0[689]\d{8}`) — เพราะเป็นเบอร์ส่วนตัวของคน ไม่ใช่เบอร์สำนักงานแบบ workspace ที่ปล่อย free-text ✅
4. **Email**: read-only ในฟอร์มนี้ — ไม่มี use-case แก้ email ✅
5. **เปลี่ยนรหัสผ่าน**: แยกเป็นคนละ use-case จาก profile update เพราะรหัสผ่านอยู่ใน Supabase Auth ไม่ใช่
   `Profile` table — logic ทั้งหมดอยู่ใน `server/auth` domain เดิม (เพิ่ม method ใหม่ใน `IAuthRepository`
   เท่านั้น ไม่ต้องพึ่ง Cross-Domain DI) ต้อง verify รหัสผ่านเดิมก่อนด้วย
   `authRepository.signInByEmail(email, currentPassword)` แล้วค่อยเรียก
   `authRepository.updatePassword(newPassword)` (ใช้ session ปัจจุบันผ่าน
   `supabaseServer.auth.updateUser({password})`) ✅
6. **หน้า**: `app/settings/page.tsx` (ของเดิมที่มี mock UI อยู่แล้ว) — สอง section: "Profile" (name/phone/ avatar) และ
   "Security" (current/new/confirm password) เป็นคนละฟอร์ม คนละปุ่ม submit (คนละ server action) —
   เปลี่ยนจากแผนเดิมที่จะสร้าง `app/settings/profile/page.tsx` ใหม่ (ดูหัวข้อ "บริบทปัจจุบัน") ✅
7. **Entry point**: `components/dashboard/top-bar.tsx` — เปลี่ยน `DropdownMenuItem>Profile Settings`
   ให้เป็น `Link href="/settings"` ✅
8. **Housekeeping**: ย้าย `server/users/infrastructure/profile.prisma.repository.ts` →
   `server/users/infrastructure/prisma/profile.prisma.repository.ts` ให้ตรง path pattern ของ CLAUDE.md (เหมือนที่ทำตอน
   workspace profile) แล้วอัปเดต import ใน `server/auth/di/auth.container.ts` +
   `server/auth/di/authorize.container.ts` ✅

## Data Model — เพิ่มใน `prisma/schema/users.prisma` (model `Profile`)

```prisma
model Profile {
  ...
  phone        String?
  avatarUrl    String?
  avatarPath   String?   // path ใน Supabase Storage — เก็บไว้ลบไฟล์เก่าตอนเปลี่ยน avatar ใหม่
  avatarBucket String?   // bucket ที่ใช้เก็บ avatar ปัจจุบัน — เก็บคู่ path แทน hardcode ชื่อ bucket
  ...
}
```

## `server/users` — เติมให้ครบ pattern (เหมือน workspace ตอนเริ่ม)

```
server/users/
├── di/user.container.ts                                        [ใหม่]
├── domain/
│   ├── entities/profile.entity.ts                               [แก้: private constructor + defaults
│   │                                                                   (align กับ WorkSpaceEntity), +phone/
│   │                                                                   avatarUrl/avatarPath/avatarBucket,
│   │                                                                   +updateProfile()]
│   ├── repositories/profile.repository.ts                       [แก้: +findProfileById(): Promise<ProfileEntity|null>,
│   │                                                                   +update(profile): Promise<ProfileEntity|null>
│   │                                                                   — เพิ่ม method ใหม่ ไม่แก้ findById()/create()
│   │                                                                   เดิมที่ auth cross-domain contract พึ่งอยู่]
│   ├── contracts/storage.repository.ts                          [ใหม่: IStorageRepository (delete +
│   │                                                                   createSignedUrl)]
│   └── errors/user.error.ts                                     [แก้: +ProfileNotFoundError (reuse code
│                                                                       'error.users.userNotFound'),
│                                                                       +ProfileUpdateError (code ใหม่
│                                                                       'error.users.profileUpdateError')]
├── applications/
│   ├── dto/profile.dto.ts                                       [ใหม่: ProfileUpdateSchema]
│   ├── profile-read/
│   │   ├── profileRead.orchestrator.ts                          [ใหม่ — regenerate avatar signed url
│   │   │                                                              ถ้ามี avatarPath+avatarBucket]
│   │   └── profileRead.usecase.ts                                [ใหม่]
│   └── profile-update/
│       ├── profileUpdate.orchestrator.ts                         [ใหม่ — รวม logic ลบ avatar เก่า
│       │                                                                เหมือน WorkSpaceProfileUpdateOrchestrator]
│       ├── profileUpdate.orchestrator.spec.ts                     [ใหม่ — 5 cases]
│       └── profileUpdate.usecase.ts                               [ใหม่]
└── infrastructure/
    ├── prisma/profile.prisma.repository.ts                       [ย้ายจาก infrastructure/ + แก้:
    │                                                                   +findProfileById(), +update()]
    └── actions/
        ├── profileRead.action.ts                                  [ใหม่]
        └── profileUpdate.action.ts                                 [ใหม่]
```

**Orchestrator flow (`profileUpdate.orchestrator.ts`)** — pattern เดียวกับ
`WorkSpaceProfileUpdateOrchestrator`:

1. `repository.findProfileById(profileId)` → ไม่เจอ throw `ProfileNotFoundError`
2. เก็บ `previousAvatarPath`/`previousAvatarBucket` ไว้ก่อนแก้
3. `entity.updateProfile({firstName, lastName, phone, avatarUrl, avatarPath, avatarBucket})`
4. `repository.update(entity)` → fail throw `ProfileUpdateError`
5. ถ้า `previousAvatarPath` มีค่าและต่าง path ใหม่ →
   `storageRepository.delete(previousAvatarPath, previousAvatarBucket)`
   ใน `try/catch` เงียบๆ (ไม่ throw ถ้าลบไม่สำเร็จ — DB คือ source of truth เหมือน workspace)
6. return entity ที่อัปเดตแล้ว

**Read flow (`profileRead.orchestrator.ts`)** — เหมือน `WorkSpaceProfileReadOrchestrator`: ถ้ามี
`avatarPath`+`avatarBucket` จะ regenerate `avatarUrl` ใหม่ทุกครั้งผ่าน `storageRepository.createSignedUrl()`
(bucket มาจาก `profile.avatarBucket` ที่ persist ไว้จริง ไม่ hardcode ชื่อ bucket เหมือนที่ workspace ทำ)

**DI (`server/users/di/user.container.ts`)** — ประกอบเหมือน `workSpaceContainer()`: inject
`StorageSupabaseRepository` เป็น `IStorageRepository`

## `server/auth` — เพิ่ม Password Change use-case

```
server/auth/
├── applications/
│   ├── dto/passwordChange.dto.ts                                [ใหม่: PasswordChangeSchema
│   │                                                                  {currentPassword, newPassword,
│   │                                                                   confirmPassword} ทั้งสามใช้
│   │                                                                   PasswordSchema, refine newPassword
│   │                                                                   === confirmPassword]
│   └── password-change/
│       ├── passwordChange.orchestrator.ts                        [ใหม่: execute({email, currentPassword,
│       │                                                                 newPassword}) → verify ด้วย
│       │                                                                 signInByEmail ก่อน (ไม่ผ่าน throw
│       │                                                                 InvalidCurrentPasswordError) →
│       │                                                                 updatePassword() (fail throw
│       │                                                                 PasswordUpdateError)]
│       ├── passwordChange.orchestrator.spec.ts                    [ใหม่ — 3 cases]
│       └── passwordChange.usecase.ts                              [ใหม่ — ไม่ log currentPassword/
│                                                                          newPassword/confirmPassword
│                                                                          ลง audit/input ใดๆ ทั้งสิ้น]
├── domain/
│   ├── repositories/auth.repository.ts                           [แก้: +updatePassword(newPassword):
│   │                                                                    Promise<boolean>]
│   └── errors/auth.error.ts                                      [แก้: +InvalidCurrentPasswordError
│                                                                        (code 'error.auth.invalidCurrentPassword',
│                                                                        400), +PasswordUpdateError
│                                                                        (code 'error.auth.passwordUpdateError', 500)]
├── infrastructure/
│   ├── repositories/auth.supabase.repository.ts                  [แก้: updatePassword() ผ่าน
│   │                                                                   `this.supabaseServer.auth.updateUser(
│   │                                                                   {password})`]
│   └── actions/passwordChange.action.ts                           [ใหม่ — action ดึง email เองจาก
│                                                                        `supabaseServer.auth.getUser()`
│                                                                        (มี supabaseServer อยู่แล้วใน action
│                                                                        ตาม pattern มาตรฐาน) ไม่รับ email
│                                                                        จาก client]
└── di/auth.container.ts                                          [แก้: ประกอบ passwordChangeUseCase]
```

**ผลกระทบข้างเคียง**: เพิ่ม `updatePassword` เป็น required method ใน `IAuthRepository` → อัปเดต mock factory
`makeAuthRepo()` ใน `signInEmail.orchestrator.spec.ts` และ `signupEmail.orchestrator.spec.ts`
ให้มี `updatePassword: vi.fn()` ด้วยแล้ว

## Message Keys ที่เพิ่ม

| ที่                                                         | Key                                                            | คำแปลไทย                 |
|-----------------------------------------------------------|----------------------------------------------------------------|-------------------------|
| `messages/key/error/user.ts` + `locales/th/error/user.ts` | `profileUpdateError` → `error.users.profileUpdateError`        | "ไม่สามารถอัปเดตโปรไฟล์ได้" |
| `messages/key/error/auth.ts` + `locales/th/error/auth.ts` | `invalidCurrentPassword` → `error.auth.invalidCurrentPassword` | "รหัสผ่านเดิมไม่ถูกต้อง"      |
| `messages/key/error/auth.ts` + `locales/th/error/auth.ts` | `passwordUpdateError` → `error.auth.passwordUpdateError`       | "ไม่สามารถเปลี่ยนรหัสผ่านได้" |

Success toast reuse ของเดิม ไม่ต้องเพิ่ม key ใหม่: `MessageKeyMap.success.save` (profile update) และ
`MessageKeyMap.success.resetPassword` (เปลี่ยนรหัสผ่านสำเร็จ — resolve เป็น `success.user.resetPassword`
เพราะ `successKey` spread `userSuccessKey` ทับ `commonSuccessKey` ที่ property ชื่อซ้ำกัน)

## Frontend — `app/settings/page.tsx` (wire หน้า mock เดิม แทนสร้างหน้าใหม่)

- Component ใหม่ 2 ตัวถูกแยกออกมาจาก inline form เดิม (ตาม pattern `../../../components/workspace/profileForm.tsx`):
    - `../../../components/settings/profileInfoForm.tsx` — `useForm` + `zodResolver(ProfileUpdateSchema)` +
      `useFormAction`, avatar upload ตาม pattern `ReplaceSlipDialog.tsx`/workspace logo (เลือกไฟล์ → preview local →
      submit ค่อย `storageUploadAction({file, bucket:'avatars', folder:'avatars'})` แล้วรวมผลลัพธ์ เข้ากับ field
      อื่นเรียก `profileUpdateAction(...)` คำขอเดียว), email เป็น read-only input
    - `components/settings/password-change-form.tsx` — ฟอร์มแยก (`currentPassword`/`newPassword`/
      `confirmPassword`) + `zodResolver(PasswordChangeSchema)` + `useFormAction(passwordChangeAction, ...)`
      พร้อมปุ่ม toggle แสดง/ซ่อนรหัสผ่านแต่ละช่อง (คงพฤติกรรมเดิมจาก mock UI)
- `app/settings/page.tsx`: ลบ mock schema/handler เดิมออก, fetch-on-flag ผ่าน `profileReadAction()` มา prefill
  ทั้งสองฟอร์ม, tab "Profile"/"Security" เรียก component ข้างต้น, tab "Notifications" ยังเป็น mock เหมือนเดิม (นอก
  scope)
- `components/dashboard/top-bar.tsx`: เปลี่ยน `<DropdownMenuItem>Profile Settings</DropdownMenuItem>` เป็น
  `<DropdownMenuItem asChild><Link href="/settings">Profile Settings</Link></DropdownMenuItem>`

## Error Codes สรุป

| Error Class                   | Code                                | Status |
|-------------------------------|-------------------------------------|--------|
| `ProfileNotFoundError`        | `error.users.userNotFound` (reuse)  | 404    |
| `ProfileUpdateError`          | `error.users.profileUpdateError`    | 500    |
| `InvalidCurrentPasswordError` | `error.auth.invalidCurrentPassword` | 400    |
| `PasswordUpdateError`         | `error.auth.passwordUpdateError`    | 500    |

---

## Task Breakdown

### 1. Prisma Schema ✅

- [x] เพิ่ม `phone`, `avatarUrl`, `avatarPath`, `avatarBucket` ใน `Profile` model (`prisma/schema/users.prisma`)
- [x] migration `20260708153315_add_field_profile` (รันโดย user เอง ผ่าน `pnpm exec prisma migrate dev`
  หลังพบว่า `pnpm dlx prisma` ใน Makefile ดึง CLI เวอร์ชันล่าสุดจาก registry แทนที่จะใช้เวอร์ชัน `7.8.0` ที่ pin ไว้ใน
  `package.json` ทำให้ `make migrate-dev`/`make prisma-generate` รันผ่านแต่ไม่สร้างอะไรจริง)
- [x] `prisma generate` (รันโดย user เอง)

### 2. Domain Layer ✅

- [x] แก้ `ProfileEntity`: private constructor + defaults (align กับ `WorkSpaceEntity`), เพิ่ม field ใหม่ +
  `updateProfile()`
- [x] แก้ `IProfileRepository`: เพิ่ม `findProfileById()`, `update()` (ไม่แตะ `findById()`/`create()` เดิม)
- [x] เพิ่ม `IStorageRepository` contract ใน `server/users/domain/contracts/storage.repository.ts`
- [x] เพิ่ม `ProfileNotFoundError`, `ProfileUpdateError` ใน `domain/errors/user.error.ts`
- [x] เพิ่ม `updatePassword()` ใน `IAuthRepository` (`server/auth`)
- [x] เพิ่ม `InvalidCurrentPasswordError`, `PasswordUpdateError` ใน `server/auth/domain/errors/auth.error.ts`

### 3. Application Layer + DTO ✅

- [x] สร้าง `ProfileUpdateSchema` ใน `server/users/applications/dto/profile.dto.ts` (phone ใช้
  `MobileSchema` เดิมจาก `server/share/zod/schema.ts`)
- [x] สร้าง `PasswordChangeSchema` ใน `server/auth/applications/dto/passwordChange.dto.ts`
- [x] สร้าง `profile-read/` (orchestrator + usecase) — regenerate avatar signed url
- [x] สร้าง `profile-update/` (orchestrator + usecase) — รวม logic ลบ avatar เก่า
- [x] สร้าง `password-change/` (orchestrator + usecase) — ไม่ log secret ใดๆ
- [x] Unit test: `profileUpdate.orchestrator.spec.ts` (5 cases: not-found, update-fail, delete-on-avatar-replace,
  no-delete-when-unchanged, delete-failure-doesn't-block-update)
- [x] Unit test: `passwordChange.orchestrator.spec.ts` (3 cases: wrong current password, update fail, success)
- [x] อัปเดต mock factory `makeAuthRepo()` ใน spec เดิม 2 ไฟล์ (signin/signup) ให้มี
  `updatePassword: vi.fn()`

### 4. Infrastructure Layer ✅

- [x] ย้าย `server/users/infrastructure/profile.prisma.repository.ts` →
  `infrastructure/prisma/profile.prisma.repository.ts` (ตรง path pattern CLAUDE.md) + เพิ่ม
  `findProfileById()`, `update()`
- [x] แก้ `AuthSupabaseRepository`: implement `updatePassword()`
- [x] อัปเดต import path ใน `server/auth/di/auth.container.ts` และ `server/auth/di/authorize.container.ts`
  ตามการย้ายไฟล์
- [x] สร้าง `server/users/di/user.container.ts` (inject `StorageSupabaseRepository`)
- [x] แก้ `server/auth/di/auth.container.ts`: ประกอบ `passwordChangeUseCase`
- [x] สร้าง `infrastructure/actions/profileRead.action.ts`, `profileUpdate.action.ts`
  (`revalidatePath("/settings")` หลังสำเร็จ), `passwordChange.action.ts` (ดึง email จาก
  `supabaseServer.auth.getUser()` เอง ไม่รับจาก client)

### 5. Message Keys ✅

- [x] เพิ่ม 3 key ใหม่ตามตารางด้านบน (error.users.profileUpdateError, error.auth.invalidCurrentPassword,
  error.auth.passwordUpdateError)

### 6. Frontend ✅

- [x] แยก `../../../components/settings/profileInfoForm.tsx` และ `components/settings/password-change-form.tsx`
  ออกจาก mock form เดิมใน `app/settings/page.tsx`
- [x] Wire `app/settings/page.tsx` ให้ fetch-on-flag ผ่าน `profileReadAction()` แทน mock data (tab Notifications ยังเป็น
  mock ตามเดิม นอก scope)
- [x] Avatar upload ตาม pattern `ReplaceSlipDialog.tsx` (bucket `'avatars'`, folder `'avatars'`)
- [x] แก้ `top-bar.tsx` ให้ "Profile Settings" ลิงก์ไปที่ `/settings`
- [x] Quality Gates check — `pnpm lint` (0 error ใหม่ในไฟล์ที่แก้/สร้าง — error ที่มีอยู่ทั้งหมดมาจาก
  `scratch-test-logo-upload.mjs` ซึ่งเป็นไฟล์เดิมที่ commit ไว้ก่อนหน้า ไม่เกี่ยวกับฟีเจอร์นี้),
  `pnpm build` (tsc strict ผ่าน), `pnpm test` (252 tests ผ่านทั้งหมด รวม `profileUpdate.orchestrator.spec.ts`
  5 cases + `passwordChange.orchestrator.spec.ts` 3 cases)
- [x] เพิ่ม `e2e/settings/profile.e2e-spec.ts` (Playwright) — cover golden path: โหลดหน้า profile info,
  แก้ชื่อ/เบอร์แล้วบันทึกสำเร็จ, tab security แสดงฟอร์มถูกต้อง, กรอกรหัสผ่านเดิมผิดแล้วเห็น error toast
- [ ] รัน e2e spec จริงผ่าน dev server — **บล็อกอยู่**: `E2E_EMAIL`/`E2E_PASSWORD` ใน `.env` login ไม่ผ่าน (
  "ข้อมูลผู้ใช้หรือรหัสผ่านไม่ถูกต้อง") ในโปรเจกต์ Supabase dev ปัจจุบัน — user จะ verify เองผ่านเบราว์เซอร์ จริงแทน
  (dev server รันอยู่ที่ `localhost:3000` แล้ว)

## Known Issues / รอดำเนินการ

- **พบระหว่างทำงาน**: `make migrate-dev`/`make prisma-generate` ใน `Makefile` ใช้ `pnpm dlx prisma ...`
  ซึ่งดึง Prisma CLI เวอร์ชันล่าสุดจาก registry สดใหม่ทุกครั้ง แทนที่จะใช้เวอร์ชัน `7.8.0` ที่ pin ไว้ใน
  `package.json` (`devDependencies.prisma`) — ทำให้รันแล้ว "finished" แต่ไม่ได้สร้าง migration/regenerate client จริง
  (เทียบกับ `postinstall` script ที่เรียก `prisma generate` เฉยๆ ซึ่งใช้ local binary ถูกต้อง)
  แก้ปัญหาชั่วคราวโดยรัน `pnpm exec prisma migrate dev --name add-profile-fields` +
  `pnpm exec prisma generate` แทน — ถ้าเจอปัญหานี้อีกในฟีเจอร์ถัดไป ควรพิจารณาแก้ `Makefile` ให้ใช้
  `pnpm exec prisma` แทน `pnpm dlx prisma` (นอก scope ของฟีเจอร์นี้ ไม่ได้แก้ตอนนี้)
- **บล็อกอยู่ตอนนี้ (2)**: `.env` ของ `E2E_EMAIL`/`E2E_PASSWORD` login ไม่ผ่านในโปรเจกต์ Supabase dev ปัจจุบัน (เห็น
  toast "ข้อมูลผู้ใช้หรือรหัสผ่านไม่ถูกต้อง") — ทำให้ `pnpm test:e2e` รันไม่ได้ (ไม่ผ่าน
  `globalSetup`) เป็นปัญหา environment/credential เหมือนที่เคยเจอใน `docs/feature/workSpace/profile.md`
  (บัญชีเดิมเจอ "Profile not found" ตอนนั้น รอบนี้เจอ invalid credentials — คนละอาการแต่ root cause คล้ายกัน คือข้อมูล
  test account ใน dev Supabase ไม่ sync กับ `.env`) ต้องอัปเดต `.env` ให้ตรงบัญชีจริง หรือ seed บัญชีใหม่ ถึงจะรัน
  automated e2e ผ่านได้
- เหลือแค่ manual verify ผ่าน dev server จริงโดย user เอง (login → คลิก avatar → Profile Settings →
  แก้ชื่อ/เบอร์/avatar → บันทึก → เปลี่ยนรหัสผ่าน → บันทึก → sign out/sign in ด้วยรหัสใหม่เพื่อยืนยัน)
