# Task: Split `prisma/schema.prisma` by Domain

## Story

ตอนนี้ `prisma/schema.prisma` เป็นไฟล์เดียวรวมทุก model ของทุก domain (~520 บรรทัด) ทำให้หา model ยาก และ merge conflict
บ่อยเวลาหลาย domain แก้ schema พร้อมกัน ต้องการแยกไฟล์ schema ออกเป็นไฟล์ย่อย ต่อ domain ให้สอดคล้องกับโครงสร้าง
`server/<domain>/` ที่มีอยู่แล้ว

## Decision: Native Multi-File Schema (ไม่ใช้ merge script)

Prisma 7 (ที่โปรเจกต์นี้ใช้อยู่ — `prisma@7.0.0` / `@prisma/client@7.8.0`) รองรับ multi-file schema แบบ native: ชี้
`schema` ให้เป็น **path ของโฟลเดอร์** แทนไฟล์เดียว แล้ว Prisma CLI จะโหลดทุกไฟล์
`*.prisma` ในโฟลเดอร์นั้นมารวมกันเป็น schema เดียวเองตอน `validate` / `format` / `generate` /
`migrate` — ไม่ต้องมี custom merge script

ยืนยันแล้วด้วยการรัน spike จริง: สร้างโฟลเดอร์ทดสอบที่มี `base.prisma` (generator + datasource)
กับอีก 2 ไฟล์ที่มี model อ้างอิงข้ามไฟล์กัน (`User` ↔ `Post`) แล้วรัน
`prisma validate --schema=<folder>` ผ่านสำเร็จ — Prisma มองเป็น namespace เดียวกันหมด ข้าม domain reference
กันได้ปกติโดยไม่ต้องมี attribute พิเศษใดๆ (นี่คนละเรื่องกับ `@@schema()` /
`multiSchema` ที่เอาไว้ split ตาราง **ข้าม Postgres schema** ซึ่งเราไม่ได้ใช้)

ผลจากการตัดสินใจนี้:

- **ลบ** target `merge-prisma` ออกจาก `Makefile` (สคริปต์ `script/merge-prisma-schemas.ts` ที่ target
  นี้อ้างถึงไม่เคยถูกสร้างขึ้นจริง — เอกสารใน `CLAUDE.md` เขียนดักไว้ล่วงหน้าแต่ยังไม่เคย implement)
- **ลบ** บรรทัดที่พูดถึง `make merge-prisma` ออกจาก `CLAUDE.md` section "Development Commands"
- `../../prisma.config.ts` เปลี่ยน `schema: "prisma/schema.prisma"` → `schema: "prisma/schema"`

## Decision 2: Native Postgres Multi-Schema (`multiSchema`) — เป้าหมาย Modular Monolith เต็มรูปแบบ

> **เพิ่มเข้ามาภายหลัง (2026-07-03):** ตอน Decision 1 ตัดสินใจไปแล้วว่า multi- **file** schema (organize
> โค้ด Prisma ในเครื่อง) กับ `multiSchema`/`@@schema()` (แยกตาราง **ข้าม Postgres schema จริง**) เป็นคนละ
> เรื่องกัน และตอนนั้นเลือกทำแค่ multi-file ก่อน — ตอนนี้ target เปลี่ยนเป็น **เอา `multiSchema` มาใช้ด้วย**
> เพื่อเดินตาม roadmap ไปสู่ modular monolith เต็มรูปแบบ (แต่ละ domain มี Postgres schema เป็นของตัวเอง
> จริงๆ ไม่ใช่แค่แยกไฟล์) **ขอบเขตรอบนี้: DB layer เท่านั้น — ไม่แตะ RLS policy และไม่แตะ application
> layer** (ตรวจแล้วด้วย `grep` ทั้ง repo: ไม่มี `CREATE POLICY`/`ROW LEVEL SECURITY` และไม่มีการใช้
> `$queryRaw`/`$executeRaw` ที่ไหนเลย — โปรเจกต์นี้คุย DB ผ่าน Prisma Client ล้วนๆ ไม่มี raw SQL หรือ RLS
> อยู่แล้วในปัจจุบัน ดังนั้นการย้าย schema รอบนี้จึง **ไม่มี regression risk ด้านนั้น**ให้ต้องกังวล)

### สิ่งที่จะเปลี่ยน

1. `prisma/schema/base.prisma` — เพิ่ม `previewFeatures = ["multiSchema"]` ใน `generator client` (ต้อง verify ตอน
   implement จริงว่า Prisma 7.0.0 ยังต้องใช้ preview flag นี้อยู่หรือ GA แล้ว — เช็คจาก error message ของ
   `prisma validate` ตอนใส่ `@@schema()` โดยไม่มี flag นี้ก่อน) และเพิ่ม `schemas = [...]`
   ใน `datasource db` block
2. ทุกไฟล์ domain (`users.prisma`, `logger.prisma`, `tenant.prisma`, `workspaces.prisma`, `rooms.prisma`,
   `billing.prisma`, `meter.prisma`) — เพิ่ม `@@schema("<domain>")` ให้ **ทุก model และทุก enum** ในไฟล์ นั้น (ดูตาราง
   Postgres Schema Mapping ด้านล่าง)
3. Task 3 (reset DB + สร้าง baseline migration ใหม่) เป็นจังหวะที่เหมาะที่สุดที่จะทำเรื่องนี้พร้อมกัน —
   เพราะสร้างตารางใหม่ทั้งหมดจาก schema ที่มี `@@schema()` แล้วได้เลยในคราวเดียว (`CREATE SCHEMA` +
   `CREATE TABLE` ตรงๆ) โดยไม่ต้องมี migration แยกสำหรับ `ALTER TABLE ... SET SCHEMA` ทีหลัง

### Postgres Schema Mapping

ใช้ชื่อ schema เดียวกับชื่อไฟล์ domain (ไม่มี `public` เป็นเจ้าของ model ใดๆ อีกต่อไป แต่ยังต้องคง
`public` ไว้ใน `schemas` array เพราะ Postgres/Supabase ต้องมี `public` schema อยู่เสมอ และ Prisma จะใช้ schema แรกใน
list เป็นที่เก็บตาราง `_prisma_migrations` — กำหนดให้เป็น `public` ตามธรรมเนียม):

| Postgres Schema | ไฟล์                 | Models / Enums                                                                                                                                                                                                                          |
|-----------------|---------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `public`        | -                   | (ไม่มี model เจ้าของ — ใช้เก็บ `_prisma_migrations` เท่านั้น)                                                                                                                                                                                   |
| `users`         | `users.prisma`      | `Profile`, `Membership`, `Role`, `EnumRole`, `Permission`, `RolePermission`                                                                                                                                                             |
| `logger`        | `logger.prisma`     | `AuditActorType`, `ErrorLog`, `AuditLog`                                                                                                                                                                                                |
| `tenant`        | `tenant.prisma`     | `Plan`, `Feature`, `PlanFeature`, `FeatureLimit`, `Menu`, `Tenant`, `TenantFeatureOverride`                                                                                                                                             |
| `workspaces`    | `workspaces.prisma` | `WorkSpaces`                                                                                                                                                                                                                            |
| `rooms`         | `rooms.prisma`      | `Room`, `RoomStatus`                                                                                                                                                                                                                    |
| `billing`       | `billing.prisma`    | `UtilityType`, `BillingConfig`, `UtilitySetting`, `CommonExpense`, `ExpenseMethod`, `Adjustment`, `AdjustmentType`, `RoomSubscription`, `SpecialCharge`, `BillStatus`, `BillingCycle`, `Invoice`, `InvoiceItem`, `ItemCategory`, `Slip` |
| `meter`         | `meter.prisma`      | `MeterReading`                                                                                                                                                                                                                          |

Cross-schema relation (เช่น `AuditLog.user → Profile`, `Adjustment.room → Room`) ใช้ได้ปกติใน Postgres — FK ข้าม schema
ทำได้อยู่แล้ว ไม่ต้องมี attribute พิเศษเพิ่มเติมนอกจาก `@@schema()` บนตัว model เอง

### Out of scope รอบนี้ (deferred — บันทึกไว้กันลืม ไม่ใช่ต้องทำตอนนี้)

- **RLS policy** — ปัจจุบันไม่มี policy อยู่แล้ว (verify ด้วย grep) จึงไม่มีอะไรต้อง migrate; ถ้าอนาคตมีคน เปิด RLS
  บนตารางเหล่านี้ ต้องเขียน policy ใหม่โดยอ้างอิง schema ให้ถูก (`users.Profile` ไม่ใช่
  `public.Profile`)
- **Supabase "Exposed schemas" (PostgREST/Data API)** — Supabase by default expose แค่ schema `public`
  ผ่าน auto-generated REST/GraphQL API; แอปนี้คุย DB ผ่าน Prisma (server-side, direct Postgres connection) ล้วนๆ
  ไม่ได้พึ่ง Supabase Data API จึงไม่กระทบ แต่ถ้าอนาคตมีใครอยาก query ตารางพวกนี้ผ่าน Supabase client-side SDK
  ต้องไปเพิ่ม schema ใน "Exposed schemas" ที่ Supabase Dashboard เอง (นอก ขอบเขต Prisma migration)
- **DB role grants** (`GRANT USAGE ON SCHEMA ... TO anon, authenticated, service_role`) — connection user ที่ Prisma ใช้
  (`postgres.<project-ref>` จาก `DATABASE_URL`) เป็น owner อยู่แล้วมีสิทธิ์เต็มบน schema ใหม่ที่สร้างเองโดยอัตโนมัติ
  ไม่ต้อง grant เพิ่มสำหรับ Prisma เอง — grant พวกนี้จำเป็นเฉพาะตอนมี role อื่น (เช่น `anon`/`authenticated` ผ่าน
  Supabase Data API) มา query ตรง ซึ่งไม่ใช่ use case ปัจจุบัน

## Domain → File Mapping

อิงตามการ grep การใช้งาน `prisma.<model>` จริงใน `server/<domain>/infrastructure` เพื่อ map model เข้า domain
ให้ตรงกับเจ้าของจริง (ไม่ใช่เดาจากชื่อ):

| ไฟล์ใหม่                            | Models / Enums                                                                                                                                                                                                                          | อ้างอิงจาก domain     |
|-----------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|---------------------|
| `prisma/schema/base.prisma`       | `generator client`, `datasource db` เท่านั้น                                                                                                                                                                                               | -                   |
| `prisma/schema/users.prisma`      | `Profile`, `Membership`, `Role`, `EnumRole`, `Permission`, `RolePermission`                                                                                                                                                             | `server/users`      |
| `prisma/schema/logger.prisma`     | `AuditActorType`, `ErrorLog`, `AuditLog`                                                                                                                                                                                                | `server/logger`     |
| `prisma/schema/tenant.prisma`     | `Plan`, `Feature`, `PlanFeature`, `FeatureLimit`, `Menu`, `Tenant`, `TenantFeatureOverride`                                                                                                                                             | `server/tenant`     |
| `prisma/schema/workspaces.prisma` | `WorkSpaces`                                                                                                                                                                                                                            | `server/workSpaces` |
| `prisma/schema/rooms.prisma`      | `Room`, `RoomStatus`                                                                                                                                                                                                                    | `server/rooms`      |
| `prisma/schema/billing.prisma`    | `UtilityType`, `BillingConfig`, `UtilitySetting`, `CommonExpense`, `ExpenseMethod`, `Adjustment`, `AdjustmentType`, `RoomSubscription`, `SpecialCharge`, `BillStatus`, `BillingCycle`, `Invoice`, `InvoiceItem`, `ItemCategory`, `Slip` | `server/billing`    |
| `prisma/schema/meter.prisma`      | `MeterReading`                                                                                                                                                                                                                          | `server/meter`      |

หมายเหตุ: `server/auth` และ `server/storage` ไม่มี Prisma model เป็นของตัวเอง (auth คุยกับ Supabase Auth โดยตรง, storage
คุยกับ Supabase Storage) จึงไม่มีไฟล์ schema แยกสำหรับ 2 domain นี้

Cross-domain relations ที่ต้องข้ามไฟล์ (ใช้ได้ปกติ ไม่ต้องทำอะไรพิเศษเพราะ namespace เดียวกัน แต่ต้อง
ระวังตอนย้ายไฟล์ไม่ให้พลาด field):

- `AuditLog.user` → `Profile` (logger → users)
- `Membership.workspace` → `WorkSpaces` (users → workspaces)
- `WorkSpaces.tenant` → `Tenant`, `Tenant.plan` → `Plan` (workspaces → tenant)
- `Room.workspace`, `CommonExpense.workspace`, `Adjustment.workspace`, ... → `WorkSpaces` (billing/rooms → workspaces)
- `Adjustment.room`, `RoomSubscription.room`, `SpecialCharge.room`, `MeterReading.room`, `Invoice.room` → `Room`
  (billing/meter → rooms)

## Execution Policy

1. **Analyze:** อ่าน `@CLAUDE.md` ก่อนเริ่มทุก Task
2. **Sequential Execution:** ทำตามลำดับ Task ด้านล่างทีละข้อ
3. **Wait for Approval:** จบแต่ละ Task ให้ **"หยุด"** รอ confirm ก่อนไป Task ถัดไปเสมอ — โดยเฉพาะ Task 3 (ลบ migration +
   reset DB) ที่เป็น **destructive operation ต้องขอ confirm แยกอีกครั้ง**
   ก่อนรันจริง แม้จะ approve แผนนี้ไปแล้วก็ตาม
4. **Quality Gates:** ก่อนปิดงานทุก Task ต้องรัน `pnpm lint`, `pnpm build` (มี `tsc` strict ในตัว),
   `pnpm test` ให้ผ่าน ตามกฎใน `@CLAUDE.md`

---

## Task Breakdown

### 1. Split schema files

- [x] สร้างโฟลเดอร์ `prisma/schema/`
- [x] แตกไฟล์ตามตาราง mapping ด้านบน (copy model/enum block ทั้งก้อน คง field/relation/index เดิม ทุกตัวอักษร — ห้ามแก้
  constraint ใดๆ ในขั้นนี้ เพราะเป็น refactor ล้วนๆ ไม่ใช่ migration)
  — verify แล้วว่า 34 models/enums ตรงกับต้นฉบับ 100% (byte-diff ของแต่ละ block ตรงเป๊ะ)
- [x] ลบ `prisma/schema.prisma` (ไฟล์เดิม) ทิ้งหลัง verify ครบ
- [x] แก้ `../../prisma.config.ts`: `schema: "prisma/schema.prisma"` → `schema: "prisma/schema"`
- [x] รัน `npx prisma validate` และ `npx prisma format` ให้ผ่าน (format ไม่มี diff ใดๆ — ไฟล์ที่แตกมา
  จัดเรียงเรียบร้อยอยู่แล้ว)
- [x] รัน `make prisma-generate` (`pnpm dlx prisma generate`) แล้วตรวจว่า `generated/prisma` ออกมา เหมือนก่อน split —
  **พบบั๊กระหว่างทาง:** `base.prisma` มี `output = "../generated/prisma"` ซึ่งอ้างอิง relative path เดิมตอนอยู่ที่
  `prisma/schema.prisma`; พอย้ายไปอยู่ที่ `prisma/schema/base.prisma`
  (ลึกขึ้น 1 level) path เดิมจะ resolve ไปที่ `prisma/generated/prisma` แทนที่จะเป็น `generated/prisma`
  ที่ root ซึ่ง `server/share/libs/prisma.ts` import อยู่ (`@/generated/prisma/client`) — แก้เป็น
  `../../generated/prisma` แล้ว regenerate ใหม่ ตรวจสอบว่า export type/const ทั้งหมดตรงกับก่อน split 100%
  (ต่างกันแค่ลำดับการประกาศ type เพราะลำดับไฟล์เปลี่ยน ไม่กระทบ behavior)
- [x] Quality Gates check — `pnpm lint` (0 errors), `pnpm build` (0 type errors), `pnpm test` (17 files / 123 tests
  ผ่านหมด)

### 2. Update tooling docs/scripts

- [x] ลบ target `merge-prisma` ออกจาก `Makefile` (ยืนยันแล้วว่า `script/merge-prisma-schemas.ts` ที่ target
  นี้อ้างถึงไม่เคยมีอยู่จริงในโปรเจกต์)
- [x] ลบบรรทัด `make merge-prisma` ออกจาก `@CLAUDE.md` (section 1 "จาก `Makefile`")
- [x] เพิ่มหมายเหตุสั้นๆ ใน `@CLAUDE.md` ว่า schema อยู่ที่ `prisma/schema/*.prisma` (multi-file native ของ Prisma 7)
  แยกไฟล์ตาม domain
- [x] Quality Gates check — `pnpm lint` (0 errors), `pnpm build` (0 type errors), `pnpm test` (17 files / 123 tests
  ผ่านหมด)

### 3. Delete migrations & create fresh baseline (destructive — ขอ confirm ก่อนรัน)

> **สถานะปัจจุบัน (ยังไม่ commit):** `git status` แสดงว่าทุกโฟลเดอร์ย่อยใน `prisma/migrations/` ถูกลบใน
> working tree แล้ว (เหลือแค่ `migration_lock.toml`) แต่ยังไม่ได้รัน DB reset หรือสร้าง migration ใหม่ —
> ขั้นตอนที่เหลือของ Task นี้ต้องทำต่อให้ครบก่อนถึงจะปิด Task 3 ได้ `DATABASE_URL`/`DIRECT_URL` ใน
> `.env` ปัจจุบันชี้ไปที่ Supabase Cloud dev project (ไม่ใช่ local) — ตาม memory เป็น dev project ที่ไม่มี
> ข้อมูลจริง reset ได้ปลอดภัย แต่ต้อง **ยืนยันกับ user อีกครั้งก่อนรันจริงทุกครั้ง**ตาม Execution Policy

**ขอบเขตของ Task นี้ (ตามคำขอล่าสุด): focus เฉพาะผลกระทบต่อ database layer เท่านั้น** — ไม่รวม
`pnpm test` ใน quality gate ของ Task นี้ (test suite จะ verify แยกใน Task 4 ตามปกติ) และตอนนี้ Task นี้ ครอบคลุมทั้ง (a)
reset migration history ให้ตรงกับ multi-file split และ (b) เพิ่ม native `multiSchema`
ตาม [Decision 2](#decision-2-native-postgres-multi-schema-multischema--เป้าหมาย-modular-monolith-เต็มรูปแบบ)
ไปพร้อมกันในการสร้าง baseline migration รอบเดียว เอกสารส่วนนี้เขียนเป็น "แผน" ก่อน ยังไม่ implement ตาม Execution Policy
ข้อ 3

#### 3.0 Database Impact Analysis (วิเคราะห์ก่อนลงมือ)

มี 2 การเปลี่ยนแปลงที่ต้อง reset DB คนละสาเหตุกัน ต้องแยกให้ชัดเพื่อไม่ให้สับสนตอน verify:

1. **Multi-file split (Task 1)** — ไม่เปลี่ยนแปลง DB schema เลย model/field/relation/index ทุกตัว copy มาแบบ
   byte-identical (verify แล้วใน Task 1) ตัวการที่ทำให้ต้อง reset DB จากส่วนนี้คือ **การลบไฟล์ migration ออกจาก working
   tree** (ไม่ใช่ตัว schema split เอง) — Postgres เก็บ history ไว้ในตาราง
   `_prisma_migrations` โดยอ้างอิงชื่อโฟลเดอร์ migration ที่ apply ไปแล้วบน dev DB ปัจจุบัน พอลบโฟลเดอร์
   ออกจากเครื่องแต่ DB ยังมี row อ้างถึงชื่อพวกนั้นอยู่ → `prisma migrate dev`/`deploy` ครั้งถัดไปจะเจอ **drift**
   (migration history mismatch)
2. **Native `multiSchema` (Decision 2, เพิ่มใหม่รอบนี้)** — เปลี่ยน DB shape จริง ไม่ใช่ no-op อีกต่อไป:
   ทุกตารางจะย้ายจาก `public` ไปอยู่ schema ของ domain ตัวเอง (`users`, `billing`, `rooms`, ...) ต้องมี
   `CREATE SCHEMA` ใหม่ 7 schema และ `CREATE TABLE`/FK/index ทุกตัวถูกสร้างใหม่ใน schema ที่ถูกต้อง — นี่ คือ
   **การเปลี่ยนแปลงที่ตั้งใจ** (intentional DDL change) ไม่ใช่ error ถ้า diff ไม่ว่าง

เพราะทั้งสองเหตุผลชนกันพอดีที่ Task 3 (ต้อง reset อยู่แล้วจากข้อ 1) จึงเลือกทำข้อ 2 (`@@schema()`) แทรก
เข้ามาในจังหวะเดียวกัน — ประหยัดกว่าการทำ `ALTER TABLE ... SET SCHEMA` เป็น migration แยกทีหลัง

**Pre-check ที่ไม่ destructive (รันได้ก่อนขอ confirm ทั้งคู่):**

```bash
# Check A — รันก่อนแก้ไฟล์ .prisma ใดๆ เพิ่ม: เทียบ live DB ปัจจุบันกับ split schema (ก่อนเพิ่ม @@schema)
# คาดหวังผลลัพธ์ "No difference detected" — ยืนยันว่า multi-file split (Task 1) ไม่กระทบ DB shape เลย
npx prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema \
  --script

# Check B — รันหลังเพิ่ม previewFeatures + schemas array + @@schema() ครบทุก model/enum แล้ว
# คาดหวัง diff ที่ "ไม่ว่าง" แต่ต้องมีแค่ CREATE SCHEMA + ย้ายตาราง/FK/index เข้า schema ใหม่ — ต้องไม่มี
# DROP COLUMN / ALTER COLUMN TYPE / DROP CONSTRAINT ที่ไม่ได้ตั้งใจปนมา (สัญญาณว่า @@schema พิมพ์ผิดหรือ
# ลืมใส่บาง model จนตกไปอยู่ schema อื่นโดยไม่ตั้งใจ)
npx prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema \
  --script
```

#### Steps

- [x] ลบทุกโฟลเดอร์ย่อยใน `prisma/migrations/` (เก็บ `migration_lock.toml` ไว้) — ทำไปแล้วใน working tree, ยังไม่ได้
  commit
- [ ] รัน **Check A** ด้านบน และตรวจว่าได้ผลลัพธ์ว่าง (ไม่ destructive, ไม่ต้องขอ confirm)
- [ ] เพิ่ม `schemas = ["public", "users", "logger", "tenant", "workspaces", "rooms", "billing",
      "meter"]` ใน `datasource db` ของ `base.prisma`
- [ ] รัน `npx prisma validate --schema=prisma/schema` แบบยังไม่ใส่ `previewFeatures` ก่อน เพื่อดู error message จริงว่า
  Prisma 7.0.0 ยังต้องการ `previewFeatures = ["multiSchema"]` อยู่หรือ GA แล้ว (ไม่ เดา — ยึดตาม error/behavior
  จริงแบบเดียวกับที่ verify multi-file split ไว้ใน Task 1) แล้วเพิ่ม
  `previewFeatures = ["multiSchema"]` ใน `generator client` เฉพาะถ้า validate ยังฟ้อง
- [ ] เพิ่ม `@@schema("<domain>")` ให้ครบทุก model และทุก enum ในแต่ละไฟล์ตาม Postgres Schema Mapping table ด้านบน (7
  ไฟล์ domain — ห้ามพลาดตัวใดตัวหนึ่ง โดยเฉพาะ enum ที่มักถูกลืม)
- [ ] รัน `npx prisma validate` และ `npx prisma format` ให้ผ่านอีกครั้งหลังใส่ `@@schema()` ครบ
- [ ] รัน **Check B** ด้านบน แล้วตรวจ script ที่ได้ด้วยตาว่ามีแค่ `CREATE SCHEMA` / ย้ายตาราง-FK-index เข้า schema ใหม่
  ไม่มี DDL ที่ทำลายข้อมูล/constraint โดยไม่ตั้งใจ
- [ ] **ยืนยันก่อนรัน:** คำสั่งถัดไปจะ drop และล้างข้อมูลทั้งหมดใน database ที่ชี้โดย
  `DATABASE_URL`/`DIRECT_URL` ปัจจุบัน (Supabase Cloud dev project) — **ห้ามรันถ้า `.env` ถูกสลับไป ชี้ database
  ที่มีข้อมูลจริงเด็ดขาด**, ต้อง double-check ค่าใน `.env` ก่อนกด confirm ทุกครั้ง
- [ ] รัน `npx prisma migrate reset` (หรือ `make supabae-db-reset` ถ้าใช้ local Supabase) เพื่อล้าง DB ให้ ตรงกับ "ไม่มี
  migration history" (แทนที่จะเป็น partial state) — ล้างทั้ง schema และ
  `_prisma_migrations`
- [ ] รัน `make migrate-dev name=init_split_schema_multi_schema` (`prisma migrate dev --name
      init_split_schema_multi_schema`) จาก schema folder ใหม่ (มี `@@schema()` ครบแล้ว) เพื่อสร้าง migration
  บทเดียวที่ครอบคลุมทุก `CREATE SCHEMA` + ทุกตารางในแต่ละ schema ที่ถูกต้อง แล้ว apply ทันที
- [ ] ตรวจ `migration.sql` ที่ได้:
    - มี `CREATE SCHEMA IF NOT EXISTS` ครบทั้ง 7 schema (users, logger, tenant, workspaces, rooms, billing, meter)
    - ทุก `CREATE TABLE` อยู่ใต้ schema ที่ถูกต้องตาม mapping table (ไม่มีตารางไหนตกค้างอยู่ `public`)
    - จำนวนตาราง/enum ตรงกับ schema (`grep -c "^model\|^enum"` ใน `prisma/schema/*.prisma` เทียบกับ จำนวน
      `CREATE TABLE`/
      `CREATE TYPE` ใน migration.sql)
    - Cross-schema FK (เช่น `billing.\"Invoice\"` → `rooms.\"Room\"`) ถูกสร้างถูกต้อง ไม่มี error
- [ ] รัน `npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema
      --script` อีกครั้งหลัง apply baseline migration แล้ว — ต้องได้ผลลัพธ์ว่าง (ยืนยันว่า DB หลัง reset ตรงกับ schema
  (รวม `@@schema()`) เป๊ะ ไม่มี drift หลงเหลือ)
- [ ] รัน `pnpm seed` เพื่อ verify ว่า seed script ยังทำงานได้ปกติกับ schema/DB ใหม่ — โดยเฉพาะ insert ที่ อ้าง FK ข้าม
  schema (เช่น สร้าง `Room` แล้วสร้าง `Invoice` อ้างถึง) ต้องผ่านโดยไม่มี FK/constraint error (เช็คเฉพาะว่า insert ผ่าน
  ไม่ต้องรัน `pnpm test`)
- [ ] Quality Gates (เฉพาะที่เกี่ยวกับ DB layer สำหรับ Task นี้): `pnpm lint`, `pnpm build` ผ่าน — **ข้าม `pnpm test`
  ตามขอบเขตที่ระบุไว้ด้านบน** (จะรันเต็มอีกครั้งใน Task 4)

### 4. Final verification

- [ ] รัน `pnpm build` เต็มโปรเจกต์ (type-check ทุก `server/**/*.prisma.repository.ts` ที่ import type จาก
  `@prisma/client` / `generated/prisma`) ให้ผ่านโดยไม่มี type error ใหม่
- [ ] รัน `pnpm test` ให้ผ่านทั้งหมด (โดยเฉพาะ integration test ที่แตะ Prisma repository จริง)
- [ ] Sanity-check manual: เปิดแอป, ลอง flow หลักที่แตะ cross-domain relation (เช่น สร้าง Room → ดู Invoice → ดู
  AuditLog) เพื่อ confirm relation ข้ามไฟล์ทำงานถูกต้องหลัง split จริง

---

## Rollback Plan

ถ้า Task 1-2 มีปัญหา: revert ผ่าน git (ยังไม่แตะ migration/DB จนกว่าจะถึง Task 3) แก้ได้ฟรีไม่มี ผลกระทบต่อ DB

ถ้า Task 3 มีปัญหาหลัง reset ไปแล้ว: ไม่มี rollback อัตโนมัติเพราะ data ใน local/dev DB ถูกล้างไปแล้ว — ต้องรัน
`pnpm seed` ใหม่เพื่อกู้ข้อมูลตัวอย่าง (นี่คือเหตุผลที่ Task 3 ต้อง confirm แยกก่อนรันจริง และต้องเป็น local/dev DB
เท่านั้น)

ถ้า `multiSchema` (Decision 2) มีปัญหาเฉพาะส่วน (เช่น cross-schema FK พังหรือ generated client ผิดปกติ)
หลัง revert `@@schema()`/`schemas`/`previewFeatures` ออกจากไฟล์ `.prisma` แล้วต้อง `prisma migrate reset`

+ สร้าง baseline migration ใหม่อีกรอบเสมอ (ย้อนกลับแบบ non-destructive ไม่ได้เพราะเป็นการเปลี่ยน physical schema
  ของตาราง) — เพราะฉะนั้นควรทำ Check A/B ใน 3.0 ให้ครบก่อน confirm รันจริงทุกครั้ง

## Execution Instructions

เมื่อเริ่มงาน ให้พิมพ์ยืนยันว่า:
"ฉันได้อ่าน CLAUDE.md แล้ว และพร้อมจะเริ่ม Task ที่ 1 [Split schema files] ตาม Pattern ที่กำหนด"
