# Phase 6: ปิดงานแยก schema — platformAdmin, `unstable_cache` และลบ baseline

> **สถานะ:** ✅ Implemented (2026-10-03) — migrate + generate แล้ว, Verification ขั้น 1-4 ผ่านครบ — เหลือ manual verification (ขั้น 5)
> + review ของผู้ใช้ก่อน commit — branch `refactor/architecture/phase6-boundary-closeout` แตกจาก
> `develop` (phase 5b merge แล้ว)
>
> ที่มา: `docs/fix/architecture/schema-boundary-separation.md` หัวข้อ 10 (phase 6) — phase สุดท้ายก่อน release production

## บริบท/ปัญหา

### A. platformAdmin → profile (baseline 2 รายการสุดท้าย)

- `relation platformAdmin.PlatformAdmin.profile -> users` — `prisma/schema/platformAdmin.prisma` (`profile Profile @relation(..., onDelete: Cascade)`)
  + back-relation `platformAdmin PlatformAdmin?` ใน `Profile` (`prisma/schema/users.prisma:18`) + FK `PlatformAdmin_profileId_fkey`
- `join server/platformAdmin/infrastructure/prisma/platformAdmin.prisma.repository.ts -> profile` — `listContacts()` select
  `profile {email, firstName, lastName}` แล้วถอดรหัส PII เอง (platformAdmin รู้จักการเข้ารหัสของ users — ข้ามความรับผิดชอบด้วย)
- ผู้เรียก: `PlatformAdminListContactsUseCase` → `PlatformAdminPublicService` → notification (อีเมลแจ้ง admin ตอนมีการซื้อแผน)
- **users มีของที่ต้องใช้อยู่แล้ว:** `ProfilePublicService.findContactsByIds(ids)` → `{id, name, email}` (ถอดรหัสแล้ว, ใช้โดย tenant ผ่าน
  `IProfileContactRepository`) — ไม่ต้องเพิ่ม method ใน users
- ไม่มีการลบ `Profile` แบบ hard delete ในโค้ด/seed (ตรวจแล้ว) — `onDelete: Cascade` ของ FK ไม่เคยทำงานจริง

### B. `unstable_cache` ใน application layer (3 จุด)

| ไฟล์ | cache อะไร | tag ที่ action ใช้ invalidate |
|---|---|---|
| `server/tenant/applications/workspace-profile-read/workSpaceProfileRead.orchestrator.ts` | **เฉพาะ** `findById` (signed URL ของโลโก้ต้องไม่ถูก cache — หมดอายุ 1 ชม.) | `workspace-profile:<id>` |
| `server/billing/applications/billing-config/billingConfigRead.orchestrator.ts` | `findByWorkSpaceId` | `billing-config:<id>` |
| `server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts` | ผลรวมของ 6 แหล่ง (รวม Public Service ของ rooms/tenant) | `onboarding-checklist:<id>` |

- orchestrator import `next/cache` ตรง — ผูก business logic กับ Next.js (ขัด layer: แยกเป็น API/NestJS ทีหลังต้องรื้อ application layer)
- **ห้าม cache ที่ method ของ repository ตรงๆ** — method เดียวกันถูกใช้ใน path ที่ต้องการข้อมูลสด: `WorkSpaceProfileUpdateOrchestrator`
  อ่าน `findById` เพื่อเอา logo path เดิมไปลบ, `BillingConfigPrismaRepository.findByWorkSpaceId` ถูกใช้ใน guard/ตอนบันทึกค่า
- `BillingConfigReadOrchestrator` ถูกสร้าง 2 ที่: `di/billingConfig.container.ts` (หน้า settings) และ `di/billingConfigPublic.container.ts`
  (meter อ่าน `cutOffDay` ผ่าน Public Service) — ทั้งคู่ได้ cache อยู่วันนี้ ต้องคงไว้ทั้งคู่
- ไม่มี guard กันการ import `next/*` ใน `domain`/`applications` — ทั้ง 3 จุดเกิดได้เพราะไม่มีเครื่องมือจับ

### C. baseline ของ data ownership

- หลัง A เหลือ 0 รายการ — `architecture/schemaOwnership.baseline.ts` และตรรกะ "baseline" ใน `schemaOwnership.spec.ts` ไม่มีประโยชน์แล้ว
  การเก็บไว้เปิดช่องให้ "เพิ่มรายการใน baseline" แทนการแก้ที่ต้นเหตุ

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| ข้อมูลติดต่อ admin | repository ของ platformAdmin คืนแค่ `profileId` ของ admin ที่ active (ตารางของตัวเอง) — orchestrator ขอชื่อ/อีเมลจาก `ProfilePublicService.findContactsByIds` ผ่าน contract ใหม่ของ platformAdmin — platformAdmin ไม่ถอดรหัส PII เองอีก |
| ที่อยู่ของ cache | **decorator ใน infrastructure** ที่ inject เฉพาะใน read path เดิม — พฤติกรรมเดิมทุกอย่าง (key, tag, revalidate 300s, สิ่งที่ถูก/ไม่ถูก cache): profile read → `CachedWorkSpaceProfileReader` ห่อ `findById` (signed URL ยังทำใน orchestrator นอก cache), billing config read → `CachedBillingConfigReader` ห่อ `findByWorkSpaceId` (inject ทั้ง 2 container), checklist → `CachedOnboardingChecklistReader` ห่อทั้ง orchestrator (ผลเป็น boolean ล้วน ไม่มี URL) |
| กันไม่ให้กลับมา | architecture test ใหม่: ห้าม `import … from 'next/…'` ใน `server/*/domain/**` และ `server/*/applications/**` |
| baseline | **ลบไฟล์** — test เทียบกับ "ศูนย์" ตรงๆ (ข้อความ error บอกให้ไปใช้ Public Service) + อัปเดต CLAUDE.md หัวข้อ Data Ownership |
| migration | ถอด FK `PlatformAdmin_profileId_fkey` อย่างเดียว ไม่แตะข้อมูล |

## แนวทางแก้ไข

### 1. platformAdmin

- `domain/contracts/profileContact.repository.ts` (ใหม่) — `IProfileContactRepository.findContactsByIds(ids): Promise<{id, name, email}[]>`
- `IPlatformAdminRepository.listContacts()` → `listActiveProfileIds(): Promise<string[]>` (`findMany({where: {deletedAt: null}, select: {profileId}})`)
- `PlatformAdminListContactsOrchestrator(platformAdminRepository, profileContactRepository)` — ids ว่าง → `[]` ไม่เรียก users,
  ไม่งั้น `findContactsByIds(ids)` → map เป็น `{name, email}` (`PlatformAdminContact` เดิม — ผู้เรียกไม่เปลี่ยน)
  — `name.trim()` เพราะ `ProfileEntity.fullName` ไม่ trim ส่วนโค้ดเดิม trim (ต่างกันแค่ตอนชื่อ/นามสกุลว่าง) ให้ผลเหมือนเดิมเป๊ะ
- `di/platformAdminPublic.container.ts` inject `profilePublicService()` — `ProfilePublicService implements` contract ใหม่เพิ่ม
- schema: ลบ relation + back-relation, migration `…_platform_admin_drop_profile_foreign_key`

### 2. cache decorators (infrastructure)

```ts
// server/tenant/infrastructure/cache/cachedWorkSpaceProfile.reader.ts
export class CachedWorkSpaceProfileReader implements Pick<IWorkSpaceRepository, 'findById'> {
    constructor(private readonly repository: Pick<IWorkSpaceRepository, 'findById'>) {}
    findById(id: string) { /* unstable_cache(key workspace-profile-<id>, tag workspace-profile:<id>, 300s) → toJSON → WorkSpaceEntity */ }
}
```

- orchestrator ทั้ง 3 ไม่ import `next/cache` อีก — profile read/billing config read เรียก repository ที่ได้รับตามปกติ, checklist อ่านสดเสมอ
- container: profile read ได้ `new CachedWorkSpaceProfileReader(workSpaceRepository)`, billing config read (2 container) ได้
  `new CachedBillingConfigReader(billingConfigRepository)`, checklist use case ได้ `new CachedOnboardingChecklistReader(orchestrator)`
- `unstable_cache` ไม่ serialize class instance — decorator ต้อง cache รูปร่าง plain (`toJSON()`) แล้วสร้าง entity คืนให้ caller เหมือนเดิม

### 3. architecture

- `architecture/innerLayerFramework.spec.ts` — สแกน `server/*/domain/**/*.ts` + `server/*/applications/**/*.ts` (ไม่รวม spec) ห้ามมี import จาก `next/`
- `schemaOwnership.spec.ts` เทียบกับ `{}` แทน baseline + ลบ `schemaOwnership.baseline.ts` + ปรับข้อความ error
- `CLAUDE.md` — Data Ownership: ไม่มี baseline แล้ว (ข้ามใหม่ = test fail ทันที ไม่มีทางยกเว้น), เพิ่มกติกา "domain/applications ห้าม import
  `next/*` — cache/revalidate อยู่ใน infrastructure (decorator) หรือ action"
- `schema-boundary-separation.md` — phase 6 ✅ + สรุปว่าการแยก schema ครบแล้ว

## Tests

### Business rule tests

- **Rule A — แจ้ง admin ได้ครบทุกคนที่ active ด้วยชื่อ/อีเมลจาก users** — `platformAdminListContacts.orchestrator.spec.ts`:
  `it('returns the name and email of every active platform admin, resolved by users')`,
  `it('returns no contacts without asking users when there is no active admin')`
- **Rule B — cache ทำงานเหมือนเดิมทุกจุด** (decorator spec ×3 — mock `next/cache`):
  - `it('caches the workspace read under the same key, tag and lifetime as before')` และ `it('returns an entity, not the cached plain object')`
  - `it('signs the logo on every read even when the workspace comes from cache')` (orchestrator spec — URL ไม่อยู่ใน cache)
  - `it('caches the billing config under the same key, tag and lifetime as before')`
  - `it('caches the onboarding checklist under the same key, tag and lifetime as before')`
  - `it('meter still reads the billing config through the cache')` (container wiring ของ Public Service)
- **Rule C — domain/applications ไม่ผูก Next.js** — `it('no domain or application file imports from next/')`
- **Rule D — ไม่มีการข้าม domain ระดับข้อมูลเหลือเลย** — `it('the codebase has no cross-domain data access at all')` (ไม่มี baseline)
- **Rule E — DB (integration):** `it('platform admins no longer have a foreign key into profiles')`

### Wiring/plumbing tests

- `platformAdmin.prisma.repository.spec.ts` — `listActiveProfileIds` อ่านตารางของตัวเอง ไม่มี `profile` ใน select/where
- `platformAdminPublic.container` inject `profilePublicService()`, `ProfilePublicService` เปิด contract ของ platformAdmin
- spec เดิมของ 3 orchestrator ที่ mock `next/cache` ย้ายไปที่ decorator

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`
2. **ผู้ใช้:** `make migrate` → `make prisma-generate` (ไม่แตะข้อมูล)
3. `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference
4. `pnpm test:int`, `pnpm test:e2e` (warm `pnpm dev` ก่อน)
5. Manual: ส่งสลิปซื้อแผน → admin ได้อีเมลแจ้ง (ชื่อ/อีเมลถูก), หน้า settings/information (โลโก้ขึ้น, แก้แล้วเห็นค่าใหม่ทันที), checklist ของ
   dashboard อัปเดตหลังเพิ่มห้อง/ช่องทางชำระเงิน, หน้าบันทึกมิเตอร์เห็นวันตัดรอบที่เพิ่งแก้

## ผลการ implement (ส่วนของ Claude)

ทำครบตามแผน — ไฟล์หลัก:
- **platformAdmin:** contract ใหม่ `domain/contracts/profileContact.repository.ts`, `listContacts()` → `listActiveProfileIds()` (ตารางของตัวเอง,
  ไม่ถอดรหัส PII เองแล้ว), `PlatformAdminListContactsOrchestrator(repo, profileContactRepository)` (ids ว่างไม่เรียก users, `name.trim()`),
  `platformAdminPublic.container` inject `profilePublicService()`, `ProfilePublicService implements` contract ของ platformAdmin เพิ่ม
- **cache:** `server/tenant/infrastructure/cache/cachedWorkSpaceProfile.reader.ts`, `server/billing/infrastructure/cache/cachedBillingConfig.reader.ts`,
  `server/billing/infrastructure/cache/cachedOnboardingChecklist.reader.ts` — key/tag/300s เดิมทุกตัว — orchestrator ทั้ง 3 ไม่ import `next/*`
  แล้ว (profile read/billing config read รับ `Pick<…>` ของ repository, `OnboardingChecklistReadUseCase` รับ `OnboardingChecklistReader`)
  — container: `workSpace.container`, `billingConfig.container`, `billingConfigPublic.container`, `onboardingChecklist.container`
- **architecture:** `innerLayerFramework.ts` + spec (Rule C), `schemaOwnership.ts` แทน `countViolations`/`compareWithBaseline` ด้วย
  `describeViolations()` + spec เทียบกับว่าง (Rule D), **ลบ `schemaOwnership.baseline.ts`**
- schema: ลบ relation + back-relation, migration `20261003100000_platform_admin_drop_profile_foreign_key` (DROP CONSTRAINT 1 ตัว — ตรงกับที่
  Prisma generate) — `prisma/seed-platform-admin.ts` เขียน `profileId` แบบ scalar อยู่แล้ว ไม่ต้องแก้
- `CLAUDE.md` § Data Ownership: ไม่มี baseline, ไม่มี FK ข้าม domain, กติกาห้าม `next/*` ใน domain/applications + cache เป็น decorator

**TDD:** red ก่อนแก้ — platformAdmin 3 (Rule A + repository), decorator 3 ไฟล์ (โมดูลยังไม่มี), Rule D 2 (`describeViolations` ยังไม่มี แล้วค้าง
1 รายการคือ relation ใน schema จนลบ), Rule E (integration ก่อน migrate) → green — **Rule C** เขียนหลังย้าย cache แล้วจึงพิสูจน์แยก: test ของตัวตรวจ
เอง 3 ข้อ + `git stash` คืน `billingConfigRead.orchestrator.ts` ฉบับเดิมชั่วคราว → Rule C fail ชี้ไฟล์นั้นถูกต้อง แล้วคืนโค้ดใหม่ — test
`meter still reads the billing config through the cache` (container ของ Public Service) เขียวตั้งแต่ก่อนย้าย และต้องเขียวหลังย้าย (คุมว่าไม่หลุด cache)
— cache test เดิมใน spec ของ orchestrator 3 ไฟล์ย้ายไปอยู่ที่ decorator

**ผล (ก่อนผู้ใช้ migrate/generate):** `tsc --noEmit` 0 error, `pnpm test` 378 files / 2117 tests, `pnpm lint` 0 error (34 warning เท่าเดิม),
`pnpm test:int` 36/37 (ที่ล้มคือ Rule E ที่รอ migrate) — การข้าม domain ระดับข้อมูลเหลือ **0** โดยไม่มี baseline

**ผลหลังผู้ใช้ migrate + generate (2026-10-03):**
- `tsc --noEmit` 0 error, `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference
- `pnpm test:int` 9 files / 37 tests (Rule E เขียว), `pnpm test` 378 files / 2117 tests, `pnpm lint` 0 error
- `pnpm test:e2e` 13 passed, 1 skipped (skip ตามเงื่อนไขข้อมูลใน spec เดิม) — warm dev server ก่อนรัน

**ข้อสังเกตระหว่าง verify (นอกขอบเขต — ยังไม่แก้):** log ของ `PasswordChangeUseCase` ตอนรหัสผ่านเดิมผิด มีอีเมลอยู่ใน `replay.input` และ
`entityId`/`input` ของ AuditLog — ขัดกติกา "ห้าม PII ใน log" ของ CLAUDE.md (แบบเดียวกับ `userInvite.usecase.ts` ใน
`docs/feature/users/add-existing-member-to-workspace.md`) ควรเปิดงานแยก

**ยังเหลือ:** Verification ขั้น 5 (manual) — ผู้ใช้

