# Feature: เข้ารหัส PII ใน Profile (firstName, lastName, phone)

> **สถานะ:** ✅ Implemented + Verified — โค้ดครบตามแผน (`pnpm lint`/`pnpm build`/`pnpm test` ผ่านหมด),
> `PROFILE_PII_ENCRYPTION_KEY` ตั้งใน `.env` แล้ว, รัน `scripts/backfill-encrypt-profile-pii.ts` แล้ว (dev DB
> มี 1 profile และเข้ารหัสอยู่แล้วตั้งแต่ก่อนรัน backfill — ตรวจ raw DB เห็น prefix `v1.` และ round-trip ผ่าน
> `ProfilePrismaRepository.findProfileById()` ถอดรหัสกลับเป็น plaintext ถูกต้อง)

## บริบท/ปัญหา

`prisma/schema/users.prisma` model `Profile` เก็บ `firstName`, `lastName`, `phone` เป็น plaintext ใน
Postgres ทั้งหมด — เป็นข้อมูลส่วนบุคคล (PII) ที่ควรเข้ารหัสตอน rest เผื่อ DB dump/backup หลุดหรือมีคนเข้าถึง
DB ตรงๆ โดยไม่ผ่าน application layer

ยืนยันจากผู้ใช้แล้วว่า **ไม่มี feature ไหน filter/search ด้วย `firstName`, `lastName`, หรือ `phone`**
(ตรวจโค้ดจริงยืนยันตรงกัน — ไม่มีการ `where: {firstName: ...}` / `contains` / ใช้ 3 field นี้เป็นเงื่อนไข query
ที่ไหนเลยในโปรเจกต์) และ 3 field นี้ไม่มี `@unique` ที่ schema (ต่างจาก `email` ที่มี `@unique` และผูกกับ Supabase
Auth lookup — **ไม่รวมอยู่ใน scope นี้**) ดังนั้นเลือกใช้ **randomized encryption** (ciphertext ต่างกันทุกครั้งแม้
plaintext เดิม) ได้เต็มที่โดยไม่ต้องมี blind-index/hash column สำรองไว้ค้นหา

### จุดที่ทำให้ scope ไม่ใช่ "users domain เท่านั้น" จริงๆ

ตรวจ cross-domain consumer ของ 3 field นี้ทั้งหมดแล้วพบ 1 จุดที่ผิดคาด:

- `server/auth` (`auth.container.ts`, `authorize.container.ts`) เรียก `new ProfilePrismaRepository(prisma/tx)`
  ตรงๆ (ไม่ผ่าน Public Service) แต่เรียกผ่าน method `create`/`findByEmail`/`findById` ที่รับ/คืนค่าผ่าน
  `ProfileEntity` เสมอ — **ไม่กระทบ** เพราะ encrypt/decrypt จะอยู่ใน `toPersistence()`/`toDomain()` ภายใน
  repository ตัวเดิม ไม่แตะ constructor signature เลย
- `app/(dashboard)/*`, `app/signup/page.tsx` อ่าน/เขียนผ่าน `profileReadAction`/`profileUpdateAction` (ผ่าน
  usecase → orchestrator → repository) อยู่แล้ว — **ไม่กระทบ**
- **`server/billing/infrastructure/prisma/billingCycleEvent.prisma.repository.ts:26-32`** — จุดเดียวที่
  query ตาราง `profile` ตรงๆ ข้าม domain โดยไม่ผ่าน users domain เลย:
  ```ts
  const profiles = actorIds.length
      ? await this.client.profile.findMany({
          where: {id: {in: actorIds}},
          select: {id: true, firstName: true, lastName: true},
      })
      : [];
  const actorNameById = new Map(profiles.map((p) => [p.id, `${p.firstName} ${p.lastName}`]));
  ```
  ใช้ resolve ชื่อผู้ดำเนินการแสดงใน billing audit trail (`BillingCycleEvent.actorName`) ถ้าเข้ารหัส
  `firstName`/`lastName` ที่ระดับ column แล้วปล่อยจุดนี้ไว้เฉยๆ **audit trail จะขึ้นชื่อเป็น ciphertext
  (base64 อ่านไม่ออก) ทันที** — คุยกับผู้ใช้แล้ว **ตัดสินใจแก้จุดนี้ไปด้วย** ตาม pattern
  "Cross-Domain DI + Public Service" ที่ระบุไว้ใน `CLAUDE.md` แทนที่จะปล่อยเป็น known regression —
  เป็นทางแก้ root cause (billing ไม่ควรรู้จักตาราง `profile` ตรงๆ ตั้งแต่แรก) ไม่ใช่ workaround

  ผลคือ diff ของ feature นี้จะมีไฟล์ใน `server/billing/` ถูกแก้ 1-2 ไฟล์ (DI wiring + สลับจุดเรียก) แต่
  **business logic การเข้ารหัส/ถอดรหัสทั้งหมดยังอยู่ใน `server/users/` และ `server/share/libs/` เท่านั้น**
  billing เปลี่ยนแค่ "เรียกใครแทน" ไม่ได้เปลี่ยน "ทำอะไร"

### ข้อมูลเดิมใน DB (dev only)

ตาม memory ที่บันทึกไว้ ([[project_dev_supabase_no_real_data]]) `.env` วันนี้ชี้ไป Supabase Cloud dev
project ที่เป็น disposable ไม่มีข้อมูลจริง — เพราะงั้น **ไม่ต้องทำ dual-read/migration แบบ zero-downtime
แบบ production-grade** สำหรับรอบนี้ แค่ต้อง reset/backfill ข้อมูล dev ที่มีอยู่ให้เป็นรูปแบบ encrypted
ก่อน merge (ตัวเลือกอยู่ในหัวข้อ Migration ด้านล่าง) — จะบันทึก caveat นี้ไว้ท้ายเอกสารสำหรับตอนขึ้น production
จริงที่มีข้อมูลจริงอยู่แล้ว (ต้องทำ backfill script + dual-read window แบบระมัดระวังกว่านี้)

## แนวทางแก้ไข

หลักการ: **encrypt/decrypt เป็นเรื่องของ persistence layer เท่านั้น** — `ProfileEntity` และทุก layer
เหนือ repository (orchestrator, usecase, action, UI) ทำงานกับ **plaintext เสมอ** ไม่รู้จักเรื่องเข้ารหัสเลย
ตรงตาม DDD ที่ entity ไม่ควรรู้ persistence detail

### 1. Cipher utility ใหม่ — `server/share/libs/crypto/piiCipher.ts`

ไฟล์ใหม่ (ไม่มีของเดิมให้ reuse) วางใน `server/share/libs` เพราะเป็น infra กลางแบบเดียวกับ `prisma.ts`,
`withTrace.ts` ไม่ใช่ business logic ของ domain ไหน — เป็น stateless helper function import ตรงได้เลย
(เหมือนที่โค้ดปัจจุบัน import `prisma` เป็น singleton ตรงๆ) **ไม่ต้องผ่าน DI/constructor** เพื่อไม่ให้ต้องแก้
constructor ของ `ProfilePrismaRepository` (ซึ่งจะกระทบ `server/auth/di/*.container.ts` ที่ new มันตรงๆ อยู่)

```ts
// AES-256-GCM, IV สุ่มทุกครั้ง (randomized) — format: "v1.<ivB64>.<tagB64>.<ciphertextB64>"
export function encryptPII(plainText: string): string
export function decryptPII(cipherText: string): string
export function isEncryptedPII(value: string): boolean // เช็ค prefix "v1." สำหรับ backfill script
```

- Key: จาก `process.env.PROFILE_PII_ENCRYPTION_KEY` (base64, decode แล้วต้องยาว 32 bytes พอดี) — throw
  ทันทีตอนเรียกครั้งแรกถ้า env ไม่ได้ตั้งหรือความยาวผิด (fail fast ไม่ fallback เงียบๆ)
- สร้างค่า key ตัวอย่างด้วย `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
  แล้วผู้ใช้เป็นคนเพิ่มลง `.env` เอง (ไม่ commit) — Claude จะไม่แตะ `.env` โดยตรง
- `decryptPII` ต้อง throw ชัดเจนถ้า auth tag ไม่ตรง (key ผิด/ข้อมูลถูกแก้ไข) — ห้าม catch แล้ว return
  ค่าว่างเงียบๆ **(implemented)** ทุกจุดที่ throw เป็น `DomainError` subclass ผ่าน mapper ของ `messages/`
  (ตาม pattern เดียวกับ error class อื่นทั้งโปรเจกต์ — ดูหัวข้อ "Domain Error" ใน `CLAUDE.md`) แทนที่จะ throw
  `Error` ดิบ หรือปล่อย error ดิบจาก Node `crypto` เอง (ซึ่งข้อความ native เช่น
  `"Unsupported state or unable to authenticate data"` ตอน auth tag ไม่ตรง อ่านไม่รู้เรื่องว่าเกิดจากอะไร)
  ทั้ง 4 class อยู่ที่ `server/share/domain/errors/domain.error.ts` (ไฟล์เดียวกับ `DeleteNotSelectError`) —
  ไม่ใช่ `server/users/domain/errors/user.error.ts` เพราะ `piiCipher` ถูกออกแบบให้เป็น infra กลาง
  domain-agnostic (ดูหัวข้อ 1 ด้านบน) จึงลงทะเบียน key ไว้ใต้ `error.common.*` (ใน
  `messages/key/error/common.ts` + คำแปลไทยใน `messages/locales/th/error/common.ts`) ไม่ใช่ `error.users.*`
  — ทุก class `statusCode = 500` เพราะเป็น misconfiguration/data-corruption ที่ไม่ควรเกิดจาก user input เลย:
    - key ไม่ได้ตั้ง → `PiiEncryptionKeyMissingError` (`error.common.piiEncryptionKeyMissing`)
    - key decode แล้วยาวไม่ครบ 32 bytes → `PiiEncryptionKeyInvalidError`
      (`error.common.piiEncryptionKeyInvalid`)
    - ciphertext ผิดรูปแบบ (ไม่ใช่ 4 ส่วนคั่นด้วย `.` หรือ prefix ไม่ใช่ `v1`) → `PiiCiphertextInvalidError`
      (`error.common.piiCiphertextInvalid`)
    - auth tag ไม่ตรง/ข้อมูลถูกแก้ไข/key ผิด (`createDecipheriv`/`setAuthTag`/`decipher.final()` throw
      ภายใน `try/catch`) → `PiiDecryptionFailedError` (`error.common.piiDecryptionFailed`) — ตั้งใจไม่แยก
      "key ผิด" ออกจาก "ข้อมูลถูกแก้ไข" เป็นสอง error class เพราะ AES-GCM บอกไม่ได้ว่าสาเหตุคือข้อไหน (ทั้งสอง
      กรณี auth tag verify ล้มเหลวเหมือนกัน) การแยกจะเป็นการเดาที่ไม่มีมูล
  หมายเหตุ: ทุก `DomainError` ในโปรเจกต์นี้ตั้ง `message === code` เสมอ (ดู `DomainError` constructor —
  `super(code, statusCode)`) ทั้ง 4 class นี้ตามรอยเดิมทุกประการ ไม่ override `message` ให้มี detail เพิ่ม
  (เช่น byte length จริงที่ได้ หรือ ciphertext ที่ผิด) — เพราะ `mapErrorToResponse` คืน `statusCode: 500` เสมอ
  และฝั่ง frontend (`handleActionResponse.ts`) จะไม่แสดง `response.message` เมื่อ `statusCode === 500`
  (fallback ไปที่ toast ข้อความทั่วไป `error.common.common` เสมอ) การใส่ detail ใน `message` จึงไม่มีผลต่อ
  UI และขัดกับ convention เดิมของโปรเจกต์โดยไม่ได้อะไรเพิ่ม — debug จริงดูจาก `error.name`/`code`/stack trace
  ใน server log แทน

### 2. `server/users/infrastructure/prisma/profile.prisma.repository.ts`

แก้ `toPersistence()` และ `toDomain()` เท่านั้น (constructor/method signature เดิมทุกอย่าง):

```ts
private toPersistence(profileEntity: ProfileEntity): Prisma.ProfileCreateInput {
    const profile = profileEntity.toJSON();
    return {
        ...profile,
        id: profile.id as string,
        firstName: encryptPII(profile.firstName),
        lastName: encryptPII(profile.lastName),
        phone: profile.phone ? encryptPII(profile.phone) : null,
    };
}

private toDomain(prismaProfile: Profile): ProfileEntity {
    return ProfileEntity.create({
        ...prismaProfile,
        firstName: decryptPII(prismaProfile.firstName),
        lastName: decryptPII(prismaProfile.lastName),
        phone: prismaProfile.phone ? decryptPII(prismaProfile.phone) : null,
    });
}
```

`findByEmail`/`findById` ไม่ต้องแก้ — คืนแค่ `{id}` อยู่แล้ว ไม่เคยอ่าน 3 field นี้ออกไปนอก repository

**Schema ไม่ต้องเปลี่ยน** — column ยังเป็น `String`/`String?` เดิม (ciphertext ก็เป็น string) ไม่ต้องรัน
`make migrate-dev`

### 3. Cross-domain fix — billing เลิกอ่านตาราง `profile` ตรงๆ

ตาม pattern "Cross-Domain DI + Public Service" ใน `CLAUDE.md`:

**ฝั่ง billing (ผู้เรียก) — ประกาศ contract:**

```ts
// server/billing/domain/contracts/profileName.repository.ts
export interface IProfileNameRepository {
    findNamesByIds(ids: string[]): Promise<{ id: string; fullName: string }[]>;
}
```

**ฝั่ง users (เจ้าของ) — เพิ่ม use-case ใหม่ + Public Service:**

- `domain/repositories/profile.repository.ts` (internal): เพิ่ม
  `findManyByIds(ids: string[]): Promise<ProfileEntity[]>`
- implement ใน `ProfilePrismaRepository.findManyByIds()` ด้วย `findMany({where:{id:{in:ids}}})` แล้ว
  `.map(toDomain)` (ถอดรหัสให้แล้วในตัว)
- `applications/profile-find-names-by-ids/profileFindNamesByIds.orchestrator.ts` — เรียก
  `profileRepository.findManyByIds(ids)` แล้ว map เป็น `{id, fullName}[]`
- `applications/profile-find-names-by-ids/profileFindNamesByIds.usecase.ts` — audit log ปกติตาม pattern
  UseCase
- `infrastructure/services/profilePublic.service.ts` — `ProfilePublicService implements IProfileNameRepository`
  (ของ billing), เรียก usecase ข้างต้น, อ่าน `traceId`/`audit` ผ่าน `getAuditContext()`
- `di/profilePublic.container.ts` — export `profilePublicService()`

**ฝั่ง billing — สลับจุดเรียก:**

`billingCycleEvent.prisma.repository.ts` เพิ่ม constructor param 2:

```ts
constructor(
    private readonly client: PrismaClient,
    private readonly profileNameRepository: IProfileNameRepository,
) {}

// แทนที่ this.client.profile.findMany(...) ทั้งบล็อกด้วย:
const profiles = actorIds.length ? await this.profileNameRepository.findNamesByIds(actorIds) : [];
const actorNameById = new Map(profiles.map((p) => [p.id, p.fullName]));
```

`server/billing/di/billingCycleAuditReport.container.ts` (จุดเดียวที่ประกอบ repository นี้) แก้เป็น:

```ts
import {profilePublicService} from "@/server/users/di/profilePublic.container";
// ...
const billingCycleEventRepository = new BillingCycleEventPrismaRepository(prisma, profilePublicService());
```

### 4. Migration ข้อมูลเดิม (dev) — ผู้ใช้ทำเอง

เพราะ column type ไม่เปลี่ยน ไม่มี Prisma migration ต้องรัน — แต่ row เดิมใน dev DB ยังเป็น plaintext ต้องแปลง
ก่อน merge ไม่งั้น `decryptPII()` จะ throw ตอนอ่าน **ผู้ใช้ยืนยันแล้วว่าขั้นตอนนี้ (reset dev DB หรือรัน backfill
script) จะทำเอง** ([[feedback_prisma_migration_commands]]) — Claude เตรียมโค้ด/script ให้พร้อม แล้วหยุดรอผู้ใช้
confirm ว่ารันแล้วก่อนไปต่อ ทางเลือกที่เป็นไปได้ทั้งสองแบบยังใช้ได้:

- **(ก) Reset dev data** — `make supabase-clean` หรือ `make migrate-reset` แล้ว `pnpm seed` ใหม่
- **(ข) Backfill script** — `scripts/backfill-encrypt-profile-pii.ts` อ่านทุกแถวที่ 3 field ยังไม่ขึ้นต้นด้วย
  `"v1."` (เช็คด้วย `isEncryptedPII`) แล้ว encrypt ทับ — idempotent รันซ้ำได้ปลอดภัย, เก็บไว้เป็นต้นแบบสำหรับ
  ตอนขึ้น production จริงที่มีข้อมูลจริงในอนาคตด้วย

## Tests

### Business rule tests

- **Rule A (ห้าม persist plaintext):** payload ที่ส่งเข้า `client.profile.create`/`.update` ต้องไม่มีค่า
  `firstName`/`lastName`/`phone` ตรงกับ plaintext ที่ส่งเข้ามาเป๊ะๆ (ต้องเป็น ciphertext)
- **Rule B (round-trip ถูกต้อง):** `findProfileById()` หลัง `create()`/`update()` ต้องคืนค่า
  `firstName`/`lastName`/`phone` ตรงกับ plaintext เดิมเป๊ะ
- **Rule C (null ไม่ถูก encrypt):** `phone: null`/`undefined` ต้อง persist เป็น `null` ตรงๆ ไม่ผ่าน
  `encryptPII` เลย (กัน crash และกัน false-positive ว่า "มีเบอร์โทรที่เข้ารหัสแล้ว")
- **Rule D (randomized, ไม่ deterministic):** `encryptPII("Somchai")` เรียก 2 ครั้งต้องได้ ciphertext
  **ไม่เท่ากัน** (IV สุ่ม) — ป้องกัน pattern leakage ถ้าเผลอ implement แบบ deterministic
- **Rule E (fail loud เมื่อข้อมูลเสีย):** `decryptPII()` กับ ciphertext ที่ถูกแก้ไข/คนละ key ต้อง `throw`
  `PiiDecryptionFailedError` (`error.common.piiDecryptionFailed`) ไม่คืนค่า garbage เงียบๆ **(implemented —
  เช็คทั้ง `instanceof` และ `.code` ใน `piiCipher.spec.ts`)**
- **Rule F (billing audit trail ไม่พัง):** `BillingCycleEventPrismaRepository.listByCycle()` หลังเปลี่ยนมาใช้
  `IProfileNameRepository` ต้อง resolve `actorName` เป็นชื่อจริง (ไม่ใช่ ciphertext/undefined) เหมือนพฤติกรรม
  เดิมก่อนแก้ทุกประการ (regression guard ตรงๆ ต่อ spec ที่มีอยู่แล้ว)

### Wiring/plumbing tests

- `profile.prisma.repository.spec.ts` (ไฟล์ใหม่ — ปัจจุบันยังไม่มี integration/unit test ของไฟล์นี้เลย):
  spy `encryptPII`/`decryptPII` เพื่อยืนยันว่า `toPersistence`/`toDomain` เรียกกับ field ที่ถูกต้อง (ไม่ใช่
  ทดสอบ crypto จริงซ้ำกับ `piiCipher.spec.ts`)
- `piiCipher.spec.ts` (ใหม่) — unit test ล้วนของ `encryptPII`/`decryptPII`/`isEncryptedPII` (pure function
  ไม่ mock อะไร) ครอบ Rule B/D/E ตรงๆ ที่ระดับ utility
- `profileFindNamesByIds.orchestrator.spec.ts` (ใหม่) — mock `IProfileRepository.findManyByIds`
- `profileFindNamesByIds.usecase.spec.ts` (ใหม่) — mock orchestrator + logger ตาม pattern เดิม
- อัปเดต `billingCycleEvent.prisma.repository.spec.ts` **ที่มีอยู่แล้ว**: เปลี่ยน mock จาก
  `prisma.profile.findMany` เป็น mock `IProfileNameRepository.findNamesByIds` ตาม constructor ใหม่ (6 test
  เดิมต้องแก้ mock setup แต่ assertion เนื้อหาเดิมส่วนใหญ่ไม่เปลี่ยน ยกเว้น test ที่ assert
  `prisma.profile.findMany` ตรงๆ ต้องเปลี่ยนเป็น assert `profileNameRepository.findNamesByIds`)
- อัปเดต `makeProfileRepo()` ใน `profileUpdate.orchestrator.spec.ts` (และที่อื่นที่ mock
  `IProfileRepository` ทั้ง interface) ให้มี `findManyByIds: vi.fn()` เพิ่ม ไม่งั้น TypeScript จะ error ว่า
  mock ไม่ครบ interface

## Verification

1. `pnpm lint` ผ่าน ไม่มี error ใหม่ (รวม `ddd-boundaries/no-cross-domain-import` — billing DI container
   ต้อง import ผ่าน `profilePublicService` เท่านั้น ห้าม import `ProfilePrismaRepository` ตรงๆ)
2. `pnpm build` (`tsc` strict) ผ่าน
3. `pnpm test` ผ่านทั้งหมด รวม spec ใหม่ทั้ง 4 ไฟล์ และ spec เดิมที่แก้ไป 2 ไฟล์
4. Manual verification (dev Supabase):
    - สมัคร user ใหม่ผ่าน `/signup` → เปิด Supabase Studio ดูตาราง `Profile` ตรงๆ → `firstName`/`lastName`
      ต้องเป็น base64 string ขึ้นต้น `v1.` ไม่ใช่ชื่อจริง
    - เข้าหน้า `/settings/profile` → ต้องเห็นชื่อ-นามสกุล-เบอร์โทรที่เป็น plaintext ปกติ (decrypt ถูกต้อง)
    - แก้ไขชื่อ/เบอร์โทรในหน้า settings → save → refresh → ค่าที่ save ต้องตรงกับที่กรอก
    - เข้าหน้า billing cycle audit trail → ต้องเห็นชื่อผู้ดำเนินการ (actor) เป็นชื่อจริง ไม่ใช่ ciphertext
      หรือค่าว่าง
