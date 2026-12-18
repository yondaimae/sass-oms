# Feature: Rate Limiting สำหรับ Sign-up (Trial) และ Sign-in

> **สถานะ:** ✅ **Implemented + Verified (dev)** — ทำด้วย TDD (spec ก่อน confirm red แล้วค่อย implement)
> `pnpm lint` (0 errors), `pnpm test` (239 files / 1268 tests), `pnpm test:int` (2 files / 21 tests — ยิง dev DB จริงแล้ว)
> และ `tsc --noEmit` (ไม่มี error ใหม่จากงานนี้) ผ่านทั้งหมด ใช้ค่า limit เริ่มต้นตามตาราง Rule A–E ด้านล่าง
> Migration `20260921115709_add_auth_attempt` ถูก apply แล้วกับ dev DB โดย user, Supabase custom SMTP ถูกตั้งค่าแล้ว
> (แก้ปัญหา 2 emails/h) — Open Questions ทั้ง 4 ข้อตอบครบแล้ว (ดูหัวข้อ Open Questions/ผลตรวจ Supabase ด้านล่าง)
> **ที่ยังไม่ได้ทำ:** manual click-through verification ตามหัวข้อ Verification (สคริปต์ทดสอบ 6 ครั้งจริงบน `/signup`/`/signin`),
> deploy ขึ้น production (ต้อง migrate prod DB ก่อน deploy โค้ด — ดูหัวข้อ "ลำดับการ deploy")
> วันที่ร่าง: 2026-09-21 — วันที่ verify: 2026-09-22

### สิ่งที่ต่างจากแผนเดิมตอน implement

- **ไม่มี wiring test ของ `auth.container`** ที่ assert ว่า attempt repo ไม่ผูก `tx` — container import Supabase/Prisma
  จริง ทดสอบได้ยากโดยไม่ mock ทั้งไฟล์ และ repo ไม่มีตัวอย่าง container spec เลย จึงคุ้มครอง Rule I ด้วย 2 ทางแทน:
  (1) orchestrator spec ยืนยันว่า attempt ถูก record *ก่อน* provisioning และนับแม้ sign-up ล้มเหลว,
  (2) คอมเมนต์บังคับที่ `IAuthAttemptRepository` + `auth.container.ts` ว่าต้องผูกกับ top-level `prisma`
- **การล้าง counter ตอน sign-in สำเร็จ (Rule G) เป็น best-effort** (`.catch(() => undefined)`) — login สำเร็จไปแล้ว
  ไม่ควรตอบ error เพราะการล้าง counter พัง (counter หมดอายุเองตาม window)
- **`authAttempt.prisma.repository.int-spec.ts` ใช้ `describe.skipIf(!process.env.DATABASE_URL)`** และยิง DB จริง
  (dev DB ที่ทิ้งได้) ด้วย key prefix เฉพาะ + ล้างทุกครั้ง — ยัง**ไม่เคยรัน**เพราะต้อง migrate ตารางก่อน
  (`pnpm test:int` หลัง migrate)
- นโยบาย limit อยู่ใน `AuthRateLimitPolicy` (`server/auth/domain/services/authRateLimit.service.ts`) ที่เดียว
- **แก้ mock ของ spec ที่แตะ** (`signInEmail`/`signupEmail` orchestrator spec) ให้มี `updatePasswordForUser`
  ตาม `IAuthRepository` ปัจจุบัน — spec อื่นที่เหลือใน `server/auth` (`authorize`, `sign-out`, `verify-email`) และ
  `components/dashboard/top-bar.spec.tsx` มี type error เดิมของ `tsc --noEmit` อยู่แล้ว (ไม่เกี่ยวกับงานนี้ ไม่ได้แก้)

## บริบท/ปัญหา

โปรเจกต์กำลังจะเปิดให้ผู้ใช้ทดลอง (Free Trial 30 วัน) — ทุก sign-up สร้าง `Tenant` + `WorkSpace` + `Profile`
ใหม่พร้อม trial ให้ทันที (`server/auth/applications/sigup-email/signupEmail.orchestrator.ts:14`
`TRIAL_DAYS = 30`, `:26-29` เช็คอีเมลซ้ำแล้วเรียก `signUpWithEmail`) แต่ตรวจโค้ดแล้ว**ไม่มีการจำกัดอัตราใดๆ**
ทั้ง sign-up และ sign-in:

- `signupEmailAction` / `signInEmailAction` (`server/auth/infrastructure/actions/signupEmail.action.ts`,
  `signInEmail.action.ts:10-20`) เรียก usecase ตรงๆ หลัง zod validate — ไม่มี guard
- rate limit **มีที่เดียวในระบบ** คือ forgot-password
  (`forgotPassword.orchestrator.ts:11` `MAX_RESET_ATTEMPTS = 3`, `:29-33` นับจากตาราง
  `PasswordResetAttempt` ใน `prisma/schema/logger.prisma:28-35` แบบ key ด้วยอีเมลอย่างเดียว) — ไม่ครอบคลุม IP
- `SignInEmailOrchestrator.execute()` (`signInEmail.orchestrator.ts:8-13`) ส่ง credential ไป Supabase ทุกครั้ง
  ไม่จำว่าเคยพังกี่ครั้ง → เดา password ได้ไม่จำกัด (นอกจาก limit ที่ Supabase Auth มีในตัว ซึ่ง**ยังไม่ได้ตรวจ**
  ค่าจริงใน dashboard ของ project)

**ความเสี่ยงหลักสำหรับ trial user:**

1. **Trial farming** — สคริปต์เรียก `signupEmailAction` วนด้วยอีเมลทิ้ง (disposable) ได้ tenant + trial 30 วัน
   ไม่จำกัดจำนวน (แต่ละ tenant ได้ room limit ของ FreeTrial เต็ม) และเติมขยะลง DB
2. **Brute force / credential stuffing** ที่ `/signin`
3. **Email bombing** — ถ้า Supabase ส่ง confirmation email ตอน sign-up (ยังไม่ยืนยันว่าเปิดอยู่ ดู Open
   Questions) การ sign-up วนด้วยอีเมลเหยื่อจะทำให้ระบบส่งเมลรบกวนคนอื่น

**ข้อสังเกตที่กำหนดดีไซน์:**

- `getRequestMeta()` (`server/share/libs/requestMeta.ts:5-6`) เอา IP จาก `x-forwarded-for` ตัวแรก — ปลอดภัยต่อเมื่อ
  อยู่หลัง proxy ที่ overwrite header นี้ (เดา: Vercel เพราะใช้ `@vercel/analytics` และ README ระบุ v0 auto-deploy —
  **ต้องยืนยัน**) ถ้าไม่อยู่หลัง trusted proxy ผู้โจมตีปลอม IP หลบ limit ได้
- ตาราง attempt ต้องเขียนด้วย client ระดับ top-level `prisma` **ไม่ใช่ `tx`** — `SignupEmailUseCase`
  รัน orchestrator ใน `unitOfWork.runInTransaction` (`signupEmail.usecase.ts:20-24`) ถ้าบันทึก attempt ผ่าน `tx`
  แล้ว sign-up ล้มเหลว → rollback → attempt หาย → ผู้โจมตีลองซ้ำได้ไม่จำกัด
- `PasswordResetAttempt` ไม่มี job/สคริปต์ลบแถวเก่าเลย (grep `deleteMany` แล้วไม่เจอ) — ตารางใหม่ต้องมี
  retention ตั้งแต่แรก ไม่ทำซ้ำปัญหานี้

## Business Rules (กติกาที่ต้องคุ้มครอง)

| Rule | กติกา | ค่าเริ่มต้นที่เสนอ (ปรับได้ — ดู Open Questions) |
|------|-------|------------------------------------------------|
| A | Sign-up ต่อ **IP** เดียวกัน (นับทุก attempt ไม่ว่าสำเร็จหรือไม่) | สูงสุด 5 ครั้ง / 1 ชม. |
| B | Sign-up ต่อ **อีเมล** เดียวกัน (นับทุก attempt) — กัน email bombing | สูงสุด 3 ครั้ง / 1 ชม. |
| C | **Trial ที่สร้างสำเร็จ** ต่อ IP เดียวกัน — กัน trial farming ที่หลบ Rule A ด้วยการรอ | สูงสุด 3 tenant / 24 ชม. |
| D | Sign-in ที่ **ล้มเหลว** ต่อคู่ (อีเมล + IP) | สูงสุด 5 ครั้ง / 15 นาที |
| E | Sign-in ที่ล้มเหลวต่อ **IP** (กัน stuffing หลายอีเมลจาก IP เดียว) | สูงสุด 20 ครั้ง / 15 นาที |
| F | เมื่อถูกบล็อก ต้อง throw `TooManyAuthAttemptsError` (429) **ก่อน**แตะ Supabase/DB ธุรกิจ และ**ไม่บันทึก attempt เพิ่ม** (ไม่ให้ช่วงล็อกยืดออกเรื่อยๆ ตาม request ที่ถูกบล็อก) |
| G | Sign-in สำเร็จ → ล้างเฉพาะ failure ของคู่ (อีเมล + IP) นั้น **ไม่ล้าง** counter ของ IP (Rule E) — กันผู้โจมตีที่มีบัญชีจริง 1 บัญชีใช้ login สำเร็จเพื่อรีเซ็ต limit |
| H | นับเฉพาะ attempt ที่ Supabase ตอบว่า credential ผิด (`signInByEmail` คืน `null`) ไม่นับ error ของ infra/network |
| I | Attempt ที่บันทึกแล้วต้อง**ไม่หายเมื่อ transaction ของ sign-up rollback** |
| J | ถ้าอ่าน IP ไม่ได้ (`ip === undefined`) ยังต้องบังคับ limit ที่ key อีเมล (Rule B/D) — ไม่ข้ามทั้งหมด (fail-closed ต่อ key ที่มี) |

**ข้อแลกเปลี่ยนที่ตั้งใจ (ระบุไว้เพื่อไม่ให้ถูกมองว่าลืม):**
- Rule D ผูกกับ (อีเมล + IP) ไม่ใช่อีเมลอย่างเดียว เพื่อกันผู้โจมตีล็อกบัญชีเหยื่อจากที่ไกล (lockout-DoS) — ราคาที่จ่าย:
  brute force แบบกระจายหลาย IP ต่ออีเมลเดียวไม่ถูกจับที่ชั้นนี้ (พึ่ง limit ของ Supabase Auth ชั้นล่าง)
- IP หลัง NAT เดียวกัน (เช่น ร้านกาแฟ/ออฟฟิศ) ใช้โควตาร่วมกัน — ค่าเริ่มต้นตั้งหลวมพอสำหรับคนจริงหลายคน แต่ยังกัน
  สคริปต์ได้

## แนวทางแก้ไข

ทำตามโครงสร้าง domain เดิมของ `server/auth` และ pattern ของ forgot-password (repository ใน domain +
Prisma impl + orchestrator เช็คก่อนทำงานจริง)

### Database (`prisma/schema/logger.prisma`)

ตารางเดียวใช้ทุก scope (ไม่สร้างตารางต่อ use-case) อยู่ใน `logger` schema เหมือน `PasswordResetAttempt`
เพราะเป็นข้อมูล operational ไม่มี FK:

```prisma
model AuthAttempt {
  id        BigInt   @id @default(autoincrement())
  scope     String   @db.VarChar(32)   // SIGN_UP | SIGN_UP_SUCCESS | SIGN_IN_FAIL
  key       String   @db.VarChar(320)  // เช่น "ip:1.2.3.4", "email:a@b.com", "email+ip:a@b.com|1.2.3.4"
  createdAt DateTime @default(now()) @map("created_at")

  @@index([scope, key, createdAt])
  @@index([createdAt])                 // สำหรับ cleanup
  @@schema("logger")
}
```

> **user ต้องรันเอง:** `make migrate-create name=add-auth-attempt` → `make prisma-generate` → migrate
> (ตามกฎ user รันทุกขั้นตอนที่แตะ DB — Claude เตรียมไฟล์ให้เท่านั้น) — ไม่มี backfill

### Backend — `server/auth`

**Domain**

- `domain/repositories/authAttempt.repository.ts` — `IAuthAttemptRepository`:
  `count(scope, key, windowMinutes): Promise<number>`, `record(scope, key): Promise<void>`,
  `clear(scope, key): Promise<void>`, `deleteOlderThan(cutoff: Date): Promise<number>`
- `domain/services/authRateLimit.service.ts` — pure class `AuthRateLimitPolicy` เก็บ**ตารางค่า limit ทั้งหมดไว้ที่เดียว**
  (Rule A–E เป็นค่าคงที่ที่แก้ที่เดียว) และ helper สร้าง key (`ipKey`, `emailKey`, `emailIpKey` — normalize
  อีเมลเป็น lower-case + trim ให้ตรงกับที่ `forgotPassword.orchestrator.ts:26` ทำ) — แยกเป็น service เพื่อ unit test ได้โดยไม่ mock อะไร
  (ต่างจาก forgot-password ที่ hardcode ค่าไว้ใน orchestrator เพราะมี rule เดียว)
- `domain/errors/auth.error.ts` — เพิ่ม `TooManyAuthAttemptsError` (`code = 'error.auth.tooManyAttempts'`, 429)

**Infrastructure**

- `infrastructure/prisma/authAttempt.prisma.repository.ts` — implement ด้วย `count`/`create`/`deleteMany` (pattern
  เดียวกับ `passwordResetAttempt.prisma.repository.ts`)
- **Retention:** ~~script `scripts/cleanup-auth-attempts.ts` (รันมือ)~~ → แทนด้วย job รายวัน `auth-retention` ใน container `cron` (ลบแถวเก่ากว่า 48 ชม.) ตั้งแต่ B6 — ดู `docs/feature/logger/b6-data-retention.md`
  — ยังไม่เปิด endpoint ใหม่ (ดู Open Questions ข้อ 5) และเนื่องจาก `count` ใช้ `createdAt >= since` เสมอ
  แถวเก่าไม่กระทบความถูกต้อง มีผลแค่ขนาดตาราง

**Application**

- `signin-email/signInEmail.orchestrator.ts` — รับ `ip` เพิ่ม (`execute(command, {ip})`) ลำดับ:
  1. นับ `SIGN_IN_FAIL` ของ `emailIpKey` (Rule D) และ `ipKey` (Rule E) — ถ้าเกิน throw `TooManyAuthAttemptsError`
     (Rule F, ไม่ `record`)
  2. `signInByEmail` — ถ้า `null`: `record` ทั้งสอง key แล้ว throw `UnauthorizedError` (Rule H)
  3. สำเร็จ: `clear(SIGN_IN_FAIL, emailIpKey)` เท่านั้น (Rule G)
- `sigup-email/signupEmail.orchestrator.ts` — รับ `authAttemptRepository` **แยกจาก tx** (สร้างจาก top-level `prisma`
  ใน `signUpOrchestratorFactory` ที่ `auth.container.ts` — Rule I) และรับ `ip` ผ่าน `execute(command, {ip})`
  ลำดับ: เช็ค Rule A/B/C (นับ) → ถ้าเกิน throw → `record(SIGN_UP, ip/email)` → (โค้ดเดิม) → หลังสร้าง tenant/profile
  สำเร็จ `record(SIGN_UP_SUCCESS, ip)`
  - เช็ค**ก่อน** `findByEmail` (`:26`) เพื่อไม่ให้ endpoint นี้ถูกใช้ probe อีเมลได้ถี่ๆ
- `*.usecase.ts` ของทั้งสอง — ส่ง `audit?.ip` ต่อให้ orchestrator (ไม่เปลี่ยน signature `handle(command, traceId, audit)`)
  audit log ของ 429 ใช้ `logAuditFail` + `logError` ตามเดิม (`throw error` ต่อ)
- `auth.container.ts` — ประกอบ `AuthAttemptPrismaRepository(prisma)` + `AuthRateLimitPolicy` (`new` ธรรมดา) ฉีดเข้า orchestrator ทั้งสอง

**Actions**

- `signInEmail.action.ts` / `signupEmail.action.ts` — ไม่ต้องแก้ (`getRequestMeta()` ส่ง `ip` เข้า usecase อยู่แล้ว
  ที่ `:18`) แต่**ยืนยันว่ายังคง wrap `withTrace`/`mapErrorToResponse`** ให้ 429 ถูกแปลงเป็น `ResponseError` ปกติ

### i18n

- `messages/key/error/auth.ts` — เพิ่ม `tooManyAuthAttempts: 'error.auth.tooManyAttempts'`
- `messages/locales/th/error/auth.ts` — เช่น `'ลองบ่อยเกินไป กรุณาลองใหม่อีกครั้งในภายหลัง'` (ข้อความเดียวใช้ทั้ง
  sign-up/sign-in — ไม่บอกว่า limit ไหนโดน เพื่อไม่ให้ผู้โจมตีรู้ค่าจริง)

### Frontend

ไม่ต้องแก้ — `handleActionResponse` (`server/share/libs/handleActionResponse.ts:29-34`) แสดง `response.message` ของ
error ที่ `statusCode !== 500` เป็น toast อยู่แล้ว ทั้ง `/signin` และ `/signup` ผ่าน `useFormAction` — 429
จะขึ้น toast โดยอัตโนมัติ (ตรวจด้วยมือตอน Verification)

## Tests

ตาม CLAUDE.md — Business rule tests ออกแบบก่อน, TDD จริง (เขียน spec ก่อน confirm red แล้วค่อย implement)

### Business rule tests

`authRateLimit.service.spec.ts` (pure)
- `it('normalizes email casing and whitespace so A@x.com and a@x.com share one counter')` (key ตรงกับ forgot-password)
- `it('exposes the sign-up, sign-up-success and sign-in limits from one table')`

`signupEmail.orchestrator.spec.ts` (เพิ่มเคส — mock repo ด้วย `vi.fn()`)
- Rule A: `it('blocks the 6th sign-up attempt from the same IP within an hour')`
- Rule B: `it('blocks the 4th sign-up attempt for the same email within an hour before calling Supabase')`
- Rule C: `it('blocks a 4th successful trial from one IP within 24h even when hourly limits are clear')`
- Rule F: `it('does not record an attempt when the request is blocked')`
- Rule F: `it('checks limits before profileRepository.findByEmail so blocked requests cannot probe emails')`
- Rule I: `it('writes attempts through the non-transactional repository so a failed sign-up still counts')`
- Rule J: `it('still enforces the per-email limit when the IP is unknown')`
- `it('records SIGN_UP_SUCCESS only after tenant, workspace and profile are all created')`

`signInEmail.orchestrator.spec.ts`
- Rule D: `it('blocks the 6th failed sign-in for the same email+IP within 15 minutes without calling Supabase')`
- Rule D: `it('does not block the same email from a different IP (no lockout-DoS on the victim)')`
- Rule E: `it('blocks the 21st failed sign-in from one IP across different emails')`
- Rule G: `it('clears the email+IP failures on success but leaves the IP counter untouched')`
- Rule H: `it('does not record a failure when signInByEmail throws a non-credential error')`

`authAttempt.prisma.repository.int-spec.ts` (Integration ตาม "Integration First" — test DB จริง)
- `it('counts only attempts inside the window for the given scope and key')`
- `it('clear removes only the given scope+key')`
- `it('deleteOlderThan removes only rows older than the cutoff')`

### Wiring/plumbing tests

- `signInEmail.usecase.spec.ts` / `signupEmail.usecase.spec.ts`: ส่ง `audit.ip` ต่อให้ orchestrator ถูกต้อง, error 429
  ถูก log แล้ว `throw` ต่อ (ไม่กลืน)
- `authAttempt.prisma.repository`: ใช้ `client` ที่ inject (ไม่ hardcode `prisma`)
- `error-mapper`: `TooManyAuthAttemptsError` → `statusCode: 429`, `code: 'error.auth.tooManyAttempts'`

## Verification

```bash
make prisma-generate      # user รันเอง หลังแก้ schema
pnpm lint                 # ต้องไม่มี error ใหม่ (ตอนนี้ 0 errors / 34 warnings)
pnpm exec tsc --noEmit
pnpm test                 # ปัจจุบัน 237 files / 1224 tests ผ่าน
pnpm test:int             # ต้อง `make supabase-start` + TEST_DATABASE_URL ก่อน
pnpm build
```

Manual (บน dev/staging Supabase):
1. เรียก sign-up ด้วยอีเมลต่างกัน 6 ครั้งจาก IP เดียว → ครั้งที่ 6 ได้ toast "ลองบ่อยเกินไป" (429) และไม่มี user ใหม่ใน
   Supabase Auth
2. Sign-in รหัสผิด 6 ครั้ง → ครั้งที่ 6 ถูกบล็อก; ลองด้วยอีเมลเดิมจากอีกเครือข่าย (เช่น tethering) → ยัง sign-in ได้ปกติ
3. รอ 15 นาที (หรือแก้ `createdAt` ใน DB) → sign-in ได้อีกครั้ง
4. ตรวจ `AuditLog` มี record ของ request ที่ถูกบล็อกพร้อม `traceId`
5. ตรวจว่า IP ที่บันทึกใน `AuthAttempt.key` เป็น IP ผู้ใช้จริง ไม่ใช่ IP ของ proxy (บน deployment จริง — ถ้าเห็น IP
   เดียวกันทุก request แปลว่า header ไม่ถูกต้อง Rule A/E จะบล็อกทุกคนพร้อมกัน)

## ผลตรวจ Supabase Auth Rate Limits (Open Question 4 — 2026-09-21, จาก screenshot ของ dashboard)

| Setting ใน dashboard | ค่าปัจจุบัน | แก้ไขได้? | ผลต่อแผนนี้ |
|---|---|---|---|
| Sending emails | **2 emails/h** | ❌ (เทา) | **สำคัญ:** ตรงกับ built-in SMTP ของ Supabase ที่จำกัดทั้ง project — ถ้า "Confirm email" เปิดอยู่ sign-up ครั้งที่ 3 ใน 1 ชม. (จากทุกคนรวมกัน) จะส่งเมลยืนยันไม่ได้ → `signUpWithEmail` คืน `null` → `SignUpEmailError` (ยังไม่ยืนยันว่า Confirm email เปิดหรือไม่ และตั้ง custom SMTP ไว้หรือไม่) |
| Sign-ups and sign-ins | 30 req / 5 นาที **ต่อ IP** | ✅ | ดูข้อสังเกตด้านล่าง |
| Token refreshes | 150 req / 5 นาที ต่อ IP | ✅ | ดูข้อสังเกตด้านล่าง |
| Token verifications | 30 req / 5 นาที ต่อ IP | ✅ | ไม่เกี่ยว (แอปไม่ใช้ OTP/magic link) |
| SMS / Anonymous / Web3 | 30 | ❌ | ไม่เกี่ยว |

**ข้อสังเกต (ต้องระวังตอนขึ้น production):**

1. **Supabase เห็น IP ของ server Next.js ไม่ใช่ IP ผู้ใช้** — `signInWithPassword`/`signUp` ถูกเรียกจาก server action
   (`auth.supabase.repository.ts:49`) ดังนั้น limit "ต่อ IP" ของ Supabase น่าจะกลายเป็น **โควตารวมทั้งแอป** (30 sign-in+sign-up /
   5 นาที สำหรับทุกผู้ใช้รวมกัน) ไม่ใช่ต่อผู้ใช้ — ยังไม่ได้ทดสอบยืนยัน ผลคือ:
   - limit ของ Supabase **ไม่ใช่ตัวกัน brute force ต่อผู้โจมตีรายคน** ที่ข้อแลกเปลี่ยนของ Rule D เคยอ้างว่า "พึ่งชั้นล่าง" —
     limit ของเราเองที่ key ด้วย IP จริงจาก `x-forwarded-for` (Rule A–E) จึงเป็นด่านหลักจริงๆ
   - ทางกลับกัน ผู้โจมตีแบบกระจายหลาย IP อาจกิน 30 req/5 นาทีนั้นจนคนจริง sign-in ไม่ได้ (Rule E ทำให้ IP เดียวทำได้แค่
     20 ครั้ง/15 นาที ซึ่งต่ำกว่าเพดานนี้มาก จึงกัน IP เดียวได้ แต่กันแบบกระจายไม่ได้)
   - สำหรับ trial ระดับ pilot (ผู้ใช้หลักสิบ) 30/5 นาที เพียงพอ — ควรเฝ้าดู ถ้าผู้ใช้โตแล้วเจอ 429 จาก Supabase ให้ปรับค่านี้ขึ้น
     (แก้ได้ใน dashboard) หรือส่ง IP ผู้ใช้ต่อให้ Supabase ถ้าทำได้
2. **Token refreshes 150/5 นาทีก็ใช้ IP ของ server เช่นกัน** — `proxy.ts` เรียก `getUser()` ทุก request จาก server เดียว
   (ยังพอสำหรับ pilot; เป็นเพดานรวมเช่นเดียวกัน)
3. **Rule C (จำกัด trial ต่อ IP) ยังจำเป็น** — Supabase ไม่รู้จัก tenant/trial และ limit ของมันไม่ต่อผู้ใช้ตามข้อ 1
4. **Email 2/h เป็นความเสี่ยงต่อ trial ที่ใหญ่กว่า rate limit ของเรา** — ทางแก้คือตั้ง custom SMTP ใน Supabase (Authentication →
   SMTP Settings) ซึ่งจะปลดล็อกช่อง "Sending emails" ให้แก้ค่าได้ (โปรเจกต์มี SMTP อยู่แล้วสำหรับ nodemailer: `EMAIL_SERVER`/
   `EMAIL_USER`) — นอก scope ของโค้ดในแผนนี้ แต่ควรทำก่อนเปิด trial จริงถ้า Confirm email เปิดอยู่

## ลำดับการ deploy (สำคัญ)

**ต้อง apply migration `AuthAttempt` กับ DB ของ production ให้เสร็จก่อน deploy โค้ดชุดนี้** — orchestrator ของ sign-in/sign-up
เรียก `count()` ก่อนทุกครั้ง ถ้าตารางยังไม่มี query จะ throw และ**ทุกคน sign-in/sign-up ไม่ได้** (fail-closed ตั้งใจ แต่ต้องไม่ deploy
ก่อนมีตาราง) ลำดับ: `make migrate` (prod, ผ่าน `DIRECT_URL`) → deploy (Vercel รัน `prisma generate` ผ่าน `postinstall` เอง)

## Open Questions (ต้องตอบก่อน implement)

1. ✅ **(ตอบแล้ว 2026-09-21: deploy บน Vercel)** ยืนยัน deployment เป็น Vercel (หรืออะไร)? — กำหนดว่า `x-forwarded-for` เชื่อถือได้หรือไม่ ถ้าไม่ใช่ ต้องเปลี่ยนวิธีอ่าน IP
2. ✅ **(ตอบแล้ว 2026-09-21: Confirm email เปิดอยู่ — คงไว้ ห้ามปิด)** ตรวจโค้ดพบว่าเมลยืนยันตอน sign-up ถูกส่งโดย **Supabase**
   (`auth.supabase.repository.ts:11` เรียก `auth.signUp` ส่วน `getEmailSignUp` ของแอปถูกประกาศไว้แต่ไม่มีที่เรียกใช้) ดังนั้น
   เพดาน 2 emails/h ของ built-in SMTP มีผลกับ sign-up โดยตรง → ต้องตั้ง custom SMTP ก่อนเปิด trial (ดูหัวข้อผลตรวจ Supabase ด้านบน) —
   และเช็คว่า email template ใน Supabase ชี้ลิงก์มาที่ `/verify-email/{{ .TokenHash }}` ให้ตรงกับหน้า `app/verify-email/[token]` ที่ใช้ `verifyOtp`
   (ยังไม่ได้ตรวจ template) — คำถามเดิม: **Supabase Auth** เปิด "Confirm email" อยู่หรือไม่? ถ้าปิด ใครก็ sign-up ด้วยอีเมลของคนอื่นได้ทันที และ Rule B
   ไม่ช่วยกัน trial farming ด้วยอีเมลปลอม — ควรตรวจ setting นี้ควบคู่กัน (ไม่อยู่ใน scope ของโค้ดในแผนนี้)
3. **ค่า limit** ตามตารางด้านบนพอไหม? โดยเฉพาะ Rule C (3 trial/IP/วัน) — ถ้ามีหลายหอพักของเจ้าของคนเดียวกันสมัครพร้อมกันจาก
   ที่เดียว อาจชน (ทางออก: แยก workspace ภายใน tenant เดียว ซึ่งมีฟีเจอร์ workspace management อยู่แล้ว)
4. ✅ **(ตรวจแล้ว — ดูหัวข้อ "ผลตรวจ Supabase Auth Rate Limits" ด้านบน)** ตรวจ limit ที่ Supabase Auth มีในตัว (dashboard → Authentication → Rate Limits) — ถ้ามี limit sign-in/sign-up ต่อ IP
   ที่เหมาะสมแล้ว อาจตัดเหลือแค่ Rule C (ซึ่ง Supabase ทำให้ไม่ได้เพราะไม่รู้จัก tenant) — ควรตรวจก่อนลงมือ
5. **Cleanup job:** ใช้ Vercel Cron เรียก route ใหม่ หรือรันสคริปต์มือเป็นระยะ (ตอนนี้ปริมาณ trial ยังน้อย — ทำมือได้)?

## Non-goals

- CAPTCHA/Turnstile (ทำเป็น phase ถัดไปถ้า limit ตามแผนนี้ไม่พอ)
- Rate limit ของ forgot-password (มีอยู่แล้ว — ไม่แตะ ยกเว้นถ้าต้องการย้ายมาใช้ `AuthAttempt` ในอนาคต)
- IP reputation / disposable-email blocklist
- Rate limit ของ server action อื่นนอกจาก sign-up/sign-in
