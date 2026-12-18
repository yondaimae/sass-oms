# บิลของห้องที่ว่าง/ถูกลบแล้วต้องขึ้นบนหน้า billing และรายงาน (release v0.10.0 ข้อ 7, AL-33)

> **สถานะ:** ✅ Implemented 2026-12-01 — branch `fix/billing/past-month-rooms-with-bills` (แตกจาก `develop` หลัง merge ข้อ 6)

## บริบท/ปัญหา

`BillingCycleOrchestrator.execute` (`server/billing/applications/billing-cycle/billingCycle.orchestrator.ts`) — ที่ทั้ง `/billing` และ `/billing/report`
ใช้ผ่าน `billingCycleAction` — สร้างแถวจาก `roomRepository.findOccupiedByIds([], workSpaceId)` = ห้อง `status: OCCUPIED` ที่ไม่ถูกลบ **ณ วันนี้**
(`room.prisma.repository.ts:148-170`) แล้วค่อยจับคู่บิลของรอบด้วย `roomId` → บิลของห้องที่ภายหลังเปลี่ยนเป็น `VACANT` (ผู้เช่าย้ายออก) หรือถูกลบห้อง
ไม่มีแถว:

- **รายงาน:** `computeCycleBreakdown` (`billing.types.ts`) และ `buildBillingReportCsvRows` (`billingReport.export.ts`) รวมจาก `cyclePeriod.invoice` →
  ยอดรวม, แยกสถานะ, แยกหมวด, การ์ดรายห้อง, CSV, PDF ต่ำกว่าจริง และไม่เท่ากับ `BillingCycle.totalAmount` (ที่ repository ดูแลให้ = ผลรวม `grandTotal` ของบิลที่ไม่ถูกลบ)
- **หน้า billing:** บิลค้างของผู้เช่าที่ย้ายออกหาย → ยืนยันชำระ/ทำเครื่องหมายชำระแล้วไม่ได้ (backend ไม่ได้กันเรื่องสถานะห้อง —
  `InvoiceConfirmPaymentOrchestrator`/`InvoiceMarkPaidOrchestrator` ดูแค่สถานะบิล)
- ไม่กระทบ: ข้อมูลใน DB, ค้างชำระบน dashboard (`aggregateOverdue` อ่านตาราง `Invoice` ตรง)
- มีมาตั้งแต่ก่อน v0.10.0 (ไม่ใช่ regression)

## แนวทางแก้ไข

### Backend (billing) — `BillingCycleOrchestrator`

- แถว = ห้องที่มีผู้เช่าตอนนี้ (ลำดับเดิม, มีหรือไม่มีบิลก็ได้) **+** ห้องที่มีบิลในรอบแต่ไม่อยู่ในรายการนั้น (เรียงตามชื่อ ต่อท้าย)
- ห้องที่ขาด: ชื่อจาก `findNamesByIds` (รวมห้องที่ลบแล้ว), `findLiveRentsByWorkSpaceId(ws, ids)` → อยู่ = `roomState: 'VACANT'` + ค่าเช่า, ไม่อยู่ =
  `roomState: 'DELETED'` (ค่าเช่า 0) — ใช้ method เดิมของ contract `IRoomRepository` ทั้งหมด ไม่มี Public Service/migration ใหม่
- ไม่มีห้องที่ขาด = ไม่ query เพิ่ม; ยังไม่มีรอบบิล = ห้องที่มีผู้เช่าอย่างเดียว (เหมือนเดิม)
- อ่านเลขมิเตอร์ของห้องที่ขาดด้วย (กล่องอัตราของเดือน ข้อ 6 นับห้องเหล่านี้ด้วย)
- DTO `IResponseInvoiceDetail.roomState?: 'VACANT' | 'DELETED'`

### Frontend

- `RoomStateBadge` — "ห้องว่างแล้ว (ผู้เช่าย้ายออก)" / "ห้องถูกลบแล้ว" บนแถว/การ์ดของ `BillingRoomList` (desktop + mobile) และ `BillingReportRoomCard`
- เมนูห้อง/การชำระเงินไม่ต้องแก้ — แถวมี invoice id แล้ว ยืนยันชำระ/ทำเครื่องหมายชำระแล้วได้ตามปกติ
- รายงาน/CSV/PDF/สรุปรอบไม่ต้องแก้ — รวมจากแถวชุดเดียวกันที่ตอนนี้ครบ

ไม่มี cache ใหม่ (อ่านสดผ่าน action เดิม)

## Tests

### Business rule tests

- **Rule A — บิลค้างของผู้เช่าที่ย้ายออกขึ้นและรับชำระได้:**
  `it("Rule A: a moved-out tenant's unpaid bill is listed, labelled vacant, with its invoice id so it can be paid")` (orchestrator),
  `it("Rule A: a moved-out tenant's unpaid bill is listed with a vacant label and can be marked paid")` (`BillingPageClient` → `invoiceMarkPaidAction('inv-moved')`)
- **Rule B — บิลของห้องที่ลบแล้วยังนับ:** `it("Rule B: a deleted room's bill is still listed and labelled deleted")`
- **Rule C — ยอดรายงานเท่ากับที่เก็บใน DB:** `it("Rule C: every bill of the cycle is listed exactly once, so the rows add up to the cycle's stored total")` (unit),
  `it("Rule C: the report's grand total, status split, categories and CSV equal what the database stores")`
  (`server/billing/infrastructure/prisma/pastMonthRoomsWithBills.int-spec.ts` — DB จริง rollback: `BillingCycle.totalAmount`, `groupBy` สถานะ, ผลรวม
  `InvoiceItem` ต่อหมวด, จำนวนห้องใน CSV)
- **Rule D — ห้องที่มีผู้เช่ายังไม่มีบิลยังขึ้น:** `it('Rule D: occupied rooms come first (with or without a bill), then billed rooms that are no longer occupied')`,
  `it('Rule D: reads meter readings for the rooms with bills too, not only occupied rooms')`
- **Rule E — ป้ายชัดเจน:** `it('Rule E: labels a %s room "%s"')`, `it('Rule E: an occupied room has no room-state label')`

### Wiring/plumbing

- `it('only looks up names when a billed room is not occupied now')`, `it('a month without a bill run lists occupied rooms only (unchanged)')`

## Verification

`pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm test:int` · `pnpm build` · `pnpm test:e2e` · `caffeinate -i make e2e-prodlike`
Manual: ห้องที่มีบิลค้าง → เปลี่ยนห้องเป็นว่าง → `/billing` เดือนนั้นยังเห็นห้อง + ป้าย + ทำเครื่องหมายชำระแล้วได้; `/billing/report` ยอดรวม = ยอดรอบ
