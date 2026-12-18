# C1 + C2: บังคับยืนยันอีเมลตอนสมัคร + กันสมัครรับ Free Trial ซ้ำ

> **สถานะ:** ✅ Implemented (2026-10-06) — เหลือ review ของผู้ใช้ก่อน commit + ตั้งค่า Supabase (หัวข้อ Supabase) + ทดสอบมือ — branch `feature/auth/c1-c2-email-confirm-trial-block` แตกจาก `develop`
>
> ที่มา: ข้อ C1 (ผู้ใช้: "ทำ") และ C2 (ผู้ใช้: ทำพร้อมกัน) ของ `docs/release/production-readiness-2026-10-03.md` — **แทน**
> `docs/feature/auth/block-repeat-trial-signup.md` บน branch เก่า `feature/auth/block-repeat-signups` (d21e829, 2026-09-24) ซึ่งช้ากว่า develop
> 84 commit และผิดกติกาที่เพิ่มทีหลัง — ดีไซน์หลักของ branch เก่ายังใช้ (claim ตอนยืนยันอีเมล, หน้า verify แบบกดปุ่ม, normalize อีเมล) แต่ port ใหม่บน
> develop ไม่ rebase — C3 (landing page): ผู้ใช้ทำเป็น project แยก ไม่แตะแอปนี้

## บริบท/ปัญหา

### C1 — ยืนยันอีเมลตอนนี้ไม่ได้ทำงานผ่านแอป

- สมัครด้วย `supabaseAdmin.auth.signUp` (`server/auth/infrastructure/repositories/auth.supabase.repository.ts:10-17`) — การยืนยันขึ้นกับ setting
  "Confirm email" ใน Supabase dashboard เท่านั้น
- หน้า `/verify-email/[token]` เป็น "Coming Soon" (`app/verify-email/[token]/page.tsx`), `verifyEmailAction` ไม่มีใครเรียก, และ `/verify-email`
  ไม่อยู่ใน path สาธารณะของ `proxy.ts` (ไม่ login = โดน redirect ไป `/signin`)
- หน้า `/signup` สำเร็จแล้ว toast + `router.push("/signin")` (`app/signup/page.tsx:79`) — ไม่บอกให้ไปเช็คอีเมล
- **sign-in ของบัญชีที่ยังไม่ยืนยันจะดูเหมือนรหัสผิด:** `signInByEmail` คืน `null` ทุก AuthError (`auth.supabase.repository.ts:48-52`) →
  `SignInEmailOrchestrator` throw `UnauthorizedError` **และนับเป็น attempt ล้มเหลว** (Rule H ของ rate limit) — ลองหลายรอบ = ถูกล็อก 15 นาที
- **ไม่มีทางส่งอีเมลยืนยันซ้ำ** — อีเมลหาย/หมดอายุ = บัญชีค้างถาวร
- **บัญชีที่ถูกเชิญ (staff) ก็สร้างด้วย `signUp`** (`server/auth/applications/account-create/accountCreate.orchestrator.ts:16`) แล้วตั้งรหัสผ่านผ่าน
  ลิงก์เชิญของเราเอง (`/reset-password/[token]`) — ถ้าเปิด Confirm email: (1) Supabase ส่งเมล "Confirm signup" แปลกปลอมให้ผู้ถูกเชิญ (2) ตั้งรหัสแล้ว
  login ไม่ได้ (ยังไม่ยืนยัน) (3) **กับ C2:** ถ้ากดลิงก์แปลกปลอมนั้นแล้วอีเมลเคยใช้ trial → logic "แพ้ claim = จบ trial" จะไปจบ trial ของ **tenant
  ที่เชิญเขา** (ของ owner คนอื่น)
- Supabase ส่งเมลยืนยันผ่าน SMTP ของ Supabase — mailer ตั้งต้นของ Supabase มีโควตาต่ำมาก (สำหรับทดสอบ) production ต้องตั้ง custom SMTP ใน
  Supabase dashboard

### C2 — สมัครใหม่ด้วย alias เพื่อรับ trial ซ้ำได้

- Free Trial ไม่จำกัดห้อง 30 วัน — หมดแล้วสมัครใหม่ด้วย `me+1@gmail.com`/`m.e@gmail.com` ได้ trial ใหม่ (`findByEmail` เทียบสตริงตรงตัว) และถ้า
  Profile/บัญชีเดิมถูกลบ อีเมลเดิมก็สมัครใหม่ได้ — ไม่มีบันทึกถาวรว่าตัวตนนี้เคยรับ trial (root cause จาก branch เก่า ยังจริงบน develop)

## การตัดสินใจ (approved 2026-10-06)

| คำถาม | เสนอ |
|---|---|
| ยืนยันยังไง | Supabase "Confirm email" **เปิด** + template "Confirm signup" ชี้ `{{ .SiteURL }}/verify-email/{{ .TokenHash }}` → หน้าเราแสดงปุ่ม "ยืนยันอีเมล" — **ไม่ consume token ตอนโหลดหน้า** (ระบบสแกนอีเมลเปิดลิงก์ล่วงหน้า) |
| ยืนยันสำเร็จแล้ว | `verifyOtp` ตั้ง session ใน server action → เข้า dashboard ทันที (ไม่ต้อง login ซ้ำ) |
| หลังสมัคร | หน้า "เช็คอีเมลของคุณ" (`/signup/check-email`) + ปุ่มส่งอีกครั้ง — ไม่ redirect ไป `/signin` |
| login ก่อนยืนยัน | `EmailNotConfirmedError` (ข้อความไทยชัดเจน + ปุ่มส่งอีเมลยืนยันอีกครั้ง) — **ไม่นับเป็น attempt ล้มเหลว** |
| ส่งอีเมลยืนยันซ้ำ | `supabase.auth.resend({type: 'signup'})` — rate limit ของเราเอง: ต่ออีเมล 3 ครั้ง/ชม., ต่อ IP 10 ครั้ง/ชม. (scope ใหม่ใน `AuthAttempt`) — ตอบ "ถ้ามีบัญชีที่ยังไม่ยืนยัน เราส่งให้แล้ว" เสมอ (ไม่เปิดเผยว่ามีบัญชีไหม) |
| บัญชีที่ถูกเชิญ | สร้างด้วย `auth.admin.createUser({email, password, email_confirm: true})` — ยืนยันในตัว (ลิงก์เชิญของเราพิสูจน์ความเป็นเจ้าของกล่องจดหมายตอนตั้งรหัสแล้ว) ไม่มีเมลแปลกปลอม ไม่ผ่าน claim trial |
| สัญญาณ "ซ้ำ" (C2) | อีเมลที่ normalize แล้วอย่างเดียว (trim+lowercase, ตัด `+tag` ทุกโดเมน, Gmail ตัดจุด + `googlemail`→`gmail`) — ไม่ใช้ IP (เครือข่ายร่วม/CGNAT) — คงจาก branch เก่า |
| ตอนเจอซ้ำ | reject ตอนสมัคร `TrialAlreadyUsedError` (409) ก่อนเรียก Supabase — ข้อความชวนเข้าสู่ระบบและซื้อแผน |
| เขียน claim เมื่อไหร่ | **ตอนยืนยันอีเมลสำเร็จเท่านั้น** (spammer สมัครด้วยอีเมลเหยื่อแต่ยืนยันไม่ได้ → เผาสิทธิ์เหยื่อไม่ได้) — alias หลายอันที่สมัครค้างไว้แล้วยืนยันทีหลัง: อันแรกได้ trial อันที่แพ้ถูกจบ trial ทันที (ยังซื้อแผนได้) |
| เก็บอะไรใน claim | **HMAC-SHA256** ของ key ที่ normalize (key derive จาก `PROFILE_PII_ENCRYPTION_KEY` แยกจุดประสงค์ `trial-claim` แบบ `hashEmailForLog`) — branch เก่าใช้ SHA-256 ธรรมดา (เดาอีเมลแล้ว hash เทียบได้); ตารางถาวร ไม่มีอีเมลดิบ ไม่มี FK (ต้องรอดแม้ profile/tenant ถูกลบ) |
| ตารางอยู่ไหน | `prisma/schema/auth.prisma` (auth เป็นเจ้าของ — branch เก่าวางใน `users.prisma` ซึ่งตอนนี้ผิด ownership test) Postgres schema `logger` เหมือนตาราง auth อื่น — job retention (B6) ไม่แตะตารางนี้ |
| จบ trial ของอันที่แพ้ | auth หา tenant ผ่าน Public Service ที่มีอยู่ (membership → workspace → tenant) แล้วเรียก method ใหม่ของ tenant `endTrialIfTrialing(tenantId)` — เปลี่ยนเฉพาะ tenant ที่ยัง `TRIALING` |
| backfill | **ไม่ทำ** — production ยังไม่มีลูกค้า (เปิดพร้อม feature นี้), DB dev ทิ้งได้ |
| ล้างบัญชีที่ไม่ยืนยัน (ยึดอีเมลไว้) | **ทำเป็นงานแยกหลังจากนี้** — ต้องมีความสามารถ "ลบบัญชี + tenant/workspace/profile ข้าม domain" ซึ่งยังไม่มี — ก่อน launch ความเสี่ยงต่ำ (มี rate limit สมัครอยู่แล้ว) — ⚠️ ถ้าต้องการให้อยู่ในงานนี้ บอกได้ |

## แนวทางแก้ไข

### Phase A — C1 ยืนยันอีเมล

**auth (backend)**
1. `AuthSupabaseRepository.signInByEmail`: Supabase `error.code === 'email_not_confirmed'` → **throw** `EmailNotConfirmedError` (403), credential ผิด →
   `null` เหมือนเดิม (แผนเดิมเปลี่ยน return type เป็น union — เปลี่ยนเป็น throw เพื่อไม่ต้องแก้ mock 11 ไฟล์)
2. `SignInEmailOrchestrator` ไม่ต้องแก้: record attempt เฉพาะเมื่อได้ `null` — error ที่ throw ไม่ถูกนับ (มี test ล็อกไว้)
3. `verifyEmail(tokenHash)` คืน `{id, email}` (email ใช้ใน Phase B)
4. use case ใหม่ `verification-email-resend`: rate limit (scope ใหม่ `VERIFY_RESEND` ต่ออีเมล/ต่อ IP ใน `AuthRateLimitPolicy`) → `authRepository.resendSignupEmail(email)`
   (`supabase.auth.resend({type: 'signup', email})`) — error จาก Supabase (เช่น ยืนยันแล้ว/ไม่มีบัญชี) กลืนเงียบ ตอบสำเร็จเสมอ
5. บัญชีที่ถูกเชิญ: `IAuthRepository.createConfirmedUser(email)` (`auth.admin.createUser({email, password: randomUUID(), email_confirm: true})`) —
   `AccountCreateOrchestrator` ใช้ตัวนี้แทน `signUpWithEmail`
6. actions: `verifyEmailAction(token)` (มีแล้ว — ตรวจให้ใช้ `getSupabaseServer` ที่ตั้ง cookie ได้), `resendVerificationEmailAction(email)` ใหม่
7. errors + ข้อความไทย: `EmailNotConfirmedError`, `VerifyEmailInvalidError` (token ผิด/หมดอายุ — แทน `throw new Error('User not found')`)

**frontend**
8. `app/verify-email/[token]/page.tsx` (Server Component) + `verify-email-client.tsx` — ปุ่ม "ยืนยันอีเมล" เรียก action **เฉพาะตอนกด**, loading/disable ปุ่ม,
   สำเร็จ → `router.push('/')`, ผิด/หมดอายุ → ข้อความ + ฟอร์มส่งใหม่
9. `app/signup/check-email/page.tsx` — "เราส่งลิงก์ยืนยันไปที่ {อีเมล}" + ปุ่มส่งอีกครั้ง (อีเมลส่งผ่าน query string — แสดงอย่างเดียว ไม่ใช้ตัดสินอะไร)
10. `app/signup/page.tsx` — สำเร็จ → `/signup/check-email?email=…`
11. `app/signin/page.tsx` — error `error.auth.emailNotConfirmed` → แสดงปุ่ม "ส่งอีเมลยืนยันอีกครั้ง"
12. `server/share/libs/supabase/proxy.ts` — path สาธารณะเพิ่ม `/verify-email/`, `/signup/check-email`
13. ลบ Alert "Coming Soon" ใน `app/(dashboard)/(protected)/help/page.tsx`

### Phase B — C2 กันรับ trial ซ้ำ (port จาก branch เก่า)

1. `server/auth/domain/services/trialIdentity.service.ts` — `keyOf(email)` (normalize) + `hashOf(email)` (HMAC-SHA256 hex) รับ key ทาง constructor
   (domain ไม่อ่าน env) — container ส่ง `deriveKeyFromPiiKey('trial-claim:v1')` (`server/share/libs/crypto/derivedKey.ts` ใหม่ — throw ถ้า key ใช้ไม่ได้
   ต่างจาก `hashEmailForLog` ที่ห้ามล้ม)
2. `prisma/schema/auth.prisma` — `TrialClaim {id, keyHash @unique @db.VarChar(64), createdAt}` `@@schema("logger")` — ผู้ใช้รัน migration
3. `ITrialClaimRepository.exists(keyHash)`/`claim(keyHash): boolean` (`createMany skipDuplicates` → `count === 1`)
4. `SignupEmailOrchestrator`: หลัง `findByEmail` ก่อน `signUpWithEmail` → `exists` → `TrialAlreadyUsedError` (ไม่เขียน claim)
5. `VerifyEmailOrchestrator`: หลัง `verifyOtp` สำเร็จ → `claim` → แพ้ → `membershipAccessPublicService().findFirst(userId)` → workspace →
   `ITenantTrialRepository.endTrialIfTrialing(workSpaceId)` (contract ใหม่ฝั่ง auth, ใช้ workspace เป็น key แบบเดียวกับ `checkExpired`) — สำเร็จเสมอ
6. tenant: use case `tenant-trial-end` + repository แยก `ITenantTrialRepository.endTrialByWorkSpaceId` (`status = EXPIRED`, `trialEndsAt = now` เฉพาะ
   `TRIALING`) — method ใหม่บน `TenantExpiryPublicService` (implements contract ของ auth)
7. ข้อความไทย `TrialAlreadyUsedError`: "อีเมลนี้เคยใช้สิทธิ์ทดลองใช้ฟรีแล้ว กรุณาเข้าสู่ระบบด้วยบัญชีเดิมและเลือกซื้อแผน"

### Supabase (ผู้ใช้ตั้งเอง — dev ก่อน แล้ว production ตามลำดับ deploy)

1. Authentication → SMTP Settings: custom SMTP (ผู้ให้บริการเดียวกับอีเมลของแอป)
2. Authentication → Providers → Email: เปิด **Confirm email**
3. Email Templates → Confirm signup: ลิงก์ `{{ .SiteURL }}/verify-email/{{ .TokenHash }}` (+ ข้อความไทย) — **ทำหลัง deploy โค้ด** (ไม่งั้นลิงก์ชี้หน้า stub)
4. URL Configuration → Site URL = โดเมนของ environment นั้น

## Tests

### Business rule tests

C1:
- **Rule A — login ก่อนยืนยันต้องบอกตรงๆ และไม่ล็อกบัญชี** (`signinEmail.orchestrator.spec.ts`): `it('tells an unconfirmed user to confirm their email instead of saying the password is wrong')`,
  `it('does not count an unconfirmed sign-in as a failed attempt')`
- **Rule B — ลิงก์ยืนยันถูกใช้เฉพาะเมื่อผู้ใช้กด** (`verify-email-client.spec.tsx`): `it('does not verify on page load (email scanners prefetch links)')`,
  `it('verifies once when the user clicks confirm and disables the button while verifying')`, `it('goes to the dashboard after a successful verification')`,
  `it('shows an error and a resend option when the link is invalid or expired')`
- **Rule C — ส่งยืนยันซ้ำได้แต่จำกัด และไม่เปิดเผยว่ามีบัญชี** (`verificationEmailResend.orchestrator.spec.ts`): `it('resends the confirmation email')`,
  `it('rejects after 3 resends per email or 10 per IP within an hour')`, `it('answers the same whether or not the account exists or is already confirmed')`
- **Rule D — บัญชีที่ถูกเชิญไม่ต้องยืนยันซ้ำ** (`accountCreate.orchestrator.spec.ts`): `it('creates an invited account already confirmed, without a Supabase confirmation email')`
- **Rule E — หลังสมัครบอกให้เช็คอีเมล** (`signup` page/component): `it('sends the user to the check-email page after sign-up')`

C2 (จาก branch เก่า + ปรับ):
- **Rule F — normalize** (`trialIdentity.service.spec.ts`): case/ช่องว่าง, `+tag` ทุกโดเมน, Gmail ตัดจุด + `googlemail`, **ไม่**ตัดจุดโดเมนอื่น, ไม่ชนกัน
- **Rule G — ไม่เก็บอีเมลดิบ และเดา hash จากอีเมลไม่ได้ถ้าไม่มี key** (`trialIdentity.service.spec.ts`): `it('hashes with a secret key so the same email under another key differs')`
- **Rule H — trial ครั้งเดียวต่อกล่องจดหมาย** (`signupEmail.orchestrator.spec.ts`): `it('rejects sign-up when the mailbox already claimed a trial, even through an alias')`,
  `it('rejects even after the old account was deleted')`, `it('checks before creating anything in Supabase')`, `it('still counts the attempt for rate limiting')`
- **Rule I — สมัครไม่เผาสิทธิ์ใคร** — `it('never writes a claim during sign-up')`
- **Rule J — claim ตอนยืนยันเท่านั้น และอันที่แพ้ถูกจบ trial** (`verifyEmail.orchestrator.spec.ts`): `it('claims only after the token is verified')`,
  `it('ends the trial of a later alias of the same mailbox')`, `it('does not end the trial of the first verifier')`, `it('still confirms the email when the trial is ended')`
- **Rule K — จบได้แค่ trial** (`tenantTrialEnd` + int): `it('ends only a tenant that is still trialing')` — ไม่แตะ `ACTIVE`/`PAST_DUE`/tenant อื่น
- **Rule L (DB)** (`trialClaim.prisma.repository.int-spec.ts`): `it('claims a key only once and reports the loser without throwing')`

### Wiring/plumbing tests

- `auth.supabase.repository` — แปลง `email_not_confirmed`, `resend`, `createUser({email_confirm: true})` ถูก
- actions — `resendVerificationEmailAction` ส่ง IP เข้า rate limit
- proxy — `/verify-email/x`, `/signup/check-email` ไม่ถูก redirect
- usecase ใหม่ — log ตามกติกา (resend = mutation → `AuditLog` ด้วย `hashEmailForLog`, ไม่มีอีเมลดิบ)
- `schemaOwnership`/boundary lint ผ่าน (`TrialClaim` ใน `auth.prisma`, tenant ผ่าน Public Service)

## Verification

1. ผู้ใช้: migration `add-trial-claim` → `make migrate` → `make prisma-generate`
2. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e` — ⚠️ บัญชี E2E ต้องยืนยันแล้ว (บัญชีเดิมบน dev ยืนยันอยู่แล้วถ้า
   สมัครตอน Confirm email ปิด — Supabase ตั้ง `email_confirmed_at` ให้)
3. ผู้ใช้ตั้ง Supabase dev ตามหัวข้อ Supabase แล้วทดสอบมือ: สมัคร → หน้าเช็คอีเมล → login ก่อนยืนยันเห็นข้อความ + ส่งซ้ำได้ → กดลิงก์ → หน้ายืนยัน (ไม่ยืนยันเอง)
   → กดปุ่ม → เข้า dashboard; สมัคร `x+1@gmail.com` หลัง `x@gmail.com` ยืนยันแล้ว → ถูกปฏิเสธ; เชิญ staff → ไม่มีเมล Supabase แปลกปลอม ตั้งรหัสแล้ว login ได้
4. ลำดับ production: migrate → deploy → ตั้ง SMTP/Confirm email/template/Site URL ใน Supabase production
5. หลัง merge: ลบ branch `feature/auth/block-repeat-signups` (ผู้ใช้ตัดสิน) และทำ doc เก่าเป็น superseded

## ผลการ implement

ทำตามแผน — ต่างจากแผนตามที่แก้ไว้ในหัวข้อแนวทาง (sign-in throw แทน union type, จบ trial ผ่าน workspace + repository แยก, identity รับ key ทาง
constructor) และ:

- frontend: `components/auth/resend-verification-form.tsx` (ใช้ 3 ที่: หน้าเช็คอีเมล, ลิงก์หมดอายุ, sign-in ก่อนยืนยัน), `components/auth/auth-page-shell.tsx`
  (โครงหน้าใหม่ 2 หน้า — หน้าเดิมไม่แตะ) — `/signup/check-email` เป็น public อยู่แล้ว (proxy ยกเว้น `/signup` แบบ prefix) เพิ่มแค่ `/verify-email/`
- `TrialClaim` ใน `prisma/schema/auth.prisma` `@@schema("logger")` — migration `20261006043336_add_trial_claim` (ตาราง + unique index เท่านั้น)

**TDD:** red ก่อนแก้ — Supabase mapping (Rule A/C/D + verifyEmail คืน email), verify orchestrator (ลิงก์ผิด → `VerifyEmailInvalidError`, Rule J),
`accountCreate` (Rule D), resend (Rule C), proxy, `VerifyEmailClient` (Rule B), `ResendVerificationForm`, หน้า signup (Rule E) และ signin (Rule A),
`TrialIdentityService` (Rule F/G), sign-up (Rule H), tenant trial end (orchestrator, usecase, Rule K บน DB) — **เขียวตั้งแต่แรก/ไม่ได้รัน red ก่อน:**
test ของ `SignInEmailOrchestrator` (orchestrator ไม่ต้องแก้ — ล็อกพฤติกรรม), Rule I (sign-up ไม่เขียน claim), spec ของ `TenantExpiryPublicService`
(เขียนหลัง implement), integration ของ `TrialClaim` (Rule L — รอ migration)

**ผล:** `tsc --noEmit` 0 error, `pnpm lint` 0 error, `pnpm test` 417 files / 2321 tests (+50 จาก develop), `pnpm test:int` 53/53 (+4: `TrialClaim`,
tenant trial end ×3), `pnpm build` ผ่าน (`/signup/check-email`, `/verify-email/[token]`), `pnpm test:e2e` 20 passed / 1 skipped — dev: ทั้ง 2 หน้าเปิดได้
โดยไม่ login (200)

**ยังไม่ได้ทำ (ผู้ใช้):** ตั้ง Supabase dev ตามหัวข้อ Supabase (SMTP → Confirm email → template → Site URL) แล้วทดสอบมือตาม Verification ข้อ 3 —
ก่อนตั้ง Confirm email โค้ดนี้ทำงานเหมือนเดิม (Supabase ยืนยันให้อัตโนมัติ) ยกเว้นหลังสมัครไปหน้าเช็คอีเมล — ⚠️ ตอน Confirm email ยังปิด claim ของ C2
ถูกเขียนเฉพาะคนที่กดลิงก์ในหน้า `/verify-email` (ซึ่งยังไม่มีใครได้ลิงก์นี้) จึงยังไม่กัน trial ซ้ำจนกว่าจะเปิดครบทั้ง template
