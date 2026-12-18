# BR-65: วันครบกำหนดชำระ = วันสร้างรอบบิล + 10 วัน

> **สถานะ:** ✅ Implemented (27 ต.ค. 2569)

อ้างอิง: `docs/backlog/backlog.md` → Phase 1 → "แก้ตามผลตรวจ Business Rules" ลำดับ 8 (BR-65)

ขอบเขต: ค่าคงที่ 10 วัน — ไม่แก้ schema, ไม่มีค่าตั้งใน `BillingConfig`, ไม่มี UI ใหม่
นอกขอบเขต (อยู่ใน After Launch แล้ว): AL-01 ค่าตั้งเงื่อนไขการชำระ, AL-02 dueDate ของห้องที่เพิ่มเข้ารอบเดิม, AL-04 ลบ `persistGeneration`

## บริบท/ปัญหา

1. รอบบิลถูกสร้างที่เดียว คือ `InvoiceBatchCreateOrchestrator.createCycleForMonth()`
   (`server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator.ts:87-89`)
   ```ts
   const now = new Date();
   const dueDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0));
   ```
   → `dueDate` = **วันที่สร้างรอบ** (เที่ยงคืน UTC ของวันนั้น) ไม่มีระยะให้ผู้เช่าจ่ายเลย
2. Dashboard "ต้องดำเนินการ" นับบิลค้างจาก
   `DashboardAttentionReadOrchestrator.execute()` (`server/billing/applications/dashboard-attention-read/dashboardAttentionRead.orchestrator.ts:31,37`)
   ส่ง `startOfToday` เข้า `InvoicePrismaRepository.aggregateOverdue()`
   (`server/billing/infrastructure/prisma/invoice.prisma.repository.ts:165-176`) ซึ่งนับ `status: 'PUBLISHED'` และ
   `cycle.dueDate < startOfToday`
3. ผลรวม: ออกบิลและ publish วันนี้ → **พรุ่งนี้บิลทั้งหมดขึ้นเป็น "บิลเลยกำหนดชำระ"** ทั้งที่ผู้เช่ายังไม่ถึงเวลาจ่าย
   ตัวเงื่อนไขการนับ (`<` วันนี้ = วันครบกำหนดเองยังไม่ค้าง) ถูกต้องแล้ว ปัญหาอยู่ที่ค่า `dueDate` ต้นทาง
4. `persistGeneration` (`billingCycle.prisma.repository.ts:104`) รับ `dueDate` ด้วย แต่ไม่มีผู้เรียกแล้ว (AL-04) — ไม่แตะ
5. ไม่มีหน้าจอไหนแสดง `dueDate` (grep `app/`, `components/` เจอแค่ใน spec fixture) — ไม่ต้องแก้ UI
6. `docs/business-rules.md` T3 ยังเขียนว่า "ผู้ใช้ระบุ dueDate ตอนสร้างรอบ (บังคับกรอก)" ซึ่งไม่ตรงกับโค้ดตั้งแต่ BR-60 แล้ว

## แนวทางแก้ไข

### Backend — billing

**ไฟล์ใหม่ `server/billing/domain/services/paymentDue.policy.ts`** (pure function แบบ `referencePlan.policy.ts`)

```ts
// BR-65 — ผู้เช่ามีเวลาจ่าย 10 วันนับจากวันสร้างรอบบิล (ค่าคงที่จนกว่าจะทำ AL-01)
export const PAYMENT_DUE_DAYS = 10;

// วันตามเวลา server แล้วเก็บเป็นเที่ยงคืน UTC ให้ตรงกับ @db.Date และ startOfToday ของ dashboard
export const computeDueDate = (createdAt: Date): Date =>
    new Date(Date.UTC(createdAt.getFullYear(), createdAt.getMonth(), createdAt.getDate() + PAYMENT_DUE_DAYS));
```

`Date.UTC` จัดการวันล้นเดือน/ปีให้เอง (25 ต.ค. → 4 พ.ย., 25 ธ.ค. → 4 ม.ค. ปีถัดไป)

**`invoiceBatchCreate.orchestrator.ts`** — `createCycleForMonth()` ใช้ `computeDueDate(new Date())` แทน 2 บรรทัดเดิม

**ไม่แก้:** `aggregateOverdue`, `DashboardAttentionReadOrchestrator`, schema, DTO, repository interface

### Frontend

ไม่มี

### ข้อมูลเดิม

รอบบิลที่สร้างไปแล้วยังมี `dueDate` = วันสร้าง (ขึ้นค้างตั้งแต่วันถัดไปเหมือนเดิม) — แผนนี้**ไม่ backfill**
เพราะไม่เข้าเส้นตัดจบก่อนเปิดขาย (ไม่ทำให้เงินผิด ข้อมูลหาย/ซ้ำ หรือลูกค้าจ่ายเงินให้เราไม่ได้ — กระทบแค่ป้ายบน dashboard
ของรอบเก่า) จดเป็น **AL-05** ใน After Launch

### เอกสาร

- `docs/business-rules.md` T3 → "วันครบกำหนดชำระ = วันสร้างรอบ + 10 วัน (ค่าคงที่ `PAYMENT_DUE_DAYS`)"
- `docs/backlog/backlog.md` → เพิ่มแถว AL-05

## Tests

### Business rule tests

**Rule A — ครบกำหนด = วันสร้างรอบ + 10 วัน** (`server/billing/domain/services/paymentDue.policy.spec.ts`)
- `it('BR-65: a cycle created on 26 Jun is due on 6 Jul')`
- `it('BR-65: the due date rolls into the next month (25 Oct → 4 Nov)')`
- `it('BR-65: the due date rolls into the next year (25 Dec → 4 Jan)')`
- `it('BR-65: the due date is a date-only value at UTC midnight, whatever the time of creation')` — สร้างตอน 23:59 ยังได้ +10 จากวันเดียวกัน

**Rule B — บิลที่ publish แล้วแต่ยังไม่ถึงกำหนด ไม่นับเป็นค้าง** (integration กับ DB จริง:
`server/billing/infrastructure/prisma/invoiceOverdue.int-spec.ts`, rollback ทุกข้อ) — สร้างรอบด้วย
`dueDate = computeDueDate(created)` + บิล `PUBLISHED` แล้วเรียก `aggregateOverdue(ws, startOfToday)` ด้วย
startOfToday แบบเดียวกับ dashboard:
- `it('BR-65: a bill published on the day the cycle is created is not overdue that day')` → count 0
- `it('BR-65: a bill is still not overdue on its due date (day 10)')` → count 0
- `it('BR-65: a bill becomes overdue the day after its due date (day 11)')` → count 1, amount = grandTotal
- `it('BR-65: a paid bill past its due date is not overdue')` → count 0 (กันถอยหลัง I8)

### Wiring/plumbing tests

`invoiceBatchCreate.orchestrator.spec.ts` (FAKE_NOW = 26 มิ.ย. 2026):
- แก้ข้อ `BR-60: a new month with no earlier cycle …` ให้คาด `dueDate: 2026-07-06` (เดิม 2026-06-26) และเปลี่ยนชื่อค่าคงที่
  `EXPECTED_NOW_DATE` → `EXPECTED_DUE_DATE`
- `it('BR-65: a new cycle is created with a due date 10 days after today')`

## Verification

- `pnpm lint`
- `pnpm exec tsc --noEmit`
- `pnpm test`
- `pnpm test:int` (Rule B)
- `pnpm build`
- ไม่แตะ UI → ไม่ต้องรัน E2E (เช็คว่า `e2e/billing` ไม่ได้ assert ว่าบิลค้างทันทีหลัง publish)
- Manual: ออกบิล + publish วันนี้ → dashboard ไม่มี "บิลเลยกำหนดชำระ"; ดู `BillingCycle.dueDate` ใน DB = วันนี้ + 10

## ผลการ implement

- ตรงตามแผน ไม่มีดีไซน์เปลี่ยน
- Rule B (int-spec) ผ่านกับ `aggregateOverdue` เดิมโดยไม่ต้องแก้ — เป็น test กันถอยหลังของเงื่อนไข `dueDate < startOfToday`
  คู่กับค่า dueDate ใหม่ ส่วน red จริงอยู่ที่ Rule A และ wiring test ของ orchestrator
- รันครั้งแรกกับ DB dev ที่ยัง cold มี 2 ข้อ fail ที่ ~2 วินาที (เปิด transaction ไม่ทันตาม `maxWait` default ของ Prisma)
  รันซ้ำผ่านทุกครั้ง — ไม่ใช่ปัญหาของ logic
