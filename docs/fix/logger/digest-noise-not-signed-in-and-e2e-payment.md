# อีเมลสรุป error: "ไม่ได้ login" ถูกนับเป็น bug + ข้อมูลทดสอบช่องทางชำระเงินผิดกติกา

> **สถานะ:** ✅ Implemented (2026-10-10) — เหลือ review ของผู้ใช้ก่อน commit + ผู้ใช้รัน `pnpm exec tsx prisma/seed-e2e-workspace.ts` เพื่อซ่อมแถวเดิม
>
> ที่มา: อีเมลสรุป error (`docs/feature/logger/error-digest-email.md`) ช่วง 8–9 ต.ค. — "error ที่ระบบไม่ได้จัดการ 69 ครั้ง" มาจาก 2 กลุ่มนี้ทั้งหมด

## บริบท/ปัญหา

### 1. `AuthorizeUseCase.handle` — "User not found" ×47 (178 ครั้งตั้งแต่ 10 ก.ย.)

- `server/auth/applications/authorize/authorize.orchestrator.ts:27-29`: `getUser()` คืน `null` (request ไม่มี session ที่ใช้ได้ — session หมดอายุ,
  ออกจากระบบแล้ว, บน dev คือ `curl` warm-up และ E2E ที่ไม่ได้ login) → `throw new Error('User not found')`
- `Error` ธรรมดา → `buildErrorMeta` (`server/logger/errorMeta.ts:16`) ตั้ง `isExpected = false` → อีเมลสรุปนับเป็น "error ที่ระบบไม่ได้จัดการ"
- ไม่ใช่ bug — เป็นสถานการณ์ปกติที่เกิดทุกวันบน production (session หมดอายุ) → **กลบ bug จริงในอีเมลสรุป**
- ฝั่ง client ได้ `SERVER_ERROR` 500 (หลัง G6 เป็นข้อความทั่วไป) แทนที่จะเป็น 401 ที่สื่อความหมาย
- `UnauthorizedError` ที่มีอยู่ใช้ไม่ได้ — ข้อความคือ "ข้อมูลผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" (สำหรับ sign-in) และถูก map เป็น `AUTH_INVALID_CREDENTIALS`
- `Profile not found` (บรรทัด 31-33) **ไม่แตะ** — มีบัญชี auth แต่ไม่มี profile คือข้อมูลผิดปกติจริง ควรเป็น error ที่ไม่ได้จัดการต่อไป

### 2. `PaymentMethodList` — "qrImagePath is required when type is PROMPTPAY_QR" ×22

- ErrorLog `traceId 9651b6fdb1ff`: list ของ workspace "E2E Billing" (`cmutpm5h40000fyyki6xk6wie`) — `PaymentMethodPrismaRepository.toDomain`
  (`server/billing/infrastructure/prisma/paymentMethod.prisma.repository.ts:79-98`) เรียก `PaymentMethodEntity.create()` ซึ่งตรวจกติกา
  (`server/billing/domain/entities/paymentMethod.entity.ts:91-94`) → แถวผิดกติกา 1 แถวทำให้ **ทั้ง list ล้ม**
- แถวนั้นสร้างโดย `prisma/seed-e2e-workspace.ts:78-84`: `type: "PROMPTPAY_QR"` แต่ไม่มี `qrImagePath` — ผิดกติกาที่แอปบังคับเอง
  (`paymentMethod.dto.ts:22-23` + entity) — ตรวจ DB dev แล้ว: เป็นแถวเดียวที่ผิด (2026-10-04)
- ลูกค้าจริงไม่โดน — ฟอร์มของแอปสร้างแถวแบบนี้ไม่ได้ — แต่ล้าง DB อย่างเดียวไม่พอ: รัน seed ครั้งถัดไปก็สร้างแถวผิดกลับมา
- onboarding checklist นับแค่ "มีช่องทางชำระเงินอย่างน้อย 1" (`onboardingChecklistRead.orchestrator.ts:23,33`) — ไม่จำเป็นต้องเป็น PromptPay

## แนวทางแก้ไข

### Backend — auth

1. `server/auth/domain/errors/auth.error.ts` — `NotSignedInError extends DomainError` (`code = 'error.auth.notSignedIn'`, 401)
2. `authorize.orchestrator.ts:28` — `throw new NotSignedInError()` แทน `new Error('User not found')`
3. message key: `messages/key/error/auth.ts` (`notSignedIn: 'error.auth.notSignedIn'`) + `messages/locales/th/error/auth.ts`
   (`notSignedIn: 'กรุณาเข้าสู่ระบบใหม่อีกครั้ง'`)

### Seed ข้อมูลทดสอบ

4. ย้ายข้อมูลช่องทางชำระเงินของ seed เป็นค่าคงที่ใน `prisma/e2eWorkspace.constants.ts` (ไฟล์ค่าร่วมของ E2E ที่มีอยู่แล้ว): `BANK_TRANSFER` +
   `bankName`/`accountNumber`/`accountName` (ไม่ต้องอัปโหลดรูป QR เข้า Storage)
5. `prisma/seed-e2e-workspace.ts` — สร้างจากค่าคงที่นั้น และ **ซ่อมแถวเก่าที่ seed เคยสร้าง** (`label: "E2E PromptPay"`, `PROMPTPAY_QR`, ไม่มี
   `qrImagePath`) ด้วย `update` เป็นค่าคงที่ใหม่ — ผู้ใช้แค่รัน seed เดิมซ้ำ ไม่ต้องมี script ซ่อมแยก

### ไม่ทำในงานนี้ (ยอมรับไว้)

- ให้การอ่านทนแถวผิดกติกา (`toDomain` ไม่ตรวจกติกาตอนสร้าง) — แอปสร้างแถวผิดเองไม่ได้ เหลือแค่ข้อมูลที่ใส่ตรงเข้า DB

## Tests

### Business rule tests

`authorize.orchestrator.spec.ts`:

- **Rule A — ไม่ได้ login เป็นสถานการณ์ที่คาดไว้** — `it('rejects a request without a session as not signed in (an expected 401)')`
  (เปลี่ยนจากข้อเดิม `throws when authRepository.getUser returns null`)
- **Rule B — บัญชีที่ไม่มี profile ยังเป็นความผิดปกติ** — `it('still treats a signed-in user without a profile as an unexpected error')`

`server/logger/errorMeta.spec.ts` (มีอยู่แล้วหรือสร้างใหม่):

- **Rule C — อีเมลสรุปไม่นับ "ไม่ได้ login" เป็น bug** — `it('classifies not-signed-in as expected')`

`e2e/support/e2eSeedData.spec.ts` (ใหม่ — แผนเดิมวางไว้ที่ `prisma/` แต่ Vitest ไม่ได้ include `prisma/**`; `e2e/support/` มี spec ของ seed guard อยู่แล้ว):

- **Rule D — ข้อมูลทดสอบต้องผ่านกติกาเดียวกับแอป** — `it('the seeded payment method satisfies the app’s own rules')`
  (`PaymentMethodEntity.create(...)` ไม่ throw)

### Wiring/plumbing tests

- `NotSignedInError` มี `code`/`statusCode` ถูก และ key อยู่ใน `MessageKeyMap`
- seed ซ่อมแถวเก่า — ตรวจด้วยมือ (script ยิง DB จริง ไม่มี test)

## Verification

1. `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e` — ไม่มี migration
2. ผู้ใช้รัน `pnpm exec tsx prisma/seed-e2e-workspace.ts` → log บอกว่าซ่อมช่องทางชำระเงินแล้ว → เปิดหน้าช่องทางชำระเงินของ "E2E Billing" ได้
3. อีเมลสรุปรอบถัดไป: 2 กลุ่มนี้ไม่อยู่ใน "error ที่ระบบไม่ได้จัดการ" ("ไม่ได้ login" ไปอยู่ในยอด error ที่คาดไว้แล้ว)

## ผลการ implement

ทำตามแผน — ต่างจากแผน:

- spec ของ Rule D อยู่ที่ `e2e/support/e2eSeedData.spec.ts` แทน `prisma/` (Vitest include `e2e/**/*.spec.ts` แต่ไม่ include `prisma/**`)
- Rule D มี 2 ข้อ: ข้อมูล seed ใหม่ผ่านกติกา (ตรวจด้วยว่า `type` มีค่าจริง — รอบแรกข้อนี้ผ่านทั้งที่ค่าคงที่ยังไม่มี เพราะ entity ตรวจเฉพาะ type ที่รู้จัก) และ
  ข้อมูล seed เดิม (PromptPay ไม่มีรูป) ถูกปฏิเสธจริง
- seed ซ่อมด้วย `updateMany` เฉพาะแถวที่ตรงทุกเงื่อนไข (`label: "E2E PromptPay"`, `PROMPTPAY_QR`, `qrImagePath: null`) — แถวอื่นไม่โดน
- ข้อมูลช่องทางชำระเงินใหม่: `BANK_TRANSFER` label `E2E โอนเงิน`, ธนาคาร/บัญชีปลอม (`prisma/e2eWorkspace.constants.ts`)

**TDD:** red ก่อนแก้ — Rule A, C, D (ข้อแรก หลังแก้ test ให้ตรวจ `type`) — **ผ่านตั้งแต่แรก (guard):** Rule B, Rule D ข้อ "ข้อมูลเดิมถูกปฏิเสธ", errorMeta
"plain Error = unexpected"

**ผล:** `pnpm lint` 0 error, `tsc --noEmit` 0 error, `pnpm test` 437 files / 2407 tests, `pnpm test:int` 58/58, `pnpm build` ผ่าน, `pnpm test:e2e` 22 passed /
1 skipped — ยังไม่ได้รัน seed กับ DB (ผู้ใช้รัน)

**ข้อสังเกต (แก้ตามหลังแล้ว):** `MemberShipNotFound` (`error.auth.memberShipNotFound`) ไม่มี message key/ข้อความไทยใน `messages/` (ผู้ใช้เห็น key ดิบ) — เพิ่มแล้ว: "คุณไม่ได้เป็นสมาชิกของหอพักนี้"

