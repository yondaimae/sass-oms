# Feature: Forgot Password (ลืมรหัสผ่าน)

<tip>
สถานะ: ✅ Implemented (ตรวจจากโค้ดจริง 2026-10-03 — `ForgotPasswordOrchestrator`/`ResetPasswordOrchestrator` ใน `server/auth/applications/`, หน้า `/forgot-password` และ `/reset-password/[token]`) — เดิม: ดราฟต์แผน rev.2 — pivot จาก Supabase session-based recovery (`verifyOtp`/`updateUser`) มาเป็น
self-managed reset token (ดูหัวข้อ "ทำไม pivot" ด้านล่าง) — ยังไม่มีโค้ดของ rev.2 นี้ถูกเขียน ส่วนของ rev.1
(<code>PasswordResetAttempt</code> rate-limit table, orchestrator/usecase/action/frontend/i18n โครงเดิม) ถูก
implement และผ่าน <code>pnpm lint</code>/<code>pnpm build</code>/<code>pnpm test</code> (756 tests) ไปแล้ว แต่
ส่วนที่เกี่ยวกับการ verify token + update password (<code>IAuthRepository.verifyRecoveryToken</code>,
<code>ResetPasswordOrchestrator</code>) ต้องเขียนใหม่ตาม rev.2 นี้
</tip>

## บริบท/ปัญหา {id="context"}

<path>app/signin/page.tsx:127</path> มีลิงก์ <code>"ลืมรหัสผ่าน?"</code> ชี้ไปที่ <code>/forgot-password</code>
ซึ่งก่อน implement route นี้ไม่มีอยู่จริง — ส่วนนี้แก้ไปแล้วใน rev.1 (ดู "สิ่งที่ implement ไปแล้วจาก rev.1"
ด้านล่าง) เอกสารนี้โฟกัสที่ปัญหาที่เจอ**ระหว่าง manual testing ของ rev.1** ซึ่งนำไปสู่การออกแบบใหม่

### ทำไม pivot จาก Supabase session-based recovery {id="why-pivot"}

rev.1 ใช้ pattern มาตรฐานของ Supabase: <code>generateLink(..., 'recovery')</code> → ส่งอีเมลพร้อม
<code>hashed_token</code> ของ Supabase → ผู้ใช้คลิกลิงก์ → orchestrator เรียก
<code>supabaseServer.auth.verifyOtp({token_hash, type:'recovery'})</code> (exchange token เป็น session) →
เรียก <code>supabaseServer.auth.updateUser({password})</code> บน client/session เดียวกัน

Manual test เจอปัญหาจริง 2 รอบติดกัน ซึ่งทั้งคู่มีรากเดียวกัน — **<code>verifyOtp</code> consume token ทันทีที่
สำเร็จ ไม่ว่า step ถัดไป (<code>updateUser</code>) จะสำเร็จหรือไม่**:

<procedure title="ลำดับที่เกิดปัญหาจริง" id="observed-failure-sequence">
<step>
<p>Submit ครั้งที่ 1 ด้วยรหัสผ่านเดิม (ผู้ทดสอบพิมพ์รหัสเดิมโดยไม่ตั้งใจ) → <code>verifyOtp</code> สำเร็จ (token
ถูก consume ไปแล้วตรงนี้) → <code>updateUser</code> reject ด้วย Supabase error code <code>same_password</code>
("New password should be different from the old password") → orchestrator throw
<code>PasswordUpdateError</code> (ตอนนั้นยังไม่มี <code>SamePasswordError</code> แยก — เพิ่มทีหลังในหัวข้อถัดไป)</p>
</step>
<step>
<p>Submit ครั้งที่ 2 ด้วยรหัสผ่าน**ใหม่จริงๆ** บนลิงก์เดิม (พฤติกรรมธรรมชาติของผู้ใช้ — แก้ค่าในฟอร์มเดิมแล้วกด
submit ใหม่) → <code>verifyOtp</code> ล้มเหลวทันที เพราะ token ถูก consume ไปแล้วตั้งแต่ครั้งที่ 1 → orchestrator
throw <code>InvalidOrExpiredResetTokenError</code> ทั้งที่ link ยังไม่ได้ "หมดอายุ" ตามเวลาจริงเลย — แค่ถูกใช้
(consumed) ไปแล้วครั้งเดียว</p>
</step>
</procedure>

<note>
พิจารณาทางแก้ "verify เฉพาะตอน page load (Server Component), เก็บ session ผ่าน cookies, ให้ฟอร์ม submit ใช้
session เดิมซ้ำได้" — แต่ตกไปหลัง discuss กับ user เพราะ **refresh หน้าเว็บก็คือ page load ใหม่เหมือนกัน** —
ถ้าไม่มี guard เช็ค session ที่มีอยู่ก่อนเรียก <code>verifyOtp</code> ซ้ำ การ refresh เฉยๆ (ไม่ได้ submit
อะไรเลย) ก็จะ burn token ทันที ซึ่งแย่กว่าเดิม ต้องมี guard เพิ่ม (เช็ค <code>getUser()</code> ก่อนว่ามี session
อยู่แล้วหรือยัง) — ทางแก้นี้แก้ได้จริงแต่ผูกความถูกต้องของทั้ง flow ไว้กับพฤติกรรม cookie/session ของ Supabase
ข้าม request (หลายแท็บ, cookie ถูกล้าง, session timing) เพิ่มความซับซ้อนโดยไม่จำเป็น เมื่อเทียบกับการจัดการ
token เองทั้งหมด (ดูหัวข้อถัดไป) จึงเลือกทางนั้นแทน
</note>

**Decision ที่ confirm กับ user แล้ว:** เลิกใช้ Supabase's session-based recovery (<code>verifyOtp</code> +
<code>updateUser</code>) ทั้งหมดสำหรับ flow นี้ เปลี่ยนเป็น **self-managed reset token** — แอปสร้าง/เก็บ/ตรวจ
token เองทั้งหมดในตารางของตัวเอง แล้วใช้ **Supabase Admin API** (<code>auth.admin.updateUserById</code>) เขียน
รหัสผ่านตรงๆ แบบไม่ต้องพึ่ง session/cookie ใดๆ เลย — ตัดปัญหาเรื่อง "request ไหน consume token ไปแล้วบ้าง" ออก
ทั้งหมด เพราะเราคุมเองว่า token ถูก "ใช้จริง" (mark <code>usedAt</code>) ก็ต่อเมื่อ password update **สำเร็จ
จริง** เท่านั้น — ถ้า <code>same_password</code>/error อื่นๆ token ยังใช้ซ้ำได้ ไม่ต้องขอลิงก์ใหม่

### สิ่งที่ implement ไปแล้วจาก rev.1 (ยังใช้ต่อได้ ไม่ต้องแก้) {id="rev1-kept"}

- <code>PasswordResetAttempt</code> table + <code>IPasswordResetAttemptRepository</code> +
  <code>PasswordResetAttemptPrismaRepository</code> — rate limit 3 ครั้ง/15 นาทีต่ออีเมล (ยังใช้ต่อ ไม่เกี่ยวกับ
  ปัญหาที่เจอ)
- <code>ForgotPasswordOrchestrator</code>/<code>UseCase</code> โครงหลัก (rate-limit check → generateLink →
  ส่งอีเมล) — **แก้เฉพาะจุดที่ generate/เก็บ token** (ดูหัวข้อ 6 ใหม่ด้านล่าง) โครง rate-limit เดิมไม่ต้องแก้
- <code>PasswordChangeOrchestrator</code>/<code>SamePasswordError</code> — flow "เปลี่ยนรหัสผ่านตอน login อยู่"
  ยังใช้ <code>authRepository.updatePassword()</code> (session-based) เหมือนเดิม **ไม่เปลี่ยน** เพราะ flow นี้
  เป็น single-request ไม่มีปัญหา multi-request token consumption แบบ reset-password — <code>SamePasswordError</code>
  ยังใช้ทั้ง 2 flow เหมือนเดิม
- Frontend 2 หน้า (<path>app/forgot-password/page.tsx</path>,
  <path>app/reset-password/[token]/page.tsx</path> + <path>reset-password-form.tsx</path>) — **ไม่ต้องแก้เลย**
  เพราะยังส่ง <code>{token, newPassword, confirmPassword}</code> เข้า <code>resetPasswordAction</code> เหมือนเดิม
  ทุกประการ (token ในที่นี้กลายเป็น token ของเราเองแทน Supabase's hashed_token แต่ shape ที่ frontend เห็นไม่
  เปลี่ยน)
- i18n keys ทั้งหมด (<code>error.auth.invalidOrExpiredResetToken</code>, <code>error.auth.samePassword</code>,
  <code>error.auth.passwordUpdateError</code>, <code>error.auth.tooManyResetRequests</code>) — ใช้ต่อได้ ไม่ต้อง
  เพิ่ม key ใหม่
- Public route allowlist ใน <path>server/share/libs/supabase/proxy.ts</path> (เพิ่ม
  <code>/forgot-password</code>, <code>/reset-password</code>) — ไม่เกี่ยวกับ token design ไม่ต้องแก้

### สิ่งที่ต้องแก้ใหม่ทั้งหมดใน rev.2 {id="rev2-changes"}

- ลบ <code>IAuthRepository.verifyRecoveryToken</code> + implementation ใน
  <code>AuthSupabaseRepository</code> ทิ้ง (ไม่ใช้ Supabase's <code>verifyOtp</code> อีกต่อไปสำหรับ flow นี้)
- เพิ่ม <code>IAuthRepository.updatePasswordForUser(userId, newPassword)</code> ใหม่ — ใช้
  <code>supabaseAdmin.auth.admin.updateUserById()</code> แทน session-based <code>updateUser()</code>
- เพิ่มตาราง + repository ใหม่สำหรับ token lifecycle (แยกจาก <code>PasswordResetAttempt</code> โดยเจตนา — ดู
  Decision ท้ายเอกสาร)
- <code>ForgotPasswordOrchestrator</code>: หลัง <code>generateLink</code> สำเร็จ (ใช้แค่ resolve
  email→userId, ทิ้ง Supabase's token) ให้ generate token ของเราเอง, hash แล้วเก็บ, ส่ง raw token ทางอีเมลแทน
- <code>ResetPasswordOrchestrator</code>: เขียนใหม่ทั้งหมด ใช้ token repository แทน
  <code>verifyRecoveryToken</code>

## แนวทางแก้ไข {id="solution"}

### 1. Prisma model ใหม่: `PasswordResetToken` {id="password-reset-token-model"}

แยกจาก <code>PasswordResetAttempt</code> โดยเจตนา (ดู Decision ข้อ 5 ท้ายเอกสาร) — คนละ query pattern
(<code>PasswordResetAttempt</code> = count ต่ออีเมลในช่วงเวลา, <code>PasswordResetToken</code> = lookup ตรงด้วย
token hash) ที่ <path>prisma/schema/logger.prisma</path>:

```prisma
model PasswordResetToken {
  id        String    @id @default(uuid())
  userId    String    @db.Uuid
  tokenHash String    @unique @db.VarChar(64)
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime  @default(now())

  @@index([tokenHash])
  @@schema("logger")
}
```

<note>
เก็บเฉพาะ <code>tokenHash</code> (SHA-256 ของ raw token) ไม่เก็บ raw token ลง DB เด็ดขาด — raw token อยู่แค่ใน
อีเมลกับ URL เท่านั้น ถ้า DB รั่วจะเอา token ไปใช้ reset รหัสผ่านใครไม่ได้เลย (เหมือน pattern มาตรฐานของ
Laravel/Django password reset)
</note>

### 2. Domain Service ใหม่: token generation/hashing {id="token-service"}

Pure function ล้วนๆ ไม่มี dependency (ตรงกับ pattern "Domain Service (Calculation Logic)" ใน
<path>CLAUDE.md</path>) — <path>server/auth/domain/services/passwordResetToken.service.ts</path>:

```ts
import {randomBytes, createHash} from "crypto";

export class PasswordResetTokenService {
    generate(): { rawToken: string, tokenHash: string } {
        const rawToken = randomBytes(32).toString('hex');
        return {rawToken, tokenHash: this.hash(rawToken)};
    }

    hash(token: string): string {
        return createHash('sha256').update(token).digest('hex');
    }
}
```

Inject เข้า orchestrator ทั้งสองตัวผ่าน constructor (ไม่ import <code>crypto</code> ตรงๆ ใน orchestrator) —
ทำให้ orchestrator spec mock ค่า <code>generate()</code> ให้ deterministic ได้ ไม่ต้อง mock built-in
<code>crypto</code> module

### 3. `IAuthRepository` — ลบ `verifyRecoveryToken`, เพิ่ม `updatePasswordForUser` {id="repo-interface-v2"}

```ts
export interface IAuthRepository {
    // ... signUpWithEmail, generateLink, verifyEmail, deleteUser, signInByEmail, getUser เดิมไม่เปลี่ยน

    updatePassword(newPassword: string): Promise<'success' | 'same_password' | 'failed'>; // ยังใช้กับ password-change (session-based)

    updatePasswordForUser(userId: string, newPassword: string): Promise<'success' | 'same_password' | 'failed'>; // ★ ใหม่ — admin-based, ใช้กับ reset-password เท่านั้น

    signOut(): Promise<boolean>
    // ลบ verifyRecoveryToken ออก — ไม่ใช้ Supabase verifyOtp สำหรับ recovery อีกต่อไป
}
```

### 4. `AuthSupabaseRepository.updatePasswordForUser` — ใช้ Admin API {id="repo-impl-v2"}

```ts
async updatePasswordForUser(userId: string, newPassword: string): Promise<'success' | 'same_password' | 'failed'> {
    const {error} = await this.supabaseAdmin.auth.admin.updateUserById(userId, {password: newPassword});
    if (!isAuthError(error)) return 'success';
    if (error.code === 'same_password') return 'same_password';
    return 'failed';
}
```
{collapsible="true" collapsed-title="AuthSupabaseRepository.updatePasswordForUser()"}

ไม่ต้องมี session/cookie เกี่ยวข้องเลย — เรียกด้วย <code>supabaseAdmin</code> (service-role client ที่มีอยู่
แล้วในระบบ ใช้ใน <code>deleteUser</code>/<code>generateLink</code>/<code>signUpWithEmail</code>) ตรงๆ ด้วย
<code>userId</code> ที่ได้จาก token record ใน DB ของเราเอง — request ไหนจะ retry กี่ครั้งก็ได้ ไม่มีอะไรถูก
"consume" ที่ฝั่ง Supabase เลยจนกว่าจะเรียกสำเร็จจริง (และแม้เรียกสำเร็จ ก็ไม่ใช่ตัว call นี้เองที่ mark
token ว่าใช้แล้ว — orchestrator เป็นคน mark หลังเรียกสำเร็จ ดูข้อ 7)

### 5. `IPasswordResetTokenRepository` + Prisma impl {id="token-repo"}

<path>server/auth/domain/repositories/passwordResetToken.repository.ts</path>:
```ts
export interface IPasswordResetTokenRepository {
    create(userId: string, tokenHash: string, expiresAt: Date): Promise<void>;

    findValid(tokenHash: string): Promise<{ userId: string } | null>; // null ถ้าไม่เจอ/หมดอายุ/ถูกใช้ไปแล้ว

    markUsed(tokenHash: string): Promise<void>;
}
```

<path>server/auth/infrastructure/prisma/passwordResetToken.prisma.repository.ts</path>:
```ts
export class PasswordResetTokenPrismaRepository implements IPasswordResetTokenRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    async create(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
        await this.client.passwordResetToken.create({data: {userId, tokenHash, expiresAt}});
    }

    async findValid(tokenHash: string): Promise<{ userId: string } | null> {
        const record = await this.client.passwordResetToken.findFirst({
            where: {tokenHash, usedAt: null, expiresAt: {gt: new Date()}},
        });
        return record ? {userId: record.userId} : null;
    }

    async markUsed(tokenHash: string): Promise<void> {
        await this.client.passwordResetToken.updateMany({
            where: {tokenHash}, data: {usedAt: new Date()},
        });
    }
}
```
{collapsible="true" collapsed-title="PasswordResetTokenPrismaRepository"}

### 6. `ForgotPasswordOrchestrator` — generate/เก็บ token เอง {id="forgot-password-v2"}

```ts
const MAX_RESET_ATTEMPTS = 3;
const RESET_ATTEMPT_WINDOW_MINUTES = 15;
const TOKEN_EXPIRY_MINUTES = 60;

export class ForgotPasswordOrchestrator {
    constructor(
        private readonly authRepository: IAuthRepository,
        private readonly emailServiceRepository: IEmailServiceRepository,
        private readonly emailRepository: IEmailRepository,
        private readonly passwordResetAttemptRepository: IPasswordResetAttemptRepository,
        private readonly passwordResetTokenRepository: IPasswordResetTokenRepository, // ★ ใหม่
        private readonly passwordResetTokenService: PasswordResetTokenService,        // ★ ใหม่
    ) {
    }

    async execute(command: ForgotPasswordCommand): Promise<void> {
        const email = command.email.toLowerCase();

        const attempts = await this.passwordResetAttemptRepository.countRecentAttempts(email, RESET_ATTEMPT_WINDOW_MINUTES);
        if (attempts >= MAX_RESET_ATTEMPTS) throw new TooManyResetRequestsError();
        await this.passwordResetAttemptRepository.recordAttempt(email);

        // generateLink ใช้แค่ resolve email → Supabase userId — ทิ้ง link.token ของ Supabase ไปเลย
        const link = await this.authRepository.generateLink(email, crypto.randomUUID(), 'recovery');
        if (!link) return; // ตั้งใจ no-op เงียบๆ — ป้องกัน user enumeration

        const {rawToken, tokenHash} = this.passwordResetTokenService.generate();
        const expiresAt = new Date(Date.now() + TOKEN_EXPIRY_MINUTES * 60 * 1000);
        await this.passwordResetTokenRepository.create(link.id, tokenHash, expiresAt);

        const template = getEmailTemplateHTML();
        const emailEntity = this.emailServiceRepository.getEmailPasswordReset(template, [email], rawToken);
        this.emailRepository.sendEmail(emailEntity);
    }
}
```
{collapsible="true" collapsed-title="forgotPassword.orchestrator.ts (rev.2)"}

### 7. `ResetPasswordOrchestrator` — เขียนใหม่ทั้งหมด {id="reset-password-v2"}

```ts
export class ResetPasswordOrchestrator {
    constructor(
        private readonly authRepository: IAuthRepository,
        private readonly passwordResetTokenRepository: IPasswordResetTokenRepository,
        private readonly passwordResetTokenService: PasswordResetTokenService,
    ) {
    }

    async execute(command: ResetPasswordCommand): Promise<void> {
        const tokenHash = this.passwordResetTokenService.hash(command.token);
        const tokenRecord = await this.passwordResetTokenRepository.findValid(tokenHash);
        if (!tokenRecord) throw new InvalidOrExpiredResetTokenError();

        const result = await this.authRepository.updatePasswordForUser(tokenRecord.userId, command.newPassword);
        if (result === 'same_password') throw new SamePasswordError();
        if (result === 'failed') throw new PasswordUpdateError();

        await this.passwordResetTokenRepository.markUsed(tokenHash); // mark ใช้แล้วก็ต่อเมื่อ update สำเร็จจริง
    }
}
```
{collapsible="true" collapsed-title="resetPassword.orchestrator.ts (rev.2)"}

<code>newPassword</code>/<code>confirmPassword</code>/<code>token</code> ยังไม่ถูก log ลง audit เหมือนเดิม (ดู
usecase layer เดิม ไม่เปลี่ยน)

### 8. `server/share/email` — อัปเดตข้อความอีเมล {id="email-copy-update"}

<code>EmailService.getEmailPasswordReset()</code> เดิมอ้างอิง "ตามระยะเวลาที่ตั้งค่าไว้ใน Supabase Auth" —
ต้องแก้เป็นระบุเวลาเองตรงๆ เพราะตอนนี้เราคุม expiry เอง ไม่ผ่าน Supabase แล้ว:

```
ลิงก์นี้จะหมดอายุใน 1 ชั่วโมงเพื่อความปลอดภัย
```
(ข้อความรูปแบบเดียวกับที่ <code>getEmailSignUp()</code> ใช้อยู่แล้วสำหรับอีเมลยืนยันสมัครสมาชิก — 1 ชั่วโมง
ตรงกับ <code>TOKEN_EXPIRY_MINUTES = 60</code>)

### 9. DI Container — wire ของใหม่ {id="di-container-v2"}

```ts
const passwordResetTokenRepository = new PasswordResetTokenPrismaRepository(prisma);
const passwordResetTokenService = new PasswordResetTokenService();

const forgotPasswordOrchestrator = new ForgotPasswordOrchestrator(
    authRepository, emailService, emailRepository,
    passwordResetAttemptRepository, passwordResetTokenRepository, passwordResetTokenService,
);
const resetPasswordOrchestrator = new ResetPasswordOrchestrator(
    authRepository, passwordResetTokenRepository, passwordResetTokenService,
);
```
{collapsible="true" collapsed-title="ส่วนที่เปลี่ยนใน authContainer()"}

### 10. Actions / Frontend / i18n — ไม่ต้องแก้ {id="unchanged-layers"}

ดูหัวข้อ "สิ่งที่ implement ไปแล้วจาก rev.1 (ยังใช้ต่อได้ ไม่ต้องแก้)" ด้านบน — <code>forgotPassword.action.ts</code>,
<code>resetPassword.action.ts</code>, ทั้ง 2 หน้า frontend, และทุก i18n key ใช้ต่อได้เหมือนเดิมทุกประการ เพราะ
`ResetPasswordCommand`/`ForgotPasswordCommand` shape ไม่เปลี่ยน

## Tests {id="tests"}

### Business rule tests {id="business-rule-tests"}

`PasswordResetTokenService` (<path>server/auth/domain/services/passwordResetToken.service.spec.ts</path>,
pure function ไม่ต้อง mock):

- **Rule A** — <code>hash()</code> ของ token เดียวกันต้องได้ผลลัพธ์เดิมเสมอ (deterministic)
  <br/>`it('produces the same hash for the same raw token')`
- **Rule B** — <code>generate()</code> สร้าง raw token ที่ไม่ซ้ำกันทุกครั้ง (สุ่มจริง)
  <br/>`it('generates a different raw token on each call')`
- **Rule C** — <code>generate().tokenHash</code> ต้องตรงกับผลลัพธ์ของการเรียก <code>hash(rawToken)</code> แยก
  <br/>`it('returns a tokenHash matching hash(rawToken)')`

`ForgotPasswordOrchestrator` (อัปเดตจาก rev.1 — เพิ่ม mock <code>IPasswordResetTokenRepository</code>,
<code>PasswordResetTokenService</code>):

- Rule A–E เดิมจาก rev.1 (enumeration protection, rate limit) ยังใช้ทั้งหมด ไม่เปลี่ยน
- **Rule F (ใหม่)** — เมื่ออีเมลมีอยู่จริง ต้องเก็บ token record ด้วย <code>userId</code> ที่ได้จาก
  <code>generateLink</code>, <code>tokenHash</code> จาก <code>PasswordResetTokenService</code>, และ
  <code>expiresAt</code> ที่เป็นอนาคต (60 นาทีข้างหน้า)
  <br/>`it('stores a PasswordResetToken with the resolved userId, generated tokenHash, and a 60-minute expiry')`
- **Rule G (ใหม่)** — อีเมลที่ส่งต้องมี raw token (ไม่ใช่ tokenHash) เป็นค่าที่ฝัง อยู่ในลิงก์ ไม่ใช่ Supabase's
  hashed_token
  <br/>`it('sends the raw (unhashed) token in the email, not the tokenHash or Supabase\'s own token')`

`ResetPasswordOrchestrator` (เขียนใหม่ทั้งหมดจาก rev.1):

- **Rule H** — token hash ไม่พบ/หมดอายุ/ถูกใช้ไปแล้ว (<code>findValid</code> คืน <code>null</code>) → throw
  <code>InvalidOrExpiredResetTokenError</code> และห้ามเรียก <code>updatePasswordForUser</code>
  <br/>`it('throws InvalidOrExpiredResetTokenError and never calls updatePasswordForUser when the token is not found/expired/used')`
- **Rule I** — token ถูกต้องแต่รหัสผ่านใหม่ซ้ำรหัสเดิม (<code>updatePasswordForUser</code> คืน
  <code>'same_password'</code>) → throw <code>SamePasswordError</code> **และห้าม mark token ว่าใช้แล้ว** —
  ต้อง retry ด้วยลิงก์เดิมได้
  <br/>`it('throws SamePasswordError without marking the token used, so the same link can be retried')`
- **Rule J** — <code>updatePasswordForUser</code> fail ด้วยเหตุผลอื่น → throw <code>PasswordUpdateError</code>
  และห้าม mark token ว่าใช้แล้วเช่นกัน
  <br/>`it('throws PasswordUpdateError without marking the token used when the update fails for another reason')`
- **Rule K** — สำเร็จ → เรียก <code>updatePasswordForUser(userId, newPassword)</code> ด้วย <code>userId</code>
  จาก token record (ไม่ใช่จาก command) แล้ว mark token ว่าใช้แล้ว
  <br/>`it('calls updatePasswordForUser with the token record\'s userId, then marks the token used on success')`
- **Rule L (regression ของปัญหาที่เจอจริง)** — เรียก <code>execute()</code> ซ้ำด้วย token เดิมหลังจากครั้งแรก
  fail ด้วย <code>same_password</code> ต้อง**ไม่** throw <code>InvalidOrExpiredResetTokenError</code> (เพราะ
  token ยังไม่ถูก mark ว่าใช้แล้ว)
  <br/>`it('allows retrying with the same token after a same_password failure, without it appearing expired')`

### Wiring/plumbing tests {id="wiring-tests"}

- `it('AuthSupabaseRepository.updatePasswordForUser calls supabaseAdmin.auth.admin.updateUserById with the given userId')`
- `it('PasswordResetTokenPrismaRepository.findValid excludes rows past expiresAt')`
- `it('PasswordResetTokenPrismaRepository.findValid excludes rows with usedAt already set')`
- `it('forgotPassword.usecase / resetPassword.usecase still re-throw orchestrator errors and audit-log correctly')`
  (ไม่เปลี่ยนจาก rev.1 แต่รันซ้ำเพื่อยืนยันว่า DI ใหม่ไม่กระทบ)

## Verification {id="verification"}

<procedure title="Verification" id="verification-procedure">
<step>
<p>แก้ <path>prisma/schema/logger.prisma</path> เพิ่ม <code>PasswordResetToken</code> เสร็จแล้วรอ user รัน
<code>make migrate-dev name=add-password-reset-token</code> เอง แล้วค่อยรัน <code>make prisma-generate</code>
ก่อน build/test รอบถัดไป</p>
</step>
<step>
<p>รัน <code>pnpm lint</code> — ต้องไม่มี error ใหม่</p>
</step>
<step>
<p>รัน <code>pnpm build</code> — ต้องผ่าน</p>
</step>
<step>
<p>รัน <code>pnpm test</code> — spec ใหม่/แก้ไขทั้งหมดต้องผ่าน (แดงก่อนตามหลัก TDD แล้วค่อยเขียนโค้ดให้เขียว)</p>
</step>
<step>
<p>Manual: <code>pnpm dev</code> → ขอลิงก์ reset → คลิกลิงก์ → submit ด้วยรหัสผ่านเดิม (ต้องเจอ
"รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม") → submit ซ้ำบนลิงก์เดิมด้วยรหัสผ่านใหม่จริงๆ **ต้องสำเร็จ** (นี่คือ
regression test หลักของ pivot นี้ — เคส exact ที่เจอปัญหาจริงตอน rev.1) → login ด้วยรหัสใหม่สำเร็จ → ทดสอบ
เปิดลิงก์เดิมซ้ำอีกครั้งหลัง reset สำเร็จแล้ว (ต้องเจอ "ลิงก์ไม่ถูกต้องหรือหมดอายุ" เพราะตอนนี้ <code>usedAt</code>
ถูก mark แล้วจริง)</p>
</step>
</procedure>

## Decision — confirmed โดย user {id="assumptions"}

1. **ป้องกัน user enumeration, ไม่แก้ EmailService stub เดิม, แยก success key, ทำ rate limiting จริง** —
   4 ข้อจาก rev.1 (confirmed โดย user ในรอบแรก) ✅ ยังใช้ต่อทั้งหมด ไม่เปลี่ยนจาก pivot นี้
2. **เลิกใช้ Supabase session-based recovery (`verifyOtp`/`updateUser`) เปลี่ยนเป็น self-managed reset token
   + Admin API (`updateUserById`)** (confirmed โดย user) ✅ — เหตุผล: session-based ผูกความถูกต้องของ flow ไว้
   กับ token-consumption semantics ของ Supabase ข้าม request ซึ่งทำให้เกิด bug จริง 2 แบบระหว่าง manual test
   (retry burn token, refresh จะ burn token ถ้าแก้แบบ verify-on-load) — self-managed token ให้เราคุม "เมื่อไหร่
   token ถือว่าใช้แล้ว" เองทั้งหมด (mark ก็ต่อเมื่อ update สำเร็จจริง) ไม่ต้องพึ่ง session/cookie ข้าม request เลย
3. **แยกตาราง `PasswordResetToken` ออกจาก `PasswordResetAttempt` แทนที่จะเพิ่มคอลัมน์ `token`/`expired` ใน
   ตารางเดิม** (confirmed โดย user) ✅ — เหตุผล: คนละ query pattern (count-ต่ออีเมล-ในช่วงเวลา vs
   lookup-ตรงด้วย-token-hash) และคนละ lifecycle (attempt record ทุกครั้งที่ request แม้อีเมลไม่มีจริง/โดน
   rate-limit ก็ไม่มี token ให้เก็บ ส่วน token record สร้างเฉพาะตอนอีเมลมีจริงและผ่าน rate limit แล้วเท่านั้น) —
   เก็บ table แยกให้แต่ละ repository รับผิดชอบเรื่องเดียวชัดเจน ตรงกับ pattern repository เดิมของโปรเจกต์
