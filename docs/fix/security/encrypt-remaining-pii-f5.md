# F5 — เข้ารหัสข้อมูลส่วนบุคคล/การเงินที่เหลือ + key ring + hash ตาราง attempt

> **Status: ✅ Implemented** — branch `fix/encrypt-remaining-pii` 6 พ.ย. 2569 (commit แล้ว — user reset DB dev+staging แล้ว จึงไม่ต้อง backfill 2 env นี้ เหลือ prod) — user approve: D1 อ่านผ่อนปรน + warn +
> verification ท้าย script + AL-20, D2 `bankName` plaintext, D3 scrub log เก่า + redactor — **ผู้ใช้ยังต้องรัน backfill เองทุก environment**
> (dev dry-run แล้ว: 55 ค่ารอย้าย — ยังไม่รันจริง) ตามขั้นตอนใน `docs/deploy/production-runbook.md` § "เข้ารหัสข้อมูลที่เหลือ (F5 backfill)"
> ที่มา: security audit 6 พ.ย. 2569 finding F5 (plaintext PII + ไม่มี key rotation) — ทำก่อน launch ตอนยังไม่มีลูกค้า

## บริบท/ปัญหา

ตอนนี้เข้ารหัสแค่ `Profile.firstName/lastName/phone` (`server/share/libs/crypto/piiCipher.ts`, AES-256-GCM, รูปแบบ
`v1.<iv>.<tag>.<ct>`, key ตัวเดียว `PROFILE_PII_ENCRYPTION_KEY`) — ข้อมูลต่อไปนี้ยังเป็น plaintext ใน DB:

| ตาราง | field | ที่อ่าน/เขียน (จุดเดียว) |
|---|---|---|
| `billing.PaymentMethod` | `accountName`, `accountNumber`, `promptPayId`, `qrPayload` | `server/billing/infrastructure/prisma/paymentMethod.prisma.repository.ts:79-123` (`toDomain`/`toPersistence`) |
| `tenant.WorkSpaces` | `address`, `mobile`, `phone` | `server/tenant/infrastructure/prisma/workSpace.prisma.repository.ts:97-140` |
| `users.PlatformPaymentSetting` | `accountName`, `accountNumber`, `promptPayId` | `server/platformAdmin/infrastructure/prisma/platformPaymentSetting.prisma.repository.ts:18-29` |
| `logger.AuthAttempt` | `key` (`email:<อีเมล>`, `ip:<ip>`, `email+ip:<อีเมล>\|<ip>`) | `server/auth/infrastructure/prisma/authAttempt.prisma.repository.ts`, key สร้างที่ `server/auth/domain/services/authRateLimit.service.ts:108-118` |
| `logger.PasswordResetAttempt` | `email` | `server/auth/infrastructure/prisma/passwordResetAttempt.prisma.repository.ts` |

ปัญหาเพิ่มที่เจอระหว่าง trace (ต้องแก้ด้วย ไม่งั้นเข้ารหัสคอลัมน์ไปก็ยังมีสำเนา plaintext):

- **AuditLog เก็บสำเนา plaintext 365 วัน** (`AUDIT_LOG_RETENTION_DAYS`) — `paymentMethodCreate/Update.usecase.ts` log `input: command` +
  `after: result.toJSON()` (มีเลขบัญชี/PromptPay/QR payload ครบ), `workSpaceProfileUpdate.usecase.ts` log `address` — redactor
  (`server/logger/logRedaction.ts`) ปิดแค่ `phone`/`mobile`/ชื่อ ไม่ปิด field เหล่านี้ (`PlatformPaymentSettingUpdate` log แค่
  `changedFields` — ไม่มีปัญหา) — ErrorLog `replay.input` ก็เช่นกัน (เก็บ 90 วัน)
- key ตัวเดียวทำทั้งเข้ารหัส (ใช้ key ดิบเป็น AES key) และเป็นรากของ hash ทุกตัว (`logHash.ts`, `derivedKey.ts` → trial claim) — ถ้าวันหนึ่ง
  rotate key เข้ารหัสแบบตรงๆ hash ที่ต้องคงที่ (trial claim ถาวร, rate limit) จะเปลี่ยนตามทั้งหมด

### ค้นหา/กรองด้วย field ที่จะเข้ารหัส — ตรวจแล้ว **ไม่มี**

- `PaymentMethod` list กรองด้วย `PaymentMethodFilterSchema` = `workSpaceId`/`type`/`label` เท่านั้น (`paymentMethod.dto.ts:48-52`), เรียงด้วย
  `sortOrder` — ไม่มี where/orderBy/unique ที่ field บัญชี
- `WorkSpaces` หาด้วย `id`/`tenantId` เท่านั้น; `PlatformPaymentSetting` แถวเดียว `id = 'default'`
- `AuthAttempt` หาด้วย `scope` + `key` แบบเท่ากัน + `createdAt` (index `[scope, key, createdAt]`) — HMAC แบบ deterministic เทียบเท่ากันได้เหมือนเดิม;
  `PasswordResetAttempt` หาด้วย `email` เท่ากัน + `createdAt` — เช่นกัน
- ไม่มี `$queryRaw`/raw SQL แตะ field เหล่านี้, ไม่มี unique constraint บน field เหล่านี้

### Client ได้อะไร

QR สร้างฝั่ง client (`app/(dashboard)/(protected)/billing/components/paymentQr.ts`, `TenantInvoice.tsx`,
`app/(dashboard)/settings/plan/components/PlatformPaymentChannel.tsx`) จาก `promptPayId`/`qrPayload` — ค่า plaintext ต้องไปถึง client อยู่แล้ว
(ผู้จ่ายต้องเห็นเลขบัญชี/สแกน QR) — แผนนี้ถอดรหัสใน repository (`toDomain`) จึง entity/DTO/action ทุกตัวได้ plaintext เหมือนเดิม **ciphertext และ
key ไม่ออกจาก server** (ไม่มี action ตัวไหนอ่าน Prisma row ตรง)

### คอลัมน์ — **ไม่ต้องมี schema migration**

ทุก field ที่เข้ารหัสเป็น `String` = Postgres `text` (ไม่จำกัดยาว) — ciphertext ยาว ~1.4 เท่าของ plaintext + ~70 ตัวอักษร เก็บได้;
hash ของ attempt `ak1:<64 hex>` = 68 ตัว < `VarChar(255)`/`VarChar(320)` — งานนี้มีแค่ **data migration (script)** ไม่มี `make migrate-create`

## แนวทางแก้ไข

### 1. รูปแบบ ciphertext v2 + key ring — `server/share/libs/crypto/piiCipher.ts`

```
v1.<iv>.<tag>.<ct>               ← เดิม (Profile) — AES key = PROFILE_PII_ENCRYPTION_KEY ดิบ — อ่านได้ตลอด ไม่เขียนใหม่
v2.<keyId>.<iv>.<tag>.<ct>       ← ใหม่ — AES key = HKDF-SHA256(ring[keyId], info "pii-encrypt:v2", 32 bytes)
```

- **Key ring จาก env** (ทั้งสองตัว optional — วันนี้ไม่ต้องตั้งอะไรเพิ่ม):
    - `k1` = `PROFILE_PII_ENCRYPTION_KEY` เสมอ (ชื่อจองไว้)
    - `PII_ENCRYPTION_KEYS` = `k2:<base64>,k3:<base64>` — key เพิ่มตอน rotate
    - `PII_ENCRYPTION_KEY_ID` = id ที่ใช้เข้ารหัสตอนนี้ (default `k1`)
- `encryptPII(plain)` → `v2.<currentId>....` เสมอ (รวม Profile ที่เขียนใหม่ — Profile แถวเดิมยังเป็น v1 อ่านได้ปกติ)
- `decryptPII(cipher)` → v1 ใช้ `PROFILE_PII_ENCRYPTION_KEY` ดิบ; v2 หา `keyId` ใน ring — ไม่เจอ → `PiiEncryptionKeyUnknownError` (ข้อความเป็น code คงที่ ไม่มี id/ค่า key);
  tag ไม่ตรง → `PiiDecryptionFailedError` เหมือนเดิม
- `isEncryptedPII(value)` เช็ค**รูปแบบเต็ม** (regex ของ v1/v2 ทั้งก้อน) ไม่ใช่แค่ prefix
- `readPII(value, {table, field})` (`server/share/libs/crypto/piiField.ts` — สำหรับ field ใหม่เท่านั้น) — `null`/`""` → `null`; ตรงรูปแบบ ciphertext → decrypt
  (ผิดแล้ว throw); **ไม่ตรงรูปแบบ → คืนค่าเดิม (แถวเก่าที่ยังไม่ backfill) + `logger.warn` event `pii.plaintext_read` มีแค่ `table`/`field`** (stdout JSON —
  PrismaTransport ไม่เก็บระดับ warn) — D1
- `writePII(value: string | null | undefined)` — null/undefined/"" → `null` (ไม่เข้ารหัสค่าว่าง เหมือน `phone` ของ Profile); นอกนั้น `encryptPII`
- `server/share/dto/env.schema.ts` — ตรวจ `PII_ENCRYPTION_KEYS` (id `^[a-z0-9]{1,16}$`, ห้ามใช้ `k1`, id ไม่ซ้ำ, base64 ถอดได้ 32 bytes) และ
  `PII_ENCRYPTION_KEY_ID` ต้องมีใน ring — ข้อความ error บอกแค่ id/ตำแหน่ง ไม่พิมพ์ค่า

### 2. แยก key เข้ารหัสกับ key hash — **ใช้ subkey ที่ derive (ไม่เพิ่ม env ใหม่)**

| | ใช้อะไร |
|---|---|
| เข้ารหัส v2 | `HKDF(ring[currentId], "pii-encrypt:v2")` — **rotate ได้** |
| hash ทุกตัว (log email `eh1`, secret `sr1`, trial claim, attempt `ak1` ใหม่) | `HMAC(PROFILE_PII_ENCRYPTION_KEY, "<purpose>")` เหมือนเดิม — **ไม่ rotate ตาม key เข้ารหัส** |

เหตุผล:
- hash ต้อง deterministic และคงที่ข้ามเวลา (trial claim เป็นตารางถาวร ใช้กันสมัคร trial ซ้ำ; rate limit; การเทียบ log) — ถ้าผูกกับ key เข้ารหัสปัจจุบัน
  rotate ครั้งเดียว trial claim ทั้งหมดใช้ไม่ได้ ผูก hash ไว้กับราก `k1` ที่ไม่ rotate จึงถูกต้อง
- key เข้ารหัส v2 กับ key hash เป็นคนละค่ากันด้วย derivation ที่ label ต่างกัน (HKDF info vs HMAC purpose) — รู้ key ตัวหนึ่งย้อนหาอีกตัวไม่ได้ —
  แม้วันนี้ ring มีแค่ `k1` ก็ไม่ใช้ key ดิบตัวเดียวกันทั้งสองงานอีก (v1 เดิมเป็นข้อยกเว้นที่อ่านอย่างเดียว)
- ทางเลือก env ใหม่ `PII_HASH_KEY`: hash ทุกตัวเปลี่ยนวันนี้ (trial claim เดิมใช้ไม่ได้, ต้องคำนวณใหม่จาก email) + secret เพิ่มอีกตัวที่ต้อง backup
  — ไม่ได้ความปลอดภัยเพิ่มจริงเพราะทั้งคู่อยู่ใน env เดียวกันบนเครื่องเดียวกัน
- ข้อผูกมัด: **ห้ามลบ `PROFILE_PII_ENCRYPTION_KEY` ออกจาก env ตลอดไป** (เป็นราก hash + ถอด v1) — บันทึกใน runbook

ใหม่ใน `logHash.ts`: `hashAttemptKey(value)` = `ak1:` + HMAC-SHA256 hex เต็ม 64 ตัว (subkey `HMAC(k1, "auth-attempt-key:v1")`) —
ไม่ตัดสั้นเพราะใช้เป็น key นับจริง (กัน counter ชนกัน) — key ใช้ไม่ได้ → throw (แบบ `derivedKey` ไม่ใช่แบบ log)

### 3. Backend — แต่ละ domain (เปลี่ยนแค่ infrastructure, entity/orchestrator/DTO ไม่แตะ)

- **billing** `PaymentMethodPrismaRepository` — `toPersistence`: `writePII` 4 field; `toDomain`: `readPII` 4 field — `bankName` (ชื่อธนาคาร
  พิมพ์เอง เช่น "ธนาคารกสิกรไทย" — ไม่ใช่ข้อมูลส่วนบุคคล), `label`, `qrImage*` คง plaintext
- **tenant** `WorkSpacePrismaRepository` — `address`/`mobile`/`phone` ผ่าน `writePII`/`readPII` (`name`/`description` คง plaintext — แสดงทั่วไป)
- **platformAdmin** `PlatformPaymentSettingPrismaRepository` — `save()` เข้ารหัส 3 field ก่อน upsert, `find()`/ผลของ `save()` ถอดรหัส
  (`bankName`/`lineOaUrl` คง plaintext) — `PlatformAdminPublicService.findPaymentSetting()` ได้ plaintext เหมือนเดิม
- **auth** `AuthAttemptPrismaRepository` / `PasswordResetAttemptPrismaRepository` — รับ `hash: (value: string) => string` ผ่าน constructor
  (default `hashAttemptKey` — container ไม่ต้องแก้) แล้ว hash ใน `count`/`record`/`clear` และ `countRecentAttempts`/`recordAttempt` —
  `PasswordResetAttempt.email` = `hashAttemptKey("email:" + trim+lowercase)` — `AuthRateLimitPolicy` (domain) ไม่เปลี่ยน, `scope` คง plaintext

### 4. Logger — `server/logger/logRedaction.ts`

`isEncryptedFieldKey()`: `accountname`, `accountnumber`, `promptpayid`, `qrpayload`, `address`, **`mobile`** (เทียบชื่อ key ทั้งคำ — `ipAddress` ไม่โดน) →
`[redacted]` ทั้งใน `redactForLog` (ครอบทุก transport ผ่าน `logging.helper`) และด่านสำรอง `PrismaTransport.sanitizeSensitive` — backfill ใช้ฟังก์ชันเดียวกัน scrub log เก่า
- **พบระหว่าง implement:** `mobile` ไม่เคยอยู่ใน redactor ชั้นแรก — `WorkSpaceUpdate`/`WorkSpaceProfileUpdate` log เบอร์มือถือเต็มลง stdout (ชั้น AuditLog ปิดแค่บางส่วน
  `089123****`) — test Rule I จับได้ จึงเพิ่ม `mobile` (ปิดทั้งค่าในทั้งสองชั้น)

### 5. Data migration — `scripts/backfill-encrypt-remaining-pii.ts` (ผู้ใช้รันเอง)

```
pnpm exec tsx scripts/backfill-encrypt-remaining-pii.ts --dry-run   # พิมพ์จำนวนเท่านั้น ไม่เขียน
pnpm exec tsx scripts/backfill-encrypt-remaining-pii.ts             # เขียนจริง
```

- ทุกตาราง (รวมแถว soft-deleted) อ่านเป็น batch 500 แถวแบบ keyset ตาม id — encrypt ใช้ `updateMany` (ไม่แตะ `updatedAt`):
    - `PaymentMethod`/`WorkSpaces`/`PlatformPaymentSetting` — field ที่ไม่ใช่ ciphertext (`!isEncryptedPII`) และไม่ว่าง → `encryptPII`; ที่เป็น v1/v2 แล้วข้าม
    - `AuthAttempt.key` / `PasswordResetAttempt.email` ที่ยังไม่ขึ้นต้น `ak1:` → **hash ทับ** (มี plaintext อยู่แล้ว จึงคำนวณ hash ได้ — limit ที่กำลังนับอยู่ไม่หาย)
    - `AuditLog` และ `ErrorLog` **ทุกแถว** (ไม่กรอง entityType — ErrorLog ของ use case เหล่านี้ใช้ domain เป็น entityType และ field อาจอยู่ใน log ของ
      action อื่น) — เดิน JSON ของ `input`/`result`/`before`/`after`/`metadata`/`replay` แล้วแทน key ในข้อ 4 ด้วย `[redacted]` — update เฉพาะแถวที่เปลี่ยน
- **verification pass ท้ายทุกการรัน** (D1): อ่าน DB ใหม่ นับค่าที่ยังเหลือต่อตาราง/field (ไม่ใช่ ciphertext / ไม่ใช่ hash / ยังไม่ redact) — รันจริงแล้วไม่เป็น 0 → exit code 1
- update ทีละแถว เฉพาะ field ที่เปลี่ยน → idempotent: รันรอบสองได้ 0 ทุกตาราง, หยุดกลางทางแล้วรันใหม่ได้
- output: จำนวนต่อตาราง (`scanned`/`changed`/`skipped`) เท่านั้น — ไม่พิมพ์ค่า, id หรือ key
- logic แยกเป็นฟังก์ชัน pure ใน `scripts/pii-backfill/planRowUpdate.ts` (test ได้) script เป็นแค่ loop + Prisma
- ต้องรันด้วย env ของ environment นั้น (`DATABASE_URL` + `PROFILE_PII_ENCRYPTION_KEY` ของ dev/staging/prod เอง) — **key ผิด environment = ข้อมูลเข้ารหัสด้วย key
  ที่ server อ่านไม่ได้** → script ตรวจก่อนเริ่ม: ถ้ามี Profile v1 อยู่ ต้องถอดได้ 1 แถว ไม่งั้นหยุด (กันรันผิด key)

ลำดับต่อ environment (รายละเอียด + pg_dump ก่อนรันบน prod อยู่ใน runbook): deploy โค้ด → `--dry-run` → รันจริง → verification = 0 → ตรวจหน้าใบแจ้งหนี้/QR/ตั้งค่าด้วยมือ

### 6. ขั้นตอน rotate key (บันทึกแล้วใน `docs/deploy/production-runbook.md` § "Rotate key เข้ารหัส PII" — job rewrap ไม่อยู่ในงานนี้)

1. `openssl rand -base64 32` → เก็บใน Bitwarden **ก่อน**ใส่ env
2. เพิ่ม `PII_ENCRYPTION_KEYS=k2:<ใหม่>` (ถ้ามีอยู่แล้วต่อท้ายด้วย `,`) และ `PII_ENCRYPTION_KEY_ID=k2` → deploy
3. ผล: เขียนใหม่ทั้งหมดเป็น `v2.k2.…`, ของเดิม (v1, `v2.k1.…`) ยังอ่านได้ — hash ไม่เปลี่ยน
4. เลิกใช้ key เก่าได้ก็ต่อเมื่อมี job rewrap (งานอนาคต: ถอด → เข้ารหัสด้วย current → นับแถวที่เหลือ key เก่า = 0) แล้วเท่านั้น
5. **`k1` (`PROFILE_PII_ENCRYPTION_KEY`) ห้ามลบเสมอ** — ราก hash; ถ้า `k1` รั่วจริง: rotate key เข้ารหัสตามข้างบน + เปลี่ยน hash root เป็นงานแยก (trial claim/rate limit reset)

### Frontend

ไม่แก้ — entity/DTO/action คืน plaintext เหมือนเดิม

## ข้อตัดสินใจ (user approve 6 พ.ย. 2569)

- **D1 — อ่านผ่อนปรน:** ค่าที่ไม่ใช่ ciphertext คืนค่าเดิม + warn (ไม่มีค่า) + script จบด้วย verification ต่อตาราง/field + backlog **AL-20** เปลี่ยนเป็น strict
  เมื่อ backfill ครบทุก environment
- **D2 — `bankName` คง plaintext** (ชื่อธนาคาร)
- **D3 — scrub AuditLog/ErrorLog เก่า** + เพิ่ม key ใน redactor ทั้งสองชั้น
- นอกขอบเขต → backlog: **AL-21** `AuditLog.actorName` (ชื่อจริง 365 วัน), **AL-22** `PaymentMethod.label` (พิมพ์อิสระ อาจมีชื่อ)
- runbook: สำรอง `PROFILE_PII_ENCRYPTION_KEY` นอก server, key ต่าง environment, `pg_dump` ก่อนรันบน prod, ลำดับ deploy → dry-run → run → verify 0 → ตรวจด้วยมือ

## Tests

### Business rule tests

- **Rule A — เข้ารหัสแบบมี key id** (`piiCipher.spec.ts`)
    - `it('encrypts as v2 tagged with the current key id and round-trips')`
    - `it('uses a fresh IV so the same value encrypts differently each time')`
- **Rule B — Profile ciphertext เดิมยังอ่านได้**
    - `it('decrypts a v1 ciphertext produced by the previous format')` (fixture สร้างด้วยอัลกอริทึม v1 ใน test, key สุ่ม)
- **Rule C — key ring**
    - `it('decrypts values written with an older key after the current key id changes')`
    - `it('fails with an unknown-key error that never contains a key value')`, `it('fails when the current key id is not in the ring')`,
      `it('rejects a malformed ring entry or an attempt to redefine k1')`
    - `it('fails when the ciphertext or key id was tampered with')`
- **Rule D — key เข้ารหัสแยกจาก key hash**
    - `it('does not use the raw root key or a hash subkey as the v2 encryption key')`
    - `it('keeps email and attempt hashes unchanged when the encryption key rotates')`
- **Rule E — ไม่มี plaintext ลง DB** (`*.prisma.repository.int-spec.ts` ของ PaymentMethod, WorkSpace, PlatformPaymentSetting — อ่าน raw row เทียบ)
    - `it('stores account name, account number, PromptPay id and QR payload encrypted and reads them back as plaintext')`
    - `it('stores workspace address, mobile and phone encrypted')`
    - `it('stores the platform payment account fields encrypted and leaves bank name and LINE URL readable')`
    - `it('keeps empty optional fields as null rather than encrypting them')`
- **Rule F — rate limit ยังทำงานกับ key ที่ hash** (`authAttempt`/`passwordResetAttempt` int-spec + unit)
    - `it('counts attempts for the same email regardless of case after hashing')`
    - `it('never stores a raw email or IP in AuthAttempt.key or PasswordResetAttempt.email')`
    - `it('clears only the hashed pair key, not the IP counter')`
- **Rule G — แถวเก่าก่อน backfill** (`piiField.spec.ts`)
    - `it('returns a legacy plaintext value unchanged')`, `it('warns with the table and field only — never the value — when it reads plaintext')`,
      `it('still throws on a value that looks like ciphertext but fails to decrypt')` + int-spec `reads a legacy plaintext row (before backfill) unchanged`
      ของทั้งสามตาราง
- **Rule H — backfill idempotent + dry-run** (`scripts/pii-backfill/planRowUpdate.spec.ts`)
    - `it('encrypts only plaintext fields and skips v1/v2 values')`, `it('hashes only attempt keys without the ak1 prefix')`
    - `it('plans zero changes for rows already migrated')`, `it('redacts payment and address keys inside audit JSON')`
    - dry-run ของ runner ไม่มี unit test (script ผูกกับ `prisma` ตัวกลาง) — ตรวจโดยรัน `--dry-run` บน dev: อ่านอย่างเดียว พิมพ์แค่จำนวน
- **Rule I — log ไม่มีข้อมูลบัญชี/ที่อยู่** (`logRedaction.spec.ts`, `architecture/useCaseLogPii.spec.ts`)
    - `it('redacts account name, account number, PromptPay id, QR payload and address')`, `it('does not redact ipAddress')`
    - `architecture/useCaseLogPii.spec.ts`: `PaymentMethodCreate/Update/Delete`, `WorkSpaceProfileUpdate`, `WorkSpaceUpdate` ไม่ log บัญชี/PromptPay/QR/
      ที่อยู่/เบอร์ ทั้งสำเร็จและล้มเหลว
    - `prisma.winston.spec.ts`: ด่านสำรองของ AuditLog/ErrorLog redact field เดียวกัน

### Wiring/plumbing tests

- `env.schema.spec.ts` — ring ถูกต้องผ่าน; id ซ้ำ/`k1`/base64 ผิด/current ไม่อยู่ใน ring ไม่ผ่าน และข้อความไม่มีค่า key
- repository ของ attempt ใช้ `hashAttemptKey` เป็น default (int-spec ยิงผ่าน constructor เดียวกับ container)
- `PlatformAdminPublicService.findPaymentSetting()` คืน plaintext
- E2E เดิม (billing invoice print/QR, settings payment methods, plan purchase) ผ่าน — seed E2E (`prisma/seed-e2e-workspace.ts`) เข้ารหัส payment method เอง

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e`
- ผู้ใช้รันบน dev: `--dry-run` → รันจริง → `--dry-run` (changed = 0) แล้วเปิด:
    - ใบแจ้งหนี้ (พิมพ์/แชร์) — QR PromptPay ใส่ยอด + QR ธนาคาร สแกนได้
    - ตั้งค่า → ช่องทางชำระเงิน แสดง/แก้ไขได้; ตั้งค่าหอพัก (ที่อยู่/เบอร์) แสดง/แก้ไขได้
    - admin → payment settings แสดง/แก้ไขได้; หน้าซื้อแผนเห็นบัญชี/QR ของ platform
    - sign-in ผิด 5 ครั้งโดนล็อก, ลืมรหัสผ่านโดนจำกัด, สมัครซ้ำโดนจำกัด
- ทำซ้ำบน staging แล้ว prod
