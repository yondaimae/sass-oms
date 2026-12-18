# แก้ finding F2 / F6 / F8 จาก security audit (6 พ.ย. 2569)

> **Status: ✅ Implemented** — บน `develop` 6 พ.ย. 2569 (commit b774f67, 49a6adb, d0c746b) — user approve: maxAge 30 วันแบบเลื่อน,
> ไม่ตั้ง session inactivity timeout (Supabase แผน Free ไม่มี)
> ที่มา: security audit ทั้ง codebase 6 พ.ย. 2569 — F2 (Medium), F6 (Low), F8 (Low)
> นอกขอบเขต: F1 (storage policy), F4 (bucket limit), Data API ของ prod — user ตั้งค่าเองใน Supabase dashboard / full CSP — ลง backlog AL-19

## บริบท/ปัญหา

### F2 — cookie session ของ Supabase อ่านได้จาก JavaScript, ไม่มี Secure, อายุ 400 วัน
- `server/share/libs/supabase/server.ts:8` และ `server/share/libs/supabase/proxy.ts:12` เรียก `createServerClient()` โดยไม่ส่ง
  `cookieOptions` → ใช้ค่า default ของ `@supabase/ssr` 0.5.2
  (`node_modules/@supabase/ssr/dist/main/utils/constants.js:4`): `httpOnly: false`, ไม่มี `secure`, `sameSite: 'lax'`, `maxAge: 400 วัน`
- cookie `sb-<ref>-auth-token` เก็บทั้ง access token และ **refresh token** — XSS จุดเดียวอ่าน `document.cookie` แล้วยึดบัญชีได้ยาว
- แอปไม่มี browser Supabase client เลย (`server/share/libs/supabase/client.ts` ไม่มีใคร import, ไม่มีโค้ด client อ่าน cookie `sb-*`) → ตั้ง
  `httpOnly: true` ได้โดยไม่กระทบอะไร
- **กับดักของ 0.5.2:** `cookies.js:164-168` และ `:322-326` merge `cookieOptions` แล้ว**เขียนทับ `maxAge` กลับเป็น 400 วันเสมอ**
  (`maxAge: DEFAULT_COOKIE_OPTIONS.maxAge`) — ส่ง `maxAge` ผ่าน `cookieOptions` ไม่มีผล ต้องแก้ใน callback `setAll` ของเราเอง
  (ตอนลบ cookie library ส่ง `maxAge: 0` — ต้องคงไว้ ไม่งั้น sign-out ไม่ลบ cookie)

### F6 — token ยืนยันอีเมลดิบลง AuditLog / ErrorLog / stdout
- `server/auth/applications/verify-email/verifyEmail.usecase.ts:30,46,54` ใส่ `input: {tokenHash: command}` และ `:40` `entityId: command`
  (`command` = `token_hash` ของ Supabase ที่ใช้ `verifyOtp` ได้จริง ไม่ใช่ hash ที่ปลอดภัย)
- ด่าน redact ทั้ง 2 ชั้นไม่จับ:
    - `server/logger/logRedaction.ts` (ครอบทุก transport รวม Console/stdout) รู้จักแค่ email/ชื่อ/เบอร์/password
    - `server/logger/infrastructure/winston/prisma.winston.ts:23` `TOKEN_STRING_KEYS` มีแค่ `'token'` (ไม่ใช่ `tokenhash`)
    - `entityId` ไม่ผ่าน redactor ใดเลย
- **บั๊กแฝงที่เจอระหว่าง trace:** `prisma.winston.ts:12-21` `SENSITIVE_KEYS` มี `'refreshToken'`, `'accessToken'` (camelCase) แต่เทียบกับ
  `key.toLowerCase()` (`:54`) → **ไม่เคย match** — วันนี้ไม่มี use case ไหน log 2 key นี้ แต่ถ้ามีจะหลุดลง AuditLog
- ผลกระทบ: คนที่เข้าถึง log ได้ ยืนยันอีเมลแทนเจ้าของได้ถ้าลิงก์ยังไม่หมดอายุ (เช่น ยืนยันล้มเหลวชั่วคราว) — Low

### F8 — `axios` ไม่มีใครใช้ แต่พา `follow-redirects` (high) เข้า production
- `package.json:52` `"axios": "^1.20.0"` — `grep -rI axios` นอก `node_modules` เจอแค่ `package.json` กับ `pnpm-lock.yaml` (รวม `scripts/`,
  `prisma/`, `e2e/`, `deploy/` แล้ว)
- `pnpm audit --prod` = 1 high (`follow-redirects` ผ่าน `axios`)

## แนวทางแก้ไข

### F2 — นโยบาย cookie session (share/libs/supabase)

ไฟล์ใหม่ `server/share/libs/supabase/sessionCookie.ts` — จุดเดียวที่กำหนดนโยบาย ใช้ทั้ง `server.ts` และ `proxy.ts`:

```ts
import type {CookieOptions} from '@supabase/ssr';

// 30 วันแบบเลื่อน (sliding) — ดู "อายุ cookie" ด้านล่าง
export const SESSION_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export const sessionCookieOptions = (): CookieOptions => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
});

// @supabase/ssr 0.5.2 เขียนทับ maxAge เป็น 400 วันหลัง merge cookieOptions — บังคับที่นี่ (ลบ cookie = maxAge 0 ต้องคงไว้)
export const applySessionCookiePolicy = (options: CookieOptions = {}): CookieOptions => ({
    ...options,
    ...sessionCookieOptions(),
    maxAge: options.maxAge === 0 ? 0 : SESSION_COOKIE_MAX_AGE_SECONDS,
});
```

`server.ts` / `proxy.ts`: ส่ง `cookieOptions: sessionCookieOptions()` เข้า `createServerClient()` (API ที่ library รองรับ — flag ตรงกันตั้งแต่ต้นทาง)
และใน `setAll` ห่อ `options` ด้วย `applySessionCookiePolicy(options)` ก่อน `cookieStore.set` / `supabaseResponse.cookies.set`
(ไม่ไว้ใจ merge ของ library — นโยบายอยู่กับเราไม่ว่า library เวอร์ชันไหน)

**ทำไม `secure` เฉพาะ production** (แบบเดียวกับ cookie `active_workspace_id` ใน `workspaceSwitch.action.ts:28`):
- Chrome/Firefox ยอมรับ cookie `Secure` บน `http://localhost` แต่ **Safari/WebKit ไม่ยอมรับ** และ**ทุก browser ปฏิเสธ**บน `http://<LAN IP>`
  (เปิด dev จากมือถือทดสอบ) → `secure: true` ตายตัวทำให้ sign-in ใน dev ไม่ติด
- production (Docker standalone, Vercel staging) รันด้วย `NODE_ENV=production` และอยู่หลัง HTTPS + HSTS ทั้งหมด → ได้ `Secure` ทุกครั้ง
- `pnpm build && pnpm start` บนเครื่องผ่าน `http://localhost` จะได้ `Secure` — ใช้ได้ใน Chrome (localhost นับเป็น secure context) แต่ไม่ได้ใน Safari

**อายุ cookie — เสนอ 30 วันแบบเลื่อน (แทน 400 วัน):**
- access token (JWT) ของ Supabase หมดอายุ 1 ชม. (default `jwt_expiry`), refresh token ใช้ครั้งเดียว (rotate ทุกครั้งที่ refresh) และ**ไม่มีวันหมดอายุตามเวลา**
  ฝั่ง server (เว้นแต่เปิด session time-box / inactivity timeout ซึ่งเป็น feature แผน Pro)
- ทุก request ที่มาหลัง access token หมดอายุ `proxy.ts` (`getUser()`) จะ refresh → library เรียก `setAll` เขียน cookie ใหม่ → ได้ `maxAge` เต็ม 30 วันใหม่
  → ผู้ใช้ที่เข้าใช้อย่างน้อย 1 ครั้งใน 30 วันไม่หลุด, เครื่องที่ไม่ได้เปิดเกิน 30 วัน cookie หายเอง = ต้อง sign in ใหม่
- ทำไม 30 ไม่ใช่ 7: เจ้าของหอใช้ระบบเป็นรอบเดือน (จดมิเตอร์/ออกบิล) — 7 วันแปลว่าต้อง login ใหม่แทบทุกเดือน, 30 วันยังลดความเสี่ยงของเครื่องที่ถูกลืมได้จาก 400 วัน
  (ถ้าอยากเข้มกว่า เปลี่ยนค่าคงที่ตัวเดียวเป็น 7 วัน)
- **ข้อจำกัด:** `maxAge` คุมแค่ว่า browser เก็บ cookie นานแค่ไหน — **ไม่ revoke refresh token ฝั่ง Supabase** ถ้า token ถูกขโมยไปแล้ว ยังใช้ได้จนกว่าจะ
  sign out / เปลี่ยนรหัส (revoke ทุก session อยู่แล้ว) — การคุมอายุ session ฝั่ง server คือ inactivity timeout ใน dashboard ซึ่งเป็น feature แผน Pro
  (**ตัดสินใจ 6 พ.ย. 2569: ไม่ทำ — ใช้แผน Free**)
- ผู้ใช้เดิม: cookie เก่า (400 วัน, ไม่ HttpOnly) ถูกเขียนทับด้วยนโยบายใหม่ตอน refresh ครั้งถัดไป (ภายใน ~1 ชม. ของการใช้งาน) — ไม่ต้อง force logout

### F6 — ไม่ log token ดิบ + กันถอยหลังที่ redactor

**`server/share/libs/crypto/logHash.ts`** — เพิ่ม fingerprint แบบ keyed สำหรับค่าลับ (derive key แยก purpose จาก email hash):

```ts
const SECRET_PURPOSE = "log-secret-ref:v1";
// HMAC ตัดสั้น 12 hex — เทียบได้ว่า attempt หลายครั้งมาจากลิงก์เดียวกัน แต่ใช้ยืนยันอีเมลแทนไม่ได้ และย้อนกลับไม่ได้ถ้าไม่มี key
export function fingerprintSecretForLog(secret: string): string  // → "sr1:<12 hex>" หรือ "[redacted]" ถ้าไม่มี key
```

**`verifyEmail.usecase.ts`:**
- สำเร็จ: `entityId` = user id (เดิม), `input: {tokenRef}`
- ล้มเหลว: `entityId: tokenRef` (ไม่มี id บัญชี — ใช้ fingerprint แทนแบบเดียวกับ `hashEmailForLog` ของ sign-in), `input: {tokenRef}`,
  `replay: {input: {tokenRef}}` — replay ด้วย token ไม่มีความหมาย (ใช้ครั้งเดียว) ไม่ต้องเก็บค่าจริง

**`server/logger/logRedaction.ts`** — เพิ่มและ export `isSecretKey(name)` (เทียบแบบไม่สนตัวพิมพ์ และตัด `_`/`-` ก่อนเทียบ เช่น `ACCESS_TOKEN`):
- ลงท้ายด้วย `token`, `tokenhash`, `secret`, `signedurl` หรือเท่ากับ `apikey`, `authorization`, `cookie`
- redact **เฉพาะค่าที่เป็น string** — ตัวนับอย่าง `passwordResetToken: 1` (auth-retention) ต้องคงไว้ (มี test เดิมล็อกไว้แล้ว)

**`prisma.winston.ts`** (ด่านสำรองของ AuditLog/ErrorLog) — ใช้ `isSecretKey()` ตัวเดียวกันแทน `TOKEN_STRING_KEYS`, ลบ `refreshToken`/`accessToken`/
`secret` ที่ไม่เคย match ออกจาก `SENSITIVE_KEYS` (ครอบด้วย `isSecretKey` แล้ว)

**ข้อมูลเก่าใน dev:** แถว AuditLog/ErrorLog เดิมมี token ดิบอยู่ — token ของ Supabase ใช้ครั้งเดียวและหมดอายุภายใน 24 ชม. จึงไม่มีความเสี่ยงคงค้าง
และ job retention (B6) ลบตามอายุอยู่แล้ว → **ไม่ทำ backfill**

### F8 — ลบ axios
- `pnpm remove axios` (แก้ `package.json` + `pnpm-lock.yaml`) แล้วรัน `pnpm audit --prod` รายงานผล
- **ผล (6 พ.ย. 2569):** ไม่มี import/require ของ axios เหลือ (รวม `scripts/`, `prisma/`, `e2e/`, `deploy/`), `pnpm-lock.yaml` ไม่มี axios,
  `pnpm audit --prod` = **No known vulnerabilities found** (เดิม 1 high)

### Backlog
- เพิ่ม **AL-19** ใน `docs/backlog/backlog.md`: full CSP (ไล่ origin ของ font/รูป/analytics/Supabase ก่อน) — ด่านที่สองของ F2

## Tests

### Business rule tests

**Rule A — cookie session อ่านจาก JavaScript ไม่ได้** (`server/share/libs/supabase/sessionCookie.spec.ts`)
- `it('Rule A: every session cookie the app writes is HttpOnly, SameSite=Lax and scoped to /')`
- `it('Rule A: overrides library defaults even when the library passes httpOnly: false')`

**Rule B — Secure ใน production, dev ผ่าน http ยัง sign in ได้**
- `it('Rule B: marks session cookies Secure in production')`
- `it('Rule B: leaves Secure off outside production so http://localhost and LAN dev sign-in keep working')`

**Rule C — อายุ 30 วันแบบเลื่อน**
- `it('Rule C: caps the 400-day library lifetime to 30 days')`
- `it('Rule C: a cookie written without maxAge also gets 30 days')`

**Rule D — sign-out ยังลบ cookie ได้**
- `it('Rule D: keeps maxAge 0 on removal so sign-out (including /no-workspace) still clears the session')`

**Rule E — log ของการยืนยันอีเมลไม่มี token ดิบ** (`architecture/useCaseLogPii.spec.ts` เพิ่ม case `VerifyEmailUseCase`)
- `it.each([false, true])('Rule E: verify-email never writes the raw token to any log call (failure: %s)')`
- `server/share/libs/crypto/logHash.spec.ts` — `fingerprintSecretForLog`: รูปแบบ `sr1:<12 hex>`, ค่าเดียวกันได้ fingerprint เดียวกัน, มี key
  (ไม่ใช่ sha256 เปล่า และไม่ตรงกับ email hash), ไม่มี key → `[redacted]`
- `it('Rule E: success logs the account by user id; failure logs a token fingerprint, not the token')`
- `it('Rule E: repeated failures on the same link share one fingerprint, a different link gets another')`

**Rule F — redactor กันถอยหลัง** (`server/logger/logRedaction.spec.ts`, `server/logger/infrastructure/winston/prisma.winston.spec.ts`)
- `it('Rule F: redacts string values of token, tokenHash, secret, signedUrl, apiKey, authorization and cookie keys at any depth, case-insensitive')`
- `it('Rule F: keeps numeric counters such as passwordResetToken: 1 and non-secret ids')` (รวม `tokenRef` และ `slipPath` — ต้องไม่ถูกปิด)
- `it('Rule F: AuditLog/ErrorLog second layer redacts the same keys, including refreshToken and accessToken')`

### Wiring/plumbing tests
- `server/share/libs/supabase/server.spec.ts` (ใหม่): `it('passes the session cookie options to createServerClient')`,
  `it('writes refreshed cookies to the cookie store with the session policy applied')`
- `server/share/libs/supabase/proxy.spec.ts` (เพิ่ม): `it('passes the session cookie options to createServerClient')`,
  `it('a refreshed session cookie on the response is HttpOnly with a 30-day lifetime')`
- E2E `e2e/auth/sessionCookie.e2e-spec.ts` (ใหม่): `it('the signed-in session cookie is HttpOnly, SameSite=Lax and expires within 30 days')`,
  `it('reloading a protected page keeps the user signed in')` — ใช้ session จาก global-setup (ไม่ sign out ใน E2E เพราะ sign-out เป็น scope global
  จะ revoke session ที่ spec อื่นใช้ร่วม)

## Verification

คำสั่ง (ต้องผ่านทั้งหมด):
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build` (แล้ว `git checkout -- next-env.d.ts`), `pnpm test:e2e`
- `grep -rI axios --exclude-dir=node_modules .` ไม่เจอ, `pnpm audit --prod` รายงานผล

Manual:
| ขั้นตอน | ใครทำ | ตรวจ |
|---|---|---|
| sign in → DevTools → cookie `sb-*-auth-token` | Claude (Playwright) + E2E | HttpOnly ✓, SameSite Lax, หมดอายุ ~30 วัน, Secure ✗ บน localhost |
| reload / เปิดหลายหน้า | Claude | ยัง login อยู่ |
| refresh token จริง (ทิ้ง tab > 1 ชม. แล้วกดเมนู) | user (ถ้าต้องการ) | ไม่หลุด, cookie ถูกเขียนใหม่ด้วย flag เดิม |
| sign out | Claude (รันหลัง E2E suite จบ) | cookie หาย, กลับ `/signin` |
| ลืมรหัสผ่าน → ลิงก์ในอีเมล → ตั้งรหัสใหม่ → sign in | user (ต้องใช้กล่องอีเมล) | สำเร็จ |
| สมาชิกที่ถูกลบออกจากทุกหอ sign in / เปิด `/no-workspace` แล้ว sign out | user (ต้องมีบัญชีที่ 2) | เห็นข้อความเดิม, sign out ได้ |
| staging หลัง deploy | user | cookie มี `Secure` |
