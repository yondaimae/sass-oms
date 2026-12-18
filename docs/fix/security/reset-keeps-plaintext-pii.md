# Reset staging/dev ทิ้ง PII เป็น plaintext ในแถวที่เก็บไว้

> **Status:** ✅ Implemented (branch `fix/seed-encrypted-pii`) — รอ user รัน reset/dry-run ยืนยันบน dev

## บริบท/ปัญหา

หลัง F5 (`docs/fix/security/encrypt-remaining-pii-f5.md`) repository เข้ารหัส field ของ `PaymentMethod`, `WorkSpaces` (address/mobile/phone)
และ `PlatformPaymentSetting` ด้วย `writePII` (v2) แล้ว แต่หลัง reset `make backfill-pii ENV=<env>` (dry-run) ยังเจอ plaintext

trace จากโค้ดจริง:

- `prisma/seed.ts` **ไม่ได้เขียน** field เหล่านี้เลย (เขียนแค่ plan/feature/permission/role/menu) — `prisma/seed-e2e-workspace.ts` เข้ารหัสด้วย
  `encryptPII` อยู่แล้ว
- `scripts/staging/reset-staging-data.ts` **เก็บแถวเดิมไว้ตามที่เป็น**:
  - `PlatformPaymentSetting` อยู่ใน `KEEP_ALWAYS` (ทั้ง 2 scope) — แถวที่ admin กรอกก่อน F5 ยังเป็น plaintext
  - `WorkSpaces` ของ platform admin อยู่ใน `PARTIAL_TABLES` (scope=customer) — address/mobile/phone เดิมยังเป็น plaintext
  - `PaymentMethod` อยู่ใน `WIPE_TABLES` — ถูกล้างหมด ไม่มีปัญหา
- workflow `reset-staging.yml` ไม่ได้ส่ง key เข้ารหัส — script จึงเข้ารหัสอะไรไม่ได้

## แนวทางแก้ไข

- `scripts/pii-backfill/encryptedFields.ts` — รายการ field ที่เข้ารหัสต่อตาราง (`ENCRYPTED_PII_FIELDS`) ที่เดียว ใช้ทั้ง backfill และ reset
- `scripts/staging/resetStagingPlan.ts` — `planKeptPiiUpdates(scope, {workSpaces, platformPaymentSettings})` คืน update ต่อแถว (เข้ารหัสด้วย
  `planEncryptFields` = `encryptPII` v2 ตัวเดียวกับ `writePII` ของ repository) เฉพาะแถวที่ reset เก็บไว้ และข้ามค่าที่เข้ารหัสแล้ว (รันซ้ำได้)
- `reset-staging-data.ts`
  - อ่านแถวที่เก็บไว้และเข้ารหัส **ก่อน** เปิด transaction — key หาย/ผิดจะ throw ก่อนลบอะไร
  - ถ้ามีค่าต้องเข้ารหัสและ DB มี ciphertext อยู่แล้ว ต้องถอดได้ด้วย key นี้ (กันเข้ารหัสด้วย key ที่ server อ่านไม่ได้)
  - เขียน update ใน transaction เดียวกับการล้าง — log แค่จำนวน
- `reset-staging.yml` — ส่ง `PROFILE_PII_ENCRYPTION_KEY`, `PII_ENCRYPTION_KEYS`, `PII_ENCRYPTION_KEY_ID` จาก environment `staging`
  (**user ต้องเพิ่ม secret ชุดเดียวกับที่ Vercel staging ใช้**)

## Tests

### Business rule tests (`scripts/staging/resetStagingPlan.spec.ts`)

- Rule A: `every encrypted PII table is either wiped or re-encrypted by the reset, in both scopes`
- Rule B: `encrypts plaintext PII on the kept admin workspace and the platform payment setting (v2 format)`
- Rule C: `leaves already-encrypted and empty values alone, so a second reset changes nothing`
- Rule D: `scope=all re-encrypts only the platform payment setting (workspaces are wiped)`
- Rule E (`prisma/seedPii.spec.ts`): `no seed script writes an encrypted PII field without the PII cipher`

### Wiring/plumbing tests

- backfill ใช้ `ENCRYPTED_PII_FIELDS` ชุดเดียวกัน (ตรวจด้วย Rule A + tsc)

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`
- user: reset dev/staging (scope=customer) แล้ว `make backfill-pii ENV=dev` ต้องรายงาน 0 ทุกแถว
