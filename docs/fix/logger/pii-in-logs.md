# ข้อมูลส่วนบุคคล (PII) หลุดลง AuditLog / error log

> **สถานะ:** ✅ Implemented (2026-10-03) — เหลือ manual verification + review ของผู้ใช้ก่อน commit — branch `fix/logger/pii-in-logs` แตกจาก `develop`
>
> ผู้ใช้เลือก (2026-10-03): ตอนที่ยังไม่มี id ให้ log **hash ของอีเมล** (เทียบกันได้ว่า attempt ไหนเป็นบัญชีเดียวกัน) ไม่ใช่ตัดทิ้ง

## บริบท/ปัญหา

CLAUDE.md (กติกา log ของ UseCase) ห้ามใส่ PII/secret (ชื่อ, อีเมล, signed URL) ใน log ทั้ง `AuditLog` และ debug — แต่มีเครื่องมือคุมเฉพาะ
read use case (`architecture/readUseCaseLogging.spec.ts` ไม่ได้ตรวจเนื้อหา) — ตรวจ `server/*/applications/**/*.usecase.ts` แล้วพบ 8 ตัวที่ log อีเมล:

| use case | log อะไร | มี id ให้ใช้แทนไหม |
|---|---|---|
| `auth/signin-email/signInEmail.usecase.ts` | `entityId`/`after`/`input` = email (สำเร็จและล้มเหลว) | ไม่มี (orchestrator คืน void) |
| `auth/sigup-email/signupEmail.usecase.ts` | `after`/`input` = email, `entityId` = email ตอนล้มเหลว | สำเร็จ: user id, ล้มเหลว: ไม่มี |
| `auth/forgot-password/forgotPassword.usecase.ts` | `entityId`/`input` = email | ไม่มี |
| `auth/password-change/passwordChange.usecase.ts` | `entityId`/`after`/`input` = email | มี `audit.actorId` |
| `auth/account-create/accountCreate.usecase.ts` | `input` = email, `replay.input` = command ทั้งก้อน | สำเร็จ: `result.id` |
| `auth/account-invite-email/accountInviteEmail.usecase.ts` | `input` = email | มี `command.userId` |
| `users/profile-create/profileCreate.usecase.ts` | `input`/`replay` = email | มี `command.id` |
| `users/profile-find-by-email/profileFindByEmail.usecase.ts` | `input`/`replay` = command (อีเมล) | ไม่มี |

- log ทุกตัวผ่าน `server/logger/logging.helper.ts` (`logAuditSuccess`/`logReadSuccess`/`logAuditFail` → `buildAuditPayload`, `logError` → `replay`)
  — ตรวจแล้วไม่มี use case ไหนเรียก `logger.*` ตรงพร้อม PII (มีที่เดียวใน `signupEmail.usecase.ts` ที่ log แค่ `id`)
- **ยังไม่ปล่อย production** — dev DB ไม่มีข้อมูลจริง (`AuditLog` เก่าใน dev ไม่ต้อง backfill)
- มี key อยู่แล้ว: `PROFILE_PII_ENCRYPTION_KEY` (`server/share/libs/crypto/piiCipher.ts`) — ไม่อยากเพิ่ม env ใหม่ให้ต้องดูแล

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| hash แบบไหน | **HMAC-SHA256** (ไม่ใช่ SHA-256 เปล่า — อีเมลเดาได้ ถ้าไม่มี key ใครก็ไล่ hash เทียบได้) ด้วย key ที่ derive จาก `PROFILE_PII_ENCRYPTION_KEY` + label แยกจุดประสงค์ (`"log-email-hash:v1"`) — ไม่เพิ่ม env ใหม่ — normalize อีเมล (trim + lowercase) ก่อน hash ผลลัพธ์ `eh1:<16 hex>` |
| ตรงไหนแปลง | **2 ชั้น:** (1) แก้ 8 use case ให้ log id ที่มี หรือ `hashEmailForLog()` (2) **sanitizer กลาง** ใน `logging.helper.ts` ที่ไล่ทุก payload (`input`/`result`/`before`/`after`/`metadata`/`replay`) — key `email` → hash, `firstName`/`lastName`/`phone`/`password` → `"[redacted]"` — กันของใหม่ที่ลืมทำ |
| `entityId` (เป็น string ไม่มี key ให้ sanitizer รู้) | architecture test สแกนไฟล์ use case: ห้าม `entityId: <อะไรก็ตาม>.email`/`firstName`/`lastName`/`phone` |
| key หาย/ผิด | การ log ต้องไม่ล้ม — `hashEmailForLog` คืน `"[redacted]"` แทนการ throw |

## แนวทางแก้ไข

### 1. `server/share/libs/crypto/logHash.ts` (ใหม่)

```ts
// HMAC-SHA256 ด้วย key ที่ derive จาก PROFILE_PII_ENCRYPTION_KEY (label แยกจุดประสงค์) — เทียบ attempt ของบัญชีเดียวกันได้ ย้อนกลับไม่ได้
export function hashEmailForLog(email: string): string   // "eh1:<16 hex>" หรือ "[redacted]" ถ้า key ใช้ไม่ได้
```

### 2. sanitizer กลาง — `server/logger/logRedaction.ts` (ใหม่) + ใช้ใน `logging.helper.ts`

- `redactForLog(value)` ไล่ object/array ทุกชั้น (กัน cycle), คืนสำเนา ไม่แก้ object เดิม — `email` (ไม่สนตัวพิมพ์) → `hashEmailForLog`,
  `firstName`/`lastName`/`phone`/`password` → `"[redacted]"`
- `buildAuditPayload` ผ่าน `input`/`result`/`before`/`after`/`metadata`, `logError` ผ่าน `replay`

### 3. use case 8 ตัว — log id ที่มี ไม่ส่งอีเมล

| use case | `entityId` | `input`/`after`/`replay` |
|---|---|---|
| signInEmail | `hashEmailForLog(email)` | `{emailHash}` |
| signupEmail | สำเร็จ: user id, ล้มเหลว: hash | `{emailHash}` |
| forgotPassword | hash | `{emailHash}` |
| passwordChange | `audit.actorId` | ไม่มีอีเมล |
| accountCreate | `result.id` (เดิม) | `{emailHash}`, `replay` ไม่ส่ง command ทั้งก้อน |
| accountInviteEmail | `userId` (เดิม) | `{userId}` |
| profileCreate | `command.id` | `{id}` |
| profileFindByEmail | — | `{emailHash}` |

### 4. CLAUDE.md

- กติกา log: เพิ่มว่า log ผ่าน helper จะถูก redact อัตโนมัติ แต่ use case ต้องใช้ id ก่อน, ยังไม่มี id → `hashEmailForLog()` และคุมด้วย
  `architecture/logPii.spec.ts`

## Tests

### Business rule tests

- **Rule A — อีเมล/ชื่อ/เบอร์โทรไม่ลง log เป็น plaintext เลย** (`logging.helper.spec.ts`):
  `it('hashes emails and redacts names, phone and password at any depth of every audit payload field')`,
  `it('redacts the replay of an error log')`, `it('does not change the object the caller passed in')`
- **Rule B — attempt ของบัญชีเดียวกันเทียบกันได้ แต่ย้อนกลับเป็นอีเมลไม่ได้** (`logHash.spec.ts`):
  `it('gives the same hash for the same email regardless of case and spaces')`, `it('gives different hashes for different emails')`,
  `it('is keyed — not a plain SHA-256 of the email')`, `it('does not contain the email')`
- **Rule C — ใช้ id ที่มีอยู่ก่อนเสมอ** (spec ของ use case ที่แก้): passwordChange ใช้ `actorId`, signup สำเร็จใช้ user id, profileCreate ใช้ `command.id`
  — `it('logs the account by id and never the email')`; sign-in/forgot-password: `it('logs the email hash, the same on success and failure')`
- **Rule D — การ log ไม่ทำให้ request ล้ม** — `it('returns a redacted marker instead of throwing when the key is missing')`
- **Rule E — กันกลับมา** — `architecture/logPii.spec.ts`: `it('no use case passes an email, name or phone as entityId')`
  (+ test ของตัวตรวจเองว่าจับกรณีผิดได้) และ `it('every use case log goes through the redacting helpers')` (ห้าม `logger.info/error/warn/debug`
  ตรงใน `*.usecase.ts` ยกเว้นที่ไม่มี payload PII — ไล่แก้ที่ `signupEmail.usecase.ts` ให้ใช้ helper)

### Wiring/plumbing tests

- spec เดิมของ 8 use case ที่ assert อีเมลใน log — แก้ให้ assert id/hash แทน

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test` (ไม่มี schema/migration)
2. `pnpm test:e2e` (warm `pnpm dev` ก่อน)
3. Manual: ล็อกอินผิด 2 ครั้งด้วยอีเมลเดียวกัน (ตัวพิมพ์ต่างกัน) → `AuditLog` 2 แถวมี `entityId` เดียวกันแบบ `eh1:…` ไม่มีอีเมล — สมัคร/ลืมรหัสผ่าน/
   เปลี่ยนรหัสผ่าน/เชิญผู้ใช้ → ไม่มีอีเมลหรือชื่อใน `AuditLog` และ console log

## ผลการ implement

ทำครบตามแผน + เพิ่ม 2 จุดที่เจอระหว่าง implement/verify:
- **`fullName`** อยู่ในรายการ redact ด้วย — `ProfileCreateUseCase` log ผลลัพธ์ `{id, fullName}` (test Rule C จับได้) — `name` เฉยๆ **ไม่** redact
  เพราะชื่อห้อง/หอพัก/รายการบิลใช้ key นี้และไม่ใช่ข้อมูลส่วนบุคคล
- **Next.js 16 server function logging** — ตอนรัน E2E แล้วตรวจ log ของ dev server พบบรรทัดที่ Next.js เอง (ไม่ใช่ logger ของแอป) พิมพ์ argument ของ
  server action ลง terminal: `signInEmailAction({"email":…,"password":…})` — **รหัสผ่านด้วย** — เป็นค่าเริ่มต้นของ Next 16
  (`logging.serverFunctions` default `true`) → ปิดใน `next.config.mjs` + test ใน `architecture/logPii.spec.ts`

ไฟล์หลัก: `server/share/libs/crypto/logHash.ts` (`hashEmailForLog` — HMAC-SHA256, key derive จาก `PROFILE_PII_ENCRYPTION_KEY` + label,
`eh1:<16 hex>`, key ใช้ไม่ได้ → `[redacted]`), `server/logger/logRedaction.ts` (`redactForLog` — copy ทุกชั้น กัน cycle คง `Date`),
`logging.helper.ts` (redact `input`/`result`/`before`/`after`/`metadata`/`replay`), use case 8 ตัวตามตาราง (signup เลิก `logger.info` ตรง),
`architecture/logPii.ts` + spec (Rule E + config), `architecture/useCaseLogPii.spec.ts` (Rule C — 8 use case × สำเร็จ/ล้มเหลว), CLAUDE.md

**TDD:** red ก่อนแก้ — hash 5 (โมดูลยังไม่มี), sanitizer 2, Rule E (ชี้ 4 use case ที่ใช้อีเมลเป็น `entityId` + signup ที่เรียก logger ตรง), Rule C 8,
config 1 → green

**ผล:** `tsc --noEmit` 0 error, `pnpm test` 382 files / 2163 tests ผ่าน, `pnpm lint` 0 error, `pnpm test:int` 39/39, `pnpm test:e2e` 13 passed,
1 skipped — log ของ dev server ตลอด E2E: อีเมล 0, รหัสผ่าน 0, sign-in ของบัญชีทดสอบ 6 ครั้งได้ `eh1:…` ค่าเดียวกันทั้งหมด

**ยังเหลือ:** manual (Verification ขั้น 3) — ผู้ใช้ — `AuditLog` เก่าใน dev DB ยังมีอีเมลอยู่ (ไม่ใช่ข้อมูลจริง) ลบได้ตามสะดวก

