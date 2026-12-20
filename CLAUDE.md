# CLAUDE.md

คำแนะนำสำหรับ Claude Code (claude.ai/code) เมื่อทำงานกับโค้ดในโปรเจกต์นี้

## ภาพรวมโปรเจกต์

**Bakery** — แอปหลังบ้านสำหรับจดออเดอร์ของร้านขนม (ร้านแรก: ขนมบ้านใจฟู) ขึ้นโครงจาก codebase ของ CodeNormal Dorm สร้างด้วย Next.js 16 (App Router) + React 19 + TypeScript ใช้ Prisma 7 เป็น ORM
เชื่อมต่อ Postgres ผ่าน Supabase (ทั้ง Auth และ Database)
UI ใช้ Tailwind CSS v4 + shadcn/ui (Radix UI), ฟอร์มใช้ react-hook-form + zod, ข้อความ/ป้ายข้อมูลใช้ i18next ผ่าน
`MessageKeyMap`

### บริบท Bakery (อ่านก่อนเริ่มงาน)

- **ที่มา:** repo นี้โคลนจาก Dorm (ระบบจัดการหอพัก) เพื่อทำแอปจดออเดอร์ร้านขนม และ**ทดสอบว่าการทำ SaaS ตัวใหม่จาก Dorm ยากแค่ไหน** —
  โครง platform (auth, tenant/workspace, users/permission, แผนราคา/การซื้อแผน, platform admin, notification, storage, logger, share) **เก็บไว้ทั้งหมด**
  ลบเฉพาะ business ของหอ (ห้อง · มิเตอร์ · บิลค่าเช่า ฯลฯ) ตามแผนแยกในขั้นถัดไป — ห้ามลบ/รื้อส่วน platform โดยไม่มีแผนที่เจ้าของ approve
- **รุ่นแรกใช้แบบร้านเดียว (one-tenant):** 1 workspace = 1 ร้าน · ล็อกอินแล้วเป็นร้านของเจ้าของเลย · ซ่อนหน้าสมัครและหน้าแผนราคาจากผู้ใช้
  (โค้ด platform ยังอยู่ เผื่อขายต่อเป็น SaaS) · ร้านจดออเดอร์เอง ไม่ผ่าน LINE OA / Messenger
- **ขอบเขตรุ่นแรก:** ตั้งค่าร้าน (ข้อมูลร้าน · สินค้า/ตัวเลือก · แพ็ก · สูตร) → แท็บกรอกออเดอร์ → แท็บ "ทำ" (ยอดต่อแป้ง/ไส้ แบ่งตามวันส่ง) →
  แท็บ "แพ็ก" (ทีละออเดอร์ กด "เสร็จแล้ว") — แหล่งความจริงคือเอกสาร P05 ข้อ 7 ใน Project "Codenormal Team" และแผนรายชิ้นใน `docs/feature/bakery/`
- **หลักห้ามหลุด:** แท็บ "ทำ" กับ "แพ็ก" คำนวณจากออเดอร์ชุดเดียวกัน ไม่มีการจดแยก — แก้วันส่ง/จำนวนที่ออเดอร์แล้วทั้งสองหน้าเปลี่ยนตามทันที
- **สภาพแวดล้อมตอนนี้:** รันในเครื่อง (local) + Supabase โปรเจกต์ฟรีที่แยกจาก Dorm (key ใหม่ทั้งหมด **ห้ามชี้ฐาน Dorm**) · ยังไม่มี staging/production —
  กติกา deploy/release ในไฟล์นี้ยังเป็นมาตรฐานเดิม ใช้เมื่อเริ่มขึ้นเว็บ · แผนฟรีไม่มี backup
- **ขอบเขตการเทสต์ (เจ้าของตั้ง 19 ธ.ค. 2569 — ทับ "Target Code Coverage 80%" และการเขียนเทสต์ใหม่ทุกส่วน):** เขียนเทสต์ใหม่**เฉพาะสิ่งที่ร้านใช้จริง**
  (ล็อกอิน · ตั้งค่าร้าน · สินค้า/แพ็ก/สูตร · ออเดอร์ · แท็บทำ · แท็บแพ็ก) — ส่วน platform ที่ซ่อนจากผู้ใช้/ยังไม่ใช้ (แผนราคา · ซื้อแผน · platform admin ·
  ช่องทางชำระ/QR · notification · tour) **ไม่เขียนเทสต์ใหม่** แต่เทสต์เดิมของส่วนนั้นต้องผ่านเหมือนเดิม (ห้ามลบ/skip เพื่อให้ผ่าน) ·
  ถ้าเทสต์ที่มีอยู่ผ่านทุกครั้งโดยไม่ได้ตรวจอะไรจริง ให้ลบดีกว่าปล่อยไว้ · quality gates ข้อ 4 (lint · tsc · test · build · e2e เมื่อแตะ flow ที่ร้านใช้) ยังบังคับ
- **เทสต์ระดับ int/e2e/backup ช่วงใช้ภายใน (เจ้าของตั้ง 20 ธ.ค. 2569 — ทับ Quality Gates ข้อ 4, 4b, 6, 7 จนกว่าจะเปิดให้ลูกค้าใช้/ขึ้นเว็บ):**
  - `pnpm lint` · `tsc --noEmit` · `pnpm test` · `pnpm build` — **บังคับเหมือนเดิมทุกชิ้น**
  - `pnpm test:int` — เขียน/รันเฉพาะ repository ที่**คำนวณยอดจากออเดอร์** (รวมจำนวนลูกต่อแป้ง/ไส้ แบ่งตามวันส่ง · รายการแพ็กต่อออเดอร์) — ส่วนอื่นไม่ต้องรัน
  - `pnpm test:e2e` — **เฉพาะ flow คำนวณออเดอร์:** กรอกออเดอร์ → แท็บ "ทำ" ยอดถูก → แก้วันส่ง/จำนวน → แท็บ "ทำ" และ "แพ็ก" เปลี่ยนตาม → กด "เสร็จแล้ว" → หายจากทั้งสองแท็บ · เลยกำหนดขึ้นแถบแดง
  - `pnpm test:backup` · `make e2e-prodlike` — **พักไว้** จนกว่าจะขึ้นเว็บจริง
  - ชิ้นที่ไม่แตะการคำนวณออเดอร์: ตรวจด้วยมือ (manual) ตามหัวข้อ Verification ของแผนแทน
- **role ของร้าน (เจ้าของตั้ง 19 ธ.ค. 2569 — ทับ default ของ RolePermission ใน "Dynamic Menu" ข้อ 4):** 2 ระดับ `OWNER` (เจ้าของร้าน) / `OPERATOR` (officer) ·
  ทุกเมนู/feature ใหม่ต้องทำชุดสิทธิ์ครบตาม "Dynamic Menu" ข้อ 1–8 เสมอ · **`OWNER` ได้ทุก permission ของร้าน · `OPERATOR` ยังไม่ได้ permission ของร้าน**
  (เจ้าของจะเปิดเองด้วยการเพิ่มแถว `RolePermission` — โครงต้องรองรับโดยไม่แก้โค้ด) · ไม่ต้องถามเรื่อง role matrix ซ้ำในแต่ละชิ้น
- **git:** ทุกชิ้นงานเริ่มด้วย branch ใหม่ `feature/bakery-<ชิ้น>` ที่ agent สร้างให้เอง (ดูข้อยกเว้นใน "6. Multi-Agent Workflow" → กติการ่วม) · commit ยังเป็นของเจ้าของ

> กติกาของ Next.js 16 สำหรับ agent อยู่ใน `AGENTS.md` (Next เขียน/อัปเดตเองตอน `next dev` — commit ไว้ ห้ามแก้มือ) — นำเข้าที่นี่:
> @AGENTS.md

## 1. Development Commands

### จาก `package.json` (รันด้วย `pnpm`)

- `pnpm dev` — รันเซิร์ฟเวอร์ dev (Next.js)
- `pnpm build` — build โปรเจกต์ (ใช้ตรวจ type error ทั้งโปรเจกต์ด้วย เพราะ `tsc` strict mode)
- `pnpm start` — รัน production server หลัง build
- `pnpm lint` — รัน ESLint (`eslint .`)
- `pnpm seed` — seed ข้อมูลผ่าน Prisma (`prisma db seed`)
- `pnpm gen:usecase --domain <d> --folder <kebab> --name <Pascal> --repo <IRepo> --repo-import <path> --method <m> --entity <E> --kind read|mutation`
  — สร้าง Orchestrator + UseCase + spec 2 ไฟล์ตาม pattern ด้านล่าง (กติกา log อยู่ใน template, ไม่เขียนทับไฟล์เดิม)
- `pnpm migrate` — `prisma migrate deploy`
- `pnpm push-db` — `prisma db push`
- `postinstall` จะรัน `prisma generate` อัตโนมัติหลัง `pnpm install`

### จาก `Makefile` (จัดการ Prisma schema / Supabase)

- `make prisma-generate` — `prisma generate`
- `make migrate-create name=<ชื่อ>` — สร้าง migration แบบ create-only
- `make migrate-dev name=<ชื่อ>` — สร้างและรัน migration ใหม่ (dev)
- `make migrate` — `prisma migrate deploy`
- `make migrate-reset` — reset database (ระมัดระวัง: ทำลายข้อมูล)
- `make backup [ENV=<dev|staging|prod>] [YES=1]` / `make backfill-pii ENV=<env> [APPLY=1]` / `make seed-paid-plans ENV=<env> [APPLY=1]` — สคริปต์ข้อมูล
  กับ environment ที่เลือก (โหลดแค่ `.env.<env>`, dry-run เป็นค่าเริ่มต้น, prod + `APPLY=1` ต้องมี backup ≤ 60 นาทีและพิมพ์ `prod`) — user รันเอง;
  `make restore-test` (ถามทีละข้อ; automation: `FILE= KEY_FILE= PII=0|1 KEEP=0|1 YES=1 [VERSION=]`) ทดลอง restore backup ที่เข้ารหัสเข้า container
  ทิ้งได้ในเครื่อง (guard ห้ามชี้ host ใน `.env*`, migration เทียบกับเวอร์ชันที่ backup บันทึกไว้) / `make remove-restore-test` ลบ DB ที่เก็บไว้ดู
  — ตัวแปรที่ไม่รู้จัก = error, ดู `docs/ops/backup-restore.md` — user รันเอง;
  สคริปต์ข้อมูลใหม่ต้องทำตามสัญญา `--dry-run`/`--expect-none` แล้วลง `scripts/data-ops/registry.ts` + target ใน Makefile — ดู "Data scripts" ใน
  `docs/deploy/production-runbook.md` และ `docs/feature/ops/data-script-runner.md`
- `make pull-db` / `make push-db` — sync schema กับ database
- `make supabae-start` / `make supabase-status` / `make supabae-db-reset` / `make supabase-clean` — จัดการ local
  Supabase

> **Prisma schema อยู่ที่ `prisma/schema/*.prisma`** (multi-file schema แบบ native ของ Prisma 7 — ชี้
> `schema` ใน `prisma.config.ts` ไปที่โฟลเดอร์แทนไฟล์เดียว) แยกไฟล์ตาม domain (`base`, `auth`, `users`, `logger`,
> `tenant`, `billing`, `platformAdmin`, `storage`) ไม่ต้องมี merge script ใดๆ — `prisma validate` /
> `format` / `generate` / `migrate` จะรวมทุกไฟล์เป็น schema เดียวเองอัตโนมัติ — `WorkSpaces` อยู่ใน `tenant.prisma`
> (Postgres schema `tenant`) และโค้ดอยู่ใน `server/tenant/` ตั้งแต่ phase 0 ของ
> `docs/fix/architecture/schema-boundary-separation.md` — **การย้าย model ข้าม schema ห้ามใช้ migration ที่ Prisma
> generate** (Prisma สร้าง `DROP TABLE` + `CREATE TABLE` = ข้อมูลหาย) ต้องเขียน `ALTER TABLE … SET SCHEMA` เอง ดู
> `docs/fix/architecture/merge-workspaces-into-tenant.md`

## 2. Code Style & Patterns

โปรเจกต์นี้แยกโค้ด backend เป็น module ตาม domain ภายใต้ `server/<domain>/` โดยทุก module ใช้โครงสร้างเดียวกัน
(ดูตัวอย่างจาก `server/billing` (ช่องทางชำระเงิน), `server/users`, `server/auth`) **ให้ทำตามโครงสร้างนี้เป๊ะๆเมื่อสร้างฟีเจอร์ใหม่**

### โครงสร้างไฟล์ของแต่ละ Domain Module

```
server/<domain>/
├── di/<domain>.container.ts                # ประกอบ dependency (manual DI)
├── domain/
│   ├── entities/<name>.entity.ts           # Entity class
│   ├── repositories/<name>.repository.ts   # interface I<Name>Repository
│   └── errors/<domain>.error.ts            # DomainError subclasses
├── applications/
│   ├── dto/<name>.dto.ts                   # zod schema + infer type
│   └── <use-case-name>/                    # เช่น payment-method-create, payment-method-list
│       ├── <name>.orchestrator.ts          # business logic
│       └── <name>.usecase.ts               # wrap orchestrator + audit log
└── infrastructure/
    ├── prisma/<name>.prisma.repository.ts  # implement repository ด้วย Prisma
    └── actions/<name>.action.ts            # 'use server' entry point
```

### Naming Convention

- ไฟล์: `camelCase.layer.ts` เช่น `paymentMethodCreate.usecase.ts`, `paymentMethodCreate.orchestrator.ts`, `paymentMethod.entity.ts`,
  `paymentMethod.repository.ts`, `paymentMethod.prisma.repository.ts`, `paymentMethodCreate.action.ts`
- โฟลเดอร์ use-case ย่อย: `kebab-case` เช่น `payment-method-create`, `payment-method-list`, `payment-method-update`, `payment-method-delete`
- Class: `PascalCase` ลงท้ายด้วยบทบาท เช่น `PaymentMethodCreateOrchestrator`, `PaymentMethodCreateUseCase`, `PaymentMethodEntity`,
  `PaymentMethodPrismaRepository`
- Type/DTO จาก zod: ใช้ `z.infer` ตั้งชื่อ `<Name>Command` เช่น `PaymentMethodCommand`, `SignInEmailCommand`

### Domain Entity

- เป็น class ที่มี `private constructor(props)`, getter สำหรับแต่ละ field, `static create(props)`, และ `toJSON()`

```ts
// server/billing/domain/entities/paymentMethod.entity.ts (ย่อ)
export class PaymentMethodEntity {
    constructor(private props: PaymentMethodProps) {
    }

    get id() {
        return this.props.id;
    }

    public static create(props: PaymentMethodProps): PaymentMethodEntity {
        return new PaymentMethodEntity({...props});
    }

    public toJSON(): PaymentMethodProps {
        return {...this.props};
    }
}
```

### Repository Pattern

- กำหนด interface `I<Name>Repository` ใน `domain/repositories/`
- implement ด้วย Prisma ใน `infrastructure/prisma/<name>.prisma.repository.ts`
- มี private method `toDomain()` (Prisma model → Entity) และ `toPersistence()` (Entity → Prisma input)
- Constructor รับ `PrismaClient | ITransactionClient` เพื่อรองรับ transaction
- field ที่เป็นข้อมูลส่วนบุคคล/การเงิน (ชื่อ, เบอร์, ที่อยู่, เลขบัญชี, PromptPay, QR payload) เข้ารหัสใน `toPersistence`/ถอดใน `toDomain`
  ด้วย `writePII`/`readPII` (`server/share/libs/crypto/piiField.ts`) — entity ถือ plaintext, ค้นหา/กรองด้วย field เหล่านี้ไม่ได้ (key ที่ต้องเทียบเท่ากัน
  เช่น rate limit ใช้ `hashAttemptKey` แทน) และ seed/script ที่เขียนตรงเข้า DB ต้องเข้ารหัสเอง ดู `docs/fix/security/encrypt-remaining-pii-f5.md`

#### Generation/Aggregation Repository (multi-table `$transaction`)

> ตัวอย่างในหัวข้อนี้, "Batch Writes" และ "Domain Service" (`BillingCyclePrismaRepository`, `BillingCalculationService`, meter ฯลฯ) มาจาก Dorm —
> โค้ดถูกลบแล้วใน S2a (`docs/feature/bakery/S2a-remove-dorm-business-code.md`) เก็บไว้เป็นประวัติ/หลักฐานของกติกาเท่านั้น — กติกายังใช้เหมือนเดิม

- สำหรับ use-case ที่ต้อง "generate"/aggregate ข้อมูลข้าม Prisma model หลายตัวในขั้นตอนเดียว (เช่น
  `BillingCyclePrismaRepository` ที่อ่าน `Room`, `CommonExpense`, `MeterReading`, `RoomSubscription`, `Adjustment`
  แล้วสร้าง `BillingCycle` + `Invoice` + `InvoiceItem` พร้อมกัน)
- Repository นี้ constructor รับ `PrismaClient` (top-level `prisma`) แทน `PrismaClient | ITransactionClient` เพราะ
  method ที่เขียนข้อมูล (เช่น `persistGeneration`, `publish`) เปิด/ปิด `$transaction` ของตัวเอง (transaction boundary
  เป็นของ repository เอง ไม่ใช่ของ caller)
- ภายใน method เขียนข้อมูลใช้ `this.client.$transaction(async (tx) => {...})` แล้วเรียก `tx.<model>` ทุกที่ภายใน
  transaction นั้น
- แยก method การอ่าน (`fetchXxxData`) ออกจาก method การเขียน (`persistXxx`) — `fetchXxxData`
  อ่านข้อมูลดิบทั้งหมดที่ต้องใช้ (ไม่เปิด transaction เพราะเป็น read-only) แล้วคืนเป็น DTO ของ domain (เช่น
  `BillingGenerationData`) ที่ไม่ผูกกับ Prisma type (แปลง `Decimal` → `number` ที่นี่); `persistXxx`
  รับผลลัพธ์ที่คำนวณแล้ว (เช่น `ComputedInvoiceData[]`) มาเขียนลง DB ภายใน `$transaction` เดียว

#### Batch Writes แทน Loop เดี่ยวๆ ต่อแถว (ป้องกัน N+1)

- เมื่อ orchestrator หรือ repository loop เรียก repository method ทีละแถว (`create`/`update`/`findFirst`/
  `softDelete`) ข้าม array ที่ผู้ใช้เลือกเอง (เช่น รายชื่อห้องที่ติ๊กเลือก, รายการ invoice item ที่แก้) ให้ตรวจก่อนว่า
  loop bound นั้น**ไม่มี cap หรือ cap สูง** (เช่น จำนวนห้องในรอบบิล/กลุ่ม subscription — อาจถึงหลักร้อย) — ถ้าใช่
  ให้แปลงเป็น batched call เดียวแทนการวนลูป:
    - เขียนหลายแถว → `createMany`/`createManyAndReturn` (ตัวหลังใช้เมื่อต้อง id ที่ถูกสร้างกลับมาใช้ต่อ)
    - อัปเดต/soft-delete หลายแถวด้วยค่าเดียวกัน → `updateMany`
    - รวมยอด/นับจำนวนข้าม N แถว → `aggregate`/`count` แทนการ `findMany` ทั้งหมดมาลูปรวมเองใน JS
    - correlate ผลลัพธ์กลับไปหา input เดิมด้วย **natural key** ที่มีอยู่แล้ว (เช่น `referenceId`, `roomId`) เท่านั้น
      — ห้ามอิง order ที่ `createManyAndReturn` คืนมา (ไม่มีการรับประกัน order จาก Prisma)
    - ถ้า loop เดิมมี validation อ่านซ้ำต่อแถว (เช่น `findFirst` เช็คว่า item มีอยู่จริงก่อนแก้/ลบ) ให้ตรวจก่อนว่า
      ผู้เรียก (orchestrator) ตรวจสิ่งเดียวกันมาแล้วภายใน**ธุรกรรมเดียวกัน**หรือไม่ — ถ้าใช่ ตัดการอ่านซ้ำทิ้งได้เลย
      (ไม่ใช่ safety guard ที่ใช้งานได้จริงเพราะไม่มีช่องให้ race แทรกได้ในธุรกรรมเดียวกัน); ถ้ามี guard อื่นที่ต้อง
      คงไว้ (เช่น "แถวนี้ถูกแทนที่ไปแล้วหรือยัง") ให้แปลงเป็น query แบบ batched (`findMany` ด้วย `where.id.in`)
      1 ครั้งแทนการเช็คทีละแถว ไม่ใช่ตัดทิ้งเฉยๆ
- **ถ้า loop bound เป็นค่าคงที่เล็กๆ ตายตัว** (เช่น enum ที่มีแค่ 2-3 ค่า) **ไม่ต้องแก้** — ต้นทุนของการวนลูปแบบนี้
  ต่ำมากจนไม่คุ้มกับความซับซ้อนที่เพิ่มขึ้น (ดูตัวอย่างที่ตรวจแล้วว่าไม่มีปัญหา — Dorm, ลบแล้ว:
  `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts` ที่ loop ตาม
  `UtilityType` ซึ่งมีแค่ `ELECTRIC`/`WATER`)
- ทุกครั้งที่แก้ตาม pattern นี้ ต้องผ่าน workflow "Trace root cause → เขียนแผน → รอ approve → TDD" เต็มรูปแบบด้านล่าง
  (ไม่ใช่ typo/refactor เล็กๆ) — ตัวอย่างแผน/การแก้ที่ทำตาม pattern นี้ครบแล้ว:
  `docs/fix/billing/batch-invoice-persist-writes.md` (`persistGeneration`/`appendInvoicesToCycle`),
  `docs/fix/billing/invoice-item-revise-batch-writes.md` (`InvoiceItemReviseOrchestrator`/`reviseItems`)

#### Domain Service (Calculation Logic) — `domain/services/<name>.service.ts`

- สำหรับ business logic ที่เป็นการคำนวณล้วนๆ (formula, loop ข้ามรายการ) และไม่ผูกกับ Prisma/DB เช่น
  `BillingCalculationService.calculate()` ที่ loop ห้องแต่ละห้องเพื่อคำนวณ `InvoiceItem[]` และ `grandTotal` จาก
  `BillingGenerationData`
- เป็น class ธรรมดา (ไม่มี dependency, สร้างผ่าน `new` ใน DI container), รับ DTO เข้า คืน DTO ออก เพื่อให้ unit test
  ได้โดยไม่ต้อง mock repository/Prisma
- Orchestrator สำหรับ use-case "generate" เรียงลำดับ: validate (เช่น limit จำนวนแถวต่อ request) →
  `repository.fetchXxxData()` (อ่านข้อมูลดิบ) → `domainService.calculate()` (คำนวณ, pure function) →
  `repository.persistXxx()` (เขียนผลลัพธ์ใน `$transaction` เดียว)

### Orchestrator (Business Logic)

- รับ repository ผ่าน constructor
- ตรวจ business rule (เช่น เช็คเพดานจำนวนช่องทางชำระต่อ workspace) แล้ว `throw` ด้วย `DomainError` subclass ที่เกี่ยวข้อง (เช่น
  `PaymentMethodLimitExceededError`, `PaymentMethodSaveError` ใน `server/billing/applications/payment-method-create/paymentMethodCreate.orchestrator.ts`)
- เรียก repository, สร้าง entity ด้วย `Entity.create()`, return ค่าที่จำเป็น (เช่น entity ที่บันทึกแล้ว หรือ `id`)

### Domain Error

- ทุก error class extends `DomainError`, ระบุ `readonly code` (string key สำหรับ i18n เช่น `'error.billing.paymentMethodLimitExceeded'`) และ
  `statusCode` (HTTP status)

```ts
// server/billing/domain/errors/billing.error.ts
export class PaymentMethodLimitExceededError extends DomainError {
    readonly code = 'error.billing.paymentMethodLimitExceeded';

    constructor() {
        super('error.billing.paymentMethodLimitExceeded', 400);
    }
}
```

### UseCase (Audit Logging Layer)

- รับ `orchestrator` และ `WinstonLogger` ผ่าน constructor
- method `handle(command, traceId?, audit?)` ห่อด้วย `try/catch`:
    - สำเร็จ → `logAuditSuccess(logger, message, {...})`
    - ล้มเหลว → `logAuditFail(...)` ตามด้วย `logError(...)` แล้ว `throw error` ต่อ (ห้ามกลืน error)
- ระบุ `domain: ErrorDomain.<DOMAIN>`, `action`, `entityType`, `before`/`after`, `input`, `result`

### Server Action (Infrastructure Entry Point)

- ขึ้นต้นไฟล์ด้วย `'use server'`
- ใช้ `withTrace(async (traceId) => {...}, (error, traceId) => mapErrorToResponse(error, traceId))` ครอบทุก action เสมอ
- **ใช้ `getAuthorizedActionContext(traceId)` (จาก `@/server/share/libs/actionContext`) เสมอ** แทนการเรียก
  `getRequestMeta()` + `cookies()` + `getSupabaseServer()` + `authorizedHelper()` แยกทีละขั้นตอนเอง — ฟังก์ชันนี้ห่อรวม
  4 ขั้นตอนนั้นไว้แล้ว คืนค่า `{ip, userAgent, workSpaceId, actorId, roleId, tenantId, supabaseServer}` (ดึงเฉพาะ field ที่
  ต้องใช้ผ่าน destructuring — action ส่วนใหญ่ใช้แค่ `{ip, userAgent, workSpaceId, actorId}`; เอา `supabaseServer` มาด้วยเฉพาะ
  ตอนที่ต้องเรียก Supabase client ตรงๆ เช่น `authContainer(supabaseServer)` หรือ `supabaseServer.auth.getUser()`)
- **`tenantId`** (tenant ของ workspace ที่ active, resolve ตอน authorize ผ่าน `WorkSpacePublicService` และ cache ต่อ
  workspace) — action ที่ business logic ต้องใช้ให้**ใส่ลง command ตรงๆ** แบบเดียวกับ `workSpaceId` (เช่น
  `userInviteSchema.parseAsync({...command, workSpaceId, tenantId})` ใน `server/users/infrastructure/actions/userInvite.action.ts`) — **orchestrator ห้ามอ่านข้อมูลธุรกิจจาก AsyncLocalStorage**
  (ALS ใช้กับ plumbing อย่าง audit/trace เท่านั้น) และ context **ไม่ถือ permission ทั้งชุดหรือ plan limit** (permission เช็ค
  ตอน authorize, limit ประเมินโดย tenant) ดู `docs/fix/architecture/phase2-tenant-context-rooms-users.md`
- ลำดับขั้นตอนภายใน:
    1. `getAuthorizedActionContext(traceId)` → ได้ `{ip, userAgent, workSpaceId, actorId, supabaseServer}`
    2. validate input ด้วย zod schema `.parseAsync({...command, workSpaceId, ...})`
    3. ดึง usecase จาก `<domain>Container()` แล้วเรียก `.handle(newCommand, traceId, {ip, userAgent})`
    4. ถ้าเป็น mutation (`create`/`update`/`delete`) ให้ `revalidatePath(...)` หลังสำเร็จ

```ts
// server/billing/infrastructure/actions/paymentMethodCreate.action.ts
'use server'
export const paymentMethodCreateAction = async (command: PaymentMethodCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_setting');
            const newCommand = await PaymentMethodSchema.parseAsync({...command, workSpaceId});
            const {paymentMethodCreateUseCase} = paymentMethodContainer();
            const result = await paymentMethodCreateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/payment-methods");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

ตัวอย่างกรณีที่ต้องใช้ `supabaseServer` ตรงๆ (เช่น `authContainer(supabaseServer)` ที่ constructor ต้องการ Supabase
client):

```ts
'use server'
export const passwordChangeAction = async (command: PasswordChangeCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, supabaseServer} = await getAuthorizedActionContext(traceId);
            const newCommand = await PasswordChangeSchema.parseAsync(command);
            const {passwordChangeUseCase} = authContainer(supabaseServer);
            await passwordChangeUseCase.handle({...newCommand /* , email */}, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

> **ข้อยกเว้น: action ที่ต้องใช้ได้แม้ผู้ใช้ไม่มี membership** (sign-in/sign-up/ลืมรหัสผ่าน/ยืนยันอีเมล และ **`signOutAction`**) ห้ามใช้
> `getAuthorizedActionContext` — ใช้ `getRequestMeta()` + `cookies()` + `getSupabaseServer()` ตรงๆ — ไม่งั้นผู้ใช้ที่ถูกลบออกจากทุกร้าน (workspace)
> ออกจากระบบไม่ได้ (ดู `docs/fix/auth/removed-member-signin.md` addendum)

> อย่าเรียก `getRequestMeta()` / `cookies()` / `getSupabaseServer()` / `authorizedHelper()` แยกกันเองใน action ใหม่ๆ
> อีกต่อไป — ใช้ `getAuthorizedActionContext()` เสมอเพื่อลด duplication และให้ทุก action authorize ด้วยวิธีเดียวกัน

### DI Container

- ไฟล์ `di/<domain>.container.ts` export ฟังก์ชัน `<domain>Container()` ที่:
    - สร้าง `logger = new WinstonLogger()`
    - สร้าง `<domain>Repository = new <Name>PrismaRepository(prisma)`
    - ประกอบ orchestrator + usecase ของแต่ละ use-case แล้ว return เป็น object เดียว

### Cross-Domain Dependency Injection (Modular Monolith)

เมื่อ domain หนึ่งต้องการข้อมูลจากอีก domain หนึ่ง ให้ใช้ pattern ดังนี้:

1. **กำหนด contract ใน domain ผู้เรียก** — สร้าง interface `I<Name>Repository` ใน
   `server/<calling-domain>/domain/contracts/<name>.repository.ts`
   โดย interface นี้ระบุเฉพาะ method ที่ domain ผู้เรียกต้องการจริงๆ (ไม่ copy interface ทั้งหมดจาก domain เจ้าของ)

2. **ใช้ Implementation ผ่าน Public Service ของ domain เจ้าของ** — domain เจ้าของ expose
   `<Name>PublicService` (ใน `infrastructure/services/<name>Public.service.ts`, ประกอบผ่าน composition root ของตัวเอง
   `di/<name>Public.container.ts`) ที่ implement contract ของผู้เรียกโดยตรง — ใน
   `di/<calling-domain>.container.ts` ให้ import ฟังก์ชัน `<name>PublicService()` นี้ แล้ว inject เข้า orchestrator ผ่าน
   constructor แทนการ `new <Name>PrismaRepository(prisma)` ตรงๆ — TypeScript จะตรวจว่า implementation ตรงกับ contract
   หรือไม่ (รายละเอียดเต็มว่าทำไมต้องผ่าน Public Service แทนที่จะ inject
   `PrismaRepository` ตรงๆ อยู่ในหัวข้อ "Public Service Layer (Local vs Remote)" ถัดไป)

```ts
// server/billing/domain/contracts/workSpace.repository.ts  ← contract ของ billing domain
export interface IWorkSpaceRepository {
    hasCompletedProfile(workSpaceId: string): Promise<boolean>;
}

// server/billing/di/onboardingChecklist.container.ts  ← inject Public Service จาก tenant domain
import {workSpacePublicService} from "@/server/tenant/di/workSpacePublic.container";

const orchestrator = new OnboardingChecklistReadOrchestrator(
    new PaymentMethodPrismaRepository(prisma),
    workSpacePublicService(), // implements IWorkSpaceRepository (ของ billing)
);
```

ข้อดี: domain ผู้เรียกไม่ผูกติดกับ implementation ของ domain อื่น — เปลี่ยน implementation ได้โดยไม่แก้ business logic

> **ESLint Guard:** `eslint-rules/ddd-boundaries.mjs` (rule `ddd-boundaries/no-cross-domain-import`,
> บังคับใช้ผ่าน `pnpm lint`, มี test ที่ `eslint-rules/ddd-boundaries.spec.ts`) จะ error ทันทีถ้าไฟล์ใน
> `server/<domain>/` import จาก `server/<other-domain>/` (รวม `import()` แบบ dynamic) — import ข้าม domain ได้
> เฉพาะกรณีต่อไปนี้เท่านั้น:
> - **ทุกไฟล์** → `server/<d>/domain/events/**` (ดู Domain Events ด้านล่าง)
> - **`di/*.container.ts`** → `server/<d>/di/*Public.container.ts` (**Public Service factory** เช่น
>   `workSpacePublicService` ด้านบน) หรือ `server/<d>/di/*Handlers.container.ts` (**factory ของ event handler**
>   ที่ domain เจ้าของ event ผูกเข้า event bus — ดู Domain Events) — **อย่างอื่นของ domain อื่นทั้งหมด error** ไม่ว่าจะ
>   เป็น repository (อยู่โฟลเดอร์ไหนก็ตาม), use case, service class หรือ container ทั่วไป — **ไม่มีข้อยกเว้น** (legacy
>   allowlist เดิมถูกลบหมดแล้วหลัง C2 — `docs/fix/architecture/auth-cross-domain-public-services.md`)
> - **`infrastructure/services/*Public.service.ts`** → `domain/contracts/` ของ domain ผู้เรียก (จำเป็นสำหรับ
>   `implements` — ดูหัวข้อถัดไป)
> - **`infrastructure/actions/*.action.ts`** → **ไม่มี** — ใช้ `getAuthorizedActionContext()`/`getPlatformAdminContext()`
>   จาก `@/server/share/libs` และ container ของ domain ตัวเองเท่านั้น
> - **`server/share/**`** → เฉพาะคู่ "ไฟล์ต้นทาง → ปลายทาง" ใน `SHARE_ALLOWED_CROSS_DOMAIN_IMPORTS` (ปัจจุบันมีแค่
>   `actionContext.ts` → `auth/di/authorize.container` และ `adminActionContext.ts` → `platformAdmin`; spec ของไฟล์
>   ใน allowlist ใช้สิทธิ์เดียวกัน) — helper ที่ผูกกับ domain ใดให้วางไว้ใน domain นั้น ไม่ใช่ `share`
>
> ถ้าโดน error ให้ทำตาม pattern ข้างบน (สร้าง contract ในฝั่งผู้เรียก + Public Service ในฝั่งเจ้าของ) แทนการ import
> ตรง — รายละเอียด/เหตุผลของกติกาชุดนี้ดู `docs/fix/architecture/ddd-boundaries-lint-gaps.md`

### Public Service Layer (Local vs Remote)

Cross-Domain DI ด้านบนแก้ปัญหา "domain ผู้เรียกผูกกับ implementation ของ domain อื่น" แต่ยังเหลือ 2 ปัญหา ถ้า inject
`<Name>PrismaRepository` เข้าไปตรงๆ: (1) object ที่ inject เป็น persistence detail ภายในของ domain เจ้าของ
ไม่มีจุดไหนที่ domain เจ้าของ "ตั้งใจ" ประกาศว่านี่คือ public surface ของตัวเอง (2) ถ้าต้องแยก domain ออกเป็น
microservice ในอนาคต ไม่มี layer ไหนบังคับให้ต้องมี HTTP endpoint รองรับ method ที่ domain อื่นเรียกอยู่จริง — Public
Service Layer คือ layer เสริมที่แก้ 2 ข้อนี้โดยไม่รื้อ pattern Cross-Domain DI ด้านบน (รายละเอียด/เหตุผลเต็มๆ ดู
`docs/fix/endpoint-gap.md`)

**โครงสร้างไฟล์ในฝั่ง domain เจ้าของ:**

```
server/<owning-domain>/
├── domain/repositories/<name>.repository.ts        # internal repo interface — PRIVATE ใช้ในโดเมนเท่านั้น
├── applications/<verb>-<name>/                      # usecase ต่อ 1 public method (audit log ผ่าน UseCase ปกติ)
│   ├── <verb><Name>.orchestrator.ts
│   └── <verb><Name>.usecase.ts
├── infrastructure/
│   ├── prisma/<name>.prisma.repository.ts           # implement internal repo — PRIVATE
│   └── services/<name>Public.service.ts             # ★ Public Service (Local adapter) — implements ทุก
│                                                     #   contract ที่ domain อื่นประกาศไว้กับตัวเอง
└── di/<name>Public.container.ts                     # composition root ของ Public Service — export
                                                       # <name>PublicService()
```

**กฎสำคัญ: ทุก method บน Public Service ต้องผ่าน UseCase เสมอ ไม่ใช่เรียก repository ตรงๆ แบบ pass-through**
— แม้แต่ method ที่เป็น pure read (เช่น `hasCompletedProfile`) ก็ต้องมี Orchestrator/UseCase ของตัวเอง (สั้นๆ 2-3
บรรทัดก็ได้ ไม่ต้องมี business rule — สร้างด้วย `pnpm gen:usecase`) เพื่อให้ทุก call ข้าม domain ผ่าน logging layer
เดียวกัน: mutation และทุกความล้มเหลวมี record ใน `AuditLog`, read มี debug log พร้อม `traceId` (ดูกติกา log ด้านล่าง)

**กติกา log ของ UseCase (ทุก domain):** `WinstonLogger` มี `PrismaTransport` ระดับ `info` — ทุก `logAuditSuccess`/
`logAuditFail` = 1 insert ลง `AuditLog`

| ประเภท | สำเร็จ | ล้มเหลว |
|---|---|---|
| mutation (create/update/delete, sign-in/out, generate, …) | `logAuditSuccess` → `AuditLog` | `logAuditFail` → `AuditLog` |
| read (รวม read ผ่าน Public Service ทุกตัว) | `logReadSuccess` → debug + `traceId` (**ไม่ลง `AuditLog`**) | `logAuditFail` → `AuditLog` |
| read ที่**ให้สิทธิ์เข้าถึงไฟล์** (signed URL ของสลิป/รูป: `StorageCreateSignedUrl(s)`, `TenantPlanPurchaseSlipRead`) | `logAuditSuccess` → `AuditLog` (ต้องรู้ว่าใครเปิดไฟล์อะไรเมื่อไร) | `logAuditFail` → `AuditLog` |

ห้ามใส่ PII/secret (ชื่อ, อีเมล, signed URL) ใน log ทั้ง `AuditLog` และ debug — log แค่จำนวน/id (`entityId` = id ของบัญชี/แถวเสมอ ถ้ายังไม่มี id
เช่น sign-in/ลืมรหัสผ่าน ใช้ `hashEmailForLog()` จาก `server/share/libs/crypto/logHash.ts` — HMAC ที่เทียบ attempt ของบัญชีเดียวกันได้)
— helper ใน `server/logger/logging.helper.ts` redact ให้อัตโนมัติอีกชั้น (key `email` → hash, `firstName`/`lastName`/`fullName`/`phone`/
`password`/`accountName`/`accountNumber`/`promptPayId`/`qrPayload`/`address`/`mobile` → `[redacted]`, token/secret → `[redacted]`) และ use case ห้ามเรียก `logger.*` ตรง — คุมด้วย `architecture/logPii.spec.ts` + `architecture/useCaseLogPii.spec.ts`
(ดู `docs/fix/logger/pii-in-logs.md`) — ส่วน read ใหม่ บังคับด้วย
`architecture/readUseCaseLogging.spec.ts` (เพิ่ม read UseCase ใหม่เข้ารายการในไฟล์นั้นด้วย) ดู
`docs/fix/architecture/phase1-boundary-rules-and-tooling.md`

```ts
// server/tenant/infrastructure/services/workSpacePublic.service.ts (ย่อ)
import {IWorkSpaceRepository as IBillingWorkSpaceContract} from "@/server/billing/domain/contracts/workSpace.repository";
import {IWorkSpaceRepository as IAuthWorkSpaceContract} from "@/server/auth/domain/contracts/workSpace.repository";
import {getAuditContext} from "@/server/share/libs/withTrace";
import {WorkSpaceProfileCompleteCheckUseCase} from "@/server/tenant/applications/workspace-profile-complete-check/workSpaceProfileCompleteCheck.usecase";
import {WorkSpaceCreateDefaultUseCase} from "@/server/tenant/applications/workspace-create-default/workSpaceCreateDefault.usecase";

export class WorkSpacePublicService implements IBillingWorkSpaceContract, IAuthWorkSpaceContract /* , ... */ {
    constructor(
        private readonly profileCompleteCheckUseCase: WorkSpaceProfileCompleteCheckUseCase, // ★ inject usecase ไม่ใช่ repository
        private readonly createDefaultUseCase: WorkSpaceCreateDefaultUseCase,
    ) {
    }

    hasCompletedProfile(workSpaceId: string) {
        const {traceId, audit} = getAuditContext(); // ★ อ่าน traceId/audit จาก ALS แทนรับเป็นพารามิเตอร์
        return this.profileCompleteCheckUseCase.handle(workSpaceId, traceId, audit);
    }

    create(props: WorkSpaceCreateDefaultCommand) {
        const {traceId, audit} = getAuditContext();
        return this.createDefaultUseCase.handle(props, traceId, audit);
    }
}

// server/tenant/di/workSpacePublic.container.ts (ย่อ)
export const workSpacePublicService = (client: PrismaClient | ITransactionClient = prisma) => {
    const logger = new WinstonLogger();
    const workSpaceRepository = new WorkSpacePrismaRepository(client); // จุดเดียวที่ยัง import Prisma repo ตรงๆ ได้
    return new WorkSpacePublicService(
        new WorkSpaceProfileCompleteCheckUseCase(new WorkSpaceProfileCompleteCheckOrchestrator(workSpaceRepository), logger),
        new WorkSpaceCreateDefaultUseCase(new WorkSpaceCreateDefaultOrchestrator(workSpaceRepository), logger),
    );
};
```

**Audit Context Propagation ผ่าน AsyncLocalStorage** — `UseCase.handle(command, traceId?, audit?)` ปกติรับ
`traceId`/`audit` จาก `getAuthorizedActionContext()` ที่ Server Action เรียกตอนเริ่ม request แต่ Public Service
ถูกเรียกจาก Orchestrator ของ **อีก domain หนึ่ง** ไม่ใช่ Server Action จึงไม่มี `traceId`/`audit` ส่ง มาให้ตรงๆ —
แก้โดยขยาย ALS store ของ `withTrace()` (`server/share/libs/withTrace.ts`) ให้เก็บ
`{ip, userAgent, actorId}` เพิ่มจาก `traceId` เดิม (`getAuthorizedActionContext()` เรียก `setAuditContext()`
ตั้งค่าเข้า ALS ตอน resolve เสร็จ) แล้ว Public Service เรียก `getAuditContext()` อ่านค่าคืนมาแทนการรับเป็น พารามิเตอร์ —
ผลคือ **contract interface ของทุก domain ไม่ต้องเปลี่ยน signature เลย** และ orchestrator ที่ เรียก cross-domain service
อยู่แล้วก็ไม่ต้องแก้โค้ดแม้แต่บรรทัดเดียว

**Mutation ที่ต้องผูกกับ transaction ของผู้เรียก** — ถ้า method เป็น mutation ที่ต้อง atomic กับ write ฝั่ง ผู้เรียก
(เช่น `WorkSpacePublicService.create()` ที่ signup ของ auth เรียกผ่าน `workSpacePublicService(tx)` ให้ atomic กับการสร้าง
tenant/profile ใน `$transaction` เดียวกัน) ให้ composition root ของ Public Service รับ
`client: PrismaClient | ITransactionClient = prisma` เป็นพารามิเตอร์ (default เป็น top-level `prisma` สำหรับ path
ที่เป็น read-only) แล้วผู้เรียกที่อยู่ใน Unit of Work ของตัวเองเรียก
`xxxPublicService(tx)` ส่ง `tx` ของตัวเองเข้ามาแทน — repository ภายในจะผูกกับ `tx` เดียวกัน แต่ audit log (ผ่าน
Winston → `AuditLog` table) ยังคง async/นอก transaction เหมือนทุกที่ในระบบ (best-effort, ไม่ใช่ source of truth)

**Local vs Remote** — วันนี้มีแค่ Local adapter (`<name>Public.service.ts` เรียก UseCase ในโปรเซสเดียวกัน)
เมื่อถึงเวลาต้องแยก domain ออกเป็น microservice จริง ให้เพิ่ม `<name>Public.remote.service.ts` ที่ implements interface
เดียวกันแต่ยิง HTTP แทน แล้วสลับที่ composition root จุดเดียว โดย orchestrator ของ domain
ผู้เรียกไม่ต้องแก้เลยเพราะขึ้นกับ interface ไม่ใช่ implementation — **อย่าสร้าง Remote adapter ล่วงหน้า ก่อนมีแผนแยก
microservice จริง** (ขัดกับหลักไม่ over-engineer) รายละเอียดการออกแบบ Remote adapter/Internal Endpoint ล่วงหน้า (auth
propagation แบบ service-to-service, contract safety net ที่หายไปตอนข้าม repo ฯลฯ)
บันทึกไว้แล้วเป็น Task ที่ deferred ใน `docs/fix/endpoint-gap.md`

### Data Ownership (ห้ามข้าม domain ระดับข้อมูล)

ESLint Guard ด้านบนตรวจแค่ **import** — แต่ Prisma client ตัวเดียวเปิดทุก model ให้ทุก domain จึงต้องมีกติการะดับข้อมูลแยก
(ผู้ใช้เป็น solo developer และใช้ codebase นี้เป็น template ของ product ถัดไป — ขอบเขตต้องบังคับด้วยเครื่องมือ ไม่ใช่ความจำ):

- **1 ไฟล์ใน `prisma/schema/` = 1 domain ของโค้ด** (`auth`, `billing`, `logger`, `platformAdmin`, `storage`, `tenant`,
  `users`) — ownership ยึด domain ไม่ใช่ชื่อ Postgres schema (เช่น `auth.prisma` ยังอยู่ใน Postgres schema `logger`)
- **ห้าม** `@relation` ไปยัง model ของ domain อื่น — เก็บ FK เป็น scalar ธรรมดา + index
- **ห้าม** `where`/`include`/`select`/`connect` ผ่าน relation ข้าม domain และห้าม `client.<model>` ของ domain อื่น
- ข้อมูลของ domain อื่นได้มาทาง **Public Service ของเจ้าของเท่านั้น** — list ใช้ batch method ครั้งเดียวต่อ list (เช่น
  `findNamesByIds`) ไม่ใช่ต่อแถว
- ทุกตารางที่ต้อง scope ต้องมีคอลัมน์ scope ของตัวเอง (`workSpaceId`) — กรองโดยไม่ต้อง join
- **ข้อยกเว้นเดียว:** `AuditLog.user → Profile` (logger เป็น cross-cutting infra) — เก็บ FK ได้แต่ห้าม join ผ่านมัน
- **บังคับด้วย** `architecture/schemaOwnership.spec.ts` ใน `pnpm test` — fail ทันทีเมื่อมี relation/อ่าน model/join ข้าม domain
  (บอกไฟล์) — **ไม่มี baseline/ไฟล์ยกเว้นแล้ว** (ลบใน phase 6 หลังแยก schema ครบทุก domain — `docs/fix/architecture/phase6-boundary-closeout.md`)
  การข้ามทุกจุดคือ test fail ทางเดียวที่ถูกคือ Public Service ของ domain เจ้าของ
- **FK ข้าม domain ไม่มีแล้ว** — ความถูกต้องของ id ข้าม domain เช็คที่ orchestrator ผ่าน Public Service (ตัวอย่างเดิมจาก Dorm ที่ลบแล้ว:
  `assertLiveRooms()` ของ billing, ห้องของมิเตอร์ใน meter) และ workspace ของทุกแถวมาจาก `getAuthorizedActionContext()` เสมอ
- **ย้าย model ข้าม Postgres schema ห้ามใช้ migration ที่ Prisma generate** (DROP + CREATE = ข้อมูลหาย) ต้องเขียน
  `ALTER TABLE … SET SCHEMA` เอง — ดู `docs/fix/architecture/merge-workspaces-into-tenant.md`
- **`domain/` และ `applications/` ห้าม import จาก `next/*`** (เช่น `unstable_cache`, `revalidateTag`, `cookies`) — cache อยู่ใน
  `infrastructure/cache/` เป็น decorator ที่ container inject เฉพาะ read path ที่ต้องการ (ห้าม cache ที่ method ของ repository ตรงๆ เพราะ
  path อื่นที่ต้องการค่าสดใช้ method เดียวกัน) ส่วน revalidate อยู่ใน action — บังคับด้วย `architecture/innerLayerFramework.spec.ts`
- **cache ไม่แชร์ระหว่าง replica** (production รัน 2 replica, `unstable_cache` แยกต่อ instance, `revalidateTag`/`updateTag` ล้างได้แค่ instance
  ที่รับ request) — **Incident 2026-11-19:** caches stored per web replica (prod runs 2 replicas behind Caddy round_robin, no shared cache)
  caused customers to get stuck on the setup screen, could show stale form values that overwrite newer data, and affected billing-month
  defaults. Local, E2E and staging never caught it because they run a single cache. Rules:
    - Never cache any value that decides navigation/flow/permissions, or anything touching plans, payments, billing, limits or subscription
      state. Read from the DB.
    - If unsure whether a cache is 'display-only', treat it as decision-making and do not cache.
    - Any cache must be on the architecture-test allowlist with a written justification (`ALLOWED_IMMUTABLE_CACHES` ใน
      `architecture/nextCache.ts` — ตอนนี้มีแค่ `findTenantIdById` ที่ค่าไม่เปลี่ยน; `updateTag`/`revalidateTag` ห้ามทั้งหมด)
    - Every plan doc that touches caching must answer: 'What happens if the other replica serves a 5-minute-stale value?'
    - Sticky sessions are insurance, never the fix.

  **Public Service ห้ามห่อ cache** (`architecture/publicServiceCache.spec.ts`) — บังคับรวมด้วย `architecture/nextCache.spec.ts` ดู
  `docs/fix/cache/onboarding-checklist-stale-across-replicas.md` (และที่มาเดิม `docs/fix/cache/a2-uncache-guard-reads.md`)

### Domain Events (Cross-Domain Side Effects)

ใช้เมื่อ domain หนึ่ง **แค่แจ้ง**อีก domain ว่ามีบางอย่างเกิดขึ้น โดยไม่ต้องรอผลลัพธ์กลับมาใช้งานต่อ และ ไม่ต้อง
rollback งานของตัวเองถ้าฝั่งที่รับแจ้งทำงานล้มเหลว — ตรงข้ามกับ Cross-Domain DI (ด้านบน) ที่ใช้เมื่อ ต้องเรียกข้าม
domain แบบ synchronous และต้องใช้ผลลัพธ์ (เช่น id ที่สร้างใหม่) ไปทำ step ถัดไป

**เกณฑ์ตัดสินใจ — DI Contract (synchronous) vs Domain Event (pub/sub):**

| ใช้ Cross-Domain DI Contract เมื่อ...                                                                                         | ใช้ Domain Event เมื่อ...                                                   |
|----------------------------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------|
| แต่ละ step ต้องใช้ผลลัพธ์ (เช่น id) จาก step ก่อนหน้าไปทำ step ถัดไป                                                                 | ผู้เรียกไม่สนใจผลลัพธ์ของฝั่งที่รับ event เลย                                       |
| ต้อง rollback/compensate เมื่อ step ใด step หนึ่งล้มเหลว (เช่น signup: ลบ auth user ถ้า provision tenant/workspace/profile ไม่สำเร็จ) | ฝั่งที่รับ event ล้มเหลวได้โดยไม่กระทบผู้เรียก (eventual consistency ยอมรับได้)       |
| ต้องอยู่ใน transaction เดียวกัน                                                                                                 | เป็น side-effect ที่แยก transaction ได้ เช่น ส่งอีเมล, อัปเดตข้อมูลสรุปของอีก domain |

ตัวอย่างจริงในโปรเจกต์: `server/tenant` บันทึกสลิปซื้อแผนเสร็จแล้ว publish
`PlanPurchaseSubmittedEvent` (`TenantPlanPurchaseSlipAttachOrchestrator`) — `server/notification` subscribe event นี้เพื่อส่งอีเมลแจ้ง
platform admin โดยที่ `tenant` ไม่รู้จักและไม่สนใจผลลัพธ์ของ notification เลย ตรงข้ามกับ signup
(`server/auth/applications/sigup-email/signupEmail.orchestrator.ts`) ที่ต้องรอ `tenant.id` มาสร้าง workspace, รอ
`workspace.id` มาสร้าง profile และต้อง rollback (`deleteUser`) ทันทีถ้า step ไหนพัง — กรณีนี้ต้องใช้ Cross-Domain DI
Contract ตรงๆ ไม่ใช่ event

**Infrastructure:** `server/share/events/`

- `domain/domainEvent.ts` — abstract class `DomainEvent` (มี `eventName`, `occurredAt`)
- `domain/eventHandler.interface.ts` — `IEventHandler<T>.handle(event: T): Promise<void> | void`
- `domain/eventBus.interface.ts` — `IEventBus.publish/subscribe/unsubscribe`
- `eventBus.factory.ts` — `createEventBus()` เลือก driver ผ่าน `EVENT_BUS_DRIVER` env (`memory` default หรือ `queue`)

**Pattern:**

1. Domain เจ้าของ event สร้าง `domain/events/<name>.event.ts` extends `DomainEvent`
2. Orchestrator รับ `IEventBus` ผ่าน constructor แล้ว `eventBus.publish(new XxxEvent(...))` หลังบันทึกข้อมูลสำเร็จ
3. Domain ที่สนใจ event สร้าง handler implements `IEventHandler<XxxEvent>` ใน
   `applications/<use-case>/<name>.handler.ts` (รับ repository ของตัวเองผ่าน constructor ตามปกติ)
4. DI container ของ domain เจ้าของ event เป็นคนประกอบ (`eventBus.subscribe(eventName, handler)`) — handler สร้างใน
   `server/<handler-domain>/di/<name>Handlers.container.ts` ของ domain ที่รับ event (ประกอบ dependency ของ handler เอง
   ผ่าน Public Service) แล้ว container ของ domain เจ้าของ event import factory นี้ไปผูก (ESLint Guard อนุญาตเฉพาะ
   `*Public.container`/`*Handlers.container` ข้าม domain)

```ts
// server/tenant/domain/events/planPurchaseSubmitted.event.ts
export const PLAN_PURCHASE_SUBMITTED_EVENT = 'tenant.planPurchase.submitted';

export class PlanPurchaseSubmittedEvent extends DomainEvent {
    readonly eventName = PLAN_PURCHASE_SUBMITTED_EVENT;

    constructor(readonly purchaseId: string, readonly tenantId: string, /* ... */) {
        super();
    }
}

// server/notification/applications/plan-purchase-submitted/planPurchaseSubmitted.handler.ts
export class PlanPurchaseSubmittedHandler implements IEventHandler<PlanPurchaseSubmittedEvent> {
    constructor(private readonly dispatcher: NotificationDispatcher, private readonly adminRecipients: IPlatformAdminRecipientRepository, /* ... */) {
    }

    async handle(event: PlanPurchaseSubmittedEvent): Promise<void> {
        const recipients = await this.adminRecipients.listPlatformAdminRecipients();
        await this.dispatcher.notify({/* ... */}, recipients);
    }
}

// server/notification/di/notificationHandlers.container.ts  ← domain ที่รับ event ประกอบ handler ของตัวเอง
export const planPurchaseNotificationHandlers = () => {
    const dispatcher = new NotificationDispatcher(channels, logger);
    const planPurchaseSubmittedHandler = new PlanPurchaseSubmittedHandler(dispatcher, platformAdminPublicService(), /* ... */);
    return {planPurchaseSubmittedHandler, /* ... */};
};

// server/tenant/di/tenant.container.ts  ← composition root ของเจ้าของ event ผูก publisher กับ handler เข้าด้วยกัน
const eventBus = createEventBus();
const {planPurchaseSubmittedHandler} = planPurchaseNotificationHandlers();
eventBus.subscribe(PLAN_PURCHASE_SUBMITTED_EVENT, planPurchaseSubmittedHandler);
const slipAttachOrchestrator = new TenantPlanPurchaseSlipAttachOrchestrator(tenantRepository, eventBus, storageRepository);
```

### Dynamic Menu + Role-Permission System (`Feature`/`Menu`/`Permission`)

ระบบเมนู sidebar และ permission ทั้งหมดขับเคลื่อนด้วยข้อมูลใน DB ไม่ใช่ hardcode — `Feature` (ต่อ plan),
`Permission`/`RolePermission` (ต่อ role), และ `Menu` (ต่อ sidebar item) ทำงานร่วมกันเสมอ ดู
`docs/feature/tenant/dynamic-menu-by-feature.md` (Phase 1 พร้อม design เต็ม) และตัวอย่างการทำแต่ละ domain ถัดมาที่
`docs/feature/settings/dynamic-menu-and-permission.md` · ชุดเมนู/สิทธิ์ของร้านปัจจุบันดู `docs/feature/bakery/S2b-schema-baseline-seed.md`
(`docs/feature/rooms/`, `docs/feature/meter/`, `docs/feature/billing/` เป็นประวัติจาก Dorm — domain ถูกลบแล้ว)

**กฎเหล็ก: สร้าง `Feature` ใหม่ทุกครั้งต้องทำครบชุดนี้เสมอ ห้ามเพิ่มแค่ `Feature` เฉยๆ** —
มิฉะนั้นเมนู/action ของ domain นั้นจะไม่มี permission กันไว้เลย (role ไหนก็เรียกได้หมด เหมือนที่ทุก action ก่อน
Phase 1-5 เป็นมาก่อนแก้):

1. **`Feature`** (`prisma/schema/tenant.prisma` seed) — ถ้ายังไม่มี featureKey สำหรับ domain นี้ ต้องสร้างก่อน
   (เช็คก่อนว่ามีอยู่แล้วหรือยัง — เช่น `setting_management`/`user_management` seed ไว้แล้วใน `prisma/seedCatalog.ts` บาง
   domain ใหม่ไม่ต้องสร้าง Feature ซ้ำ)
2. **`PlanFeature`** — เพิ่ม featureKey เข้าทุกแผนที่ควรมี (ปกติคือครบทั้ง `FreeTrial`/`Basic`/`Starter`/
   `Reference` ถ้าเป็น core operation ไม่ใช่ tier-gated feature) — **ลืมข้อนี้ = ลูกค้าจ่ายเงินแล้วเห็นเมนูหาย**
   (เคยเป็น bug จริงตอน Phase 1 กับ `Basic`/`Starter`)
3. **`Permission`** — ตาม convention `view_<x>`/`add_<x>`/`change_<x>`/`delete_<x>` (verb ที่ไม่ตรง CRUD เช่น
   generate/publish/markPaid/cancel ก็ map ลง 4 คำนี้แบบ pragmatic ได้ ดู
   `docs/feature/billing/dynamic-menu-and-permission.md` เป็นตัวอย่าง — ประวัติจาก Dorm) ทุกตัวต้องมี
   `featureKey` ชี้ไปที่ `Feature` ข้อ 1 (permission ที่ไม่ผูกกับ feature ไหนเลย เช่น `change_profile`/
   `purchase_plan` ปล่อย `featureKey: null` ได้ — ดูเหตุผลใน seed comment)
4. **`RolePermission`** — ตัดสินใจ role matrix ก่อน (ปกติ default คือ `SUPER_ADMIN`/`OWNER`/`OPERATOR` ได้
   ทุก permission, `USER` ไม่ได้เลย — ใช้ default นี้ต่อได้เรื่อยๆ โดยไม่ต้องถาม user ซ้ำ ยกเว้นมี signal ว่า
   domain นี้ต้องการ matrix ต่างจากเดิมจริงๆ) — **permission ที่เป็น tenant-scoped self-service ล้วนๆ (เช่น
   `purchase_plan`) ไม่ควรให้ `SUPER_ADMIN`** เพราะ Super-Admin เป็นบัญชี platform-level ไม่ใช่สมาชิกของ
   tenant ไหนเป็นการเฉพาะ (ดู addendum ใน `docs/feature/tenant/plan-purchase-self-service.md` ที่ตัด
   `SUPER_ADMIN` ออกจาก `purchase_plan` — ปัจจุบันอยู่ใน `ROLE_PERMISSIONS` ของ `prisma/seedCatalog.ts`)
5. **`Menu`** — เพิ่ม row (มี children ก็ต้อง insert parent ก่อนแยกต่างหากเพื่อเอา `id` มาใช้เป็น `parentId`
   ของ children เพราะ `createMany` เดียวไม่สามารถ backfill self-referencing parentId ได้ — ดู
   `SETTING_MENU`/`settingMenuChildren` ใน `prisma/seedCatalog.ts` (เขียนลง DB ที่ `prisma/seed.ts`) เป็นตัวอย่าง) — เพิ่ม icon mapping ใหม่ใน
   `components/dashboard/menuIcons.ts` ถ้ายังไม่มี แล้วลบรายการ hardcode ที่ตรงกันออกจาก `staticNavigation`
   ใน `components/dashboard/sidebar.tsx`
6. **Server actions** — ใส่ `requiredPermission` เข้า `getAuthorizedActionContext(traceId, 'permission_key')`
   ของทุก action ที่ domain นี้ใช้จริง (migrate action ที่ยังใช้ pattern เก่า `getRequestMeta`+`cookies`+
   `getSupabaseServer`+`authorizedHelper` ไปเป็น `getAuthorizedActionContext` ในตัวเดียวกันเลย) — **action ที่
   ไม่มี UI caller (dead code) ก็ต้องใส่ permission ไว้ล่วงหน้าด้วย** กันเป็นช่องโหว่ถ้าถูกเอากลับมาใช้ทีหลังโดย
   ไม่มี guard — **action ที่ถูกเรียกจากหลายหน้าที่ permission requirement ไม่เท่ากัน (เช่น action กลางที่
   layout ของ dashboard และหน้า settings เรียก) ห้าม gate ด้วย permission ของ domain ใดโดเมนหนึ่ง** ปล่อย `requiredPermission`
   ว่างไว้แทน (ตัวอย่างจริง: `onboardingChecklistReadAction` ใน `server/billing/infrastructure/actions/onboardingChecklistRead.action.ts`
   ที่ `app/(dashboard)/layout.tsx`, `app/(dashboard)/(protected)/layout.tsx` และ `app/(dashboard)/settings/layout.tsx` เรียก ·
   ตัวอย่างเดิมจาก Dorm: `billingCycleAction` ฯลฯ ใน `docs/feature/billing/dynamic-menu-and-permission.md`)
7. **Route guard** — เรียก `useRequirePermission('view_<x>')` (`hooks/useRequirePermission.ts`) ที่ต้นฟังก์ชัน
   ของทุกหน้าที่ต้องการ permission นี้ — ถ้าหลายหน้าอยู่ใน route group เดียวกันพอดี (sibling folder เดียวกัน)
   ทำ shared `layout.tsx` ครอบแทนได้ (ตัวอย่างเดิมจาก Dorm ที่ลบแล้ว: `app/(dashboard)/(protected)/billing/layout.tsx`) แต่ถ้าไม่ได้อยู่ใน
   route group เดียวกันพอดี (เช่น settings ที่มี `/settings/plan`/`profile`/`security` ปนอยู่ใน parent เดียวกัน
   แต่ไม่ควร gate) ให้เรียกทีละหน้าแทน (เช่น `app/(dashboard)/settings/information/page.tsx`)
8. **Seed script สำหรับ DB ที่ seed ไปแล้ว** — `prisma/seed.ts` เป็น fresh-seed path เท่านั้น (ใช้ `createMany`
   ไม่ใช่ `upsert` รันซ้ำกับ DB เดิมจะ error) ต้องเตรียมสคริปต์ idempotent แยกต่างหาก (pattern
   `prisma/seed-<domain>-phase<N>.ts`, ใช้ `upsert`/`findFirst`+`update` ทุกจุด) ให้ user รันเองกับ DB ที่ seed
   ไปแล้ว — Claude เตรียมไฟล์ให้เท่านั้น ผู้ใช้เป็นคนรัน `pnpm exec tsx prisma/seed-<domain>-phase<N>.ts` เอง
   เหมือนขั้นตอน migrate/generate/seed อื่นๆ ทั้งหมด
9. **(follow-up แยกได้ ไม่ต้องทำพร้อมกัน)** permission-aware UI — เพิ่ม `hasPermission('<permission_key>')`
   (จาก `useDashboardProfile()`) เพื่อซ่อน/disable ปุ่มตาม permission จริงของ role — เป็นแค่ UX polish (server
   action ยัง enforce จริงอยู่แล้ว) ทำเป็น phase แยกได้หลัง menu+action phase เสร็จ (ดู
   `docs/feature/users/permission-aware-ui.md`)

**Footgun ที่เคยเจอจริง — ระวังตอนออกแบบ query หา featureKey ของ role:** เมนูจะ gate ด้วย "role มี permission
`view_*` ของ feature นั้นจริงไหม" ไม่ใช่ "role มี permission ใดๆ ก็ได้ของ feature นั้น" — ถ้า feature มีหลาย
permission (เช่น `setting_management` มีทั้ง `view_setting`/`add_setting`/`change_setting`/`delete_setting`) แล้ว query
เอา permission ใดๆ ในฟีเจอร์มานับ จะทำให้ลบ `view_setting` ออกไปแล้วเมนูก็ยังไม่หายเพราะ `add_setting` ยังอยู่ (ดู
`docs/fix/users/menu-visibility-counted-non-view-permissions.md` สำหรับ root cause เต็ม)

### Zod DTO Pattern (`applications/dto/<name>.dto.ts`)

- กำหนด schema ด้วย `z.object({...})`, ใช้ `MessageKeyMap`/`validateKey` สำหรับ error message
- ใช้ `.pipe(z.coerce.number())` สำหรับ field ที่ Prisma ส่งมาเป็น Decimal/string
- export type ด้วย `z.infer<typeof xxxSchema>` ตั้งชื่อ `<Name>Command`
- สำหรับ list ใช้ `RequestListSchema(filterSchema)` จาก `server/share/zod/schema.ts` เพื่อให้ได้
  `{skip, take, search, filter, sort}`

### Response & Error Format (Backend)

- Error ทั้งหมดสุดท้ายแปลงผ่าน `mapErrorToResponse(error, traceId)` เป็น `ResponseError`:
  ```ts
  { success: false, code: string, statusCode: number, message: string, issues?: any[], traceId?: string }
  ```
    - `ZodError` → `code: 'VALIDATION_ERROR'`, `statusCode: 400`, มี `issues`
    - `DomainError` → ใช้ `error.code` / `error.statusCode` ของ error นั้น
    - `Error` ทั่วไป → `code: 'SERVER_ERROR'`, `statusCode: 500`
    - อื่นๆ → `code: 'UNKNOWN_ERROR'`, `statusCode: 500`
- ฝั่ง action ที่ return data ปกติ จะ return ค่าจาก usecase ตรงๆ (ไม่ครอบ `success: true`)

### Frontend: State & Data Fetching Pattern

> **[อัปเดต 2026-09-13]** มาตรฐานใหม่สำหรับ**หน้าที่สร้างหรือแก้ครั้งใหญ่ตั้งแต่นี้ไป** คือ SSR-first
> (ด้านล่าง) แทน fetch-on-flag ผ่าน `useEffect` — เหตุผล: เลี่ยง loading flash ตอนเปิดหน้าครั้งแรก, เลี่ยง
> fetch waterfall (render ก่อนแล้วค่อยยิง request), และได้ initial data มาจาก server โดยตรงโดยไม่ต้องเดินทาง
> ผ่าน client fetch อีกชั้น หน้าที่มีอยู่แล้วที่ยังใช้ pattern เดิม (เช่น หน้า Settings)
> **ไม่ต้อง migrate ทันที** — ให้ migrate ทีละหน้าตอนที่ต้องแก้หน้านั้นอยู่แล้วเท่านั้น (ไม่ทำเป็น sweep แยก
> ต่างหาก กันการเปลี่ยนแปลงที่ไม่จำเป็น) `/users` คือหน้าแรกที่ใช้ pattern นี้ ดู
> `docs/feature/users/user-management.md` เป็นตัวอย่างอ้างอิง

**SSR-first pattern (มาตรฐานใหม่):**

- `page.tsx` เป็น **async Server Component ธรรมดา** (ไม่มี `"use client"`) — ดึงข้อมูลเริ่มต้นด้วยการเรียก
  server action ตรงๆ ฝั่ง server (RSC เรียก async function ที่มี `'use server'` ได้ตรงๆ ไม่ใช่ client fetch)
  แล้วส่งผลลัพธ์เป็น prop เข้า Client Component
- แยก interactivity (state, dialog, form) ไปไว้ใน Client Component แยกไฟล์ (เช่น `xxx-page-client.tsx`,
  มี `"use client"`) ที่รับ `initialData` เป็น prop — **ไม่ fetch เองตอน mount** (ไม่มี `useEffect` fetch-on-flag
  อีกต่อไปสำหรับหน้าที่ใช้ pattern นี้)
- หลังทำ mutation (create/update/delete) สำเร็จ: server action ยัง `revalidatePath(...)` เหมือนเดิมทุกอย่าง
  (invalidate Next.js cache) แล้ว Client Component เรียก `router.refresh()` (จาก `next/navigation`) แทนการ
  `setIsFetch(true)` — จะสั่งให้ Server Component ด้านบน re-run ดึงข้อมูลใหม่ โดยไม่ full page reload และไม่เสีย
  client state ที่ไม่เกี่ยวกับข้อมูล (เช่น scroll position)
- `useRequirePermission(key)` ยังเรียกใน Client Component เหมือนเดิมทุกประการ (permissions resolve จาก server
  ผ่าน `useDashboardProfile()` context ที่ resolve ไว้ก่อนแล้วที่ `app/(dashboard)/layout.tsx` อยู่แล้ว — ไม่ย้าย
  ไปเช็คใน Server Component)
- ฟอร์ม submit ยังใช้ `useForm` + `zodResolver` + `useFormAction` ตาม "Frontend: Form Submission Pattern"
  ด้านล่างทุกอย่างเหมือนเดิม ไม่เปลี่ยน
- ใช้ `useMemo` สำหรับ derived state เช่น filter/stats จากข้อมูลที่ได้มาจาก prop เหมือนเดิม

```tsx
// app/(dashboard)/(protected)/xxx/page.tsx — Server Component (ไม่มี "use client")
import {xxxListAction} from "@/server/xxx/infrastructure/actions/xxxList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {XxxPageClient} from "./xxx-page-client"

export default async function XxxPage() {
    const res = await xxxListAction({skip: 0, take: 1000})
    const initialData = isResponseError(res) ? [] : res.data
    return <XxxPageClient initialData={initialData}/>
}
```

```tsx
// app/(dashboard)/(protected)/xxx/xxx-page-client.tsx — Client Component
"use client"
import {useRouter} from "next/navigation"
import {useRequirePermission} from "@/hooks/useRequirePermission"

export function XxxPageClient({initialData}: { initialData: XxxCommand[] }) {
    useRequirePermission('view_xxx')
    const router = useRouter()
    // ใช้ initialData ตรงๆ เป็น source of truth ของ render แรก (ไม่ setState+fetch ซ้ำ)

    const handleMutationSuccess = () => {
        router.refresh() // แทน setIsFetch(true) เดิม
    }
    // ...
}
```

**Legacy pattern (fetch-on-flag) — คงไว้สำหรับหน้าที่ยังไม่ migrate เท่านั้น ห้ามใช้กับหน้าใหม่:**

- ทุกหน้าเป็น `"use client"`
- ใช้ pattern fetch-on-flag:
  ```ts
  const [isFetch, setIsFetch] = useState(true);
  useEffect(() => {
      async function fetchData() {
          const res = await xxxListAction({skip: 0, take: 1000});
          if (isResponseError(res)) return;
          setData(res.data);
          setIsFetch(false);
      }
      if (isFetch) fetchData();
  }, [isFetch]);
  ```
- ใช้ `isResponseError(res)` (จาก `@/server/share/libs/isResponseErrorGuard`) เพื่อแยกผลลัพธ์ error ก่อนใช้งาน
  `res.data`
- หลังทำ mutation (create/update/delete) สำเร็จ ให้ `setIsFetch(true)` เพื่อ refetch
- ใช้ `useMemo` สำหรับ derived state เช่น filter/stats จากข้อมูลที่ fetch มา

### Frontend: Form Submission Pattern

- ใช้ `useForm` จาก react-hook-form ร่วมกับ `zodResolver(xxxSchema)` และ `mode: "onBlur"`
- ใช้ hook `useFormAction<T>(action, onSuccess?, successMessage?)` (จาก `@/hooks/useFormAction`) ห่อการเรียก server
  action:
    - จัดการ `isLoading`
    - เรียก `handleActionResponse(response, onSuccess, successMessage)` เพื่อแสดง toast (`sonner`) และเรียก `onSuccess`
    - ถ้า throw exception → toast error ด้วย `t(MessageKeyMap.error.common)`
- ข้อความ toast/label ใช้ `t(MessageKeyMap.xxx.xxx)` จาก `i18next` (`import {t} from "i18next"`)

### Mutation (Delete) Pattern ในหน้า List

- ใช้ dialog ยืนยันก่อน (`DeleteDialog`), มี `isDeleting` state
- เรียก `xxxDeleteAction(id)` ใน `try/catch/finally`, toast success/error ตาม `MessageKeyMap.success.delete` /
  `MessageKeyMap.error.cannotDelete`, แล้ว `setIsFetch(true)` และปิด dialog ใน `finally`

### UI Components

- ใช้ component จาก `@/components/ui/*` (shadcn/ui บน Radix) เช่น `Card`, `Table`, `Dialog`, `Select`, `DropdownMenu`,
  `Badge`, `Input`, `Button`
- โครง layout หน้า dashboard: `Sidebar` + `TopBar` + `<main>` พร้อม mobile sidebar overlay (ดูตัวอย่างจาก
  `components/dashboard/dashboard-shell.tsx`)
- รองรับ mobile ด้วย card view (`sm:hidden`) และ desktop ด้วย table view (`hidden sm:block`)

## 3. Testing Requirements

### Workflow บังคับ: ออกแบบ Business Rule + Test Case ก่อน Implement เสมอ (TDD + DDD)

เมื่อเริ่มงาน feature ใหม่หรือ bug fix ที่แตะ business logic (ไม่ใช่แค่ typo/refactor เล็กๆ) **ห้ามเขียนโค้ด
implementation ก่อน** — ต้องทำตามลำดับนี้เสมอ:

1. **Trace root cause จากโค้ดจริง** — อ่านไฟล์ที่เกี่ยวข้องทั้งหมดก่อนสรุปสาเหตุ ห้ามเดาจาก symptom ที่เห็น (เช่น toast
   error) อย่างเดียว ต้องตามจนถึงจุดที่ throw/guard จริงพร้อมอ้างอิง `ไฟล์:บรรทัด`
2. **เขียนแผนเป็นไฟล์ doc** ที่ `docs/fix/<domain>/<slug>.md` (bug fix) หรือ `docs/feature/<domain>/<slug>.md`
   (feature ใหม่) ตามโครงนี้เสมอ:
    - Status banner บอกสถานะปัจจุบัน (`ดราฟต์แผนเท่านั้น — ยังไม่มีโค้ดถูกแก้` ตอนเริ่ม → `✅ Implemented`
      ตอนจบ)
    - `## บริบท/ปัญหา` — root cause ที่ trace มาจากข้อ 1
    - `## แนวทางแก้ไข` — แยกทีละ layer (Backend แต่ละ domain, Frontend) พร้อม code snippet คร่าวๆ
    - `## Tests` แยก 2 กลุ่มเสมอ โดย **ออกแบบกลุ่มแรกก่อนกลุ่มที่สอง**:
        - **Business rule tests** — กติกาทางธุรกิจที่ feature นี้ต้องคุ้มครอง (เช่น การคำนวณเงิน, guard กัน
          สร้างข้อมูลซ้ำ, guard กันแก้ไข record ที่ lock แล้ว, guard กัน fallback ค่าเงียบๆ) ระบุเป็นข้อๆ (Rule A, B,
          C, ...) แต่ละข้อพร้อมชื่อ `it(...)` ที่สื่อถึง business rule ตรงๆ ไม่ใช่แค่ชื่อ method — กลุ่มนี้คือ "คุณค่า"
          ตาม Testing Strategy ด้านล่าง ต้องมาก่อนเสมอ
        - **Wiring/plumbing tests** — ตรวจว่าแต่ละ layer ต่อกันถูก (argument/path ส่งต่อกันถูกต้อง) สำคัญแต่ ไม่ใช่
          business rule โดยตรง
    - `## Verification` — คำสั่งที่ต้องรันให้ผ่าน (`pnpm lint`, `pnpm build`/`tsc --noEmit`, `pnpm test`) + ขั้นตอน
      manual verification
3. **รอ user เห็นชอบแผนก่อน** ถึงเริ่ม implement (ยกเว้น user สั่งให้ implement ต่อเลยในข้อความเดียวกัน)
4. **Implement ตาม TDD จริง** — เขียนไฟล์ spec ของแต่ละ business rule/layer ก่อน รันให้เห็นว่า fail จริง (red)
   แล้วค่อยเขียนโค้ดให้ผ่านทีละไฟล์ (green) ห้ามเขียนโค้ด implementation ก่อนมี test ที่ fail รออยู่
5. **ถ้าดีไซน์เปลี่ยนระหว่าง implement** (เช่น เจอว่า interface เดิมผิด หรือ user ท้วงติงหลัง discuss) ให้ คุยกับ user
   ก่อนเปลี่ยน แล้วอัปเดต **ทั้ง test และ doc**ให้ตรงกับสิ่งที่ implement จริงเสมอ — ห้ามปล่อย doc
   ค้างข้อมูลเก่าที่ไม่ตรงกับโค้ดแล้ว

> ตัวอย่างที่ทำตาม pattern นี้ครบทุกขั้นตอน (รวมกรณีปรับดีไซน์ระหว่างทาง 2 รอบหลัง discuss กับ user):
> `docs/fix/billing/missing-add-meter-record-edit-invoice.md` (ประวัติจาก Dorm — โค้ดของ domain นี้ถูกลบแล้ว แต่ลำดับขั้นตอนยังเป็นตัวอย่างที่ใช้ได้)

> แต่ละขั้นของ workflow นี้มี subagent รับผิดชอบโดยตรง (architect → tester → coder → code-reviewer → documenter)
> ดูหัวข้อ "6. Multi-Agent Workflow (Subagents)"

**Prompt pattern สำหรับเรียก workflow นี้** — ใช้ประมาณนี้เพื่อเริ่มงานใหม่ให้ทำตาม pattern โดยอัตโนมัติ:

```
ออกแบบ [ชื่อ feature/bug] ตาม pattern TDD+DDD ของโปรเจกต์นี้:
1. Trace root cause จากโค้ดจริง (อ่านไฟล์ที่เกี่ยวข้องทั้งหมด ห้ามเดา)
2. เขียนแผนลง docs/fix|feature/<domain>/<slug>.md ตามโครงเดิม (บริบท/ปัญหา, แนวทางแก้ไข แยกทีละ layer,
   Business rule tests, Wiring/plumbing tests, Verification)
3. ในหัวข้อ Business rule tests ให้ระบุกติกาธุรกิจที่ feature นี้ต้องคุ้มครองเป็นข้อๆ ก่อน แล้วค่อยออกแบบ
   it(...) ต่อข้อ
4. รอ approve แผนก่อน implement (ยกเว้นสั่งให้ implement เลย)
5. Implement แบบ TDD จริง: เขียน spec ก่อน confirm red แล้วค่อยเขียนโค้ดให้ผ่านทีละไฟล์
6. ถ้าดีไซน์เปลี่ยนระหว่างทาง ให้ discuss กับ user ก่อน แล้วอัปเดตทั้ง test และ doc ให้ตรงกับสิ่งที่ implement
   จริง
```

### Testing Strategy: Pragmatic Testing

- **เน้นคุณค่า** — ให้ความสำคัญกับสิ่งที่ส่งผลกระทบต่อ Business (เช่น การคำนวณเงิน) มากกว่าการทดสอบทุกฟังก์ชัน
- **Integration First** — เน้นการทดสอบที่จุดเชื่อมต่อ Database (Repository) เพื่อความชัวร์ของข้อมูล
- **E2E for Flow** — ใช้ E2E สำหรับ Happy Path ของ UI เพื่อให้มั่นใจว่า User ใช้งานได้จริง
- **Selective Unit Test** — เขียน Unit Test เฉพาะ Logic ที่มีความซับซ้อนสูง (เช่น การแปลงค่า, การคำนวณ) เท่านั้น

### Frameworks ที่ใช้

| ระดับ               | Framework                    | Package                                                        |
|--------------------|------------------------------|----------------------------------------------------------------|
| Unit / Integration | **Vitest**                   | `vitest`, `@vitest/coverage-v8`                                |
| Component (React)  | **Vitest + Testing Library** | `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` |
| E2E                | **Playwright**               | `@playwright/test` (ติดตั้งแล้ว — `pnpm test:e2e`)                     |

> `vitest`, `@vitest/coverage-v8`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` อยู่ใน
> `devDependencies` แล้ว

### กฎเหล็กก่อนส่งงานทุกครั้ง

1. รัน `pnpm lint` ให้ผ่าน — script ใช้ `--max-warnings=0` จึง fail ทั้ง error และ warning (CI รันด้วย)
2. รัน `pnpm build` ให้ผ่าน (TypeScript `strict: true` จะจับ type error ทั้งหมด)
3. ถ้าแก้ Prisma schema ให้รัน `make prisma-generate` ก่อน build
4. รัน `pnpm test` ให้ผ่านสำหรับ unit/integration ก่อน push

### Setup (vitest.config.ts)

สร้างไฟล์ `vitest.config.ts` ที่ root:

```ts
import {defineConfig} from 'vitest/config';
import path from 'path';

export default defineConfig({
    test: {
        globals: true,
        environment: 'node',          // unit / integration
        include: ['server/**/*.spec.ts'],
        coverage: {provider: 'v8', reporter: ['text', 'html']},
    },
    resolve: {
        alias: {'@': path.resolve(__dirname, '.')},
    },
});
```

สำหรับ component test เพิ่ม workspace config แยก หรือใช้ `environmentMatchGlobs`:

```ts
environmentMatchGlobs: [['app/**/*.spec.tsx', 'jsdom']],
```

เพิ่ม script ใน `package.json`:

```json
"test": "vitest run",
"test:watch": "vitest",
"test:coverage": "vitest run --coverage"
```

---

### Unit Test — Orchestrator

**ตำแหน่งไฟล์:** `server/<domain>/applications/<use-case>/` → `<name>.orchestrator.spec.ts`

ทดสอบ business rule โดย **mock `I<Name>Repository`** ผ่าน `vi.fn()` โดยไม่ต้องแตะ Prisma/DB:

```ts
// server/billing/applications/payment-method-create/paymentMethodCreate.orchestrator.spec.ts (ย่อ)
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PaymentMethodCreateOrchestrator} from './paymentMethodCreate.orchestrator';
import {IPaymentMethodRepository} from '@/server/billing/domain/repositories/paymentMethod.repository';
import {PaymentMethodLimitExceededError} from '@/server/billing/domain/errors/billing.error';
import {PaymentMethodEntity} from '@/server/billing/domain/entities/paymentMethod.entity';

const makeRepo = (): IPaymentMethodRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    countByWorkSpaceId: vi.fn(),
    countEverByWorkSpaceId: vi.fn(),
    countActiveByWorkSpaceId: vi.fn(),
});

describe('PaymentMethodCreateOrchestrator', () => {
    let repo: IPaymentMethodRepository;
    let orchestrator: PaymentMethodCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new PaymentMethodCreateOrchestrator(repo);
    });

    it('throws PaymentMethodLimitExceededError when workspace already has 2 methods', async () => {
        vi.mocked(repo.countByWorkSpaceId).mockResolvedValueOnce(2);
        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(PaymentMethodLimitExceededError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('creates a payment method when under the limit', async () => {
        vi.mocked(repo.countByWorkSpaceId).mockResolvedValueOnce(1);
        const entity = PaymentMethodEntity.create({...baseCommand, id: 'pm-1'});
        vi.mocked(repo.create).mockResolvedValueOnce(entity);
        const result = await orchestrator.execute(baseCommand);
        expect(result.id).toBe('pm-1');
    });
});
```

### Unit Test — Domain Service

**ตำแหน่งไฟล์:** `server/<domain>/domain/services/` → `<name>.service.spec.ts`

Domain Service เป็น pure function ไม่มี dependency — ทดสอบตรงได้เลย:

```ts
// server/billing/domain/services/thaiQrPayload.service.spec.ts (ย่อ)
import {describe, it, expect} from 'vitest';
import {isThaiQrPayload} from './thaiQrPayload.service';

describe('isThaiQrPayload', () => {
    it('rejects a QR payload that is not a Thai QR (e.g. a URL)', () => {
        expect(isThaiQrPayload('https://example.com/pay')).toBe(false);
    });
});
```

### Unit Test — UseCase (Audit Logging Layer)

**ตำแหน่งไฟล์:** `server/<domain>/applications/<use-case>/` → `<name>.usecase.spec.ts`

Mock orchestrator และ logger เพื่อตรวจว่า usecase propagate error ถูกต้อง:

```ts
import {describe, it, expect, vi} from 'vitest';
import {PaymentMethodCreateUseCase} from './paymentMethodCreate.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('PaymentMethodCreateUseCase', () => {
    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new PaymentMethodCreateUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle(baseCommand))
            .rejects.toThrow('db error');
    });
});
```

### Integration Test — Prisma Repository

**ตำแหน่งไฟล์:** `server/<domain>/infrastructure/prisma/` → `<name>.prisma.repository.int-spec.ts` — **ต้องลงท้าย `.int-spec.ts`**
(`vitest.int.config.ts` รันเฉพาะไฟล์นี้ผ่าน `pnpm test:int` — ชื่อ `.spec.ts` จะไปอยู่ใน `pnpm test` ของ unit แทน)

ยิง **DB dev จริงที่ `.env` ชี้** (`DATABASE_URL` — Supabase dev ทิ้งได้ ไม่มี DB ทดสอบแยก) ไม่ mock Prisma — **ทุกข้อเขียนใน transaction แล้ว throw
ทิ้งท้าย → rollback ไม่เหลือข้อมูล** และใช้ข้อมูลที่ไม่ชนแถวจริงของ dev (id/marker สุ่ม, วันที่ไกลจากปัจจุบัน):

```ts
// server/users/infrastructure/memberShip.prisma.repository.int-spec.ts (ตัวอย่างจริง)
import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {MemberShipPrismaRepository} from './memberShip.prisma.repository';

class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

describe.skipIf(!process.env.DATABASE_URL)('MemberShipPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule A: counts an owner of three workspaces as one seat', async () => {
        await inRolledBackTransaction(async (tx) => {
            // สร้างข้อมูลด้วย tx แล้วเรียก repository ที่ผูกกับ tx เดียวกัน
            const repo = new MemberShipPrismaRepository(tx);
            // ...
        });
    });
});
```

- ห้ามชี้ production — test ไม่ commit แถวใดๆ ลง DB (rollback ทุกข้อ) จึงไม่ใช่ "คำสั่งที่แก้ DB" ในความหมายของ migrate/seed/reset
- schema ใหม่ต้อง migrate ก่อนรัน (user รัน `make migrate-create`/`make migrate`/`make prisma-generate` เอง)
- DB dev อยู่ไกล (~250ms/round trip) — transaction ที่มีหลาย query ตั้ง `timeout` ให้พอ

### Component Test — React (Frontend)

**ตำแหน่งไฟล์:** ข้าง component ที่ test → `<ComponentName>.spec.tsx`

ใช้ `@testing-library/react` + `jsdom`:

```ts
// components/<feature>/XxxForm.spec.tsx (ตัวอย่างกลาง — ของจริงดู components/settings/forced-setup-checklist.spec.tsx)
import {describe, it, expect, vi} from 'vitest';
import {render, screen, fireEvent} from '@testing-library/react';
import '@testing-library/jest-dom';
import {XxxForm} from './XxxForm';

describe('XxxForm', () => {
    it('shows validation error when name is empty', async () => {
        render(<XxxForm onSubmit = {vi.fn()}
        />);
        fireEvent.click(screen.getByRole('button', {name: /save/i}));
        expect(await screen.findByText(/required/i)).toBeInTheDocument();
    });
});
```

ต้องใช้ vitest config ที่ตั้ง `environment: 'jsdom'` สำหรับไฟล์ `*.spec.tsx`

### E2E Test — Playwright

ติดตั้งแล้ว — `playwright.config.ts` (`testMatch: '**/*.e2e-spec.ts'`), login ครั้งเดียวใน `e2e/global-setup.ts` ด้วย `E2E_EMAIL`/`E2E_PASSWORD`
ใน `.env` แล้วทุก spec ใช้ `storageState`

**ตำแหน่งไฟล์:** `e2e/<feature>/<feature>.e2e-spec.ts` — **ต้องลงท้าย `.e2e-spec.ts`** (Playwright รันเฉพาะชื่อนี้ ส่วน `e2e/**/*.spec.ts` เป็น unit
test ของ Vitest เช่น `e2e/support/*.spec.ts` — Playwright test ที่ตั้งชื่อ `.spec.ts` จะไปพังใน `pnpm test`) — ดูตัวอย่างจริง
`e2e/settings/profile.e2e-spec.ts`, `e2e/plan-purchase/planPurchase.e2e-spec.ts`

- ใช้ DB dev จริง (เขียนข้อมูลจริง) — spec ที่ต้องเริ่มจากข้อมูลว่างใช้ workspace แยก + reset ของตัวเอง (pattern `e2e/support/replicasWorkspace.ts`)
- warm `pnpm dev` ก่อนรัน `pnpm test:e2e` (DB dev ช้า — หน้าแรกที่ compile อาจเกิน timeout)

### สรุปตำแหน่งไฟล์ test

```
server/<domain>/
├── applications/<use-case>/
│   ├── <name>.orchestrator.ts
│   ├── <name>.orchestrator.spec.ts     ← Unit: mock I<Name>Repository
│   ├── <name>.usecase.ts
│   └── <name>.usecase.spec.ts          ← Unit: mock orchestrator + logger
├── domain/services/
│   ├── <name>.service.ts
│   └── <name>.service.spec.ts          ← Unit: pure function, no mock
└── infrastructure/prisma/
    ├── <name>.prisma.repository.ts
    └── <name>.prisma.repository.int-spec.ts ← Integration: DB dev จริง (rollback ทุกข้อ, pnpm test:int)

app/<feature>/
└── components/
    ├── <Component>.tsx
    └── <Component>.spec.tsx             ← Component: jsdom + Testing Library

e2e/
└── <feature>/
    └── <feature>.e2e-spec.ts           ← E2E: Playwright + real browser (pnpm test:e2e)
```

---

## 4. Testing & Quality Gates

> **Mandatory Standard** — ทุก feature development หรือการแก้ไขโค้ดต้องปฏิบัติตามมาตรฐานนี้อย่างเคร่งครัด

### Unit Tests (`.spec.ts`)

- ครอบคลุม Business Logic ทั้งหมดใน Domain และ Application layers
- Mock external dependencies (Repositories / Services) ทุกตัวด้วย `vi.fn()`
- **Target Code Coverage: ขั้นต่ำ 80%**

### Integration Tests (`.int-spec.ts`)

- เน้นจุดเชื่อมต่อระหว่าง Application Layer และ Infrastructure Layer
- ยิง DB dev จริงใน transaction ที่ rollback ทุกข้อ — รันด้วย `pnpm test:int` (ดู "Integration Test — Prisma Repository")

### E2E Tests (`.e2e-spec.ts`)

- จำลอง User Scenarios จริงเพื่อตรวจสอบ core functionality
- ตรวจสอบ UI state transitions เช่น การ disable inputs, การแสดง error messages

### Quality Gates (Mandatory Check)

ก่อนส่งงานทุกครั้ง **ต้องรันและผ่านทั้งหมด**:

1. `pnpm lint` — ต้องไม่มีทั้ง error และ warning (`--max-warnings=0`)
2. `pnpm exec tsc --noEmit` — ต้องไม่มี type error
3. `pnpm test` — unit + component + `architecture/*.spec.ts` ผ่าน 100%
4. `pnpm test:int` — integration (DB dev, rollback) ผ่าน 100% — รันเมื่อแตะ repository/schema หรือก่อนส่งงานทุกครั้ง
4b. `pnpm test:backup` — **บังคับทุกครั้งที่แตะ `scripts/backup/**`** (รวม `table-checksums.sql`), `vitest.backup.config.ts`, target `backup`/`restore-test`/
   `remove-restore-test` ใน `Makefile` หรือ backup path ใน `scripts/data-ops/` — Postgres จริงใน Docker: แก้/ลบแถวหลัง restore → FAIL บอกชื่อตาราง, key ผิด,
   manifest เก่า → WARN, guard ปฏิเสธ host ของ dev/staging/prod (`scripts/backup/restore-test.docker-spec.ts`) — ไม่อยู่ใน `pnpm test` เพราะต้องมี Docker
   จึงลืมง่าย: ห้ามส่งงาน/release ที่แตะไฟล์เหล่านี้โดยไม่รัน (release gate ใน `docs/deploy/production-runbook.md` ด้วย)
5. `pnpm build` — image production type-check เฉพาะไฟล์ที่อยู่ใน Docker context (`.dockerignore` ตัด `e2e/`, `docs/` ฯลฯ ออก)
6. `pnpm test:e2e` — เมื่อแตะ UI/flow ของผู้ใช้ (warm `pnpm dev` ก่อน)
7. `make e2e-prodlike` — release gate: E2E กับ stack แบบ prod บนเครื่อง (image จาก `Dockerfile`, 2 replica หลัง Caddy round_robin, อีเมลไป Mailpit)
   ต่อ Supabase dev — baseline ของ ref อื่นด้วย `REF=<ref>` (ดู `docs/ops/e2e-prodlike.md`)

> Rule (2026-11-19): staging must look like prod. Until we have a real staging server, the prod-like local Docker profile is the release gate. Every
> release must pass `make e2e-prodlike` before deploy, then a manual smoke test on prod after deploy (failure = rollback). Never use `next dev` or a
> single replica to verify behaviour that depends on caching, sessions, files or scheduled jobs.

หลัง `pnpm dev`/`pnpm build`: คืน `next-env.d.ts` (`git checkout -- next-env.d.ts`) — บล็อก `nextjs-agent-rules` อยู่ใน `AGENTS.md` ที่ commit ไว้แล้ว
Next จึงไม่เติมลง `CLAUDE.md` อีก (ถ้า `AGENTS.md` เปลี่ยนหลังอัปเกรด Next ให้ commit ตาม)

## 5. Git Workflow

- **PR เข้า `develop`** → ใช้ **rebase** (ไม่สร้าง merge commit) เพื่อให้ history ของ `develop` เป็นเส้นตรง
- **staging (UAT)** → branch `staging` เป็นตัวชี้ไปที่ commit ของ `develop` ที่เลือกให้ทดสอบ — promote ด้วย
  `git push origin develop:staging` (fast-forward เท่านั้น ห้าม commit ตรงบน `staging`) → Vercel deploy อัตโนมัติ (ต่อ Supabase project staging แยก — migrate ด้วย workflow `Migrate Staging Database`)
  ดู "Staging (UAT)" ใน `docs/deploy/production-runbook.md`
- **PR จาก `staging` เข้า `main`** (หลัง UAT ผ่าน) → ใช้ **"Create a merge commit"** (**ห้าม squash**) — `main` ได้ 1 merge commit ต่อ 1
  release (ดูเฉพาะ release ด้วย `git log --first-parent main`) — PR จาก `staging` ไม่ใช่ `develop` เพื่อให้ production ตรงกับที่ผ่าน UAT
- **sync `main` กลับเข้า `develop`** (หลัง merge PR เข้า `main` แล้ว) → `git pull origin main` บน `develop` — เป็น **fast-forward เสมอ**
  (`main` มี history ของ `staging` ครบ ได้แค่ merge commit เพิ่ม 1 ตัว) แล้ว promote `develop:staging` รอบถัดไปก็ fast-forward ต่อได้
- **ทำไมห้าม squash:** squash สร้าง commit ใหม่บน `main` ที่เนื้อหาเท่ากับ `staging` แต่ไม่ได้ต่อ history กัน → `main` กับ `develop`/`staging`
  แยกทาง ต้อง merge `main` กลับเข้า `staging` ทุก release (เคยเกิดจริง: `86b23a0 Merge branch 'main' into staging` หลัง squash `#140`) ซึ่ง
  ขัดกับกติกา `develop` เส้นตรง / `staging` fast-forward เท่านั้น

## 6. Multi-Agent Workflow (Subagents)

โปรเจกต์นี้ใช้ subagent เฉพาะทางที่อยู่ใน `.claude/agents/` แต่ละตัวมีบทบาทและสิทธิ์เข้าถึงไฟล์จำกัดตามหน้าที่ (กำหนดใน
`tools:` ของ frontmatter) — กติกาทั้งหมดใน `CLAUDE.md` นี้ยังบังคับใช้กับทุก agent เหมือนเดิม subagent ไม่ได้ยกเว้น
กติกาใดๆ

| Agent | ไฟล์ | สิทธิ์ | Tools | บทบาท |
|---|---|---|---|---|
| **Architect** | `architect.md` | Read-only | `Read`, `Glob`, `Grep` | วิเคราะห์ requirement, trace root cause จากโค้ดจริง, ออกแบบทีละ layer, แตก task และออกแบบ Business rule tests → ได้แผนตามโครง `docs/fix/…` หรือ `docs/feature/<domain>/<slug>.md` |
| **Coder** | `coder.md` | Read & Write | `Read`, `Write`, `Edit`, `Glob`, `Grep` | implement ตามแผนที่ approve แล้วเท่านั้น ตาม pattern ใน "2. Code Style & Patterns" — ถ้าแผนผิดให้หยุดรายงาน ไม่ออกแบบใหม่เอง |
| **Code Reviewer** | `code-reviewer.md` | Read-only | `Read`, `Glob`, `Grep`, `Bash` (git/search อ่านอย่างเดียว) | ตรวจ diff หา bug, ช่องโหว่ security (authorize, tenant scope, PII ใน log) และการละเมิด boundary/data ownership — รายงาน finding เรียงตามความรุนแรงพร้อม `ไฟล์:บรรทัด` ไม่แก้โค้ดเอง |
| **Tester** | `tester.md` | Read & Write | `Read`, `Write`, `Edit`, `Glob`, `Grep`, `Bash` | เขียน spec ก่อน (confirm red) แล้วรัน quality gates ใน "4. Testing & Quality Gates" (`pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e` เมื่อแตะ UI) — ห้าม skip/ลด test เพื่อให้ผ่าน |
| **Documenter** | `documenter.md` | Read & Write (เฉพาะไฟล์ doc) | `Read`, `Write`, `Edit`, `Glob`, `Grep` | อัปเดต plan doc (status banner, ดีไซน์ที่เปลี่ยน), `CLAUDE.md`, API docs และสรุปใน README ให้ตรงกับโค้ดที่ implement จริง |

**ลำดับการทำงาน** (map กับ workflow TDD + DDD ใน "3. Testing Requirements"):

1. **Architect** — trace + ออกแบบ แล้วคืนแผนเป็นข้อความ (architect เขียนไฟล์ไม่ได้) → **session หลักบันทึกแผนลง
   `docs/fix|feature/<domain>/<slug>.md`** (status `ดราฟต์แผนเท่านั้น — ยังไม่มีโค้ดถูกแก้`) → **รอ user approve แผน** (ข้อ 3 ของ workflow)
2. **Tester** — เขียน spec จาก Business rule tests / Wiring tests แล้ว confirm ว่า fail (red)
3. **Coder** — implement จนผ่าน (green)
4. **Tester** — รัน quality gates ครบทุกตัว
5. **Code Reviewer** — review diff ก่อน integrate
6. **Documenter** — อัปเดต doc ให้ตรงกับสิ่งที่ implement จริง (status → `✅ Implemented`)
7. **User** — review โค้ดเองแล้วเป็นคนตัดสินใจ commit

**กติการ่วมของทุก agent:**

- **ไม่มี agent ตัวไหน commit / push / switch branch** — git เป็นของ user
  - **ข้อยกเว้น Bakery (เจ้าของตั้ง 19 ธ.ค. 2569):** ก่อนเริ่มแก้ไฟล์ของงานชิ้นใหม่ session หลัก**ต้องสร้าง branch ใหม่ให้เอง** ด้วย
    `git switch -c feature/bakery-<ชิ้น>` (เช่น `feature/bakery-s2b`, `feature/bakery-b1`) แตกจาก branch ปัจจุบัน — ถ้ามีไฟล์ค้างที่ไม่ใช่ของชิ้นนี้ หรือ
    branch ชื่อนั้นมีอยู่แล้ว ให้หยุดถามเจ้าของก่อน · สร้าง branch ได้อย่างเดียว — commit / push / merge / rebase / ลบ branch ยังเป็นของ user
- **ไม่มี agent ตัวไหนรันคำสั่งที่แก้ DB** (`prisma migrate`/`generate`/`db push`, reset, seed, backfill script) — เตรียมไฟล์และบอกคำสั่งให้
  user รันเองเท่านั้น
- ห้ามแก้ `.env*` และห้ามใส่ secret/PII ลงโค้ด, log หรือ doc
- เรียกใช้โดยระบุชื่อ เช่น "use the architect agent to plan …" หรือดูรายการผ่าน `/agents` — ถ้าแก้บทบาท/สิทธิ์ของ agent ให้แก้ไฟล์ใน
  `.claude/agents/` และอัปเดตตารางนี้ให้ตรงกัน
