# งานเล็กที่เหลือจาก security audit (24 ต.ค. 2569)

> **Status: ✅ Implemented** — branch `fix/storage-action-permission`, 24 ต.ค. 2569 (ยังไม่ commit — รอ user review)
> ที่มา: security audit ทั้ง codebase 24 ต.ค. 2569 (finding ระดับ low ทั้ง 4 ข้อ)

## บริบท/ปัญหา

### S1 — template อีเมลสมัครสมาชิกที่ไม่มีใครใช้ แทรก HTML ได้
- `server/share/email/domain/services/email.service.ts:15` `getEmailSignUp()` ใส่ `${fullName}` ลง HTML ตรงๆ ไม่ escape
- ไม่มีโค้ดเรียก (อีเมลยืนยันสมัครส่งผ่าน Supabase template — C1) มีแค่ใน interface `email.service.repository.ts:6` และ mock ใน spec 2 ไฟล์
- ถ้าถูกเอากลับมาใช้ ผู้สมัครใส่ HTML ในชื่อแล้วระบบส่งอีเมลหน้าตาเหมือนของจริงจาก domain เราไปหาอีเมลใดก็ได้ (phishing)

### S2 — HSTS ไม่มี `includeSubDomains`
- `next.config.mjs` ส่ง `Strict-Transport-Security: max-age=31536000` — sub-domain ของ `dorm.codenormal.com` (ถ้ามีในอนาคต) ยังโดน downgrade
  ได้ครั้งแรก
- header นี้ส่งจาก `dorm.codenormal.com` จึงครอบแค่ `*.dorm.codenormal.com` **ไม่กระทบ** `codenormal.com` หรือ sub-domain อื่นของ codenormal
- ไม่ใส่ `preload` (ผูกมัดถาวรกับ browser list — ไม่จำเป็นตอนนี้)

### S3 — เดารหัสผ่านเดิมในหน้าเปลี่ยนรหัสได้ไม่จำกัด
- `PasswordChangeOrchestrator.execute()` ยืนยันรหัสเดิมด้วย `signInByEmail()` ไม่มี rate limit — คนที่ได้ session ไป (เครื่องที่ลืม logout) ยิงเดา
  รหัสเดิมได้เรื่อยๆ แล้วเปลี่ยนรหัสยึดบัญชี (session ปัจจุบันไม่ต้องรู้รหัส แต่การเปลี่ยนรหัสต้องรู้)
- `SIGN_IN_FAIL` ของหน้า sign-in ไม่ครอบ เพราะ flow นี้ไม่ผ่าน `SignInEmailOrchestrator`

### S4 — ลิงก์รีเซ็ตรหัสใช้ซ้ำได้ถ้ายิงพร้อมกัน
- `ResetPasswordOrchestrator`: `findValid()` → `updatePasswordForUser()` → `markUsed()` — 2 request ที่ยิงพร้อมกันผ่าน `findValid` ทั้งคู่ก่อนใคร
  `markUsed` → ตั้งรหัสได้ 2 ครั้งจากลิงก์เดียว (คนที่ได้ลิงก์ไปเหมือนกันแข่งกับเจ้าของได้)
- `markUsed()` (`passwordResetToken.prisma.repository.ts:21`) ไม่มีเงื่อนไข `usedAt: null` — ไม่บอกด้วยว่าใครได้ใช้จริง

## แนวทางแก้ไข

### S1 — ลบ `getEmailSignUp`
- ลบ method ออกจาก `EmailService` + `IEmailServiceRepository` + mock ใน `accountInviteEmail.orchestrator.spec.ts`, `forgotPassword.orchestrator.spec.ts`
- ไม่ escape แทน — ไม่มีผู้ใช้ เก็บไว้มีแต่ความเสี่ยง (ถ้าต้องใช้อีกให้ทำผ่าน `emailNotification.channel.ts` ที่ escape อยู่แล้ว)

### S2 — `next.config.mjs`
```js
{key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains'},
```

### S3 — rate limit การยืนยันรหัสเดิม (auth domain)
- `AuthRateLimitPolicy` เพิ่ม scope `'PASSWORD_CHANGE_FAIL'` (คอลัมน์ `scope` เป็น `VarChar(32)` — **ไม่ต้อง migrate**)
  - **5 ครั้ง / 15 นาที ต่อบัญชี** (key = `email:<normalized>`) — เท่ากับ Rule D ของ sign-in; ต่อบัญชีไม่ใช่ต่อ IP เพราะผู้ยิงถือ session ของ
    บัญชีนั้นอยู่แล้ว (เปลี่ยน IP ได้แต่เปลี่ยนบัญชีไม่ได้) — ไม่มีความเสี่ยง lockout-DoS ต่อเหยื่อ เพราะต้อง login เป็นเหยื่ออยู่แล้วถึงจะยิงได้
  - window 15 นาที ≤ `LONGEST_RATE_LIMIT_WINDOW_MINUTES` เดิม (24 ชม.) — job retention ไม่ต้องแก้
- `PasswordChangeOrchestrator` รับ `IAuthAttemptRepository` + `AuthRateLimitPolicy` เพิ่ม ทำแบบเดียวกับ `SignInEmailOrchestrator`:
  1. เช็ค limit ก่อนแตะ Supabase — เกิน → `TooManyAuthAttemptsError` (มีอยู่แล้ว + มีข้อความ i18n แล้ว) และไม่ record เพิ่ม
  2. รหัสเดิมผิด (`signInByEmail` ได้ `null`) → record แล้ว throw `InvalidCurrentPasswordError` เดิม
  3. ยืนยันผ่าน → clear counter (best-effort `.catch`) แล้วทำต่อตามเดิม
- `auth.container.ts` ส่ง `authAttemptRepository`/`rateLimitPolicy` ตัวเดียวกับ sign-in (ผูก top-level `prisma` อยู่แล้ว)

### S4 — claim token แบบ atomic
- `IPasswordResetTokenRepository`: เปลี่ยน `findValid` + `markUsed` เป็น
  ```ts
  // ตั้ง usedAt แบบมีเงื่อนไขใน statement เดียว — คืน userId เฉพาะ request ที่ claim สำเร็จ (ที่เหลือได้ null)
  claim(tokenHash: string): Promise<{ userId: string } | null>;
  // คืน token ที่ claim ไว้ให้ใช้ซ้ำได้ (เปลี่ยนรหัสไม่สำเร็จ) — เงื่อนไข usedAt = ค่าที่ claim ไว้ ไม่ปลดของคนอื่น
  release(tokenHash: string): Promise<void>;
  ```
- Prisma: `updateManyAndReturn({where: {tokenHash, usedAt: null, expiresAt: {gt: now}}, data: {usedAt: now}, select: {userId: true}})`
  — Postgres ล็อกแถวระหว่าง update จึงมีแค่ request เดียวที่ได้แถวกลับมา; `release` = `updateMany({where: {tokenHash, usedAt: {not: null}}, data:
  {usedAt: null}})`
- `ResetPasswordOrchestrator` ลำดับใหม่: `claim` (ไม่ได้ → `InvalidOrExpiredResetTokenError`) → `updatePasswordForUser` → ถ้า `same_password`/
  `failed` → `release` แล้ว throw error เดิม (คง behavior "ลิงก์เดิมลองใหม่ได้หลัง same_password" ที่ test เดิมคุ้มครองไว้) → สำเร็จ →
  `revokeAllSessions` ตามเดิม
- release ล้มเหลว (best-effort) = ลิงก์ใช้ไม่ได้แล้ว ผู้ใช้ขอลิงก์ใหม่ได้ — ไม่ปลอดภัยน้อยลง

## Tests

### Business rule tests
- **Rule A (S3) — เดารหัสเดิมได้จำกัด**
  - `it('blocks the current-password check after 5 wrong attempts in 15 minutes, before touching Supabase')`
  - `it('counts only a wrong current password, not a blocked attempt')`
  - `it('clears the counter after the current password is verified')`
- **Rule B (S4) — ลิงก์รีเซ็ต 1 ลิงก์ตั้งรหัสได้ครั้งเดียว**
  - `it('rejects the reset when the token cannot be claimed (already used by a concurrent request)')` — orchestrator
  - `it('Rule B: claims a token only once under concurrent requests')` — int-spec (DB dev): `Promise.all` 3 claim → ได้แถวเดียว
    - **ไม่ใช้ transaction rollback** (ต่างจากแผน): claim พร้อมกันต้องอยู่คนละ connection — ใน transaction เดียวจะ serialize กันเองจนพิสูจน์อะไรไม่ได้
      จึงใช้ pattern เดียวกับ `authAttempt.prisma.repository.int-spec.ts`: `tokenHash` มี prefix เฉพาะ spec (ไม่ชน hash จริงที่เป็น hex 64 ตัว) และ
      `deleteMany` ทั้งก่อน/หลังทุกข้อ
- **Rule C (S4) — เปลี่ยนรหัสไม่สำเร็จ ลิงก์เดิมยังใช้ได้**
  - `it('releases the claimed token when the new password equals the old one')` (+ `failed`)
  - test retry เดิม "allows retrying with the same token after a same_password failure" ต้องยังผ่าน
- **Rule D (S1) — ไม่มี template อีเมลที่ใส่ข้อมูลผู้ใช้โดยไม่ escape**
  - `it('the email service exposes no sign-up template')`
- **Rule E (S2)** — `securityHeaders.spec.ts`: `it('Rule E: … HSTS with includeSubDomains …')`

### Wiring/plumbing tests
- `passwordResetToken.prisma.repository.int-spec.ts` (ใหม่) — `claim` ได้ userId ครั้งแรก / null ครั้งที่สอง / null เมื่อหมดอายุ; `release` แล้ว claim ได้อีก
  — ผ่านบน DB dev แล้ว (4/4)
- mock ของ `IPasswordResetTokenRepository` ใน `accountInviteEmail`/`forgotPassword` spec เปลี่ยนเป็น `claim`/`release`; mock `getEmailSignUp` ถูกลบ
- `authRateLimit.service.spec.ts` — `passwordChangeLimits()` คืน scope/key/max/window ถูก
- `auth.container` ส่ง attempt repo + policy เข้า `PasswordChangeOrchestrator`

## Verification
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int` (int-spec ใหม่ของ S4), `pnpm build`
- `pnpm test:e2e e2e/settings` — "shows an error toast when the current password is wrong" ต้องยังผ่าน (นับ 1 attempt ไม่ถึง limit)
- manual: ใส่รหัสเดิมผิด 5 ครั้งในหน้า Security → ครั้งที่ 6 ได้ข้อความ "ลองบ่อยเกินไป"
