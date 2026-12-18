# สรุปการตัดสินใจ: แยกขอบเขต schema ระหว่าง domain อย่างเคร่งครัด (ห้าม join ข้าม schema)

> **สถานะ:** ✅ ครบทุก phase (2026-10-03) — การข้าม domain ระดับข้อมูลเหลือ **0** ไม่มี FK/relation/join ข้าม domain และไม่มี
> baseline ยกเว้น (บังคับด้วย `architecture/schemaOwnership.spec.ts`) — ดูตารางหัวข้อ 10
>
> (เดิม: สรุปผลการคุย + ข้อเสนอแนวทาง 2026-10-01 — implement แยกทีละ phase ตาม workflow Trace → Plan → Approve → TDD)
>
> ที่มา: ผู้ใช้พบว่า `TenantPrismaRepository.findFeatureLimitContextByWorkSpaceId`
> (`server/tenant/infrastructure/prisma/tenant.prisma.repository.ts:92-129`) query ตาราง `WorkSpaces` ของ domain อื่นตรงๆ
> — ต่อยอดจาก `docs/fix/security/tenant-and-cross-domain-leak-audit.md` (audit ปิดครบแล้ว แต่ audit นั้นตรวจแค่ระดับ import)

## 1. กติกา (ตัดสินแล้ว)

**ห้าม query ข้ามขอบเขต schema ของ Prisma ทุกรูปแบบ:**

- ห้ามมี `@relation` ไปยัง model ที่ประกาศในไฟล์ schema ของ domain อื่น — เก็บ FK เป็น scalar ธรรมดา (เช่น
  `workSpaceId String` + index)
- ห้าม `where`/`include`/`select`/`connect` ผ่าน relation ข้าม schema
- ห้ามเรียก `client.<model>` ของ domain อื่นตรงๆ
- ข้อมูลของ domain อื่นได้มาทาง **Public Service ของเจ้าของเท่านั้น** (list ใช้ batch method ครั้งเดียวต่อ list ไม่ใช่ต่อแถว)
- ทุกตารางที่ต้อง scope ต้องมีคอลัมน์ scope ของตัวเอง (เช่น `workSpaceId`) — กรองโดยไม่ต้อง join

> กติกานี้ผู้ใช้เคยระบุไว้แล้วตอนทำ dynamic menu (`Permission.featureKey` เป็น soft reference — "no join cross domain") และ
> payment method (Decision 5) แต่ไม่เคยถูกเขียนเป็นกติกาถาวรใน `CLAUDE.md` และไม่มีเครื่องมือตรวจ — จึงมีการเพิ่ม join
> ข้าม schema ใหม่เข้ามาอีก (รวม T3 ใน `MemberShipPrismaRepository.findFirst` ที่ Claude เพิ่มเอง) — **ต้องบังคับด้วย
> tooling ไม่ใช่ความจำ**

## 2. เหตุผล

- **ผู้ใช้เป็น solo developer** ทำทุกอย่างเอง (หาลูกค้า, support, แก้ bug, scale, ออก product ใหม่) และไม่มีแผนจ้างทีม —
  ขอบเขตที่ชัดทำให้ถือระบบไว้ในหัวได้: bug ของ billing อยู่ใน billing หรือ contract ที่ billing เรียก ไม่ต้องไล่ว่า query ของ
  domain อื่นแตะตารางไหน
- **ใช้เป็น template ของ product ถัดไป** (เช่น ระบบจัดการคลินิก) — `auth`/`users`/`tenant`/plan/permission/logging ต้องยกไปใช้
  ได้ทั้งก้อน ซึ่งเป็นไปได้ก็ต่อเมื่อไม่ผูกกับตารางเฉพาะของหอพัก (เช่น `room`)
- **เลือก modular monolith เพื่อให้แยกทีหลังได้ง่าย** — deploy เป็นก้อนเดียว แต่แต่ละ module เป็นเจ้าของข้อมูลตัวเองและคุยผ่าน
  contract เท่านั้น การแยกเป็น service = สลับ Public Service จาก local เป็น remote ที่ composition root — join ข้าม schema คือ
  สิ่งที่ทำให้ modular monolith กลายเป็นก้อนที่พันกันโดยไม่รู้ตัว **การ "เตรียมพร้อมสำหรับ microservice" จึงไม่ใช่โปรเจกต์ใน
  อนาคต แต่คือการรักษาขอบเขตตั้งแต่วันนี้**
- ตอนนี้ **ยังไม่มีแผนแยกเป็น API หรือ microservice** — แต่ต้องไม่ทำอะไรที่ปิดทางนั้น

## 3. สภาพปัจจุบัน (วัดจากโค้ดจริง 2026-10-01)

**relation ข้าม schema ใน Prisma: 17 FK** (34 relation field)

| จาก → ไป | FK |
|---|---|
| billing → workspaces | 7 |
| billing → rooms | 4 |
| rooms → workspaces | 1 |
| users → workspaces | 1 |
| workspaces → tenant | 1 |
| meter → rooms | 1 |
| platformAdmin → users | 1 |
| logger → users | 1 |

**จุดในโค้ดที่ข้าม schema: ~60** — relation join (`where`/`include`/`select`/`connect`) **46** จุดใน 14 repository + อ่าน
ตารางของ domain อื่นตรงๆ **14** จุด:

| Repository | อ่านตารางของ domain อื่นตรงๆ |
|---|---|
| `tenant.prisma.repository.ts` | `workSpaces` ×7 (workspace → tenant) + join `tenant.workspaces` ×3 (รวมดึง**ชื่อ workspace** ใน `PURCHASE_INCLUDE`) |
| `room.prisma.repository.ts` | `workSpaces` ×1 (`countByTenantOfWorkSpaceId`) |
| `memberShip.prisma.repository.ts` | `workSpaces` ×1 + join `workspace` (รวม T3) |
| billing: adjustment, billingCycle, roomSubscription, specialCharge | `room` ×10 (เช็คเจ้าของห้อง + generation อ่านค่าเช่า/ชื่อห้อง) |

**ข้อสังเกต:**
- lint rule `ddd-boundaries` ตรวจแค่ **import** — Prisma client เปิดทุก model ให้ทุก domain จึงไม่มีอะไรจับการข้ามระดับตาราง
- ไม่ใช่ tenant leak — ทุก hop เริ่มจาก `workSpaceId` ของ session — แต่เป็น coupling: domain หนึ่งผูกกับรูปร่างตารางของอีก domain
- `MeterReading` **ไม่มี `workSpaceId`** — scope ผ่าน `room.workSpaceId` อย่างเดียว
- ตารางของ auth (`AuthAttempt`, `PasswordResetToken`, `PasswordResetAttempt`) ประกาศอยู่ใน `logger.prisma` ไม่ใช่ schema ของ auth

## 4. ทางเลือกที่พิจารณา

| | วิธี | ผล |
|---|---|---|
| Option 1 | อนุญาต join เพื่อ scope, ห้ามดึงข้อมูลธุรกิจของ domain อื่น | ❌ ไม่เลือก — ขัดกติกาข้อ 1 (ยังผูกกับตารางของ domain อื่น) |
| Option 2 | resolve `tenantId` ครั้งเดียวต่อ request ใส่ action context | ✅ ใช้เป็น**กลไกเสริม**ของ Option 3 (ข้อ 7) |
| **Option 3** | **แยกเด็ดขาด — ทุกอย่างข้าม domain ผ่าน Public Service** | ✅ **เลือก** |

## 5. กติกาการเขียน log (ตกลงแล้ว)

| ประเภท | log |
|---|---|
| Mutation (create/update/delete) | ลง `AuditLog` (`logAuditSuccess`) |
| Read — **รวม read ผ่าน Public Service ทุกตัว** | ระดับ `debug` พร้อม `traceId` (ไม่ลง `AuditLog`) |
| ล้มเหลว (ทุกประเภท) | ลง `AuditLog` (`logAuditFail`) |

เหตุผล: `WinstonLogger` มี `PrismaTransport` ระดับ `info` — ทุก `logAuditSuccess` = 1 insert การแยกเด็ดขาดทำให้ read ข้าม
domain เพิ่มขึ้นมาก (list, dashboard, เมนูทุกหน้า) ถ้ายังลง `AuditLog` ทุก read จะเป็นหลาย row ต่อการเปิดหน้า — กติกานี้แทน
ข้อยกเว้นแคบๆ ของ authorization ที่ทำไว้ใน C2 (`logHotPathReadSuccess`)

## 6. จังหวะเวลา: ทำ **ก่อน** release production ครั้งแรก (ตัดสินแล้ว)

ทำตอนนี้ (ยังไม่มีลูกค้า) ความเสี่ยงต่ำกว่าทำหลังมีลูกค้าชัดเจน:

| ปัจจัย | ทำตอนนี้ | ทำหลังมีลูกค้า |
|---|---|---|
| ข้อมูล | migration/backfill บน dev DB ที่ทิ้งได้ | backfill ข้อมูลบิลจริงที่ผิดไม่ได้ |
| production schema | production ยังไม่ได้ 6 migration ของสัปดาห์นี้ — เริ่มต้นแบบสะอาดได้เลย | ต้อง migrate join ออกขณะมีคนใช้ |
| ผลกระทบถ้าพลาด | พังแค่ข้อมูลทดสอบ | พังบิลจริง (เงิน) และ authorization |
| ต้นทุนที่สะสม | ~60 จุด | เพิ่มทุก feature ใหม่ที่ทำตาม pattern เดิม |

ตาข่ายความปลอดภัยมีพร้อม: unit test 1913 ข้อ + E2E เขียว (14/0/0)

## 7. แนวทางเมื่อแยกเด็ดขาด (ข้อเสนอ)

1. **schema** — ลบ `@relation` ข้าม schema ทั้ง 17 ตัว เก็บ FK เป็น scalar + index — ยอมเสีย FK constraint/cascade ระดับ DB
   ข้าม domain (ตรวจความถูกต้องผ่าน Public Service ของเจ้าของตอนเขียนแทน — แบบเดียวกับที่ service แยกกันทำ)
2. **คอลัมน์ scope ของตัวเอง** — เพิ่ม `MeterReading.workSpaceId` (migration + backfill) และเลิก join `room.workSpaceId`
   ซ้ำใน billing ที่มี `workSpaceId` อยู่แล้ว
3. **`tenantId` ใน request context** — authorization resolve ครั้งเดียวต่อ request (คู่กับ `workSpaceId`)
4. **batch Public Service read** สำหรับข้อมูลแสดงผล (ชื่อห้องใน list ของ billing, ชื่อ workspace ในรายการซื้อแผน)
5. **transaction ข้าม domain** (มี 2 จุด: provisioning ตอน signup 3 domain, revise invoice ↔ meter correction) — ใช้
   `xxxPublicService(tx)` ได้ต่อในฐานะ **escape hatch ของ monolith เท่านั้น** เขียนกำกับไว้ เพราะตอนแยก service จุดนี้ต้องใช้
   compensation/outbox
6. **บังคับด้วยเครื่องมือ** — สร้าง map model → domain จาก `prisma/schema/*.prisma` แล้วให้ CI fail ถ้า repository แตะ model
   นอก schema ของตัวเอง (ปิดช่องที่ lint ระดับ import มองไม่เห็น)
7. **ลดพิธีรีตอง** — script generator สำหรับ UseCase/Orchestrator + spec ของ Public Service method (C2 สร้าง 9 คู่จาก
   ตารางเดียว) ให้การทำตาม pattern เป็นคำสั่งเดียว ไม่ใช่งานเขียนมือเป็นชั่วโมง

## 8. ย้าย Workspaces เข้า Tenant หรือแยกไว้? (ประเมินแล้ว — แนะนำย้าย)

**เหตุผลเชิงความเกาะกลุ่ม:** tenant (บัญชี, แผน, สถานะ, trial, การซื้อ) กับ workspace (ทรัพย์สิน/สาขาภายใต้บัญชีนั้น) เปลี่ยนไป
ด้วยกันและมีกติการ่วม (limit จำนวน workspace เป็นกติกาของ tenant, ทุกคำถามของ tenant เริ่มจาก workspace) — `WorkSpaces`
ไม่มีอะไรเฉพาะหอพัก ใน product คลินิก workspace = สาขา ยกไปได้ทั้งก้อน

| | **A: ย้าย workSpaces เข้า tenant** | **B: แยกไว้ แก้แบบ Public Service** |
|---|---|---|
| ย้ายไฟล์ | 58 ไฟล์ (1,654 LOC, spec 18) | ไม่มี |
| แก้ import | ภายใน 124 + ภายนอก 22 บรรทัดใน 15 ไฟล์ — rewrite path อย่างเดียว | ไม่มี |
| ชื่อไฟล์ชน | 1 (`domain/contracts/storage.repository.ts` — merge เป็นไฟล์เดียว) | — |
| query ใน tenant ที่ต้องเขียนใหม่ | **0** (กลายเป็นใน schema เดียวกัน) | **~11** |
| Public Service ข้าม domain ใหม่ | **0** (call `tenantLimitPublic` เดิมจาก workSpaces กลายเป็นใน domain) | **2-3 method** + UseCase/Orchestrator/spec |
| hot path | **ไม่มี call เพิ่ม** | ต้องได้ `tenantId` ใน `checkExpired` (ทุก gated mutation), เมนู + plan summary (ทุกการโหลดหน้า dashboard), limit check — **+1 call ข้าม domain** ต่อครั้ง หรือใส่ `tenantId` ใน context **และ**แก้ 4 contract + ผู้เรียกใน auth/rooms/users/workSpaces |
| migration | 1 ตัว **ต้องแก้มือ**: Prisma มองการย้าย schema เป็น DROP+CREATE (ข้อมูลหาย) ต้องเป็น `ALTER TABLE … SET SCHEMA tenant` (metadata-only) — FK workspace → tenant **คงอยู่** (integrity + cascade) | ลบ FK workspace → tenant (integrity ย้ายไปที่แอป) |
| users/rooms/billing | ทำ Option 3 เหมือนกัน | เหมือนกัน |

**สรุป:** B กระทบระบบมากกว่า (contract + hot path ถาวร) แม้ diff เล็กกว่า — A diff ใหญ่แต่เป็นงาน mechanical ที่ compiler/lint/
test ช่วยจับ ความเสี่ยงเดียวคือ migration ที่แก้มือ ซึ่งต่ำสุดตอนยังเป็น dev DB — และ A ได้ module "tenancy" ที่ยกไปใช้ใน product
ถัดไปได้ ส่วน B ได้ 2 module ที่ใช้แยกกันไม่ได้อยู่ดี (ถ้าแยกเป็น service จะเป็นคู่ที่คุยกันถี่ที่สุด)

**ข้อที่ยังต้องตัดสินตอนเขียนแผน:** `Membership` (person ↔ workspace + role) อยู่ `users` ตอนนี้ — แนะนำคงไว้ (เป็นเรื่องคน/สิทธิ์
และใช้ Public Service อยู่แล้ว) แต่ต้องระบุในแผน ไม่ตัดสินเงียบๆ

**ถ้าย้าย:** คง `ErrorDomain.WORKSPACE` ใน log ไว้ ให้ประวัติ `AuditLog` เดิมยัง query ได้

## 9. ประเมินการแยก `server/` ออกเป็น NestJS/Express ในอนาคต (ยังไม่มีแผนทำ)

**A. ยก `server/` ทั้งก้อนเป็น backend แยก (ยังเป็น modular monolith) — ความยากปานกลาง งานส่วนใหญ่ mechanical**
- domain/application layer แทบไม่ผูก Next.js — เหลือ **3 orchestrator** ที่ใช้ `unstable_cache` (`billingConfigRead`,
  `onboardingChecklistRead`, `workSpaceProfileRead`) → ย้ายไปหลัง cache interface ใน infrastructure (ควรทำไปพร้อมงานนี้)
- Next.js อยู่ที่ entry point: 103 `'use server'` action (`next/cache` 55, `next/headers` 7) + `share` 6 import — action ทุกตัว
  รูปเดียวกัน (`withTrace` → context → zod → container → usecase) แปลงเป็น controller + guard ได้ตรงๆ, `revalidatePath`/
  `updateTag` ย้ายไปฝั่ง Next.js หลังเรียก API
- DI map 1:1 (container → Nest module, `*Public.container` → exported provider), ALS ของ `withTrace` เป็น Node ล้วน, Prisma/
  Winston/nodemailer ยกไปได้
- งานจริง: (1) auth จาก cookie (`@supabase/ssr`) เป็น bearer JWT + header เลือก workspace (2) frontend 54 ไฟล์เรียก action ตรง และ
  import zod DTO/`tenantStatusEvaluation` จาก server → ต้องมี shared contracts package (pnpm workspace) และ fetch ผ่าน HTTP

**B. แยก domain เป็น microservice — ยากตอนนี้ และ Option 3 คือสิ่งที่ปลดล็อก:** 17 FK/~60 จุด join, transaction ร่วม 2 จุด,
Public Service 13 ตัวเป็น local ทั้งหมด (remote adapter 0), audit context ผ่าน ALS ต้องส่งผ่าน HTTP header แทน, event bus เป็น
in-memory (มี driver `queue` เป็นจุดเริ่ม)

**สรุป:** Option 3 ไม่จำเป็นสำหรับ A แต่เป็น**เงื่อนไขก่อน**ของ B — ในฐานะ template มันรักษาทาง B ไว้ ซึ่งคือเหตุผลที่เลือก
modular monolith ตั้งแต่ต้น

## 10. ลำดับงานที่เสนอ (ก่อน release production)

| Phase | งาน |
|---|---|
| 0 | ✅ ย้าย workSpaces เข้า tenant (โค้ด + `SET SCHEMA` migration แก้มือ) — `docs/fix/architecture/merge-workspaces-into-tenant.md` |
| 1 | ✅ กติกาใน `CLAUDE.md` (ห้าม join ข้าม schema + กติกา log) + architecture test (ratchet) + generator — `docs/fix/architecture/phase1-boundary-rules-and-tooling.md` |
| 2 | ✅ merged (PR #112) (นิยามใหม่) `tenantId` ใน request context + denormalize `tenantId` ลง `Room`/`Membership` + cascade membership ตอนลบ workspace — ตัดการข้ามของ rooms/users ทั้งหมด — `docs/fix/architecture/phase2-tenant-context-rooms-users.md` |
| 3 | ~~rooms~~ — รวมเข้า phase 2 แล้ว |
| 4 | ✅ **meter** — `MeterReading.room` relation + join `room` 5 จุดใน `meterRecord.prisma.repository.ts` (baseline 2 รายการ) — denormalize `MeterReading.workSpaceId` + backfill, ข้อมูลห้องผ่าน `RoomPublicService` — `docs/fix/architecture/phase4-meter-boundary.md` |
| 5a | ✅ **billing → workspace** — relation ไป `WorkSpaces` 7 model (`Adjustment`, `BillingConfig`, `BillingCycle`, `CommonExpense`, `RoomSubscription`, `SpecialCharge`, `UtilitySetting`) + `connect`/`where workspace` 6 ไฟล์ (baseline 13 รายการ) — ส่วนใหญ่เป็นงานกลไก: ใช้ scalar `workSpaceId` + ถอด FK — `docs/fix/architecture/phase5a-billing-workspace-boundary.md` |
| 5b | ✅ **billing → room** — relation ไป `Room` 4 model (`Invoice`, `Adjustment`, `RoomSubscription`, `SpecialCharge`) + join `room` + อ่าน `client.room` ตรง 4 ไฟล์ (baseline 13 รายการ) — หนักสุด: generate รอบบิล (`billingCycle.prisma.repository.ts`) อ่านห้องเองและวน `Promise.all` ต่อห้อง ต้องย้ายไปอ่านผ่าน `RoomPublicService` แบบ batch — `docs/fix/architecture/phase5b-billing-room-boundary.md` |
| 6 | ✅ **ปิดงาน** — `PlatformAdmin.profile` relation + join (baseline 2 รายการ, ตกหล่นจากตารางเดิม) อ่านชื่อ/อีเมลผ่าน `ProfilePublicService`, ย้าย `unstable_cache` 3 จุดออกจาก application layer (`workSpaceProfileRead`, `billingConfigRead`, `onboardingChecklistRead`), **ลบ `schemaOwnership.baseline.ts`** ให้ ratchet เป็น "ศูนย์" ถาวร |
| — | release production — ขอบเขต schema ไม่ใช่สิ่งที่ค้างก่อน release แล้ว (`docs/fix/architecture/phase6-boundary-closeout.md`) |

แต่ละ phase เขียนแผนแยกใน `docs/fix/architecture/` และรอ approve ก่อน implement ตาม workflow ของโปรเจกต์ — migration ทุกตัว
ผู้ใช้เป็นคนรันเอง
