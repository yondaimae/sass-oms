# Phase 0: ย้าย workSpaces เข้า tenant (โค้ด + schema)

> **สถานะ:** ✅ Implemented + migrate บน dev แล้ว (2026-10-01, branch `refactor/architecture/merge-workspaces-into-tenant`)
> — ดู "ผลการ verify" ท้ายไฟล์ — manual ที่ `/settings/information` พบว่าฟอร์มไม่มี description (ดีไซน์เดิม ไม่ใช่ผลของ
> phase 0) แยกเป็น `docs/fix/tenant/workspace-description-in-settings.md`
>
> ที่มา: `docs/fix/architecture/schema-boundary-separation.md` หัวข้อ 8 (ประเมินแล้ว — แนะนำย้าย) และหัวข้อ 10 (Phase 0)
> — ทำก่อน phase อื่นเพราะลบคู่ที่ข้าม schema หนักที่สุด (tenant ↔ workspaces) ออกไปทั้งคู่ และให้ `tenantId` resolver ใน
> phase 2 มีเจ้าของที่ชัดเจน

## บริบท/ปัญหา

### ทำไมย้าย (สรุปจากเอกสารต้นทาง)

tenant (บัญชี, แผน, สถานะ, trial, การซื้อ) กับ workspace (ทรัพย์สิน/สาขาภายใต้บัญชี) เปลี่ยนไปด้วยกันและมีกติการ่วม —
ปัจจุบัน `TenantPrismaRepository` อ่านตาราง `WorkSpaces` ตรง 7 จุด + join 3 จุด, workSpaces เรียก `tenantLimitPublicService`
ข้าม domain และมี FK `WorkSpaces → Tenant` ข้าม schema — ย้ายแล้วทั้งหมดนี้กลายเป็นภายใน domain/schema เดียวกัน (ถูกกติกา)
โดย**ไม่ต้องเขียน query ใหม่สักจุด**

### ขนาดงาน (วัดจากโค้ดจริง)

- `server/workSpaces/` — 58 ไฟล์ (spec 18), 1,654 LOC: `applications/` 10 use-case + `dto`, `di/` 3, `domain/{contracts 3,
  entities 1, errors 1, repositories 1}`, `infrastructure/{actions 8, prisma 1, services 2}`
- import ภายใน 124 บรรทัด + ภายนอก **22 บรรทัดใน 15 ไฟล์**:
  - server: `auth/di/auth.container.ts`, `billing/di/onboardingChecklist.container.ts`,
    `storage/infrastructure/services/storagePublic.service.ts`, `users/infrastructure/services/profilePublic.service.ts`,
    `tenant/infrastructure/services/tenantLimitPublic.service.ts`
  - frontend: `app/workspaces/{page,workspaces-portal}.tsx` (+ spec 2 ไฟล์ที่อ้าง path ใน `vi.mock(...)`),
    `app/(dashboard)/layout.tsx` (+ spec), `app/(dashboard)/settings/information/page.tsx`,
    `components/workspace/{manageForm,profileForm}.tsx`, `components/tour/tour-provider.tsx`
- ไม่มี path ของ workSpaces hard-code ใน `eslint-rules/`, `vitest*.ts`, `package.json`, `CLAUDE.md` (นอกจากรายชื่อ schema
  บรรทัด 38)
- ไม่มี raw SQL ในโค้ดแอปที่อ้าง schema `workspaces` — มีแค่ใน migration เก่า (ประวัติ ไม่แก้)

### ไฟล์ชนกัน 1 จุด + contract ที่เปลี่ยนสถานะ

| contract ใน `server/workSpaces/domain/contracts/` | สถานะหลังย้าย |
|---|---|
| `storage.repository.ts` (`delete`, `createSignedUrl`) | **ชน**กับ `server/tenant/domain/contracts/storage.repository.ts` ซึ่งเป็น superset (มี `createSignedUrls` เพิ่ม) → ใช้ของ tenant, ลบของ workSpaces, `StoragePublicService` ตัด `implements IWorkSpaceStorageRepository` ที่ซ้ำ |
| `tenantLimit.repository.ts` (`checkCanCreateWorkspace`) | เดิมเป็น contract ที่ workSpaces ประกาศไว้เรียก tenant → **กลายเป็นภายใน domain** ย้ายไป `server/tenant/domain/repositories/workspaceLimit.repository.ts` (port ภายใน ไม่ใช่ contract ข้าม domain แล้ว), `TenantLimitPublicService` ตัด `implements IWorkspaceTenantLimitContract` |
| `membership.repository.ts` (`assignOwner`) | ยังเป็น contract ข้าม domain จริง (users implement) — **เปลี่ยนแค่ path** |

### กับดักของ migration — Prisma สร้าง SQL ที่ทำข้อมูลหาย

ทดลองแล้วด้วย `prisma migrate diff --from-schema prisma/schema --to-schema <schema ที่เปลี่ยน @@schema>` (offline ไม่แตะ
DB) — Prisma มองการเปลี่ยน `@@schema("workspaces")` → `@@schema("tenant")` เป็นตารางใหม่:

```sql
ALTER TABLE "workspaces"."WorkSpaces" DROP CONSTRAINT "WorkSpaces_tenantId_fkey";
DROP TABLE "workspaces"."WorkSpaces";          -- ❌ ข้อมูล workspace หายทั้งหมด
CREATE TABLE "tenant"."WorkSpaces" (...);       -- ❌ ตารางใหม่ว่าง
```

และ**ไม่สร้าง FK ขาเข้า 9 ตัว**ใหม่ (billing ×7, `Room`, `Membership`) — `DROP TABLE` จึงจะล้มเพราะมี object อื่นอ้างอยู่
— **ห้ามใช้ migration ที่ Prisma generate เอง** ต้องเขียน SQL เองเป็น `ALTER TABLE … SET SCHEMA`

## แนวทางแก้ไข

### 1. ย้ายโค้ด (`git mv`)

`server/workSpaces/<path>` → `server/tenant/<path>` ทั้งต้นไม้ (โฟลเดอร์ `applications/workspace-*`, `di/workSpace*.container.ts`,
`domain/entities/workSpace.entity.ts`, `domain/errors/workSpace.error.ts`, `domain/repositories/workSpace.repository.ts`,
`infrastructure/{actions,prisma,services}/…` ชื่อไม่ชนกับของ tenant) ใช้ `git mv` เพื่อรักษาประวัติไฟล์ แล้ว rewrite path
`@/server/workSpaces/` → `@/server/tenant/` ทุกไฟล์ (รวมสตริงใน `vi.mock('…')`) ยกเว้นไฟล์ที่ระบุในข้อ 2

### 2. contract (ตามตารางด้านบน)

- `storage.repository.ts` — ใช้ของ tenant, ลบของ workSpaces, แก้ `storagePublic.service.ts`
- `tenantLimit.repository.ts` → `server/tenant/domain/repositories/workspaceLimit.repository.ts`, แก้ import ใน
  `workSpaceCreate.orchestrator.ts`/`workSpaceList.orchestrator.ts`, ตัด `implements` ใน `tenantLimitPublic.service.ts`
  - **Phase 0 คง wiring เดิม** — container ของ workspace ยังส่ง `tenantLimitPublicService()` (satisfy interface อยู่แล้ว)
    เพื่อให้พฤติกรรมเหมือนเดิมทุกอย่าง — การเรียก Public Service ของตัวเองภายใน domain เป็นทางอ้อมที่ไม่จำเป็น →
    ทำให้ตรงใน phase 1 พร้อมกติกา log ใหม่ (บันทึกไว้ใน "นอกขอบเขต")
- `membership.repository.ts` — path เท่านั้น

### 3. Prisma schema

- ย้าย `model WorkSpaces` จาก `prisma/schema/workspaces.prisma` เข้า `prisma/schema/tenant.prisma` เปลี่ยนเป็น
  `@@schema("tenant")` — relation ทุกตัวคงเดิม (FK `WorkSpaces → Tenant` ตอนนี้อยู่ใน schema เดียวกัน ถูกกติกา ส่วน relation
  ขาเข้าจาก billing/rooms/users ยังข้าม schema อยู่ — แก้ใน phase 3-5 ตามแผนต้นทาง)
- ลบ `prisma/schema/workspaces.prisma`
- `prisma/schema/base.prisma` — ตัด `"workspaces"` ออกจาก `schemas`
- **ไม่เปลี่ยนชื่อ model** — `prisma.workSpaces` ในโค้ดใช้ได้ตามเดิม

### 4. Migration (Claude เขียนไฟล์เอง — ผู้ใช้รัน)

`prisma/migrations/<timestamp>_move_workspaces_to_tenant/migration.sql`:

```sql
-- ย้ายตารางข้าม schema แบบ metadata-only: ไม่คัดลอกข้อมูล — index, primary key, FK ขาออก (→ Tenant) และ FK ขาเข้า
-- ทั้ง 9 ตัว (billing/rooms/users → WorkSpaces) ตามตารางไปเองเพราะ Postgres อ้างอิงด้วย OID ไม่ใช่ชื่อ schema
-- ห้ามใช้ SQL ที่ Prisma generate (DROP TABLE + CREATE TABLE = ข้อมูลหาย) ดู docs/fix/architecture/merge-workspaces-into-tenant.md
ALTER TABLE "workspaces"."WorkSpaces" SET SCHEMA "tenant";

-- schema ว่างแล้ว — DROP SCHEMA แบบ RESTRICT (ค่า default) จะล้มถ้ายังมี object อื่นค้าง กันลบของที่ไม่รู้จัก
DROP SCHEMA "workspaces";
```

- ผู้ใช้รันด้วย `make migrate` (deploy) — **ไม่ใช้ `make migrate-dev name=...`** ที่จะ generate SQL ของ Prisma เอง
- ตรวจหลังรัน: `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → ต้องไม่มี diff
  (ยืนยันว่า DB ตรงกับ schema ใหม่ และ Prisma จะไม่พยายามสร้าง migration แก้ภายหลัง)
- **rollback** (ถ้าต้องถอย): `CREATE SCHEMA "workspaces"; ALTER TABLE "tenant"."WorkSpaces" SET SCHEMA "workspaces";` แล้ว
  revert โค้ด + schema
- **ลำดับตอน deploy production:** migration ต้องรัน**ก่อน** deploy โค้ด — Prisma client ใหม่ query `"tenant"."WorkSpaces"`
- **เช็ค Supabase (ผู้ใช้):** ถ้า schema `workspaces` อยู่ในรายการ "Exposed schemas" ของ Data API ต้องเอาออก (แอปไม่ได้ใช้ Data
  API กับตารางนี้ แต่ค่าที่ชี้ schema ที่ไม่มีแล้วอาจทำให้ API error)

### 5. สิ่งที่คงไว้ตั้งใจ (ไม่เปลี่ยน)

- `ErrorDomain.WORKSPACE` (10 ไฟล์) และ error code `error.workspace.*` — `AuditLog` เดิมยัง query ตาม domain เดิมได้, ข้อความ
  i18n ไม่ต้องแก้
- ชื่อ action/use case/Public Service (`workSpacePublicService`, `workspaceCreateAction`, …), permission key
  (`*_workspace`), feature key `workspace_management`
- เอกสารเก่าใน `docs/` ที่อ้าง `server/workSpaces/...` — เป็นประวัติ ไม่ไล่แก้

### 6. เอกสาร

- `CLAUDE.md` บรรทัด 38 — รายชื่อไฟล์ schema ตัด `workspaces` ออก และระบุว่า `WorkSpaces` อยู่ใน `tenant.prisma`
- `docs/fix/architecture/schema-boundary-separation.md` — Phase 0 ✅ เมื่อเสร็จ

### นอกขอบเขต

- **เลิกเรียก `tenantLimitPublicService()` ภายใน domain** → phase 1 (พร้อมกติกา log ใหม่)
- **relation ขาเข้าจาก billing/rooms/users** → phase 3-5
- **ทางลัดใน `TenantPrismaRepository`** (เช่น join workspace → tenant ใน query เดียวแทน 2 query) — ถูกกติกาแล้วหลังย้าย แต่ไม่
  ปรับใน phase 0 เพื่อให้ diff เป็นการย้ายล้วนๆ
- **`Membership` ควรอยู่ domain ไหน** — คงไว้ใน `users` ตามข้อเสนอในเอกสารต้นทาง

## Tests

### Business rule tests

**Rule A — ข้อมูล workspace ต้องไม่หายและไม่เปลี่ยนจากการย้าย**
- ผู้ใช้รัน SQL snapshot ก่อนและหลัง migration บน dev แล้วเทียบผล (ต้องเท่ากันทุกค่า):
  ```sql
  SELECT count(*), md5(string_agg(id || coalesce(name,'') || "tenantId", ',' ORDER BY id))
  FROM "<schema>"."WorkSpaces";
  ```
  (ก่อน: `<schema>` = `workspaces`, หลัง: `tenant`)

**Rule B — ตารางอยู่ที่ใหม่และ integrity เดิมยังถูกบังคับ** —
`server/tenant/infrastructure/prisma/workSpacesSchema.int-spec.ts` (ใหม่, `pnpm test:int`, ยิง dev DB ผ่าน `DATABASE_URL`
แบบเดียวกับ `authAttempt.prisma.repository.int-spec.ts`)
- `it('Rule B: WorkSpaces lives in the tenant schema and the workspaces schema is gone')` — ตรวจ `information_schema.tables`
- `it('Rule B: rooms still cannot reference a workspace that does not exist')` — `room.create` ด้วย `workSpaceId` ที่ไม่มีจริง →
  FK error (ยืนยัน FK ขาเข้ายังอยู่หลัง `SET SCHEMA`)
- `it('Rule B: a workspace still cannot reference a tenant that does not exist')` — FK ขาออก
- red ก่อน migration (ตารางยังอยู่ใน `workspaces`) → green หลังผู้ใช้รัน migration

**Rule C — ไม่มีโค้ดอ้าง domain `workSpaces` เหลือ**
- `pnpm lint` ผ่าน (rule `ddd-boundaries` มองไฟล์ที่ย้ายแล้วเป็น domain `tenant`) และ `server/workSpaces/` ไม่มีอยู่แล้ว +
  `grep -r "@/server/workSpaces/"` ไม่เจอ

**Rule D — พฤติกรรมไม่เปลี่ยน**
- spec เดิมทั้ง 18 ไฟล์ของ workSpaces ย้ายตามไปและผ่าน**โดยแก้แค่ path** — ถ้าต้องแก้อย่างอื่นแปลว่าการย้ายเปลี่ยนพฤติกรรม
- E2E (`pnpm test:e2e`) ผ่าน — global-setup, หน้า dashboard/settings ที่อ่าน workspace profile

### Wiring/plumbing tests

- `tsc --noEmit` — `StoragePublicService` ยัง satisfy contract ของ tenant/users/billing, `ProfilePublicService` implements
  `IMembershipRepository` ที่ path ใหม่, `TenantLimitPublicService` ยัง satisfy port ภายในของ workspace
- `pnpm test` — `storagePublic.service.spec.ts`, `tenantLimitPublic.service.spec.ts`, `profilePublic.service.spec.ts` ผ่าน

## Verification

1. Claude: ย้ายโค้ด + schema + เขียน migration + int-spec → `pnpm lint`, `pnpm test` (unit), grep path
2. **ผู้ใช้:** `make prisma-generate` → Claude รัน `tsc --noEmit` + `pnpm test` อีกรอบ
3. **ผู้ใช้:** SQL snapshot (Rule A, ก่อน) → `make migrate` → SQL snapshot (หลัง) → เทียบ
4. **ผู้ใช้:** `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → ไม่มี diff
5. `pnpm test:int` → Rule B green
6. `pnpm test:e2e` → ผ่าน
7. Manual: สร้าง/แก้/ลบ workspace ที่ `/workspaces`, แก้ข้อมูลหอพักที่ `/settings/information`, เปิด dashboard

## ผลการ implement (ส่วนของ Claude)

- **ย้ายไฟล์:** 57 ไฟล์ด้วย `git mv` (git จับเป็น rename 56 ไฟล์ — ประวัติไฟล์ตามมา) + ลบ
  `workSpaces/domain/contracts/storage.repository.ts` (ใช้ของ tenant) + `tenantLimit.repository.ts` →
  `tenant/domain/repositories/workspaceLimit.repository.ts` — `server/workSpaces/` ไม่มีแล้ว, ไม่มี `@/server/workSpaces/`
  เหลือในโค้ด
- **schema:** `model WorkSpaces` อยู่ท้าย `tenant.prisma` ด้วย `@@schema("tenant")`, ลบ `workspaces.prisma`, ตัด
  `"workspaces"` จาก `base.prisma` — `prisma validate` ผ่าน (`prisma format` จัด alignment ของ `tenant.prisma` ใหม่ — ถ้า
  ไม่นับ whitespace มีแค่ model ที่เพิ่ม)
- **migration:** `prisma/migrations/20261001120000_move_workspaces_to_tenant/migration.sql` (เขียนเอง ตามข้อ 4)
- **CLAUDE.md:** รายชื่อ schema + คำเตือนเรื่องย้าย model ข้าม schema

**TDD:** `workSpacesSchema.int-spec.ts` รันกับ dev DB ก่อนแก้ — Rule B ข้อแรก **fail** (`expected ['workspaces'] to deeply
equal ['tenant']`), FK 2 ข้อผ่าน (guard — ยืนยันด้วย error code `P2003` ไม่ใช่ error อะไรก็ได้)

**ต่างจากแผน 1 จุด (Rule D "แก้แค่ path"):** spec 2 ไฟล์ (`workSpaceProfileRead`/`workSpaceProfileUpdate.orchestrator.spec.ts`)
ต้องเติม `createSignedUrls: vi.fn()` ใน mock ของ storage — เป็นผลตรงจากการใช้ contract ของ tenant ที่เป็น superset (ข้อ 2)
ไม่ใช่การเปลี่ยนพฤติกรรม (workspace ไม่ได้เรียก method นี้)

**ผล (ก่อนผู้ใช้ generate/migrate):** `pnpm lint` 0 error (34 warning เท่ากับ `develop`), `tsc --noEmit` ผ่าน, `pnpm test`
347 files / 1913 tests ผ่าน — ชื่อ model ไม่เปลี่ยน type ของ Prisma client จึงเหมือนเดิม ต่างแค่ SQL ที่ client สร้าง (ต้อง
generate ใหม่)

**ยังเหลือ:** Verification ขั้น 2-7 — E2E ต้องรันหลัง generate + migrate (ก่อนหน้านั้น client เดิมยัง query schema `workspaces`
ผลจึงไม่ได้ทดสอบอะไรใหม่)

## ผลการ verify (หลังผู้ใช้ generate + migrate บน dev)

- **migration:** `20261001120000_move_workspaces_to_tenant` บันทึกใน `_prisma_migrations` ว่า finished ไม่มี error — ตรวจ
  read-only แล้ว: `WorkSpaces` อยู่ใน schema `tenant`, schema `workspaces` ไม่มีแล้ว
- **`prisma migrate diff --exit-code`:** `No difference detected.` (exit 0) — ผู้ใช้รันครั้งแรกเจอ
  `ERROR: prepared statement "s1" already exists` เพราะ `prisma.config.ts` ให้ CLI ใช้ `DATABASE_URL` ซึ่งเป็น **transaction
  pooler** ของ Supabase (port 6543, `pgbouncer=true`) ที่ใช้ prepared statement ของ schema engine ไม่ได้ — รันใหม่ผ่าน
  `DIRECT_URL` (session pooler, port 5432) ผ่าน — runtime ของแอปไม่กระทบ (สร้าง pg pool เองใน `server/share/libs/prisma.ts`)
  — **แก้ถาวรแล้ว** ใน branch `fix/prisma/cli-direct-url`: `prisma.config.ts` ให้ CLI ใช้ `DIRECT_URL` (fallback เป็น
  `DATABASE_URL` เมื่อไม่มี เช่น build บน Vercel) — หมายเหตุแก้ความเข้าใจ: `make migrate`/`pnpm migrate` override
  `DATABASE_URL=$DIRECT_URL` อยู่แล้วจึงไม่เจอปัญหา คำสั่งที่ล้มคือ `pnpm exec prisma migrate diff` แบบ raw ที่ Claude ให้รัน
- **Rule B:** `pnpm test:int` (`workSpacesSchema.int-spec.ts`) **3/3 ผ่าน** — red → green
- **client ที่ generate ใหม่:** มี model `WorkSpaces` ตาม schema ใหม่ (12:45)
- `tsc --noEmit` ผ่าน, `pnpm test` 347 files / 1913 tests ผ่าน
- **E2E:** 13 passed / 0 failed / 1 skipped (skip เดิมที่ขึ้นกับข้อมูล) — global-setup หา workspace ผ่านตารางที่ย้ายแล้วได้

- **Rule A:** snapshot ก่อน (`workspaces.WorkSpaces`) และหลัง (`tenant.WorkSpaces`) **ตรงกันทุกค่า** — `count = 5`,
  `md5 = 301440deecf333e4a8fe5c08d29170a9` (ผู้ใช้รันทั้งสองรอบ และ Claude คำนวณค่า "หลัง" ซ้ำจาก DB แบบ read-only ได้ค่าเดียวกัน)
  → ข้อมูลไม่หาย/ไม่เปลี่ยน

**ยังเหลือ:** เช็ค "Exposed schemas" ของ Supabase (ผู้ใช้) — manual ขั้น 7 พบช่องว่างเรื่อง description ซึ่งมีอยู่ก่อน phase 0 แยกแผนแล้ว
