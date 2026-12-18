# Phase 5a: ตัดการข้ามจาก billing ไป workspaces (tenant)

> **สถานะ:** ✅ Implemented (2026-10-02) — migrate + generate แล้ว, Verification ขั้น 1-4 ผ่านครบ — เหลือ manual verification (ขั้น 5)
> + review ของผู้ใช้ก่อน commit — branch `refactor/architecture/phase5a-billing-workspace`
> แตกจาก `develop` @ `d79d9ae` (หลัง phase 4 merge แล้ว)
>
> ที่มา: `docs/fix/architecture/schema-boundary-separation.md` หัวข้อ 10 (phase 5a) — ถัดจาก phase 2 (rooms/users) และ phase 4 (meter)

## บริบท/ปัญหา

Baseline ของ billing → workspace มี 13 รายการ (`architecture/schemaOwnership.baseline.ts`):

**relation 7 รายการ** — `prisma/schema/billing.prisma` มี `workspace WorkSpaces @relation(...)` ใน `BillingConfig`, `UtilitySetting`,
`CommonExpense`, `Adjustment`, `RoomSubscription`, `SpecialCharge`, `BillingCycle` + back-relation 7 ตัวใน `WorkSpaces`
(`prisma/schema/tenant.prisma`) + FK 7 ตัว (`<Model>_workSpaceId_fkey` / `BillingConfig_workspaceId_fkey`, `ON DELETE RESTRICT`)

**join 6 รายการ** — ทุกจุดเป็น **`workspace: {connect: {id}}` ตอนเขียน** ไม่มีจุดไหนกรอง/อ่านผ่าน relation:

| ไฟล์ (`server/billing/infrastructure/prisma/`) | จุด |
|---|---|
| `adjustment.prisma.repository.ts` | `reviseCorrection` (212), `createForInvoice` (239), `toPersistence` (282) |
| `roomSubscription.prisma.repository.ts` | `reviseCorrection` (322), `createForInvoice` (344), `toPersistence` (404) |
| `specialCharge.prisma.repository.ts` | `reviseCorrection` (187), `createForInvoice` (212), `toPersistence` (254) |
| `billingConfig.prisma.repository.ts` | `toPersistence` (113) — ใช้ทั้ง `create` และ `update` |
| `commonExpense.prisma.repository.ts` | `toPersistence` (158) |
| `utilitySetting.prisma.repository.ts` | `toPersistence` (149) |

สิ่งที่ trace พบ:

- **ทั้ง 7 model มีคอลัมน์ scope ของตัวเองแล้ว** (`workSpaceId`, หรือ `workspaceId` ของ `BillingConfig`) พร้อม index (`@@index`/`@unique`/
  `@@unique` ที่ขึ้นต้นด้วย workspace) — **ไม่ต้องเพิ่มคอลัมน์หรือ backfill** ต่างจาก phase 2/4 — migration เหลือแค่ถอด FK 7 ตัว
- **`connect` เป็นทั้ง "การเขียน FK" และ "การเช็คว่า workspace มีอยู่จริง"** (Prisma โยน P2025 ถ้าไม่เจอ) — ถอดแล้วต้องมั่นใจว่า
  `workSpaceId` ไม่มีทางมาจาก client: ตรวจ `server/billing/infrastructure/actions/*.action.ts` ครบ 59 ไฟล์ — ทุกไฟล์ใช้
  `getAuthorizedActionContext()` และไม่มีที่ไหนอ่าน `command.workSpaceId`/`command.filter.workSpaceId` หรือวาง `workSpaceId` ไว้ก่อน spread
  (client override ไม่ได้) — ส่วน path ข้าม domain (`reviseCorrection`/`createForInvoice` ผ่าน `InvoiceItemReviseOrchestrator`) ได้
  `workSpaceId` จาก command ของ action เดียวกัน
- **ไม่มีการลบ workspace/tenant แบบ hard delete ในโค้ดหรือ seed** (ลบด้วย `deletedAt` เท่านั้น) — `ON DELETE RESTRICT` ของ FK จึงไม่เคยทำงาน
  การถอด FK ไม่เปลี่ยนพฤติกรรมตอนลบ workspace (แถว billing ยังอยู่เหมือนเดิม)
- **ผลข้างเคียงที่เลี่ยงไม่ได้ไปทาง phase 5b:** Prisma ไม่ให้ผสม scalar `workSpaceId` กับ `room: {connect}` ใน create เดียวกัน (checked vs
  unchecked input) — 9 จุดใน adjustment/roomSubscription/specialCharge ที่เขียน `workspace` คู่กับ `room: {connect}` ต้องเปลี่ยน room เป็น
  scalar `roomId` ไปด้วย — **FK ของ room ยังอยู่จนถึง phase 5b** จึงยังรับประกันว่าห้องมีอยู่จริงเหมือนเดิม — baseline ของ
  `join … -> room` ใน 3 ไฟล์นี้ลดลงตาม (6→3, 4→1, 6→3)

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| เก็บ workspace ของ billing | **ใช้คอลัมน์ scalar เดิม** (`workSpaceId`/`workspaceId`) — `toPersistence` และ create ตรงทั้ง 9 จุดเปลี่ยนเป็น `Prisma.<Model>UncheckedCreateInput` |
| เช็คว่า workspace มีอยู่จริงแทน `connect` | **ไม่เพิ่ม** — `workSpaceId` มาจาก `getAuthorizedActionContext()` เสมอ (resolve จาก membership ที่ live) ซึ่งเข้มกว่า `connect` เดิมอยู่แล้ว (`connect` ไม่เช็ค `deletedAt`) — เพิ่ม test ระดับ architecture คุมไม่ให้ action ของ billing รับ `workSpaceId` จาก client (Rule C) |
| room ที่ต้องเปลี่ยนเป็น scalar ไปด้วย | เปลี่ยนเฉพาะ 9 จุดที่จำเป็น (ใน `create` เดียวกัน) — การอ่าน/join room ที่เหลือ และ FK ของ room เก็บใน phase 5b |
| migration | Prisma generate ได้ตรงๆ (มีแค่ `DROP CONSTRAINT` 7 ตัว ไม่มี `ADD COLUMN`) — ตรวจด้วย `prisma migrate diff` แบบ offline ก่อน แล้วเขียนไฟล์ด้วยชื่อ constraint ที่ตรวจแล้ว |

## แนวทางแก้ไข

### 1. Schema + migration (Claude เขียนเอง — ผู้ใช้รัน `make migrate`)

- `prisma/schema/billing.prisma` — ลบ `workspace WorkSpaces @relation(...)` 7 บรรทัด (คอลัมน์ + index เดิมคงไว้) + comment แบบ `PaymentMethod`
  ("scalar เท่านั้น ไม่มี @relation ไป WorkSpaces")
- `prisma/schema/tenant.prisma` — ลบ back-relation 7 บรรทัดใน `WorkSpaces` (`commonExpenses`, `adjustments`, `roomSubscriptions`,
  `specialCharges`, `utilitySettings`, `billingCycles`, `billingConfig`)
- `prisma/migrations/20261002200000_billing_drop_workspace_foreign_keys/migration.sql`:

```sql
ALTER TABLE "billing"."BillingConfig"    DROP CONSTRAINT "BillingConfig_workspaceId_fkey";
ALTER TABLE "billing"."UtilitySetting"   DROP CONSTRAINT "UtilitySetting_workSpaceId_fkey";
ALTER TABLE "billing"."CommonExpense"    DROP CONSTRAINT "CommonExpense_workSpaceId_fkey";
ALTER TABLE "billing"."Adjustment"       DROP CONSTRAINT "Adjustment_workSpaceId_fkey";
ALTER TABLE "billing"."RoomSubscription" DROP CONSTRAINT "RoomSubscription_workSpaceId_fkey";
ALTER TABLE "billing"."SpecialCharge"    DROP CONSTRAINT "SpecialCharge_workSpaceId_fkey";
ALTER TABLE "billing"."BillingCycle"     DROP CONSTRAINT "BillingCycle_workSpaceId_fkey";
```

  ไม่แตะข้อมูล — ไม่ต้องมี pre-check

### 2. billing — repository 6 ไฟล์

- `toPersistence` → `Prisma.<Model>UncheckedCreateInput` เขียน `workSpaceId: data.workSpaceId` (`workspaceId` สำหรับ `BillingConfig`)
  และ `roomId: data.roomId` (adjustment/roomSubscription/specialCharge) แทน `connect`
- `reviseCorrection` / `createForInvoice` ของ adjustment/roomSubscription/specialCharge — `workSpaceId: command.workSpaceId`,
  `roomId: existing.roomId` / `command.roomId` แทน `connect`
- `BillingConfigPrismaRepository.update` ยังใช้ `toPersistence` เดิม (guard `findFirst({id, workspaceId})` ก่อน update คงไว้ — ย้าย config
  ข้าม workspace ไม่ได้เหมือนเดิม)

### 3. อื่นๆ

- `architecture/schemaOwnership.baseline.ts` — ลบ 13 รายการ (relation 7 + join workspace 6) และลด `join … -> room` ของ adjustment 6→3,
  roomSubscription 4→1, specialCharge 6→3 (ratchet บังคับให้ตรงกับของจริง)
- `prisma/seed-e2e-workspace.ts` เขียน `billingConfig` ด้วย scalar `workspaceId` อยู่แล้ว — ไม่ต้องแก้
- `docs/fix/architecture/schema-boundary-separation.md` — phase 5a → ✅ ตอนจบ

### นอกขอบเขต (phase 5b)

- `relation billing.* .room -> rooms` 4 ตัว, `join … -> room` ที่เหลือ, `client.room` ใน billing (generate รอบบิล), FK ไป `Room`

## Tests

### Business rule tests

- **Rule A — แถว billing ทุกแถวที่สร้างใหม่เก็บ workspace ของ request เป็นคอลัมน์ของตัวเอง ไม่ผ่าน relation**
  (repository spec ของแต่ละไฟล์ — ตรวจ `data` ที่ส่งเข้า `create`: มี `workSpaceId`/`workspaceId` ตรงกับ command และไม่มี key `workspace`)
  - `adjustment.prisma.repository.spec.ts`: `it('stores the workspace as a plain column on create, revise and add-from-invoice')`
  - `roomSubscription.prisma.repository.spec.ts`: ข้อเดียวกัน
  - `specialCharge.prisma.repository.spec.ts`: ข้อเดียวกัน
  - `commonExpense.prisma.repository.spec.ts`: `it('stores the workspace as a plain column on create and soft-replace')`
  - `utilitySetting.prisma.repository.spec.ts`: ข้อเดียวกัน
  - `billingConfig.prisma.repository.spec.ts`: `it('stores the workspace as a plain column on create and update')`
- **Rule B — ห้องของรายการ billing ยังถูกบันทึก** (เปลี่ยนจาก `connect` เป็น scalar) — ใน `it` ของ Rule A ของ adjustment/roomSubscription/
  specialCharge: `data.roomId` ตรงกับ command/แถวเดิม และไม่มี key `room`
- **Rule C — action ของ billing ไม่รับ workspace จาก client** (แทนการเช็คของ `connect`) — `architecture/billingWorkspaceSource.spec.ts`:
  `it('every billing action takes workSpaceId from the authorized context, never from the command')` — อ่านทุก
  `server/billing/infrastructure/actions/*.action.ts`: ต้องเรียก `getAuthorizedActionContext(` และห้ามมี `command.workSpaceId` /
  `command.filter.workSpaceId` / `{workSpaceId, ...` ก่อน spread
- **Rule D — DB (integration `billingWorkspaceForeignKeys.int-spec.ts`):** `it('billing tables no longer have foreign keys into workspaces')`
  (ทั้ง 7 ชื่อ constraint ไม่อยู่ใน `pg_constraint`)

### Wiring/plumbing tests

- `architecture/schemaOwnership.spec.ts` ผ่านด้วย baseline ใหม่ (13 รายการหาย, room join 3 ไฟล์ลดลง)
- test เดิมของ repository/orchestrator billing ทั้งหมดผ่านโดยไม่แก้ assertion เรื่องธุรกิจ (แก้แค่จุดที่ assert รูปร่าง `connect` เดิม ถ้ามี)

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`
2. **ผู้ใช้:** `make migrate` → `make prisma-generate` (ไม่ต้อง pre-check — migration ไม่แตะข้อมูล)
3. `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference
4. `pnpm test:int`, `pnpm test:e2e`
5. Manual: ตั้งค่า billing config / อัตราค่าน้ำไฟ / ค่าใช้จ่ายส่วนกลาง / ค่าเช่ารายเดือน / ส่วนลด-ค่าปรับ / ค่าใช้จ่ายพิเศษ สร้างและแก้ได้ตามปกติ,
   generate รอบบิล, แก้บิล (revise + เพิ่มรายการ) ของ adjustment/subscription/special charge

## ผลการ implement (ส่วนของ Claude)

ทำครบตามแผน ไม่มีการเปลี่ยนดีไซน์:
- schema: ลบ `workspace` relation 7 ตัวใน `billing.prisma` (+ comment หัวไฟล์อธิบายกติกา scalar) และ back-relation 7 ตัวใน `WorkSpaces`
- repository 6 ไฟล์: `toPersistence` → `Prisma.<Model>UncheckedCreateInput` เขียน `workSpaceId`/`workspaceId` (+ `roomId` สำหรับ
  adjustment/roomSubscription/specialCharge) และ `reviseCorrection`/`createForInvoice` 6 จุดเขียน scalar แทน `connect`
- `architecture/billingWorkspaceSource.ts` + spec (Rule C) — ตัวตรวจ + test ของตัวตรวจเอง 4 ข้อ + ข้อที่สแกน action จริงทั้งหมด
- migration `20261002200000_billing_drop_workspace_foreign_keys` — `prisma migrate diff` แบบ offline ให้ SQL เดียวกันพอดี (DROP CONSTRAINT 7
  ตัว ไม่มีอย่างอื่น)
- baseline: ลบ 13 รายการ + room join ของ 3 ไฟล์ลดตามที่ประเมินไว้ (6→3, 4→1, 6→3) — เหลือ 15 รายการ (5b: 13, platformAdmin: 2)
- helper test `server/billing/infrastructure/prisma/plainScope.testing.ts` (`expectPlainScope`) ใช้ร่วมใน 6 spec

**TDD:** red ก่อนแก้ — repository 6 test (Rule A/B: `workSpaceId: expected undefined to be 'ws-1'`), Rule C (โมดูลตัวตรวจยังไม่มี), Rule D
(integration, ก่อน migrate) → green ยกเว้น Rule D ที่รอ migrate — **ข้อ Rule C ที่สแกน action จริงเขียวตั้งแต่ตัวตรวจถูกสร้าง** เพราะเป็น guard
ของพฤติกรรมที่เป็นอยู่แล้ว (ยืนยันด้วยการ trace 59 action ก่อนเขียนแผน) ส่วน test ของตัวตรวจเองยืนยันว่าจับกรณีผิดได้จริง

**ผล (ก่อนผู้ใช้ migrate/generate):** `tsc --noEmit` 0 error (scalar column มีใน Prisma type อยู่แล้ว), `pnpm test` 365 files / 2064 tests,
`pnpm lint` 0 error (34 warning เท่าเดิม), `pnpm test:int` 34/35 (ที่ล้มคือ Rule D ที่รอ migrate)

**ผลหลังผู้ใช้ migrate + generate (2026-10-02):**
- `tsc --noEmit` 0 error, `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference
- `pnpm test:int` 7 files / 35 tests (Rule D เขียว), `pnpm test` 365 files / 2064 tests, `pnpm lint` 0 error
- `pnpm test:e2e` 13 passed, 1 skipped (skip ตามเงื่อนไขข้อมูลใน spec เดิม) — dev server warm ก่อนรัน (dev DB ~260-380ms/round trip)

**ยังเหลือ:** Verification ขั้น 5 (manual) — ผู้ใช้

