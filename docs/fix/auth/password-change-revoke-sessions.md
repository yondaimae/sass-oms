# เปลี่ยน/รีเซ็ตรหัสผ่านแล้ว session อื่นต้องหลุด

> **Status: ✅ Implemented** — branch `fix/storage-action-permission`, 24 ต.ค. 2569 (ยังไม่ commit — รอ user review) — manual verification
> 2 browser ยังไม่ได้ทำ (E2E ไม่มี flow เปลี่ยนรหัสสำเร็จ)
> ที่มา: security audit ทั้ง codebase 24 ต.ค. 2569 (finding medium #2)

## บริบท/ปัญหา

### ปัจจุบัน
- **เปลี่ยนรหัส (login อยู่)** — `server/auth/applications/password-change/passwordChange.orchestrator.ts`
  1. ยืนยันรหัสเดิมด้วย `authRepository.signInByEmail()` (`auth.supabase.repository.ts:66` — `signInWithPassword` ผ่าน `supabaseServer` จึง
     **ได้ session ใหม่** และ cookie ของ browser นี้ถูกเปลี่ยนเป็น session ใหม่)
  2. `updatePassword()` → `supabaseServer.auth.updateUser({password})`
- **รีเซ็ตรหัส (ลืมรหัส, ไม่ได้ login)** — `server/auth/applications/reset-password/resetPassword.orchestrator.ts`
  1. หา token ที่ยังใช้ได้ → `updatePasswordForUser(userId)` → `supabaseAdmin.auth.admin.updateUserById()`
  2. `markUsed(tokenHash)`

### root cause
- Supabase ไม่ revoke session/refresh token เดิมเมื่อเปลี่ยนรหัสผ่านผ่าน `updateUser`/`updateUserById` — **ไม่มีจุดไหนในโค้ด revoke เลย**
- ผลคือคนที่ขโมย session ไปได้ (เครื่องสาธารณะที่ลืม logout, cookie รั่ว) ยังใช้งานต่อได้ทั้งที่เจ้าของเปลี่ยน/รีเซ็ตรหัสแล้ว — ซึ่งเป็นสิ่งแรกที่
  ผู้ใช้ทำเมื่อสงสัยว่าบัญชีถูกใช้

### ข้อจำกัดของ Supabase (`@supabase/auth-js` ที่ติดตั้ง)
- `auth.signOut({scope: 'others' | 'global'})` — revoke ด้วย session ของผู้ใช้เอง
- `auth.admin.signOut(jwt, scope)` — ต้องมี access token ของผู้ใช้
- **ไม่มี admin API "revoke ทุก session ของ userId"** — flow รีเซ็ตไม่มี session ของผู้ใช้ในมือ
- revoke แล้ว access token เดิมใช้ไม่ได้ทันทีกับ `getUser()` (Auth server เช็คว่า session ยังอยู่) — ทุก action ของเราผ่าน
  `AuthorizeOrchestrator` → `authRepository.getUser()` จึงหลุดทันที ไม่ต้องรอ JWT หมดอายุ

## แนวทางแก้ไข

### Backend — auth domain

**`IAuthRepository`** เพิ่ม 2 method:

```ts
// revoke ทุก session ยกเว้นของ request นี้ (เปลี่ยนรหัสขณะ login) — false = revoke ไม่สำเร็จ
signOutOtherSessions(): Promise<boolean>

// revoke ทุก session ของ user (รีเซ็ตรหัส ไม่มี session ในมือ) — false = revoke ไม่สำเร็จ
revokeAllSessions(userId: string, newPassword: string): Promise<boolean>
```

**`AuthSupabaseRepository`:**
- `signOutOtherSessions()` → `this.supabaseServer.auth.signOut({scope: 'others'})` — session ปัจจุบัน (ที่ได้มาจากขั้นยืนยันรหัสเดิม) อยู่ต่อ
- `revokeAllSessions(userId, newPassword)`:
  1. `supabaseAdmin.auth.admin.getUserById(userId)` เอาอีเมล
  2. สร้าง client ชั่วคราว (`createClient(url, publishableKey, {auth: {persistSession: false, autoRefreshToken: false}})` — **ไม่ใช่**
     `supabaseServer` เพื่อไม่ให้ตั้ง cookie ให้ browser ที่รีเซ็ต) แล้ว `signInWithPassword({email, password: newPassword})`
  3. `client.auth.signOut({scope: 'global'})` — revoke ทุก session รวมตัวชั่วคราวเอง
  - sign in ได้ `email_not_confirmed` → คืน `true` (เพิ่มระหว่าง implement): บัญชีที่ยังไม่ยืนยันอีเมล sign in ไม่ได้มาตั้งแต่ต้น (C1) จึงไม่มี
    session ให้ revoke — ถ้าไม่แยก ผู้ใช้ที่ยังไม่ยืนยันแล้วรีเซ็ตรหัสจะเห็น `SessionRevokeError` ทั้งที่ไม่มีอะไรต้อง revoke
  - client ชั่วคราวมาจาก factory `createIsolatedSupabaseClient()` (`server/share/libs/supabase/isolated.ts` ใหม่ — `persistSession: false`)
    inject เป็นพารามิเตอร์ที่ 3 ของ constructor `AuthSupabaseRepository` ในทั้ง 3 container (`auth`, `authorize`, `authAccountPublic`)
  - ทำไมวิธีนี้: เป็น API ทางการของ Supabase ทั้งหมด — ทางเลือกอื่น (ลบแถวใน `auth.sessions`/`auth.refresh_tokens` ตรงด้วย SQL) แตะ schema
    ภายในของ Supabase ที่เปลี่ยนได้ทุก version และขัดกติกา data ownership
  - รหัสใหม่อยู่ใน memory ของ request อยู่แล้ว (ไม่ log ไม่เก็บ) — ไม่เพิ่มการเปิดเผย

**Orchestrator:**

```ts
// passwordChange.orchestrator.ts — หลัง updatePassword สำเร็จ
if (!(await this.authRepository.signOutOtherSessions())) throw new SessionRevokeError();

// resetPassword.orchestrator.ts — หลัง updatePasswordForUser + markUsed สำเร็จ
if (!(await this.authRepository.revokeAllSessions(tokenRecord.userId, command.newPassword))) throw new SessionRevokeError();
```

- ลำดับ: เปลี่ยนรหัส → (markUsed) → revoke — revoke ก่อนเปลี่ยนรหัสไม่ได้ (คนร้ายที่ถือรหัสเดิม login กลับมาใหม่ได้ในช่วงนั้น)

**`SessionRevokeError`** (ใหม่ใน `server/auth/domain/errors/auth.error.ts`, `statusCode` 500, i18n `error.auth.sessionRevokeError`):
- ข้อความ: "เปลี่ยนรหัสผ่านแล้ว แต่ออกจากระบบอุปกรณ์อื่นไม่สำเร็จ กรุณาเปลี่ยนรหัสผ่านอีกครั้ง"
- **ตัดสินใจ:** revoke ล้ม = แจ้ง error ไม่ใช่ success เงียบๆ — ผู้ใช้ที่เปลี่ยนรหัสเพราะสงสัยว่าถูกขโมยบัญชีต้องรู้ว่าเครื่องอื่นยังไม่หลุด (รหัส
  เปลี่ยนแล้วจริง — ข้อความต้องบอกตรงๆ) UseCase เดิม log fail ลง `AuditLog` ให้อัตโนมัติ
- **ทางเลือกที่ไม่เลือก:** ถือว่าสำเร็จแล้ว log อย่างเดียว — ผู้ใช้เข้าใจผิดว่าปลอดภัยแล้ว

### Frontend
- ไม่ต้องแก้ — error ใหม่แสดงผ่าน toast ตาม `useFormAction` เดิม; เพิ่มแค่ข้อความ i18n (`messages/key/error/auth.ts`,
  `messages/locales/th/error/auth.ts`)

## Tests

### Business rule tests
- **Rule A — เปลี่ยนรหัสแล้ว session อื่นทุกตัวต้องหลุด แต่เครื่องที่เปลี่ยนยังอยู่**
  - `it('signs out every other session after the password changes')`
- **Rule B — รีเซ็ตรหัสแล้วทุก session ของบัญชีต้องหลุด**
  - `it('revokes every session of the user after a reset')` — ส่ง `userId` ของ token + รหัสใหม่
- **Rule C — ไม่ revoke ถ้าเปลี่ยนรหัสไม่สำเร็จ** (รหัสเดิมผิด / `same_password` / `failed` / token ใช้ไม่ได้)
  - `it('does not sign out other sessions when the current password is wrong')`
  - `it('does not revoke sessions when the reset token is invalid or the update fails')`
- **Rule D — revoke ล้มต้องไม่รายงานว่าสำเร็จ**
  - `it('throws SessionRevokeError when other sessions could not be signed out')`
  - `it('throws SessionRevokeError after a reset whose session revoke failed, with the token already used')` — token ต้อง `markUsed` แล้ว
    (รหัสเปลี่ยนไปแล้ว ใช้ลิงก์เดิมซ้ำไม่ได้)

### Wiring/plumbing tests
- `auth.supabase.repository.spec.ts`:
  - `signOutOtherSessions()` เรียก `supabaseServer.auth.signOut({scope: 'others'})`
  - `revokeAllSessions()` ใช้ client ชั่วคราว (ไม่ใช่ `supabaseServer`) sign in ด้วยอีเมลจาก `getUserById` แล้ว `signOut({scope: 'global'})`; คืน
    `false` เมื่อขั้นใดขั้นหนึ่ง error; `true` เมื่อ sign in ได้ `email_not_confirmed` (ไม่มี session ให้ revoke)
- spec ของ orchestrator เดิมทุกไฟล์ที่ mock `IAuthRepository` (10 ไฟล์) เพิ่ม 2 method ใหม่ — test retry หลัง `same_password` ของ reset
  ต้อง mock `revokeAllSessions` เป็น `true` ด้วย

## Verification
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`
- `pnpm test:e2e e2e/settings` — flow เปลี่ยนรหัสเดิมต้องยังผ่าน
- manual (dev): login บัญชีเดียวกัน 2 browser → เปลี่ยนรหัสใน browser A → browser B กดอะไรก็ได้ต้องถูกส่งไป `/signin`, A ใช้ต่อได้;
  ลืมรหัส → รีเซ็ตจากลิงก์อีเมล → ทั้ง A และ B ต้องหลุด
