# Meter for Edit Invoice — Plan

> **สถานะ:** Path A (guard) และ backend ของ Path B (`InvoiceItemReviseOrchestrator` + `MeterInvoiceReviseStrategy`)
> implement แล้วบน branch นี้ (lint/tsc/`pnpm test` ผ่านทั้งหมด) — **ยังไม่มี UI Edit Invoice modal** บน
> `app/billing/page.tsx` ที่เรียก `invoiceItemReviseAction` จริง (ยังไม่มีปุ่ม/dialog ให้ผู้ใช้กดแก้ไข) เอกสารนี้
> ระบุ Roadmap ข้อ 3 (METER) ของ `docs/feature/billing/plan-adjust-invoice.md` แบบละเอียด เฉพาะ scope "แก้
> meter reading ของบิลที่ publish ไปแล้ว ผ่าน Edit Invoice modal" — ไม่แตะ ROOM_SUBSCRIPTION/COMMON_EXPENSE/
> UTILITY (roadmap ข้อ 4-6)
>
> **แก้ไขล่าสุด — `MeterInvoiceReviseStrategy` เปลี่ยนจาก `mode: 'delegated'` เป็น `mode: 'computed'`:**
> ดราฟต์แรกของหัวข้อ Strategy (ด้านล่าง) ออกแบบให้ `reviseCorrection()` "publish `MeterRecordSavedEvent`
> เหมือน flow ปกติ" แล้วให้ event cascade (`BillingCycleUpdateOnMeterSavedHandler`) เป็นคน soft-replace
> `InvoiceItem`/recalc `grandTotal`/`totalAmount` แทน orchestrator — **แต่ตอน implement จริง
> `MeterRecordPrismaRepository.reviseCorrection()` ไม่เคย publish event นี้เลย** (ไม่มี `IEventBus` ใน
> constructor ด้วยซ้ำ) เพราะ method นี้ถูกเรียกตรงผ่าน DI contract ข้าม orchestrator ที่ปกติเป็นคน publish
> event (`MeterRecordCreateOrchestrator`/`MeterRecordUpdateOrchestrator`) ไปเลย ผลคือทุก correction ที่ผ่านมา
> เขียน `MeterReading` ใหม่ได้ถูกต้อง แต่ `InvoiceItem`/`Invoice.grandTotal`/`BillingCycle.totalAmount`
> **ไม่เคยอัปเดตตาม** — ค้นพบระหว่างรีวิวโค้ดจริง ไม่ใช่แค่ความเสี่ยงทางทฤษฎีตามที่ Risk #1 เดิมของเอกสารนี้กังวลไว้
>
> แก้โดยเปลี่ยน `MeterInvoiceReviseStrategy` ให้ return **`{mode: 'computed', amount, sourceId}`** จากผลลัพธ์ที่
> `reviseCorrection()` คืนมาโดยตรง แล้วให้ `InvoiceItemReviseOrchestrator` ทำ soft-replace `InvoiceItem` +
> recalc `grandTotal`/`totalAmount` เองผ่าน `IInvoiceRepository.reviseItem()` (`$transaction` เดียว, ฝั่ง
> billing) — ตรงกับที่ตกลงกันไว้ตั้งแต่แรกว่า Path B ใช้ **synchronous DI contract ไม่ใช่ domain event** ไม่ต้อง
> พึ่ง event bus/cascade อีกต่อไปสำหรับ flow นี้เลย `MeterRecordSavedEvent` ยังคงมีอยู่และใช้งานเหมือนเดิม แต่
> เฉพาะ Path A (operational create/update) เท่านั้น ไม่เกี่ยวกับ Path B แล้ว
>
> **ความต่างจากแผนเดิม 2 จุด (ตัดสินใจระหว่าง implement):** (1) `IMeterRecordReviseRepository.reviseCorrection`
> รับ `previousSourceId` (คือ `InvoiceItem.sourceId` เดิม) แทนที่จะรับ `roomId`/`type`/`cycleMonth`/`cycleYear`
> แยกกัน — เพราะ `sourceId` ชี้ไปยัง `MeterReading` เดิมอยู่แล้ว ทำให้ repository ฝั่ง meter หาแถวที่จะ
> soft-replace ได้ตรงตัวโดยไม่ต้องเดา และไม่ต้องเพิ่ม `IBillingCycleRepository` เป็น dependency ของ
> orchestrator เลย (2) ยังไม่ตัดสินใจเรื่อง "raw readings vs unitPrice vs amount" (Open Question เดิม) — เลือก
> "raw readings" ไปพลางๆ ตอน implement เพื่อให้ end-to-end ทำงานได้ก่อน (`unitPrice` คงค่าจากแถวเดิมที่ถูกแทนที่)
>
> **แก้ไขจากดราฟต์แรก:** ดราฟต์แรกของเอกสารนี้ออกแบบ `InvoiceMeterReviseOrchestrator` เป็น orchestrator/action
> แยกต่างหากสำหรับ METER โดยเฉพาะ — ขัดกับหลัก "Single entry point" ใน `plan-adjust-invoice.md` (แบบเดียวกับ
> Part 4.2 เดิมที่ถูกปฏิเสธไปแล้ว) เอกสารนี้แก้ให้ METER เป็นแค่ **Strategy หนึ่งตัว** ที่เสียบเข้า
> orchestrator กลาง (`InvoiceItemReviseOrchestrator`) ที่นิยามไว้ใน `plan-adjust-invoice.md` — orchestrator/
> action/DTO ที่ระบุด้านล่างคือ shell กลางที่ `SPECIAL_CHARGE`/`ADJUSTMENT` (roadmap ข้อ 1-2) จะมาใช้ร่วมด้วย
> ในอนาคต ไม่ใช่ของเฉพาะ METER

## Requirement เดิม (ต้นเรื่อง)

1. เมื่อ `BillingCycle` ของ period นั้นไม่ใช่ `DRAFT` แล้ว (คือ `PUBLISHED`/`PAID`) **ห้ามแก้ Meter** จากหน้า
   `app/meter-record/page.tsx` อีกต่อไป
2. ถ้าผู้ใช้ต้องการแก้ Meter Record ของบิลที่ publish ไปแล้ว ต้องแก้ผ่าน modal **Edit Invoice** บน
   `app/billing/page.tsx` แทน
3. ฝั่ง backend ใช้ domain event จัดการ soft-replace (audit trail) ระหว่าง domain billing กับ domain meter

## สิ่งที่มีอยู่แล้วและนำมาใช้ซ้ำได้ทั้งหมด (ยืนยันจากโค้ดจริง)

ก่อนออกแบบใหม่ ตรวจโค้ดพบว่า pipeline ส่วนใหญ่ของ roadmap ข้อ 3 **ถูกสร้างไว้แล้ว** จากฟีเจอร์
audit-trail เดิม:

- `MeterRecordCreateOrchestrator` (`server/meter/applications/meter-record-create/`) ทำ soft-replace บน
  `MeterReading` อยู่แล้ว (แถวเก่า `isActive=false`, แถวใหม่ `isActive=true/reason/referenceId`) และ publish
  `MeterRecordSavedEvent` เมื่อมี `BillingCycle` สถานะ `DRAFT`/`PUBLISHED` อยู่สำหรับ period นั้น
- `MeterRecordSavedEvent` → `BillingCycleUpdateOnMeterSavedHandler`
  (`server/billing/applications/billing-cycle-update/`) → `IBillingCycleRepository.updateBillingCycle()`
  (`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts`) ทำ soft-replace บน
  `InvoiceItem` แล้ว (`isActive=false` ของเดิม, สร้างแถวใหม่ `isActive=true/reason/referenceId`) พร้อม
  recompute `Invoice.grandTotal` และ `BillingCycle.totalAmount` — cascade นี้คือของเดิมที่ใช้กับ **Path A
  (operational create/update)** เท่านั้น ตอนแรกวางแผนจะให้ Path B (correction) พึ่ง cascade นี้ด้วยผ่าน
  `mode: 'delegated'` แต่พบว่า `reviseCorrection()` ไม่เคย publish event นี้จริง (ดู callout ด้านบน) จึงเปลี่ยน
  Path B ให้ใช้ `mode: 'computed'` แทน — ทำ soft-replace/recalc เองผ่าน `IInvoiceRepository.reviseItem()` ไม่
  พึ่ง cascade นี้เลย
- คอลัมน์ `isActive`/`reason`/`referenceId`/`sourceId` มีอยู่แล้วทั้งบน `MeterReading` และ `InvoiceItem`
  (Prisma schema) และ wired ผ่าน entity/service ครบตามที่ `docs/feature/billing/implement-audit-trail.md`
  ระบุ
- `MeterEditableGuardService` (`server/meter/domain/services/meterEditableGuard.service.ts`) มีอยู่แล้ว
  แต่ปัจจุบัน block เฉพาะ `BillingCycle.status === 'PAID'` (`existsPaidCycle`) — ยังไม่ block `PUBLISHED`

### ช่องโหว่ที่พบระหว่างรีวิว (ต้องแก้ไปพร้อมกันในฟีเจอร์นี้)

`InvoiceMarkPaidOrchestrator` (`server/billing/applications/invoice-mark-paid/`) ยืนยันว่า **แต่ละ
`Invoice` mark paid ทีละใบได้อิสระ** ผ่าน `ConfirmPaymentDialog` → `invoiceMarkPaidAction` — ส่วน
`BillingCycle` จะเปลี่ยนเป็น `PAID` ก็ต่อเมื่อ `countNonPaid === 0` (ทุกห้องจ่ายครบ) เท่านั้น ดังนั้น
`existsPaidCycle` (เช็คระดับ cycle) จะพลาดเคส "ห้องนี้จ่ายแล้ว แต่ cycle รวมยังไม่ PAID เพราะห้องอื่นยังไม่จ่าย"
— ผลกระทบและวิธีแก้อยู่ใน Path A/B ด้านล่าง

`updateBillingCycle()` จับคู่ `InvoiceItem` ที่ active อยู่เพื่อแทนที่ด้วย **`name` string equality** ไม่ใช่
`sourceId` (ช่องโหว่เดิมที่ระบุไว้ใน `docs/feature/billing/audit-trail-duplicate-name-and-sync.md`) —
ฟีเจอร์นี้จะทำให้ path นี้ถูกใช้บ่อยขึ้น (แก้ซ้ำ ๆ ห้องเดิม type เดิม) จึงควรแก้เป็น match ด้วย `category` +
`sourceId` chain ก่อน/ระหว่างทำฟีเจอร์นี้ ไม่ปล่อยไว้

## Two-Path Entry Strategy

แยก entry point ชัดเจนระหว่างการบันทึกปกติกับการแก้ไขย้อนหลัง — ป้องกัน guard ชนกัน (permission conflict)
เพราะทั้งสอง path ท้ายที่สุดต้องเขียนไปที่ตาราง `MeterReading` เดียวกัน แต่มีเงื่อนไขอนุญาตต่างกัน คนละความหมาย
กับ "Single entry point" ของ `plan-adjust-invoice.md` — อันนั้นพูดถึง entry point ของ**การแก้บิลที่ publish
แล้ว** (คือ Path B ด้านล่าง) เท่านั้น ส่วน Path A คือการบันทึกมิเตอร์ปกติซึ่งเป็นคนละ use-case กัน ไม่ได้ขัดกัน

### Path A — Operational (`app/meter-record/page.tsx`)

ใช้ `meterRecordCreateAction` เดิม ไม่มี action/orchestrator ใหม่ — แก้เฉพาะ guard:

- **`MeterEditableGuardService.assertEditable()`** — เปลี่ยนจากเช็ค `existsPaidCycle` (บล็อกเฉพาะ `PAID`)
  เป็นเช็คสถานะ cycle ทั้งหมดที่ไม่ใช่ `DRAFT` (บล็อกทั้ง `PUBLISHED` และ `PAID`) — เช่น เปลี่ยน contract
  method จาก `existsPaidCycle(...)` เป็น method ที่คืนสถานะ cycle จริง (`findCycleStatus(...)` หรือ
  เทียบเท่า) แล้วเช็ค `status !== 'DRAFT'` ที่ service — เปลี่ยน error ให้สื่อความหมายกว้างขึ้นด้วย (ดูหัวข้อ
  Error Classes ด้านล่าง)
- ผลข้างเคียงที่ตั้งใจ: การเปลี่ยนนี้ **ปิดช่องโหว่ per-invoice-PAID ที่พบด้านบนไปในตัว** — เพราะ cycle จะเป็น
  `PUBLISHED` อยู่แล้วตั้งแต่ห้องแรกที่ generate invoice ไม่ว่าห้องไหนจะจ่ายแล้วหรือยัง ดังนั้น guard ระดับ
  cycle ก็เพียงพอสำหรับ Path A โดยไม่ต้องเช็คระดับ invoice
- **Frontend (`app/meter-record/page.tsx`)**: `isBillingLocked` ปัจจุบันเช็คแค่
  `billingCycle?.status === "PAID"` (บรรทัด 117) — ต้องเปลี่ยนเป็น
  `billingCycle != null && billingCycle.status !== "DRAFT"` (ถ้ายังไม่มี cycle เลยสำหรับ period นั้น ถือว่า
  ยังแก้ได้อิสระตามปกติ)

### Path B — Correctional (Edit Invoice modal บน `app/billing/page.tsx`)

**Entry point เดียวกับทุก category อื่นในอนาคต** — ไม่ใช่ orchestrator/action เฉพาะ METER ตามที่ระบุใน
`plan-adjust-invoice.md` หัวข้อ Generic Skeleton:

```
server/billing/applications/invoice-item-revise/          # shell กลาง — ใช้ร่วมกับทุก category
├── invoiceItemRevise.orchestrator.ts        # InvoiceItemReviseOrchestrator (ไม่ผูกกับ METER)
├── invoiceItemRevise.orchestrator.spec.ts
├── invoiceItemRevise.usecase.ts             # InvoiceItemReviseUseCase (audit logging wrapper)
├── invoiceItemRevise.usecase.spec.ts
└── strategies/
    ├── invoiceItemRevise.strategy.ts        # interface IInvoiceItemReviseStrategy + InvoiceItemReviseResult
    ├── meterRevise.strategy.ts              # MeterInvoiceReviseStrategy — ขอบเขตจริงของเอกสารนี้
    └── meterRevise.strategy.spec.ts

server/billing/applications/dto/invoiceItemRevise.dto.ts        # DTO กลาง (discriminated union ตาม category)
server/billing/domain/contracts/meterRecordRevise.repository.ts # IMeterRecordReviseRepository (ใช้เฉพาะใน MeterInvoiceReviseStrategy)
server/billing/infrastructure/actions/invoiceItemRevise.action.ts   # action เดียว ใช้กับทุก category
```

**`InvoiceItemReviseOrchestrator.execute({invoiceItemId, category, input, reason, actorId, workSpaceId})`
ลำดับขั้นตอน** (ทั่วไป ใช้ทุก category — รายละเอียดเต็มอยู่ใน `plan-adjust-invoice.md`):

1. โหลด `InvoiceItem` ปัจจุบัน (ต้อง `isActive` อยู่) พร้อม parent `Invoice` ผ่าน
   `IInvoiceRepository.findById(invoice.id, workSpaceId)` (method นี้มีอยู่แล้ว)
2. Guard ตามสถานะ **ของ `Invoice` ใบนั้นโดยตรง** (ไม่ใช่ `BillingCycle.status`) — สำคัญเพราะช่องโหว่ที่พบ
   ด้านบน: ห้องนี้อาจถูก mark paid แยกจากห้องอื่นในรอบเดียวกัน:
   - `DRAFT` → reject ด้วย `InvoiceNotPublishedError` (error class มีอยู่แล้วใน
     `server/billing/domain/errors/billing.error.ts`, ความหมายตรงกับที่ `InvoiceMarkPaidOrchestrator`
     ใช้อยู่แล้ว คือ "operation นี้ต้องทำตอน invoice publish แล้วเท่านั้น") — บอกผู้ใช้ให้ไปแก้ผ่าน
     meter-record page ตามปกติแทน
   - `PUBLISHED` → ดำเนินการต่อได้
   - `PAID` → hard lock เสมอ ด้วย error ใหม่ `InvoiceRevisionLockedError`
     (`error.billing.invoiceRevisionLocked`, ต้องเพิ่มใน `billing.error.ts`) — ตรงกับหลัก "PAID hard lock
     ทุกกรณี" ใน `plan-adjust-invoice.md` — guard นี้ใช้ร่วมกันทุก category ไม่ใช่แค่ METER
3. เลือก strategy ตาม `item.category` (`ItemCategory.UTILITY` map ไปที่ `MeterInvoiceReviseStrategy` —
   ดูหมายเหตุเรื่อง `ItemCategory` enum ด้านล่าง) แล้วเรียก `strategy.revise(item, input, ctx)`
4. สำหรับ METER: `MeterInvoiceReviseStrategy.revise()` return **`{mode: 'computed', amount, sourceId}`** โดย
   `amount`/`sourceId` มาจากผลลัพธ์ที่ `IMeterRecordReviseRepository.reviseCorrection()` คืนกลับมาโดยตรง
   (ไม่ใช่ `{mode: 'delegated'}` เหมือนดราฟต์แรก — ดูรายละเอียดหัวข้อถัดไป)
5. orchestrator เรียก `IInvoiceRepository.reviseItem(invoiceId, itemId, amount, sourceId, reason, actorId,
   workSpaceId)` เองต่อจาก step 4 — soft-replace `InvoiceItem` (`isActive=false` ของเดิม, สร้างแถวใหม่) +
   recalc `Invoice.grandTotal` + recalc `BillingCycle.totalAmount` ทั้งหมดใน `$transaction` เดียวฝั่ง billing
   (เหมือนที่ `SPECIAL_CHARGE`/`ADJUSTMENT` ในอนาคตจะใช้) แล้ว return `{invoiceId, grandTotal, items}` กลับไป
   ให้ modal แสดงผล — ไม่พึ่ง event/cascade ใดๆ ในขั้นตอนนี้

> **หมายเหตุเรื่อง `ItemCategory` enum:** Prisma enum ปัจจุบันใช้ชื่อ `UTILITY` สำหรับรายการที่มาจากมิเตอร์ (ดู
> `prisma/schema/billing.prisma`) ไม่ใช่ `METER` — เอกสารนี้เรียกว่า "METER" ตาม roadmap เดิมเพื่อสื่อความหมาย
> แต่โค้ดจริง (`category: 'UTILITY'`) ใช้ชื่อเดิมจาก schema ไม่เปลี่ยนชื่อ enum

### `MeterInvoiceReviseStrategy` — implement `IInvoiceItemReviseStrategy`

```ts
// server/billing/applications/invoice-item-revise/strategies/meterRevise.strategy.ts
export class MeterInvoiceReviseStrategy implements IInvoiceItemReviseStrategy {
    constructor(private readonly meterRecordReviseRepository: IMeterRecordReviseRepository) {}

    async revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult> {
        if (!item.sourceId) {
            throw new Error('InvoiceItem is missing sourceId required for meter revise');
        }
        const meterInput = input as MeterReviseInput;

        const result = await this.meterRecordReviseRepository.reviseCorrection({
            previousSourceId: item.sourceId,
            newPrevReading: meterInput.newPrevReading,
            newCurrReading: meterInput.newCurrReading,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });

        return {mode: 'computed', amount: result.amount, sourceId: result.sourceId};
    }
}
```

`revise()` เรียก **`IMeterRecordReviseRepository.reviseCorrection(command)`** (Cross-Domain DI Contract,
synchronous) — ไม่ใช่ event เพราะ modal ต้องการผลลัพธ์ (grandTotal ใหม่) ทันทีเพื่อแสดงผล ตรงตามตาราง decision
DI-vs-Event ใน `CLAUDE.md` (ต้องใช้ผลลัพธ์ทันที) **ดราฟต์แรกของ method นี้ return `{mode: 'delegated'}` โดย
คาดว่า `reviseCorrection()` จะ publish `MeterRecordSavedEvent` เป็นผลข้างเคียง แล้วให้
`BillingCycleUpdateOnMeterSavedHandler` เป็นคน soft-replace `InvoiceItem`/recalc ให้เอง — แต่ตรวจโค้ดจริงแล้ว
`MeterRecordPrismaRepository.reviseCorrection()` ไม่เคย publish event นี้เลย (ไม่มี `IEventBus` ในคลาสด้วยซ้ำ)
เพราะถูกเรียกตรงผ่าน DI contract ข้าม orchestrator ที่ปกติเป็นคน publish event ไป** ผลคือ
`InvoiceItem`/`grandTotal`/`totalAmount` ไม่เคยอัปเดตจริงตอนใช้ `delegated` — แก้แล้วโดยให้ `revise()` คืน
`amount`/`sourceId` ที่ได้จาก `reviseCorrection()` ตรงๆ เป็น `mode: 'computed'` แทน ให้
`InvoiceItemReviseOrchestrator` เป็นคนทำ soft-replace/recalc เองผ่าน `IInvoiceRepository.reviseItem()`
(`$transaction` เดียว ฝั่ง billing) — ไม่พึ่ง event bus เลยสำหรับ flow นี้

**`IMeterRecordReviseRepository` (contract ฝั่ง billing, implement โดย meter):**

```ts
// server/billing/domain/contracts/meterRecordRevise.repository.ts
export interface IMeterRecordReviseRepository {
    reviseCorrection(command: {
        previousSourceId: string;
        newPrevReading: number; newCurrReading: number;
        workSpaceId: string; actorId: string;
    }): Promise<{ sourceId: string; amount: number }>;
}
```

Implementation อยู่ที่ `MeterRecordPrismaRepository.reviseCorrection()` — **เป็น pure meter-schema data
access ล้วนๆ ไม่มี cross-domain read ใดๆ อยู่ข้างในเลย** ข้าม guard 2 ตัวที่ใช้เฉพาะ flow บันทึกปกติไปตรงๆ
ไม่ใช่แค่ "ข้ามแล้วเช็คซ้ำเอง":

- ไม่เช็ค `cutOffDay` (correction ไม่ผูกกับวันเปิดรอบบันทึก)
- ไม่เรียก `MeterEditableGuardService.assertEditable()` และ**ไม่ query `BillingCycle` ซ้ำเองด้วย** — เดิม
  ดราฟต์นี้เคยออกแบบให้ repository เช็ค `BillingCycle.status === 'PAID'` เองเป็น "defense-in-depth" ซึ่งทำให้
  `MeterRecordPrismaRepository` (infrastructure layer ของ meter) ต้อง inject
  `IBillingCycleUpdateRepository` เข้ามา — ผิดหลัก Cross-Domain DI ใน `CLAUDE.md` ที่ระบุชัดว่าการ compose
  ข้าม domain ต้องเกิดที่ orchestrator/DI-container เท่านั้น ไม่ใช่ที่ repository ของอีก domain โดยตรง (repository
  ต้อง scope อยู่แค่ schema ของตัวเอง ถ้าแยก database จริงจะพังทันที) แก้แล้วโดยตัด check นี้ออกทั้งหมด — เชื่อ
  `InvoiceItemReviseOrchestrator` step 2 (guard บน `Invoice.status`) เป็น single source of truth จุดเดียว
  ตรงตามหลัก "Safety Mechanisms" ใน `plan-adjust-invoice.md` อยู่แล้ว ไม่ต้องเช็คซ้ำสองที่

wiring ผ่าน DI container ของ billing (`server/billing/di/invoice.container.ts`) import
`MeterRecordPrismaRepository` (ยังคง constructor รับแค่ `PrismaClientLike` ตัวเดียว ไม่มี cross-domain
dependency) มา `new` ตรงๆ ตาม pattern "Cross-Domain Dependency Injection" ที่ระบุใน `CLAUDE.md` (composition
root เท่านั้นที่อนุญาตให้ import ข้าม domain แบบนี้) — DI container เดียวกันนี้เป็นคนประกอบ
`MeterInvoiceReviseStrategy` แล้วลงทะเบียนเข้า `InvoiceItemReviseOrchestrator`'s strategy registry (map จาก
`ItemCategory` → strategy instance)

**Action (`invoiceItemRevise.action.ts`)** ตาม pattern มาตรฐานทุกประการ — `getAuthorizedActionContext`,
validate ด้วย `InvoiceItemReviseSchema` (input ส่วน `MeterReviseInput` เท่านั้นที่พร้อมใช้งานตอนนี้ —
input schema ของ category อื่นเพิ่มทีหลังตอนทำ roadmap ข้อ 1-2), เรียก
`invoiceItemReviseUseCase.handle(...)`, `revalidatePath` เส้นทางที่เกี่ยวข้อง (`/billing`) — action นี้ตัวเดียว
ใช้กับทุก category ไม่ต้องมี action แยกตอนเพิ่ม `SPECIAL_CHARGE`/`ADJUSTMENT` ทีหลัง

## Error Classes ที่ต้องเพิ่ม/แก้

| ไฟล์ | การเปลี่ยนแปลง |
|---|---|
| `server/meter/domain/errors/meter.error.ts` | พิจารณาเปลี่ยนชื่อ/ความหมาย `MeterRecordBillingCyclePaidError` ให้ครอบคลุม "cycle ไม่ใช่ DRAFT" (ไม่ใช่แค่ PAID) เนื่องจาก guard เปลี่ยนความหมายใน Path A |
| `server/billing/domain/errors/billing.error.ts` | เพิ่ม `InvoiceRevisionLockedError` (`error.billing.invoiceRevisionLocked`, 400) — ใช้ใน `InvoiceItemReviseOrchestrator` step 2 ตอน `Invoice.status === 'PAID'` (ทุก category ใช้ร่วมกัน ไม่ใช่แค่ METER); reuse `InvoiceNotPublishedError` ที่มีอยู่แล้วสำหรับเคส `DRAFT` |

## ความเสี่ยงที่ต้องจดไว้ (ยืนยันจากโค้ดจริง ไม่ใช่สมมติฐาน)

1. ~~**Event bus driver coupling**~~ — **ไม่เกี่ยวข้องแล้ว** หลังเปลี่ยน `MeterInvoiceReviseStrategy` เป็น
   `mode: 'computed'` — Path B ไม่ผ่าน event bus เลย (`reviseCorrection()` ไม่ publish event, orchestrator
   ไม่รอ cascade ใดๆ) จึงไม่มี dependency กับ `EVENT_BUS_DRIVER` สำหรับ flow นี้อีกต่อไป (ความเสี่ยงนี้เคย
   ตั้งสมมติฐานผิดไว้ตั้งแต่ต้น — ดู callout ต้นเอกสาร) `MeterRecordSavedEvent`/`QueueEventBus` stub ยังคงเป็น
   ความเสี่ยงของ **Path A (operational)** เหมือนเดิม ไม่เกี่ยวกับ Path B
2. **Per-invoice vs per-cycle PAID** (อธิบายไว้ด้านบนแล้ว) — Path A ปลอดภัยหลังแก้ guard เป็น `!== DRAFT`,
   Path B (orchestrator step 2) ต้องเช็คที่ `Invoice.status` โดยตรงเสมอ ห้ามลืมเช็คระดับ cycle เผื่อ
3. **InvoiceItem name-matching gap** — ต้องแก้ `updateBillingCycle()` ให้ match ด้วย `sourceId`/`category`
   แทน `name` string ก่อนใช้งานจริง มิฉะนั้น correction ซ้ำ ๆ ที่ชื่อ item ซ้ำกันโดยบังเอิญจะเขียนทับผิดแถว
   (gap นี้อยู่ใน cascade ของ Path A เท่านั้น — Path B ไม่ผ่าน `updateBillingCycle()` แล้ว)
4. ~~**Two-write consistency ระหว่าง meter กับ billing**~~ — **แก้แล้วด้วย Unit of Work (ยังไม่ implement)**
   เดิมเอกสารนี้ยอมรับไว้ว่า `MeterInvoiceReviseStrategy.revise()` เขียน `MeterReading` (ฝั่ง meter) แล้ว
   orchestrator ค่อยเขียน `InvoiceItem`/`Invoice`/`BillingCycle` (ฝั่ง billing) ใน `$transaction` แยกต่างหาก
   ทีหลัง เป็นสอง transaction ข้าม domain ที่กู้คืนได้แค่ระดับ retry-safe — แผนใหม่ใน
   `docs/feature/billing/plan-adjust-invoice.md` (หัวข้อ "Unit of Work") ย้าย transaction boundary จาก
   `InvoicePrismaRepository` ไปที่ `InvoiceItemReviseUseCase` แทน โดยใช้ `IUnitOfWork` ที่มีอยู่แล้วในโปรเจกต์
   (`server/share/domain/unitOfWork/`, เดิมใช้แค่กับ `SignupEmailUseCase`) ผูก `InvoicePrismaRepository` และ
   `MeterRecordPrismaRepository` เข้ากับ `tx` เดียวกัน — ทำให้ `MeterReading` write กับ
   `InvoiceItem`/`Invoice`/`BillingCycle` write เป็น `$transaction` เดียวกันจริงๆ (rollback ทั้งหมดถ้า item
   ไหนใน batch ล้มเหลว) ไม่เหลือความเสี่ยง two-write อีกต่อไป

## Open Questions (ยังไม่ตัดสินใจ)

- ผู้ใช้แก้อะไรใน modal — raw `prevReading`/`currReading` (แนะนำ, backend recompute
  `amount = usage × unitPrice`, รักษาความหมาย audit trail "มิเตอร์อ่านผิด" และ UX สอดคล้องกับหน้า
  meter-record) vs แก้ `unitPrice` อย่างเดียว vs override `amount` ตรง ๆ (ขัดกับหลัก composite calculation
  ที่ระบุใน `plan-adjust-invoice.md`) — ยังไม่ตัดสินใจ
- `ExpireDate` window — Path B เปิดไม่จำกัดเวลาตราบใดที่ยัง `PUBLISHED` หรือมี cutoff (เช่น ก่อนถึง
  `dueDate`)? — ยังไม่ตัดสินใจ ต้องดู `plan-adjust-invoice.md` Open Questions ประกอบ
- 1 submission แก้ได้ทั้ง `WATER` และ `ELECTRIC` พร้อมกัน หรือทีละ type ต่อ request? — ถ้าแก้ทั้งคู่พร้อมกัน
  orchestrator ต้องเรียก strategy 2 ครั้ง (คนละ `InvoiceItem`) — ยังไม่ตัดสินใจว่าเป็น 1 request 2 `revise()`
  call หรือ 2 request แยกจาก modal

## ตำแหน่งใน Roadmap

เอกสารนี้ระบุ Roadmap ข้อ 3 (METER) ของ `docs/feature/billing/plan-adjust-invoice.md` แบบสมบูรณ์ พร้อมกับ
สร้าง shell กลาง (`InvoiceItemReviseOrchestrator`/action/DTO/strategy interface) ที่ข้อ 1
(`SPECIAL_CHARGE`), 2 (`ADJUSTMENT`) จะมาเสียบ strategy ใหม่ทีหลังโดยไม่แตะ shell นี้ ข้อ 4
(`ROOM_SUBSCRIPTION`), 5 (`COMMON_EXPENSE`), 6 (`UTILITY` แบบเต็ม/composite) ยังไม่อยู่ใน scope นี้
