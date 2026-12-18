# Task: Refactor `server/` ให้พร้อมเป็น Modular Monolith เต็มรูปแบบ (Application Layer)

## Story

DB layer กำลังเดินตาม roadmap แยกเป็น Postgres `multiSchema` ต่อ domain อยู่แล้ว (ดู
`docs/prisma/refactor-split-schema.md`) แต่ **code layer** (`server/<domain>/`) ยังไม่ผ่านมาตรฐานเดียวกัน
— ยังมี cross-domain coupling ที่ bypass "Cross-Domain Dependency Injection" pattern ที่ `CLAUDE.md`
กำหนดไว้อยู่จริง

ยืนยันด้วยของจริง 2 ทาง:
1. เพิ่ม ESLint rule ใหม่ `ddd-boundaries/no-cross-domain-import` (`eslint-rules/ddd-boundaries.mjs`,
   บังคับใช้กับ `server/**/*.ts`) แล้วรัน `pnpm eslint server` เจอ **13 errors** ของจริงในโค้ดปัจจุบัน
2. Grep โครงสร้างโฟลเดอร์ + ไฟล์ `applications/dto/*.dto.ts` ทั้งหมด เจอ inconsistency และ hardcoded
   message string ที่ไม่ผ่าน `@messages`

เอกสารนี้เป็นแผนแก้ปัญหาที่พบ แบ่งเป็น phase ที่ทำได้ทีละก้อน ไม่ต้อง big-bang

## สถานะปัจจุบัน (Current State Assessment)

| Domain | `domain/` | `applications/` | `di/` | `domain/contracts/` | `.spec.ts` | หมายเหตุ |
|---|---|---|---|---|---|---|
| `auth` | ✅ | ✅ | ✅ | ✅ (Phase 1) | ~~0~~ 8 (Phase 5) | ~~orchestrator ดึง repo ของ `tenant`/`users`/`workSpaces` ตรงๆ~~ แก้แล้วใน Phase 1 |
| `billing` | ✅ | ✅ | ✅ | ✅ | 11 | มี contract pattern ที่ถูกต้องอยู่แล้ว (ต้นแบบ) แต่ domain service/repo ดึง entity ของ `meter` ตรงๆ 1 จุด |
| `meter` | ✅ | ✅ | ✅ | ✅ | 5 | ต้นแบบที่ถูกต้อง — ใช้เป็น reference pattern |
| `rooms` | ✅ | ✅ ~~(ชื่อโฟลเดอร์พิมพ์ผิด `appications`)~~ **แก้แล้วใน Phase 3** | ✅ ~~(ชื่อไฟล์พิมพ์ผิด `room.containter.ts`)~~ **แก้แล้วใน Phase 3** | ❌ | ~~0~~ 8 (Phase 5) | ยังไม่เคยถูกอีก domain เรียกใช้ข้าม boundary จึงไม่โดน error — โครงสร้าง naming ตรง convention แล้ว |
| `storage` | ✅ | ✅ | ✅ | ❌ | ~~0~~ 4 (Phase 5) | ok |
| `logger` | ✅ (แบนราบ ไม่มี `applications/`) | ❌ | ❌ | - | 0 | shared kernel โดยเจตนา — ยกเว้นจาก lint rule แล้ว |
| `tenant` | ✅ | ❌ | ❌ | - | 0 | **anemic domain** — มีแค่ entity+repository, ไม่มี use-case/DI ของตัวเอง |
| `users` | ✅ | ❌ | ❌ | - | 0 | เช่นเดียวกับ `tenant` |
| `workSpaces` | ✅ | ❌ | ❌ | - | 0 | เช่นเดียวกับ `tenant` |

**Root cause ของ cross-domain coupling ส่วนใหญ่:** `tenant`/`users`/`workSpaces` ไม่เคยมี
`di/`+`domain/contracts/` ของฝั่งผู้เรียก ทำให้ตอนเขียน `auth` orchestrator ไม่มีทางเลือกอื่นนอกจาก
import `I<Name>Repository` ของ domain เจ้าของตรงๆ

## ปัญหาที่พบ (Findings)

### 1. Cross-domain boundary violations (Critical — ยืนยันด้วย ESLint จริง)

รัน `pnpm eslint server` หลังเพิ่ม `ddd-boundaries/no-cross-domain-import`:

| ไฟล์ | Import ข้าม domain | ปัญหา |
|---|---|---|
| `server/auth/applications/authorize/authorize.orchestrator.ts:2-3` | `users` (`IProfileRepository`, `IMemberShipRepository`) | ควรมี contract ใน `auth/domain/contracts/` |
| `server/auth/applications/sigup-email/signupEmail.orchestrator.ts:3-12` | `tenant`, `users`, `workSpaces` (repository interface + entity + error) | ควรมี contract ต่อ domain ใน `auth/domain/contracts/` |
| `server/billing/domain/services/billingCalculation.service.ts:2` | `meter` (`MeterRecordUtilityType` entity) | domain service เป็น pure function ไม่ควรผูกกับ entity ของ domain อื่น |
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:11` | `meter` (`MeterRecordUtilityType` entity) | เช่นเดียวกัน — ควรมี type ของตัวเองใน billing แทน |

รูปแบบที่ **ถูกต้องอยู่แล้ว** และใช้เป็นต้นแบบได้ (ไม่ต้องแก้):
- `server/meter/di/meterRecord.container.ts` — DI container inject `BillingConfigPrismaRepository`,
  `RoomPrismaRepository`, `UtilitySettingPrismaRepository`, `BillingCyclePrismaRepository` จาก billing/rooms
  ตรงตาม pattern "Cross-Domain Dependency Injection" ใน `CLAUDE.md`
- `server/billing/applications/billing-cycle-update/billingCycleUpdateOnMeterSaved.handler.ts` import
  `MeterRecordSavedEvent` จาก `meter/domain/events/` — Domain Event ถือเป็น contract ที่ตั้งใจแชร์ข้าม
  domain โดยธรรมชาติของ pub/sub อยู่แล้ว ไม่นับเป็น violation
- `infrastructure/actions/*.action.ts` ทุก domain import `authorizedHelper` จาก
  `auth/di/authorize.container` — ตรงตาม pattern ที่ `CLAUDE.md` เขียนไว้ในตัวอย่าง Server Action

### 2. โครงสร้างไม่ตรง naming convention

- `server/rooms/appications/**` — พิมพ์ผิด ควรเป็น `applications` (ตรงกับทุก domain อื่น) กระทบไฟล์ import
  23 ไฟล์ทั่ว repo (ดู Phase 3)
- `server/rooms/di/room.containter.ts` — พิมพ์ผิด ควรเป็น `room.container.ts`
- `server/logger/errorDomain.ts`, `auditPayload.dto.ts`, `errorMeta.ts`, `errorPayload.dto.ts`,
  `logging.helper.ts` อยู่ที่ root ของ domain ไม่ได้อยู่ใต้ `domain/` — ยอมรับได้เพราะ `logger` เป็น shared
  kernel ไม่ต้องตามโครง 4 ชั้นเป๊ะ แต่ควรบันทึกไว้เป็น exception ที่ตั้งใจ ไม่ใช่ความไม่สม่ำเสมอที่ไม่มีคนรู้
- `server/logger/errorDomain.ts` — `ErrorDomain` enum ไม่มี `TENANT`/`WORKSPACE` (มีแค่ `AUTH, USER, ROOMS,
  BILLING, SETTINGS, METER, STORAGE`) สะท้อนว่า 2 domain นี้ไม่เคยถูกนับเป็น domain ที่ทำ audit log ของ
  ตัวเอง — สอดคล้องกับข้อ anemic domain ด้านบน

### 3. `applications/dto/*.dto.ts` ยังมี hardcoded message string ข้าม `@messages`

`messages/` มีระบบ key ที่ดีอยู่แล้ว (`MessageKeyMap.validate.*`, `MessageKeyMap.error.*` + locale ไทยคู่กัน)
แต่ยังใช้ไม่ครบทุกที่:

| ไฟล์ | บรรทัด | ปัญหา | แนวทางแก้ |
|---|---|---|---|
| `server/auth/applications/dto/signup.dto.ts:15` | `.min(8, {message: "Password must be at least 8 characters"})` | Hardcoded อังกฤษ ทั้งที่ key `validate.passwordMinLength` **มีอยู่แล้ว** แต่ไม่ได้ถูกใช้ | เปลี่ยนเป็น `MessageKeyMap.validate.passwordMinLength` |
| `server/auth/applications/dto/signup.dto.ts:16` | `.regex(/[A-Z]/, {message: "Password must contain at least 1 uppercase letter"})` | Hardcoded อังกฤษ ไม่มี key รองรับ | เพิ่ม key ใหม่ `validate.passwordRequireUppercase` |
| `server/auth/applications/dto/signup.dto.ts:17` | `.regex(/[!@#$%^&*(),.?":{}\|<>]/, {message: "Password must contain at least 1 special character"})` | Hardcoded อังกฤษ ไม่มี key รองรับ | เพิ่ม key ใหม่ `validate.passwordRequireSpecialChar` |
| `server/meter/applications/dto/meterRecord.dto.ts:30,39` | `.refine(..., {message: 'Current reading must be greater than or equal to previous reading'})` | Hardcoded อังกฤษ ซ้ำกัน 2 จุด (create/update schema) ไม่มี key รองรับ | เพิ่ม key ใหม่ `error.meter.currReadingLessThanPrevious` ใน `messages/key/error/meter.ts` (namespace `error.meter.*` มีอยู่แล้ว) |

รอง (ไม่ critical แต่ควรบันทึกไว้): field ตัวเลขหลายจุด (`cycleMonth`, `cycleYear`, `bucket`, `amount` ใน
`billing/*.dto.ts`, `meter/meterRecord.dto.ts`) ใช้ `.min()/.max()/.positive()` โดยไม่ใส่ message เลย —
ตกไปใช้ default message ภาษาอังกฤษของ zod เอง ไม่ผ่าน i18n เลยแม้แต่ทางเดียว ควรตามไปใส่ key ทีหลัง
(ไม่รวมใน scope รอบนี้ เพราะจำนวนมากและไม่ critical เท่า 2 ข้อบน)

### 4. Test coverage gap

`auth` (8 orchestrator/usecase), `rooms` (8), `storage` (4) มี spec ไฟล์ **0 ไฟล์** ทั้งที่ `CLAUDE.md`
กำหนด "Unit Tests ครอบคลุม Business Logic ทั้งหมด...ขั้นต่ำ 80%" — `billing` (11 spec/78 ไฟล์) กับ
`meter` (5 spec/8 ไฟล์) ทำตาม pattern นี้แล้วบางส่วน ใช้เป็นต้นแบบได้

## แผนแก้ไข (Phased Plan)

### Phase 0 — Guardrail (เสร็จแล้ว)

เพิ่ม `eslint-rules/ddd-boundaries.mjs` + rule `ddd-boundaries/no-cross-domain-import` บังคับใน
`eslint.config.mjs` (scope: `server/**/*.ts`) กัน violation ใหม่ไม่ให้เกิดเพิ่มระหว่างทำ Phase 1-3

### Phase 1 — ปิด cross-domain violation ใน `auth` (ตาม pattern ของ `meter`) — ✅ เสร็จแล้ว

สำหรับแต่ละ domain ที่ `auth` ต้องพึ่งพา (`tenant`, `users`, `workSpaces`):

> **Implementation note:** เนื่องจาก `create()` ของ `tenant`/`workSpaces`/`users` เดิมรับ Entity class
> เป็น parameter (nominal type จาก private field) ทำให้ contract แบบ plain-object ของ `auth` ไม่สามารถ
> assign จาก PrismaRepository เดิมได้ตรงๆ — แก้โดยปรับ `ITenantRepository`/`IWorkSpaceRepository`/
> `IProfileRepository`/`IMemberShipRepository` (interface ของเจ้าของ domain เอง ซึ่งไม่มีผู้เรียกอื่นนอกจาก
> `auth` อยู่แล้วในปัจจุบัน ยืนยันด้วย grep) ให้รับ/คืนค่าเป็น plain object shape แทน แล้วให้
> `XxxPrismaRepository.create()` สร้าง Entity **ภายในเมธอดเอง** เพื่อรัน business validation เดิมไว้ครบ
> ก่อนบันทึก แล้วคืนเฉพาะ field ที่จำเป็น — Entity class จึงไม่เคยข้ามขอบเขต repository ออกไปอีกต่อไป
> (ทั้งสองทิศทาง) ตรงตามที่ `IRoomRepository.findOccupiedByIds` ทำไว้เป็นต้นแบบอยู่แล้วใน billing/meter
>
> DomainError ที่เคย throw ข้าม domain (`CreateTenantError`, `CreateWorkSpaceError`, `CreateProfileError`,
> `EmailAlreadyExistsError`) ก็ถูกแทนที่ด้วย error ใหม่ 4 ตัวที่ `auth` เป็นเจ้าของเอง
> (`SignUpTenantProvisionError`, `SignUpWorkSpaceProvisionError`, `SignUpProfileProvisionError`,
> `SignUpEmailAlreadyExistsError` ใน `server/auth/domain/errors/auth.error.ts` + key ใหม่ใน
> `messages/key/error/auth.ts` และ `messages/locales/th/error/auth.ts`) เพราะ error ของ signup saga
> ควรเป็นของ use-case `auth` ที่กำลัง orchestrate เอง ไม่ใช่ของ sub-domain ที่ถูกเรียก
>
> **ยืนยันผล:** `pnpm eslint server` เหลือ error เฉพาะ 2 ไฟล์ของ Phase 2 (`billing`→`meter`) เท่านั้น,
> `pnpm build`/`pnpm test` ผ่านหมด, และรัน smoke test จริงผ่าน `tsx` เรียก `signupEmailUseCase.handle()`
> กับ `authorizedUseCase.handle()` ตรงกับ dev Supabase DB — สร้าง Tenant → WorkSpace → Profile →
> Membership ครบ และ `authorize()` resolve `workSpaceId` ถูกต้อง ก่อนลบข้อมูลทดสอบทิ้ง

1. สร้าง contract ใน `server/auth/domain/contracts/`:
   - `tenant.repository.ts` → `ITenantRepository` (เฉพาะ method ที่ `auth` ใช้จริง เช่น `create`)
   - `profile.repository.ts` → `IProfileRepository` (เฉพาะ method ที่ `auth` ใช้จริง)
   - `memberShip.repository.ts` → `IMemberShipRepository`
   - `workSpace.repository.ts` → `IWorkSpaceRepository`
2. แก้ `authorize.orchestrator.ts` และ `signupEmail.orchestrator.ts` ให้รับ contract type ของ `auth`
   เอง (ชื่อ import เปลี่ยนจาก `@/server/users/...` เป็น `@/server/auth/domain/contracts/...`) — ตัว
   entity ที่ return กลับ (เช่น `ProfileEntity`, `TenantEntity`) ให้พิจารณาว่าจำเป็นต้องอ้างอิง entity
   จริงหรือใช้แค่ shape ที่ประกาศใน contract พอ (ทำตาม `CLAUDE.md` §"Cross-Domain Dependency Injection"
   ข้อ 1 — "ไม่ copy interface ทั้งหมดจาก domain เจ้าของ")
3. แก้ `server/auth/di/auth.container.ts` (และ `authorize.container.ts` ถ้าจำเป็น) ให้ import
   `TenantPrismaRepository`, `ProfilePrismaRepository`, `MemberShipPrismaRepository`,
   `WorkSpacePrismaRepository` จาก domain เจ้าของ แล้ว inject เข้า orchestrator ผ่าน constructor
   (เหมือน `meterRecord.container.ts` inject `BillingConfigPrismaRepository`)
4. รัน `pnpm eslint server` ยืนยันว่า error 2 ไฟล์นี้หายไป

### Phase 2 — ปิด cross-domain violation ใน `billing` → `meter` — ✅ เสร็จแล้ว

`MeterRecordUtilityType` (`'ELECTRIC' | 'WATER'`) ถูก import ตรงจาก `meter/domain/entities/` เข้ามาใช้ทั้ง
ใน domain service และ prisma repository ของ billing:

1. เพิ่ม type ของตัวเองใน billing (เช่น `server/billing/domain/services/billingCalculation.service.ts`
   หรือไฟล์ type กลางของ billing domain) — เนื่องจากเป็นแค่ string union ของ enum ค่าคงที่ ไม่ใช่
   business logic ที่ผูกกับ meter จริง จึงประกาศ union type เดียวกันซ้ำในฝั่ง billing ได้เลยโดยไม่เพิ่ม
   coupling (`type UtilityType = 'ELECTRIC' | 'WATER'`)
2. แก้ 2 ไฟล์ที่ import อยู่ให้ใช้ type ของ billing เอง แทนการ import ข้าม domain
3. รัน `pnpm eslint server` ยืนยันว่า error 2 ไฟล์นี้หายไป → รวม Phase 1+2 ทำให้ `pnpm eslint server`
   ผ่านโดยไม่มี `ddd-boundaries` error เหลือเลย

> **Implementation note:** เพิ่ม `export type UtilityType = 'ELECTRIC' | 'WATER'` ใน
> `billingCalculation.service.ts` (ตรงกับที่ contract อื่นๆ ของ billing เช่น `meterReading.repository.ts`
> ก็ inline literal type เดียวกันนี้อยู่แล้วโดยไม่มี named type — จึงเลือกตั้งชื่อ type ให้ใช้ซ้ำได้ในไฟล์
> เดียวเพื่อลด duplication) แล้วให้ `billingCycle.prisma.repository.ts` import `UtilityType` จาก
> `billingCalculation.service.ts` (import ภายใน domain เดียวกัน ไม่ใช่ cross-domain อีกต่อไป) แทนการ
> import `MeterRecordUtilityType` จาก `meter` — เป็นการเปลี่ยนระดับ type ล้วนๆ ไม่มีผลต่อ runtime
> behavior ใดๆ (ค่า enum เดิมเหมือนเดิมทุกประการ)
>
> **ยืนยันผล:** `pnpm eslint server` ไม่มี `ddd-boundaries` error เหลือเลยทั้งระบบ (0/0), `pnpm eslint .`,
> `tsc --noEmit`, `pnpm build`, `pnpm test` (123 tests) ผ่านหมด — Definition of Done ข้อแรกของเอกสารนี้
> สำเร็จแล้ว

### Phase 3 — Normalize โครงสร้าง `rooms` ให้ตรง convention — ✅ เสร็จแล้ว

1. Rename `server/rooms/appications/` → `server/rooms/applications/`
2. Rename `server/rooms/di/room.containter.ts` → `server/rooms/di/room.container.ts`
3. แก้ import path ที่อ้างอิงของเดิมทั้ง 23 ไฟล์ (`app/settings/{adjustment,special-charge,
   room-subscription}/page.tsx`, `app/meter-record/page.tsx`, `app/rooms/page.tsx`,
   `components/{meter-record,adjustment,special-charge,room-subscription,rooms}/form.tsx`,
   ไฟล์ภายใน `server/rooms/**` เอง) — ทำเป็น `git mv` ทีละไฟล์/โฟลเดอร์ตามด้วย find-replace path string
   แล้ว build เพื่อให้ TypeScript ช่วยจับ import ที่ตกหล่น
4. รัน `pnpm build` (tsc strict) ยืนยันว่าไม่มี import ค้าง

> **Implementation note:** ใช้ `git mv` ย้าย 9 ไฟล์ใน `appications/` → `applications/` และ
> `room.containter.ts` → `room.container.ts` (คง history ไว้) แล้ว `sed` แก้ path string
> `rooms/appications` → `rooms/applications` และ `room.containter` → `room.container` ใน 22 ไฟล์ที่
> อ้างอิงอยู่จริง (grep ยืนยันจำนวนตรงกับที่ประเมินไว้ในแผน) — พบเพิ่มเติมว่า `CLAUDE.md` เองก็มี path
> ตัวอย่าง `server/rooms/appications/...` ค้างอยู่ 3 จุด (เอกสาร convention คัดลอก path จริงจาก `rooms`
> มาตอนที่ยังมี typo) จึงแก้ไปด้วยเพื่อไม่ให้เอกสารอ้างอิง path ที่ไม่มีอยู่จริงอีกต่อไป
>
> **ยืนยันผล:** `pnpm tsc --noEmit`, `pnpm eslint .`, `pnpm build`, `pnpm test` (123 tests) ผ่านหมด —
> รัน `pnpm dev` จริงแล้วยิง request เข้า `/rooms`, `/meter-record`, `/settings/adjustment`,
> `/settings/special-charge`, `/settings/room-subscription` ยืนยันว่าไม่มี "Cannot find module" ใน
> server log ระหว่าง request-time module resolution (ไม่ใช่แค่ build-time static analysis)

*หมายเหตุ:* ไม่จำเป็นต้องสร้าง `applications/`+`di/` ให้ `tenant`/`users`/`workSpaces`/`logger` ในรอบนี้
— domain เหล่านี้ยังไม่มี use-case/server action เป็นของตัวเอง (ถูกใช้เป็น dependency ของ domain อื่น
ล้วนๆ) การมี contract ที่ฝั่งผู้เรียก (Phase 1) ก็เพียงพอตาม pattern ที่ `CLAUDE.md` กำหนดแล้ว — ถ้าวันใด
ต้องมีหน้า/action จัดการ tenant หรือ workspace โดยตรง ค่อยเพิ่ม `applications/`+`di/` ตอนนั้น

### Phase 4 — Message key hygiene ใน `applications/dto/` — ✅ เสร็จแล้ว (ข้อ 1-4; ข้อ 5 ยังไม่ทำ)

1. เพิ่ม key ใหม่ 2 ตัวใน `messages/key/validate.ts` (+ type union จะอัปเดตอัตโนมัติผ่าน
   `(typeof validateKey)[keyof typeof validateKey]`):
   ```ts
   passwordRequireUppercase: 'validate.passwordRequireUppercase',
   passwordRequireSpecialChar: 'validate.passwordRequireSpecialChar',
   ```
   และคู่ Thai translation ใน `messages/locales/th/validate.ts`
2. เพิ่ม key ใหม่ 1 ตัวใน `messages/key/error/meter.ts`:
   ```ts
   currReadingLessThanPrevious: 'error.meter.currReadingLessThanPrevious',
   ```
   และคู่ Thai translation ใน `messages/locales/th/error/meter.ts`
3. แก้ `server/auth/applications/dto/signup.dto.ts:15-17` ให้ใช้ `MessageKeyMap.validate.passwordMinLength`,
   `MessageKeyMap.validate.passwordRequireUppercase`, `MessageKeyMap.validate.passwordRequireSpecialChar`
4. แก้ `server/meter/applications/dto/meterRecord.dto.ts:30,39` ให้ใช้
   `MessageKeyMap.error.currReadingLessThanPrevious` แทน string literal (ทั้ง 2 จุด)
5. (Optional, แยก PR) ตามไปใส่ message key ให้ field ตัวเลขที่ไม่มี message เลยตามที่ระบุในข้อ 3 รอง
   ด้านบน — ยังไม่ทำในรอบนี้ ตามที่ระบุไว้ว่าเป็น optional/แยก PR

> **Implementation note:** ข้อ 1-4 ทำครบตามแผนทุกจุด ไม่มีเบี่ยงเบน — เพิ่ม 2 key ใน
> `messages/key/validate.ts` + คู่ไทยใน `messages/locales/th/validate.ts`, เพิ่ม 1 key ใน
> `messages/key/error/meter.ts` + คู่ไทยใน `messages/locales/th/error/meter.ts`, แล้วแก้ทั้ง 5 จุดใน
> `signup.dto.ts`/`meterRecord.dto.ts` ให้ใช้ `MessageKeyMap` แทน string literal ทั้งหมด
>
> **ยืนยันผล:** `pnpm tsc --noEmit`, `pnpm eslint .`, `pnpm test` (123 tests) ผ่านหมด — และรัน resolve
> key จริงผ่าน object เดียวกับที่ `app/i18n/settings.ts` ใช้เป็น i18next `resources.th.translation`
> (import `{th} from "@/messages"` ตรงๆ) ยืนยันว่าทั้ง 4 key ใหม่ resolve เป็นข้อความไทยที่ถูกต้อง ไม่ใช่
> `undefined` — จึงมั่นใจได้ว่าจะแสดงผลถูกต้องจริงตอน runtime ไม่ใช่แค่ compile ผ่าน

### Phase 5 — Test coverage สำหรับ domain ที่ยังไม่มี spec — ✅ เสร็จแล้ว

เพิ่ม `.orchestrator.spec.ts` (mock repository ตาม pattern ใน `CLAUDE.md` §3) ให้ครบทุก use-case ใน
`auth`, `rooms`, `storage` (ทั้งหมด 20 ไฟล์ orchestrator/usecase รวมกัน) โดยเรียงตามความเสี่ยงทาง
business ก่อน:
1. `auth` ก่อน (signup/signin/authorize มี business rule ซับซ้อนสุด และเพิ่งแก้ contract ใน Phase 1
   จึงควร cover ด้วย test ทันทีเพื่อกัน regression)
2. `rooms`
3. `storage`

> **Implementation note:** เขียนทั้ง orchestrator.spec.ts และ usecase.spec.ts ให้ครบทั้ง 20 ไฟล์
> (8 auth + 8 rooms + 4 storage) ตาม pattern เดียวกับ `meterRecordCreate.orchestrator.spec.ts` /
> `.usecase.spec.ts` ที่มีอยู่แล้ว — mock repository interface ด้วย `vi.fn()` ทุก method,
> mock orchestrator+`WinstonLogger` (cast `as unknown as WinstonLogger`) สำหรับ usecase spec
> ครอบคลุม business rule หลักของแต่ละไฟล์ เช่น rollback auth user เมื่อ tenant/workspace/profile
> provisioning ล้มเหลวใน `signupEmail.orchestrator.spec.ts`, name-conflict guard (รวมกรณี
> "ชนกับตัวเอง" ตอน update) ใน `roomCreate`/`roomUpdate`, defensive null-list branch ใน
> `roomList.orchestrator.spec.ts`, และ error propagation ผ่าน `logAuditFail`/`logError` ในทุก
> usecase spec
>
> **ยืนยันผล:** เพิ่ม 89 test ใหม่ (123 → 212 tests, all passing) — `pnpm tsc --noEmit`,
> `pnpm eslint .` (0 errors) ผ่านหมด — รัน `vitest --coverage` เฉพาะ `server/auth`, `server/rooms`,
> `server/storage` ได้ 85.4% statements / 82.55% functions ผ่านเกณฑ์ "ขั้นต่ำ 80%" ใน `CLAUDE.md` —
> ช่องว่างที่เหลือเป็นจุดรองที่ไม่กระทบ business logic (เช่น error class ที่ยังไม่มีใครใช้งานจริง
> และ getter ของ `StorageEntity` ที่ `toJSON()` อ่าน `this.props` ตรงๆ โดยไม่ผ่าน getter)

### Phase 6 — Verification

1. `pnpm eslint server` → 0 `ddd-boundaries` errors
2. `pnpm lint` → ผ่านไม่มี error ใหม่
3. `pnpm build` (tsc strict) → ผ่าน
4. `pnpm test` → ผ่าน 100%
5. Manual smoke test หน้า sign-up (เพราะแก้ Phase 1+4 กระทบ flow นี้ตรงๆ) — กรอกรหัสผ่านที่ผิดแต่ละกรณี
   (สั้นไป/ไม่มีตัวพิมพ์ใหญ่/ไม่มีอักขระพิเศษ) แล้วเช็คว่าข้อความ error เป็นภาษาไทยที่ถูกต้อง ไม่ใช่
   ข้อความอังกฤษเดิม

## Definition of Done

- [x] `pnpm eslint server` ไม่มี `ddd-boundaries/no-cross-domain-import` error เหลือเลย
- [x] `auth` มี `domain/contracts/` ของตัวเอง ไม่ import repository interface ของ `tenant`/`users`/
      `workSpaces` ตรงๆ อีกต่อไป
- [x] `billing` ไม่ import entity ของ `meter` ตรงๆ อีกต่อไป
- [x] `server/rooms/appications` และ `room.containter.ts` เปลี่ยนชื่อถูกต้อง ไม่มี import ค้าง
- [x] `signup.dto.ts` และ `meterRecord.dto.ts` ไม่มี hardcoded message string ที่เป็น user-facing text
      เหลืออยู่ — ใช้ `MessageKeyMap` ทั้งหมด
- [x] `auth`, `rooms`, `storage` มี orchestrator/usecase spec ครบทุกไฟล์
- [x] `pnpm lint`, `pnpm build`, `pnpm test` ผ่านทั้งหมด
