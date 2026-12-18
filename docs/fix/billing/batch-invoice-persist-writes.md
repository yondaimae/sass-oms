# Batch invoice/item/event writes ใน billing cycle persist

> **สถานะ:** ✅ Implemented — `pnpm test` (933 tests), `pnpm lint`, `pnpm tsc --noEmit` ผ่านทั้งหมด (ไม่มี error
> ใหม่ที่เกี่ยวกับไฟล์ที่แก้)

## บริบท/ปัญหา

`BillingCyclePrismaRepository` มี 2 method ที่เขียน `Invoice` + `InvoiceItem` (+ `SpecialCharge` สำหรับ deferred
carry-over) ให้ทุกห้องใน batch เดียว โดยวนลูป `for (const invoice of invoices)` แล้ว `await` ทีละห้อง:

- `persistGeneration()` — `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:237-271`
  (ใช้โดย flow "generate ทั้งรอบ" — `billing-cycle-generate`)
- `appendInvoicesToCycle()` — `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:284-317`
  (ใช้โดย `invoice-batch-create` และ `invoice-regenerate` — action ที่ผู้ใช้กดจาก UI แล้วรอผลตรงๆ ใน
  `BillingPageClient.tsx`)

ทั้งสอง method เรียก helper เดียวกัน `buildInvoiceItemsForPersist()`
(`billingCycle.prisma.repository.ts:583-622`) ซึ่งใช้ `tx.invoice.create({..., items: {create: items}})` — nested
write แบบนี้ Prisma ไม่ได้แปลงเป็น 1 คำสั่ง `INSERT` แบบ multi-row แต่ยิง 1 `INSERT` ต่อ 1 invoice บวก 1 `INSERT`
ต่อ 1 item แยกกัน (คนละ round trip) ดังนั้นสำหรับ M ห้อง แต่ละห้องมี item เฉลี่ย ~5-10 รายการ (ค่าเช่า, ค่าส่วนกลาง,
ค่าน้ำ/ไฟ, ค่าสมาชิก, ค่าปรับปรุง, ค่าใช้จ่ายพิเศษ) จำนวน round trip จริงจึงอยู่ที่ประมาณ `M × (8-12)` ไม่ใช่
`M × 3` ตามที่เคยประเมินคร่าวๆ — สำหรับ workspace ที่มี 100+ ห้อง (มีอยู่จริงตามข้อมูลจาก user) นี่คือ
800-1,200+ round trip แบบ sequential ต่อการ generate/append หนึ่งครั้ง ซึ่งเป็น action ที่ผู้ใช้กดแล้วรอ UI ตรงๆ

`appendInvoicesToCycle()` มีปัญหาเพิ่มอีกจุด: หลัง insert เสร็จ มัน `findMany` ดึง **ทุก** invoice ในรอบ (ไม่ใช่
แค่ที่เพิ่งสร้าง) กลับมา แล้ว `reduce` รวมเงินใน JS (`billingCycle.prisma.repository.ts:307-311`) ทั้งที่
Postgres ทำ `SUM` ให้ได้ในคำสั่งเดียวผ่าน `aggregate()`

Root cause: nested `items: {create: [...]}}`  ในลูป per-invoice บังคับให้ทุก insert เป็น round trip แยก
ไม่มีจุดไหนใช้ `createMany`/`createManyAndReturn` เลย ทั้งที่ทุก model ที่เกี่ยวข้อง
(`Invoice`/`InvoiceItem`/`SpecialCharge`/`BillingCycleEvent`) ใช้ `id String @id @default(cuid())` — เป็น
client-side default ของ Prisma ไม่ใช่ DB-generated จึงไม่มีข้อจำกัดทางเทคนิคที่ต้อง insert ทีละแถวเพื่อรอ id
กลับมา (ยืนยันจาก `prisma/schema/billing.prisma:140,197,221,330`) โปรเจกต์นี้มี precedent ของ
`createManyAndReturn` อยู่แล้วที่ `server/rooms/infrastructure/prisma/room.prisma.repository.ts:149-156` และ
`server/billing/infrastructure/prisma/roomSubscription.prisma.repository.ts:52-73`

## แนวทางแก้ไข

แก้ที่ layer เดียว — `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` (ไม่แตะ
orchestrator/usecase/entity เพราะ signature ของทั้งสอง public method ไม่เปลี่ยน)

### Backend: billingCycle.prisma.repository.ts

1. **ลบ** `buildInvoiceItemsForPersist()` (per-item async loop เดิม) **เพิ่ม** 3 private helper ใหม่:
   - `buildSpecialChargeCarryOverInputs(workSpaceId, invoices, cycleStartDate): Prisma.SpecialChargeCreateManyInput[]`
     — เดินทุก invoice/item หาเฉพาะ `item.deferredSourceId` แล้ว build array เดียว (ไม่มี `id`, ปล่อยให้
     `cuid()` default ทำงาน, ตั้ง `referenceId: item.deferredSourceId` ไว้เป็น correlation key)
   - `persistDeferredCarryOvers(tx, workSpaceId, invoices, cycleStartDate): Promise<Map<deferredSourceId, newSpecialChargeId>>`
     — เรียก helper ข้างบนได้ input array ว่างก็ skip การเรียก DB เลย ไม่ว่างก็
     `tx.specialCharge.createManyAndReturn({data})` ครั้งเดียว แล้ว map กลับด้วย `referenceId` (ไม่อิงลำดับ
     ที่ Prisma คืนมา)
   - `buildInvoiceItemInputsForRoom(items, deferredIdMap, actorId)` — เดิน items ของห้องเดียว คืน item input
     ที่ยังไม่มี `invoiceId` (`sourceId` มาจาก `deferredIdMap.get(item.deferredSourceId)` ถ้าเป็น deferred
     item, ไม่งั้นใช้ `item.sourceId` เดิม)
2. **`persistGeneration()`** เปลี่ยนลำดับภายใน `$transaction` เป็น: `billingCycle.create` (เหมือนเดิม) →
   `billingCycleEvent.create` เดี่ยวสำหรับ action `GENERATE` (เหมือนเดิม ไม่ batch เพราะมีแค่ 1 แถว) →
   `persistDeferredCarryOvers()` → build `Prisma.InvoiceCreateManyInput[]` ทุกห้อง (ไม่มี `id`) →
   `tx.invoice.createManyAndReturn({data})` ครั้งเดียว → map `roomId → invoice.id` → build item input ทุกห้อง
   ด้วย `buildInvoiceItemInputsForRoom()` แล้วแนบ `invoiceId` จาก map → `tx.invoiceItem.createMany({data})`
   ครั้งเดียว `totalAmount` **ไม่เปลี่ยน** —ยังคำนวณจาก input array ล่วงหน้าเหมือนเดิม (ไม่มี pre-existing
   invoice ให้ต้องอ่านซ้ำ เพราะเป็น cycle ใหม่)
3. **`appendInvoicesToCycle()`** โครงเดียวกับข้อ 2 แต่เพิ่ม:
   - `billingCycleEvent` เป็น `createMany` (1 แถวต่อ invoice, `invoiceId` จาก map เดียวกับข้อ 2) แทน
     `create` ทีละแถวในลูป
   - แทนที่ `tx.invoice.findMany(...)` + JS `reduce` ท้าย method ด้วย
     `tx.invoice.aggregate({where:{billingCycleId, deletedAt:null}, _sum:{grandTotal:true}})` แล้ว
     `roundMoney((_sum.grandTotal?.toNumber() ?? 0), 0)`

ผลลัพธ์: จำนวน query ต่อการเรียก 1 ครั้งคงที่ที่ ~7-9 query ไม่ว่า M จะเป็นเท่าไหร่ (เดิม `M × 8-12`) —
`$transaction` boundary เดิมไม่เปลี่ยน (ยัง atomic ทั้งก้อนเหมือนเดิม), field/ค่าที่ insert ลง DB
เหมือนเดิมทุก column, id ยังเป็น cuid format ปกติ (ไม่ใช้ manual UUID)

## Tests

### Business rule tests (พฤติกรรมเดิมที่ต้องคงไว้หลัง refactor)

- **Rule A — deferred carry-over ยัง link ถูกคน:** item ที่มี `deferredSourceId` ต้องได้ `InvoiceItem.sourceId`
  เท่ากับ id ของ `SpecialCharge` แถวใหม่ที่ถูกสร้าง (ไม่ใช่ id เดิมของแถว deferred) และแถวใหม่นั้นต้องมี
  `occurredAt` = cycle startDate, `reason: REASON_CARRIED_OVER`, `referenceId` = deferredSourceId เดิม — ทั้งใน
  `persistGeneration()` และ `appendInvoicesToCycle()`
- **Rule B — item ปกติไม่ถูกแตะ:** item ที่ไม่มี `deferredSourceId` ต้องได้ `sourceId` เท่ากับค่าที่ส่งมาเป๊ะๆ
  (ไม่มีการสร้าง `SpecialCharge` แถวใหม่โดยไม่จำเป็น)
- **Rule C — multi-room correlation ถูกคน:** เมื่อมีหลายห้องใน batch เดียว แต่ละห้องต้องได้ invoice/item ของ
  ตัวเองเท่านั้น (กัน bug จาก map ผิดคีย์ — ทดสอบด้วยอย่างน้อย 2 ห้องที่มี item คนละแบบ รวมถึงเคสที่มีทั้งห้อง
  deferred และห้องปกติปนกัน)
- **Rule D — `totalAmount` หลัง append ต้องรวม invoice เดิมที่มีอยู่ก่อนด้วย:** `appendInvoicesToCycle()`
  เรียกซ้ำได้ (batch-create รอบสอง หรือ regenerate) ต้องได้ `totalAmount` ที่รวมทั้ง invoice เก่าและใหม่ ไม่ใช่
  แค่ยอดของ batch ปัจจุบัน — ยืนยันว่า `aggregate()` ยัง query แบบ `where:{billingCycleId, deletedAt:null}`
  ครอบทุกแถว ไม่ใช่แค่ที่เพิ่ง insert
- **Rule E — `BillingCycleEvent` ยัง track ถูก:** `persistGeneration()` สร้าง event เดียว action `GENERATE`
  (`invoiceId: null`); `appendInvoicesToCycle()` สร้าง event 1 แถวต่อ 1 invoice ด้วย `eventAction` ที่รับเข้ามา
  (`INVOICE_BATCH_CREATE`/`INVOICE_REGENERATE`) และ `invoiceId` ต้องตรงกับ invoice ของห้องนั้นจริงๆ

### Wiring/plumbing tests

- `persistGeneration()`/`appendInvoicesToCycle()` เรียก `tx.specialCharge.createManyAndReturn` แทน
  `tx.specialCharge.create` แบบ 1 แถว (skip ไปเลยถ้าไม่มี deferred item — ตรวจว่าไม่เรียกเมื่อ input ว่าง)
- เรียก `tx.invoice.createManyAndReturn` แทน `tx.invoice.create` ทีละแถว
- เรียก `tx.invoiceItem.createMany` แทน nested `items: {create}}` (skip ถ้าไม่มี item เลย)
- `appendInvoicesToCycle()` เรียก `tx.billingCycleEvent.createMany` แทน `create` ทีละแถว, เรียก
  `tx.invoice.aggregate` แทน `tx.invoice.findMany`
- `persistGeneration()` ยังเรียก `tx.billingCycleEvent.create` (ไม่ใช่ createMany) เพราะมีแค่ 1 แถวระดับ cycle

ทดสอบที่ `server/billing/infrastructure/prisma/billingCycle.deferredCarryOver.spec.ts` (มีอยู่แล้ว, mock
`tx` ไม่ใช้ DB จริง — ตาม pattern เดิมของไฟล์นี้) ต้องอัปเดตทุก assertion ที่ผูกกับ `tx.invoice.create`/
`tx.specialCharge.create` แบบเดิมให้ตรงกับ call shape ใหม่ และเพิ่ม test case ตาม Rule C ที่ยังไม่มี (multi-room)

## Verification

- `pnpm test -- billingCycle` ผ่านทั้งหมด (รวม `billingCycle.deferredCarryOver.spec.ts`,
  `billingCycle.prisma.repository.spec.ts`, orchestrator spec ของ `invoice-batch-create`/
  `invoice-regenerate`/`billing-cycle-generate` ที่ mock repository อยู่แล้วไม่ควรพังเพราะ signature ไม่เปลี่ยน)
- `pnpm lint` ไม่มี error ใหม่
- `pnpm build` (`tsc --noEmit` strict mode) ผ่าน — โดยเฉพาะ type ของ `Prisma.XxxCreateManyInput` ที่ต้องใช้
  scalar FK (`roomId`/`workSpaceId`/`billingCycleId`/`invoiceId`) แทน relation `connect` แบบเดิม
