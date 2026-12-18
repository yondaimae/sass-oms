# Phase 5b: ตัดการข้ามจาก billing ไป rooms

> **สถานะ:** ✅ Implemented (2026-10-02) — migrate + generate แล้ว, Verification ขั้น 1-4 ผ่านครบ — เหลือ manual verification (ขั้น 5)
> + review ของผู้ใช้ก่อน commit — branch `refactor/architecture/phase5b-billing-room` แตกจาก `develop`
> (phase 5a merge แล้ว)
>
> ที่มา: `docs/fix/architecture/schema-boundary-separation.md` หัวข้อ 10 (phase 5b) — ต่อจาก phase 4 (meter) ที่ใช้ pattern เดียวกัน
> (ข้อมูลห้องผ่าน `RoomPublicService`, กติกาเรื่องห้องย้ายขึ้น orchestrator)

## บริบท/ปัญหา

Baseline ของ billing → rooms เหลือ 13 รายการ (`architecture/schemaOwnership.baseline.ts`):

- **relation 4 ตัว** — `room Room @relation(...)` ใน `Invoice`, `Adjustment`, `RoomSubscription`, `SpecialCharge` (`prisma/schema/billing.prisma`)
  + back-relation ใน `Room` + FK 4 ตัว (`<Model>_roomId_fkey`, `ON DELETE RESTRICT`)
- **อ่าน `client.room` ตรง / join `room`** ใน 5 ไฟล์ของ `server/billing/infrastructure/prisma/`

Trace จากโค้ดจริง — การข้ามทั้งหมดแบ่งได้ 6 แบบ:

| แบบ | จุด | ต้องการอะไรจากห้องจริงๆ |
|---|---|---|
| 1. ข้อมูลห้องตอน generate บิล | `billingCycle.prisma.repository.ts` `fetchGenerationData` (116-), `fetchGenerationDataForRooms` (177-), `fetchGenerationDataForRoom` (40) | id + `baseRent` ของห้องที่ live (ทุกสถานะ — โค้ดเดิมไม่กรอง status) |
| 2. เช็คว่าห้องอยู่ใน workspace ก่อนเขียน | `create`/`update` ของ adjustment (27, 130), specialCharge (35, 107), roomSubscription (35, 170) + `createMany` ของ roomSubscription (60) | ห้องยัง live และอยู่ใน workspace เดียวกัน |
| 3. ซ่อนรายการของห้องที่ถูกลบในหน้า list | `list` ของ adjustment (89), specialCharge (66), roomSubscription (127) | id ของห้องที่ live |
| 4. หาแหล่งข้อมูลตอนแก้บิล | `reviseCorrection`/`deactivateSource` ของ adjustment (190, 251), specialCharge (166, 224) | scope workspace + ห้องที่ live |
| 5. dedupe ค่าใช้จ่ายพิเศษที่ถูก defer | `billingCycle.prisma.repository.ts` `fetchDeferredSpecialCharges` (665) | scope workspace เท่านั้น |
| 6. ชื่อห้องใน timeline ของรายงาน audit | `billingCycleEvent.prisma.repository.ts` (`invoice.room.name`, 7, 44) | ชื่อห้อง — **รวมห้องที่ถูกลบภายหลัง** (เป็นประวัติ) |

ปัญหาที่พบระหว่าง trace (นอกจากการข้าม domain):

- **N+1 ตอน generate บิล** — แบบ 1 ทั้ง 3 method วน `Promise.all(rooms.map(...))` แล้วยิง 4 query ต่อห้อง (subscription, adjustment,
  specialCharge, deferred) และ `fetchDeferredSpecialCharges` อ่าน `referenceId` **ของทั้ง workspace ซ้ำทุกห้อง** — รอบบิล 100 ห้อง ≈ 500 query
  ขัดกติกา "Batch Writes แทน Loop เดี่ยวๆ ต่อแถว" ใน CLAUDE.md (loop bound = จำนวนห้อง ไม่มี cap ต่ำ — cap อยู่ที่ 100 ห้อง)
- **ห้องไม่เจอ = 500** — แบบ 2 repository คืน `null` แล้ว orchestrator โยน `new Error('Failed to create …')` → `SERVER_ERROR` แทน error ที่บอกผู้ใช้ได้
- **แก้บิลของห้องที่ถูกลบ ทำงานไม่เหมือนกันแต่ละประเภท** — revise adjustment/specialCharge → not found, `deactivateSource` → เงียบ (ไม่ทำอะไร),
  revise roomSubscription → **ทำได้** (ไม่มีเช็คห้อง), เพิ่มรายการ (`createForInvoice`) → **ทำได้** (FK เช็คแค่ว่าแถวห้องมีอยู่ ไม่ดู `deletedAt`),
  meter (phase 4) → ไม่ได้
- **`MAX_ROOMS_PER_GENERATION` เช็คหลังอ่านข้อมูลบิลครบแล้ว** (`billingCycleGenerate.orchestrator.ts`) — อ่านทั้งหมดก่อนแล้วค่อยปฏิเสธ

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| ข้อมูลห้องตอน generate | orchestrator ถาม `RoomPublicService.findLiveRentsByWorkSpaceId(workSpaceId, ids?)` → `{id, baseRent}[]` แล้วส่งเข้า repository — repository อ่านเฉพาะตารางของ billing |
| N+1 ตอน generate | **แก้ในเฟสนี้** เพราะต้องเขียน 3 method นี้ใหม่อยู่แล้ว — `fetchGenerationData(workSpaceId, rooms, month, year)` method เดียว อ่าน subscription/adjustment/specialCharge/deferred แบบ `roomId: {in}` อย่างละ 1 query + referenceId 1 query แล้ว group ด้วย `roomId` (natural key) — 3 method เดิมรวมเป็นอันเดียว (ต่างกันแค่ชุดห้อง) |
| cap 100 ห้อง | เช็คจากจำนวนห้องที่ได้จาก `RoomPublicService` **ก่อน**อ่านข้อมูลบิล |
| เช็คห้องก่อนเขียน (แบบ 2) | orchestrator เรียก `findExistByIds` (มีอยู่แล้วใน `RoomPublicService`) → ไม่ผ่าน = `BillingRoomNotFoundError` (404 + i18n) แทน 500 — repository ไม่เช็คห้องอีก |
| list (แบบ 3) | orchestrator ส่ง `roomIds` ที่ live (`findLiveIdsByWorkSpaceId` จาก phase 4) ลง repository แบบเดียวกับ meter |
| แก้บิลของห้องที่ถูกลบ (แบบ 4) | **ผู้ใช้ยืนยัน (2026-10-02): block ทุกประเภท** — เช็ค **ครั้งเดียว** ที่ต้น `InvoiceItemReviseOrchestrator` (โหลด invoice อยู่แล้ว มี `roomId`) → ห้องไม่ live = `InvoiceRoomDeletedError` (409) ทุกประเภทเหมือนกัน (ปัจจุบันไม่สม่ำเสมอ — ดูข้างบน) แล้ว repository revise/deactivate scope ด้วย `workSpaceId` ของแถวเอง |
| dedupe deferred (แบบ 5) | ใช้ `SpecialCharge.workSpaceId` ของตัวเองแทน `room.workSpaceId` (ค่าเดียวกัน — carry อยู่ในห้องเดิมเสมอ) |
| ชื่อห้องใน timeline (แบบ 6) | `RoomPublicService.findNamesByIds(ids, workSpaceId)` **รวมห้องที่ถูกลบ** — resolve แบบ batch ครั้งเดียว ที่เดียวกับชื่อผู้ดำเนินการ (`profileNameRepository` ที่ repository นี้ใช้อยู่แล้ว) |
| migration | ถอด FK 4 ตัวอย่างเดียว ไม่แตะข้อมูล (คอลัมน์ `roomId` มีอยู่แล้ว) |

## แนวทางแก้ไข

### 1. Schema + migration (Claude เขียนเอง — ผู้ใช้รัน `make migrate`)

- `billing.prisma` — ลบ `room Room @relation(...)` 4 ตัว (+ ขยาย comment หัวไฟล์ของ phase 5a ให้ครอบ `roomId`)
- `rooms.prisma` — ลบ back-relation 4 ตัวใน `Room`
- migration `…_billing_drop_room_foreign_keys`: `DROP CONSTRAINT` `Invoice_roomId_fkey`, `Adjustment_roomId_fkey`,
  `RoomSubscription_roomId_fkey`, `SpecialCharge_roomId_fkey` — ตรวจด้วย `prisma migrate diff` แบบ offline ก่อน

### 2. rooms — Public Service method ใหม่ 2 ตัว (`pnpm gen:usecase`, read)

```ts
// ห้องที่ live ของ workspace (ทุกสถานะ) — ids ไม่ส่ง = ทั้ง workspace — ใช้ generate บิล
findLiveRentsByWorkSpaceId(workSpaceId: string, ids?: string[]): Promise<{id: string; baseRent: number}[]>;
// ชื่อห้องรวมที่ถูกลบแล้ว — ใช้แสดงประวัติ
findNamesByIds(ids: string[], workSpaceId: string): Promise<{id: string; name: string}[]>;
```

เพิ่มทั้งสองใน `architecture/readUseCaseLogging.spec.ts`

### 3. billing

**contract** `domain/contracts/room.repository.ts` — เพิ่ม `findExistByIds`, `findLiveIdsByWorkSpaceId`, `findLiveRentsByWorkSpaceId`,
`findNamesByIds` (RoomPublicService implement อยู่แล้ว/เพิ่มตามข้อ 2)

**generate (แบบ 1):**
- `IBillingCycleRepository.fetchGenerationData(workSpaceId, rooms: {id, baseRent}[], month, year)` แทน 3 method เดิม — batched ตามการตัดสินใจ
- orchestrator 4 ตัว (`BillingCycleGenerate`, `InvoiceBatchCreate`, `InvoiceRegenerate`, `InvoicePreview`) — ขอห้องจาก
  `findLiveRentsByWorkSpaceId` (generate: ทั้ง workspace + เช็ค cap ก่อน, batch/regenerate: `eligibleRoomIds`/`[roomId]`, preview: `[roomId]`)
  แล้วส่งต่อ — การคำนวณ (`BillingCalculationService`) และการ merge มิเตอร์ไม่เปลี่ยน

**เขียน (แบบ 2):** orchestrator create/update ของ adjustment, specialCharge, roomSubscription, roomSubscription group create/update —
`findExistByIds(roomIds, workSpaceId)` ครบทุกห้องก่อน ไม่ครบ = `BillingRoomNotFoundError` — ลบการอ่าน `client.room` ใน repository

**list (แบบ 3):** orchestrator list 3 ตัวส่ง `roomIds` ที่ live — repository `roomId: {in}` แทน join

**แก้บิล (แบบ 4):** `InvoiceItemReviseOrchestrator` เช็คห้องของ invoice ครั้งเดียว — repository `reviseCorrection`/`deactivateSource`
ใช้ `{id, workSpaceId, deletedAt: null}` ของแถวเอง

**deferred (แบบ 5) + timeline (แบบ 6):** ตามตารางการตัดสินใจ — `BillingCycleEventPrismaRepository` รับ contract ชื่อห้องผ่าน constructor
แบบเดียวกับ `profileNameRepository`

**errors:** `BillingRoomNotFoundError` (`error.billing.roomNotFound`, 404), `InvoiceRoomDeletedError` (`error.billing.invoiceRoomDeleted`, 409)
+ ข้อความไทยใน `messages/`

### 4. อื่นๆ

- baseline: ลบ 13 รายการ (เหลือ 2 ของ platformAdmin สำหรับ phase 6)
- seed / E2E seed / UI — ตรวจแล้วไม่มีที่สร้างข้อมูล billing หรืออ่าน `invoice.room`

### นอกขอบเขต

- `InvoiceBatchCreateOrchestrator` วน `findByRoomAndCycle` ทีละห้อง (ข้อมูลของ billing เอง ไม่ข้าม domain) — แยกเป็นงาน N+1 ต่างหาก
- `findByCycle` ของ meter ไม่กรอง workspace (contract ของ billing) — ผู้เรียกส่ง room id ของ workspace ตัวเองเสมอ

## Tests

### Business rule tests

- **Rule A — ยอดบิลจากการ generate ไม่เปลี่ยน** (`billingCycle.prisma.repository.spec.ts`, `fetchGenerationData`):
  - `it('assigns subscriptions, adjustments in the month window, special charges in the date range and uncarried deferred charges to their own room')`
    — 3 ห้อง ข้อมูลปนกัน ตรวจว่าแต่ละห้องได้ของตัวเองครบ ไม่ปนห้องอื่น และ `baseRent` มาจากห้องที่ส่งเข้า
  - `it('gives a room with no billing items empty lists, not a missing room')`
  - `it('skips a deferred special charge that was already carried to a newer row')`
  - orchestrator spec ของ generate: `it('produces the same invoices as before for the same rooms and billing data')` (ยิงผ่าน
    `BillingCalculationService` จริง ด้วยข้อมูลชุดเดียว)
- **Rule B — จำนวน query ตอน generate ไม่โตตามจำนวนห้อง** — `it('reads billing data with the same number of queries for 3 rooms and for 30 rooms')`
  (`makeRecordingPrisma`)
- **Rule C — generate เฉพาะห้องที่ live ของ workspace, cap ก่อนอ่าน** — `billingCycleGenerate.orchestrator.spec.ts`:
  `it('generates for the live rooms the rooms service returns')`, `it('rejects more than 100 rooms before reading any billing data')`,
  `it('rejects a workspace with no live rooms')`
- **Rule D — เขียนรายการให้ห้องที่ไม่อยู่ใน workspace ไม่ได้ และได้ error ที่บอกผู้ใช้ได้** — orchestrator spec ของ create/update ×3 + group
  create/update: `it('rejects a room that is not a live room of the workspace with BillingRoomNotFoundError')` (ไม่เรียก repository)
- **Rule E — list ซ่อนรายการของห้องที่ถูกลบ** — orchestrator list ×3: `it('lists items of live rooms only')`
- **Rule F — แก้บิลของห้องที่ถูกลบไม่ได้ ทุกประเภทเหมือนกัน** — `invoiceItemRevise.orchestrator.spec.ts`:
  `it('rejects revising, removing or adding items on an invoice whose room was deleted')` → `InvoiceRoomDeletedError`, ไม่เรียก strategy ใดๆ
- **Rule G — timeline แสดงชื่อห้องแม้ห้องถูกลบแล้ว** — `billingCycleEvent.prisma.repository.spec.ts`:
  `it('shows the room name of each invoice event, resolved in one batch')`
- **Rule H — DB (integration):** `it('billing tables no longer have foreign keys into rooms')`

### Wiring/plumbing tests

- repository spec: ไม่มี key `room` ใน `where`/`include`/`data` และไม่เรียก `client.room` (recording prisma), revise/deactivate scope ด้วย `workSpaceId`
- rooms: repository + Public Service spec ของ method ใหม่ 2 ตัว, use case ที่ generate
- `architecture/schemaOwnership.spec.ts` ผ่านโดย baseline เหลือ 2

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`
2. **ผู้ใช้:** `make migrate` → `make prisma-generate` (ไม่แตะข้อมูล ไม่ต้อง pre-check)
3. `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference
4. `pnpm test:int`, `pnpm test:e2e` (warm `pnpm dev` ก่อน)
5. Manual: generate รอบบิลแล้วเทียบยอดกับรอบเดิมที่มีข้อมูลเหมือนกัน, preview บิลรายห้อง, เพิ่มบิลห้องตกหล่น, regenerate, หน้า list 3 หน้า,
   เพิ่ม/แก้รายการให้ห้อง, แก้บิล, รายงาน audit ของรอบบิล (ชื่อห้องขึ้นครบ)

## ผลการ implement (ส่วนของ Claude)

ทำครบตามแผน — ส่วนที่ปรับระหว่าง implement (ไม่เปลี่ยนกติกาธุรกิจ):
- **ช่วงของค่าใช้จ่ายพิเศษ:** trace ตอนเขียนโค้ดพบว่า generate ทั้งรอบใช้ **วันเริ่ม/สิ้นสุดรอบ** ส่วน preview/batch/regenerate ใช้ **เดือนปฏิทิน** และเดือนของ
  adjustment ตอน generate มาจาก `startDate` ของรอบ (ไม่ใช่ `cycleMonth` ของ command) — `fetchGenerationData(workSpaceId, rooms, period)` จึงรับ
  `BillingGenerationPeriod {month, year, from, to}` ตรงๆ + helper `calendarMonthPeriod(month, year)` (ใน `billingCycle.repository.ts`)
  ให้ทุกทางได้ช่วงเดิมเป๊ะ
- **Rule A:** แทนที่ "orchestrator ได้ invoice เท่าเดิม" ด้วย test ระดับ repository ที่ล็อก **where ของทุกตาราง** (activity, month window,
  date range, deferred) + การ group ตาม `roomId` เพราะการคำนวณ (`BillingCalculationService`) ไม่ถูกแตะ ความเสี่ยงเรื่องเงินอยู่ที่ "ห้องไหนได้แถวไหน"
  เท่านั้น — test เดิมของ 3 method (isActive, ไม่แตะ meterReading, deferred carry) port มาใช้ method ใหม่ทั้งหมด (test "ตัดรายการที่ carry
  แล้ว" เข้มขึ้น: แถวที่ carry แล้วถูกคืนมาจริงแล้วต้องถูกตัดในหน่วยความจำ)
- **rooms:** method ของ repository รับ object (`findLiveRents({workSpaceId, ids?})`, `findNamesByIds({ids, workSpaceId})`) ให้เข้ากับ
  `pnpm gen:usecase` ส่วน `RoomPublicService` เปิดแบบ positional ตาม contract ของ billing
- **timeline:** `IBillingCycleEventRepository.listByCycle(billingCycleId, workSpaceId)` (เพิ่ม workspace สำหรับ resolve ชื่อห้อง) —
  repository รับ `Pick<IRoomRepository, 'findNamesByIds'>` แบบเดียวกับ `profileNameRepository`
- **กติกาเช็คห้อง:** helper `assertLiveRooms()` (`domain/services/billingRoomGuard.service.ts`) ใช้ร่วม 8 orchestrator — group update เช็คเฉพาะ
  ห้องที่ติ๊กเข้ามาใหม่ (เหมือนที่ `createMany` เคยเช็ค) และเช็คก่อนเขียนทุกอย่าง
- test helper `server/billing/applications/testing/roomRepo.testing.ts` (`makeBillingRoomRepo`) ใช้ร่วมใน spec ของ billing

**TDD:** red ก่อนแก้ทุกกลุ่ม — rooms 5, generate repository 6, orchestrator generate/preview/batch/regenerate 28 (constructor + room service),
Rule D 8 (ทั้งหมดล้มด้วย `Error: Failed to create …` = 500 เดิม), Rule E 9, Rule F 1, repository no-room-read 5, Rule G 6, Rule H 1 (integration ก่อน
migrate) → green ยกเว้น Rule H ที่รอ migrate — test เดิม 1 ข้อ (`createMany` คืน null เมื่อห้องไม่มี) ถูกแทนด้วย Rule D ที่ orchestrator

**ผล (ก่อนผู้ใช้ migrate/generate):** `tsc --noEmit` 0 error, `pnpm test` 373 files / 2109 tests, `pnpm lint` 0 error (34 warning เท่าเดิม),
`pnpm test:int` 35/36 (ที่ล้มคือ Rule H ที่รอ migrate) — baseline เหลือ 2 รายการ (platformAdmin → profile ของ phase 6) — ไม่มีการอ่าน room ใดๆ เหลือใน
`server/billing`

**ผลหลังผู้ใช้ migrate + generate (2026-10-02):**
- `tsc --noEmit` 0 error, `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference
- `pnpm test:int` 8 files / 36 tests (Rule H เขียว), `pnpm test` 373 files / 2109 tests, `pnpm lint` 0 error
- `pnpm test:e2e` 13 passed, 1 skipped (skip ตามเงื่อนไขข้อมูลใน spec เดิม) — warm dev server ก่อนรัน

**ยังเหลือ:** Verification ขั้น 5 (manual) — ผู้ใช้

