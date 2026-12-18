# Phase 4: ตัดการข้ามจาก meter ไป rooms (`MeterReading` → `Room`)

> **สถานะ:** ✅ Implemented (2026-10-02) — merge เข้า develop แล้ว (`fd312f1`, `d79d9ae`) — Verification ขั้น 1-4 ผ่านครบ (E2E เขียวเมื่อรันซ้ำบน
> branch ของ phase 5a ซึ่งมีโค้ด phase 4 ทั้งหมด) — เหลือ manual verification (ขั้น 5) — branch `refactor/architecture/phase4-meter-boundary`
>
> ที่มา: `docs/fix/architecture/schema-boundary-separation.md` หัวข้อ 10 (phase 4) — pattern เดียวกับ phase 2
> (`docs/fix/architecture/phase2-tenant-context-rooms-users.md`): denormalize คอลัมน์ scope + ถอด FK ข้าม domain + ข้อมูลของ
> อีก domain ผ่าน Public Service

## บริบท/ปัญหา

Baseline เหลือ 2 รายการของ meter (`architecture/schemaOwnership.baseline.ts`):

- `relation meter.MeterReading.room -> rooms` — `prisma/schema/meter.prisma` (`room Room @relation(...)`) + back-relation
  `meterReadings MeterReading[]` ใน `prisma/schema/rooms.prisma:26` + FK `MeterReading_roomId_fkey` (`ON DELETE RESTRICT`)
- `join server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts -> room` (5 จุด):

| จุด | โค้ด | ต้องการอะไรจาก room จริงๆ | ผู้เรียก |
|---|---|---|---|
| `list()` where | `room: {workSpaceId, deletedAt: null}` | scope workspace + ซ่อนมิเตอร์ของห้องที่ถูกลบ | หน้า `/meter-record` (`meterRecordListAction`, take 1000) และหน้าบิล (`billingStaticDataRead.action.ts` → `MeterReadingPublicService.list`) |
| `list()` search | `OR: [{room: {name: {contains: search}}}]` | ค้นด้วยชื่อห้อง | **ไม่มีผู้เรียกส่ง `search`** — ทั้ง 2 หน้าเรียก `{skip, take}` แล้วกรองฝั่ง client เอง |
| `findActiveByCycle()` | `room: {workSpaceId, deletedAt: null}` | scope workspace | `MeterRecordCreateOrchestrator` (หาแถว active เดิมเพื่อทำ soft-replace) |
| `reviseCorrection()` | `room: {workSpaceId, deletedAt: null}` | scope workspace + ห้ามแก้มิเตอร์ของห้องที่ถูกลบ (`MeterRecordNotFoundError`) | billing `MeterReviseStrategy` (ใน Unit of Work ของ billing ผ่าน `meterReadingPublicService(tx)`) |
| `toPersistence()` | `room: {connect: {id}}` | FK บังคับว่าห้องมีอยู่จริง | `create()` (ไม่มีผู้เรียกแล้ว), `reviseCorrection()`, `createForInvoice()` |

ข้อสังเกตจาก trace:

- **`MeterReading` ไม่มีคอลัมน์ scope ของตัวเอง** — ขัดกติกา "ทุกตารางที่ต้อง scope ต้องมีคอลัมน์ scope ของตัวเอง" ใน CLAUDE.md จึง
  ต้อง join room ทุกครั้งที่กรอง workspace
- **ถอด FK แล้วจะเสีย guard "ห้องมีอยู่จริง"** — `MeterRecordCreateOrchestrator` เช็คห้องผ่าน `roomRepository.findExistByIds` อยู่แล้ว
  แต่ **`MeterRecordCreateForInvoiceOrchestrator` ไม่เช็คเลย** (พึ่ง `connect` ที่เช็คแค่ว่าห้องมีอยู่ ไม่เช็คแม้แต่ workspace) —
  ต้องเพิ่ม guard ใน orchestrator แทน FK
- **`findActiveByCycle` ไม่ต้องกรองห้องที่ถูกลบ** — ผลลัพธ์ใช้สร้าง `previousActiveMap` key ด้วย `roomId` และ command ถูกกรองเหลือ
  เฉพาะห้องที่ live (`validRoomIds`) ก่อนใช้ map เสมอ แถวของห้องที่ถูกลบจึงไม่มีผลกับผลลัพธ์ — scope ด้วย `workSpaceId` อย่างเดียวพอ
- `findByCycle()` (billing เรียกผ่าน Public Service) ไม่ join room และไม่กรอง workspace เลย — ผู้เรียกส่ง room id ของ workspace ตัวเอง
  มา ไม่ใช่การข้าม domain จึง**นอกขอบเขต** phase นี้ (ถ้าจะเพิ่ม scope ต้องเปลี่ยน contract ของ billing — พิจารณาใน phase 5b)

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| scope workspace | **denormalize `MeterReading.workSpaceId`** + backfill จาก `Room.workSpaceId` + index `(workSpaceId, cycleYear, cycleMonth)` — ไม่ต้องมี `tenantId` (meter ไม่มีการนับข้าม tenant) |
| ซ่อนมิเตอร์ของห้องที่ถูกลบ (`list`, `reviseCorrection`) | **คงพฤติกรรมเดิม** โดยย้ายกติกาขึ้น orchestrator: ถามห้องที่ live จาก `RoomPublicService` แล้วส่ง `roomIds` ลง repository — ไม่ cascade soft-delete มิเตอร์ตอนลบห้อง (มิเตอร์เป็นประวัติที่ `InvoiceItem.sourceId` อ้างถึง ห้ามหาย) |
| ค้นด้วยชื่อห้องใน `list()` | **ตัดทิ้ง** — ไม่มีผู้เรียกใช้ (ทั้ง 2 หน้ากรองฝั่ง client) การคงไว้ต้องเพิ่ม method ค้นชื่อใน rooms โดยไม่มีคนใช้ — ค้นด้วย `type` ยังอยู่ |
| guard ห้องมีอยู่จริงแทน FK | `MeterRecordCreateForInvoiceOrchestrator` เช็ค `roomRepository.findExistByIds([roomId], workSpaceId)` ก่อนเขียน (กติกาใหม่ที่ชัดกว่าเดิม: ห้องต้องอยู่ใน workspace เดียวกันด้วย) |

## แนวทางแก้ไข

### 1. Schema + migration (Claude เขียนเอง — ผู้ใช้รัน `make migrate`)

- `prisma/schema/meter.prisma` — ลบ `room Room @relation(...)`, เพิ่ม `workSpaceId String` + `@@index([workSpaceId, cycleYear, cycleMonth])`
- `prisma/schema/rooms.prisma` — ลบ back-relation `meterReadings MeterReading[]`
- migration เขียนมือ `prisma/migrations/2026100XXXXXXX_meter_reading_workspace_scope/migration.sql` (SQL ที่ Prisma generate จะ
  `ADD COLUMN "workSpaceId" TEXT NOT NULL` ตรงๆ ซึ่งล้มกับแถวเดิม — ตรวจด้วย `prisma migrate diff` แบบ offline ก่อนเหมือน phase 2):

```sql
ALTER TABLE "meter"."MeterReading" ADD COLUMN "workSpaceId" TEXT;
UPDATE "meter"."MeterReading" m SET "workSpaceId" = r."workSpaceId"
FROM "rooms"."Room" r WHERE r."id" = m."roomId";
ALTER TABLE "meter"."MeterReading" ALTER COLUMN "workSpaceId" SET NOT NULL;
CREATE INDEX "MeterReading_workSpaceId_cycleYear_cycleMonth_idx"
    ON "meter"."MeterReading"("workSpaceId", "cycleYear", "cycleMonth");
ALTER TABLE "meter"."MeterReading" DROP CONSTRAINT "MeterReading_roomId_fkey";
```

  (backfill ด้วย join ข้าม schema ได้เพราะเป็น migration ครั้งเดียว ไม่ใช่โค้ดของ domain — FK เดิมรับประกันว่าทุกแถวเจอห้อง แต่ยังให้ผู้ใช้
  รัน pre-check ก่อน migrate เหมือน phase 2)

### 2. rooms — Public Service method ใหม่

- `findLiveIdsByWorkSpaceId(workSpaceId): Promise<string[]>` — id ของห้องที่ยังไม่ถูกลบใน workspace (repository
  `findMany({where: {workSpaceId, deletedAt: null}, select: {id: true}})`) — use case read ใหม่ `RoomFindLiveIds` สร้างด้วย
  `pnpm gen:usecase` + เพิ่มใน `architecture/readUseCaseLogging.spec.ts`
- `RoomPublicService` implements เพิ่มใน contract ของ meter

### 3. meter

**contract** `server/meter/domain/contracts/rooms.repository.ts` — เพิ่ม `findLiveIdsByWorkSpaceId(workSpaceId)`

**entity** `MeterRecordEntity` — prop `workSpaceId: string` + getter

**repository** (`meterRecord.repository.ts` + `meterRecord.prisma.repository.ts`):

- `list(request, roomIds: string[])` — where `{workSpaceId: filter.workSpaceId, roomId: filter.roomId ?? {in: roomIds}, ...}`,
  search เหลือแค่ `type` (ถ้า `filter.roomId` ไม่อยู่ใน `roomIds` → `{in: []}` คืนว่าง)
- `findActiveByCycle(workSpaceId, …)` — where `{workSpaceId, …}`
- `reviseCorrection` แยกเป็น 2 ขั้น: `findLiveById(id, workSpaceId)` (อ่าน, `{id, workSpaceId, deletedAt: null}` คืน
  `MeterRecordRevisionSource`) + `reviseCorrection(existing, {newPrevReading, newCurrReading, actorId, workSpaceId})` (เขียนอย่างเดียว) —
  ให้ orchestrator ตรวจห้องคั่นกลางได้ (ตั้งชื่อ `findLiveById` แทน `findActiveById` ในร่างแรก เพราะ "active" ชนกับคอลัมน์ `isActive`)
- `toPersistence` → `Prisma.MeterReadingUncheckedCreateInput` (scalar `roomId` + `workSpaceId`), `toManyPersistence` + `workSpaceId`
- `createForInvoice` เขียน `workSpaceId: command.workSpaceId`

**orchestrators:**

- `MeterRecordListOrchestrator` — รับ `IRoomRepository` เพิ่ม: `roomIds = await roomRepository.findLiveIdsByWorkSpaceId(filter.workSpaceId)`
  → `repository.list(command, roomIds)`
- `MeterRecordReviseCorrectionOrchestrator` — รับ `IRoomRepository` เพิ่ม: `findLiveById` → ไม่เจอ หรือ
  `findExistByIds([existing.roomId], workSpaceId)` ว่าง → `MeterRecordNotFoundError` → `reviseCorrection`
- `MeterRecordCreateForInvoiceOrchestrator` — รับ `IRoomRepository` เพิ่ม: ห้องไม่อยู่ใน workspace → `MeterRecordRoomNotFoundError`
  (error ใหม่, 404 + i18n key) ก่อนเช็คซ้ำ/อ่านราคา
- `MeterRecordCreateOrchestrator` — ใส่ `workSpaceId` ลง entity (ห้องถูกเช็คด้วย `findExistByIds` อยู่แล้ว)

**DI:** `meterRecord.container.ts` (list) และ `meterReadingPublic.container.ts` (list/revise/createForInvoice) inject
`roomPublicService()` — ใน `meterReadingPublicService(tx)` repository ของ meter ผูก `tx` ส่วน room service อ่านด้วย `prisma` ปกติ
(read อย่างเดียว ไม่ต้องอยู่ใน tx)

### 4. อื่นๆ

- `architecture/schemaOwnership.baseline.ts` — ลบ 2 รายการของ meter
- `prisma/seed*.ts` / E2E seed — ตรวจแล้วไม่มีที่สร้าง `MeterReading` (E2E บันทึกผ่าน UI) — ถ้าเจอระหว่าง implement ใส่ `workSpaceId`
- `docs/fix/architecture/schema-boundary-separation.md` — phase 4 → ✅ ตอนจบ

## Tests

### Business rule tests

- **Rule A — มิเตอร์ scope ด้วย workspace ของตัวเอง ไม่ join room**
  - `meterRecordListScope.prisma.repository.spec.ts`: `it('scopes list() by MeterReading.workSpaceId and the live room ids')`
    (ทุก query มี `workSpaceId` ตรงๆ และไม่มี key `room` ใน where)
  - `it('scopes findActiveByCycle() by MeterReading.workSpaceId without joining rooms')`
- **Rule B — ซ่อนมิเตอร์ของห้องที่ถูกลบในรายการ** — `meterRecordList.orchestrator.spec.ts`:
  `it('lists readings of live rooms only')` (ส่ง `roomIds` จาก `findLiveIdsByWorkSpaceId` ลง repository)
- **Rule C — แก้มิเตอร์ของห้องที่ถูกลบไม่ได้** — `meterRecordReviseCorrection.orchestrator.spec.ts`:
  - `it('rejects revising a reading whose room was deleted')` → `MeterRecordNotFoundError`, ไม่เรียก `reviseCorrection`
  - `it('rejects revising a reading of another workspace')` → `MeterRecordNotFoundError`
  - `it('revises a reading of a live room')`
- **Rule D — เพิ่มมิเตอร์จากหน้าบิลได้เฉพาะห้องใน workspace เดียวกัน (แทน FK)** — `meterRecordCreateForInvoice.orchestrator.spec.ts`:
  `it('rejects adding a reading for a room outside the workspace')` → `MeterRecordRoomNotFoundError`, ไม่เขียน
- **Rule E — ทุกแถวใหม่มี workSpaceId** — `meterRecordCreate.orchestrator.spec.ts`:
  `it('stamps the workspace on every new reading')`; repository spec: `create`/`createMany`/`createForInvoice`/`reviseCorrection`
  เขียน `workSpaceId` เป็น scalar
- **Rule F — DB (integration `meterReadingWorkspaceScope.int-spec.ts`):** `it('rejects a reading without workSpaceId')`,
  `it('every reading has the workspace of its room')`, `it('MeterReading no longer has a foreign key into rooms')`

### Wiring/plumbing tests

- `roomPublic.service.spec.ts` / repository spec ของ rooms — `findLiveIdsByWorkSpaceId` ผ่าน use case และ query
  `{workSpaceId, deletedAt: null}` select id
- `meterReadingPublic.service.spec.ts` + container spec — inject `roomPublicService()`
- `architecture/schemaOwnership.spec.ts` ผ่านโดย baseline ลด 2 (ratchet บังคับ)

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`
2. **ผู้ใช้:** pre-check (`SELECT count(*) FROM "meter"."MeterReading" m LEFT JOIN "rooms"."Room" r ON r."id" = m."roomId" WHERE r."id" IS NULL;`
   ต้องได้ 0) → `make migrate` → `make prisma-generate`
3. `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference
4. `pnpm test:int`, `pnpm test:e2e` (meter-record E2E ครอบ list + บันทึก)
5. Manual: บันทึกมิเตอร์ → แสดงในหน้ามิเตอร์และหน้าบิล; ลบห้อง → มิเตอร์ของห้องนั้นหายจากทั้ง 2 หน้า; แก้บิลที่มีรายการมิเตอร์
   (revise + เพิ่มรายการมิเตอร์) ยังทำงาน

## ผลการ implement (ส่วนของ Claude)

ทำครบตามแผน — ไฟล์หลัก:
- rooms: `findLiveIdsByWorkSpaceId` (interface + Prisma), use case read `RoomFindLiveIds` (สร้างด้วย `pnpm gen:usecase`, เพิ่มใน
  `readUseCaseLogging.spec.ts`), `RoomPublicService` + container
- meter: `MeterRecordEntity.workSpaceId`, contract `IRoomRepository.findLiveIdsByWorkSpaceId`, repository ไม่มี `room` ใน where/data เลย
  (`list(request, roomIds)`, `findActiveByCycle`, `findLiveById`, `reviseCorrection(existing, …)` เขียนอย่างเดียว,
  `toPersistence` เป็น `MeterReadingUncheckedCreateInput`), orchestrator list/revise/create-for-invoice ตรวจห้องผ่าน `IRoomRepository`,
  create ใส่ `workSpaceId`, error ใหม่ `MeterRecordRoomNotFoundError` (`error.meter.roomNotFound` + ข้อความไทย), DI 2 container inject
  `roomPublicService()`
- ค้นด้วย `type` ยังเป็น AND กับ `filter.type` เหมือนเดิม (`AND: [{type}]`) — ตัดแค่การค้นชื่อห้อง
- schema + migration `20261002180000_meter_reading_workspace_scope` (เขียนมือ — `prisma migrate diff` แบบ offline ยืนยันว่า Prisma จะ
  `ADD COLUMN … NOT NULL` ตรงๆ ชื่อ index/constraint ตรงกับที่ Prisma คาด)
- baseline ลด 2 รายการ (ไม่เหลือรายการของ meter)

**TDD:** red ก่อนแก้ — rooms 2 test, meter orchestrator 6 test (Rule B/C/D/E), repository 8 test (Rule A/E), integration 3/3 (Rule F, ก่อน
migrate) → green ยกเว้น Rule F ที่รอ migrate — mock ของ `IRoomRepository` (rooms 8 spec) และ test double ใน
`meterRecordCreate.int-spec.ts` เพิ่ม method ใหม่ตาม interface

**ผล (ก่อนผู้ใช้ migrate/generate):** `pnpm test` 364 files / 2052 tests ผ่าน, `pnpm lint` 0 error (34 warning เท่าเดิม), `pnpm test:int`
31/34 (3 ที่ล้มคือ Rule F ที่รอ migrate) — `tsc` เหลือ 7 error ทั้งหมดใน `meterRecord.prisma.repository.ts` จาก Prisma type ที่ยังไม่ generate

**ผลหลังผู้ใช้ migrate + generate (2026-10-02):**
- `tsc --noEmit` 0 error, `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference
- `pnpm test` 364 files / 2053 tests, `pnpm test:int` 6 files / 34 tests (Rule F 3/3 เขียว), `pnpm lint` 0 error
- **ปรับเพิ่มระหว่าง verify:** วัดจริงพบว่า `list()` ช้าขึ้น 1 round trip (อ่านห้องที่ live ก่อน) — dev DB ตอนทดสอบ ~300ms ต่อ round trip
  (เดิม join: ~0.6s, ใหม่: ~1.0s) จึงยิง `count` กับ `findMany` พร้อมกันด้วย `Promise.all` (TDD: test
  `sends the count and the page query together…` red → green) ให้กลับมาเหลือ ~2 round trip เท่าเดิม
- **E2E:** 4 test ของหน้า meter-record (`filter section…`, `current reading inputs…`, `progress counter…`, `error toast…`) ล้มซ้ำทุกรอบ
  ด้วย `toBeVisible` 5s — snapshot คือหน้ากำลังโหลด (`0 จาก 0 ห้อง`) วัดใน browser: action ทั้ง 3 ของหน้าใช้ ~2-3s เท่ากัน
  (`meterList` ไม่ช้ากว่า `roomList` ที่ phase 4 ไม่ได้แตะ) แต่หน้าแสดงห้องหลังเปิด 10-20s เพราะ layout + authorize ยิง DB หลาย round
  trip ที่ ~300ms/ครั้ง — ตอนรันชุดเดียวกันช่วงเช้า (phase 2) ผ่าน 13/13 — เปิดหน้าเองหลัง warm แสดงครบ 124 ห้องถูกต้อง
  สรุป: เกิดจาก latency ของสภาพแวดล้อมขณะทดสอบ ไม่ใช่พฤติกรรมที่ phase 4 เปลี่ยน — **ต้องรัน `pnpm test:e2e` ซ้ำตอน DB latency ปกติ**

**E2E รันซ้ำ (2026-10-02, บน branch phase 5a ที่มีโค้ด phase 4 ทั้งหมด):** 13 passed, 1 skipped — 4 test ของหน้า meter-record ที่เคยหมดเวลา
ผ่านครบ (dev DB ยัง ~260-380ms/round trip แต่ dev server warm ก่อนรัน) ยืนยันว่าความล้มเหลวรอบก่อนไม่ได้มาจากพฤติกรรมของ phase 4

**ยังเหลือ:** manual (ขั้น 5) — ผู้ใช้

