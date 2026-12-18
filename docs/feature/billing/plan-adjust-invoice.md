# Invoice Adjustment — Plan

> **Update (12 Jul 2026): Centralizing Billing & Metering Logic — Single Source of Truth**
>
> **Policy:** ทุกการแก้ไขเลขมิเตอร์ที่กระทบ invoice ต้องทำผ่านหน้า Billing (`InvoiceItemReviseOrchestrator`)
> เท่านั้น หน้า `/meter-record` เหลือหน้าที่แค่ "Raw Data Entry" สำหรับรอบที่**ยังไม่มี invoice ถูก generate**
> — ทันทีที่มี `Invoice` เกิดขึ้นสำหรับเดือนนั้น (**ไม่ว่าจะเป็น `DRAFT` หรือ `PUBLISHED`**) หน้า `/meter-record`
> จะ lock การแก้ไขทั้งหมดของรอบนั้น ผู้ใช้ต้องไปแก้ที่ Edit Invoice Modal บนหน้า Billing แทน
>
> **เหตุผลที่เช็คแค่ `BillingCycle` exist ก็พอ (ไม่ต้องเช็ค `Invoice` แยก):** `BillingCycle` กับ `Invoice`
> ถูกสร้างพร้อมกันใน generation step เดียว (ดู "Generation/Aggregation Repository" ใน `CLAUDE.md` —
> `BillingCyclePrismaRepository.persistGeneration()`) ดังนั้น `BillingCycle` มีอยู่ (สถานะไหนก็ตาม) เท่ากับ
> `Invoice` ของห้องนั้นมีอยู่แล้วเสมอ — `MeterEditableGuardService` ที่เช็ค `BillingCycle.status` อยู่แล้วจึงใช้
> เป็น guard เดียวกันได้เลย ไม่ต้อง query `Invoice` เพิ่ม
>
> **Guard ที่เปลี่ยน:**
> - **`MeterEditableGuardService.assertEditable()`** (`server/meter/domain/services/meterEditableGuard.service.ts`)
>   — เดิม lock เฉพาะ `status !== null && status !== 'DRAFT'` (คือปล่อยแก้ตอน `DRAFT` ได้) → **ใหม่ lock ทันทีที่
>   `status !== null`** (มี cycle อยู่แล้วไม่ว่าสถานะไหนก็ lock, เหลือแค่กรณี "ยังไม่มี cycle เลย" ที่แก้ได้)
> - **`InvoiceItemReviseOrchestrator.execute()`** (`server/billing/applications/invoice-item-revise/`)
>   — เดิม throw `InvoiceNotPublishedError` เมื่อ `invoice.status === 'DRAFT'` (คือรับแก้แค่ `PUBLISHED`) →
>   **ใหม่ตัด guard นี้ออก รับแก้ทั้ง `DRAFT` และ `PUBLISHED`** เหลือแค่ `PAID` ที่ยัง hard-block เหมือนเดิม
>   (`InvoiceRevisionLockedError`) — รวม flow แก้ไขมิเตอร์ทั้งสองสถานะเข้า orchestrator เดียวกัน
> - **Frontend `/meter-record`** (`app/meter-record/page.tsx`) — `isBillingLocked` เดิมคำนวณจาก
>   `billingCycle != null && billingCycle.status !== 'DRAFT'` → **ใหม่แค่ `billingCycle != null`** (มี cycle
>   ก็ lock ทันที ไม่สนสถานะ) พร้อมอัปเดตข้อความแจ้งเตือนให้ลิงก์ไปหน้า Billing
> - **Frontend `RoomActionsMenu.tsx`** (`app/billing/components/`) — เมนู "แก้ไขบิล" เดิม gate แค่
>   `invoiceStatus === 'PUBLISHED'` → **ใหม่รวม `DRAFT` ด้วย** (`PUBLISHED || DRAFT`) ให้ Edit Invoice Modal
>   เป็นทางเข้าเดียวสำหรับบิลที่ยังไม่ `PAID` ทั้งหมด — `PAID` ยังไม่มีเมนูนี้เหมือนเดิม
>
> **ผลต่อ Safety Mechanisms (ด้านล่าง):** ข้อความเดิมที่บอกว่า `DRAFT` "ไม่เข้า flow นี้ (แก้ source ตรงได้ตามปกติ)"
> **ไม่เป็นจริงอีกต่อไป** — `DRAFT` ตอนนี้เข้า flow เดียวกับ `PUBLISHED` ทั้งหมด, การแก้ source ตรง (ผ่านหน้า
> `/meter-record`) ทำได้เฉพาะตอน**ยังไม่มี invoice ถูก generate เลย**เท่านั้น
>
> **สถานะ:** `InvoiceItemReviseOrchestrator` shell + `MeterInvoiceReviseStrategy` (`mode: 'computed'`)
> implement แล้วบน branch `feature/biilling/edit-invoice-meter` — ยังไม่มี strategy ของ `SPECIAL_CHARGE`/
> `ADJUSTMENT` และยังไม่มี UI Edit Invoice modal เรียกใช้จริง รายละเอียดของ METER อยู่ที่
> `docs/feature/adjusy-invoice-meter.md`
>
> **แก้ไขล่าสุด:** ดราฟต์แรกให้ `MeterInvoiceReviseStrategy` return `mode: 'delegated'` โดยคาดว่า cross-domain
> write เข้า `server/meter` จะ publish `MeterRecordSavedEvent` แล้วให้ event cascade ที่มีอยู่แล้ว
> (`BillingCycleUpdateOnMeterSavedHandler`) เป็นคน soft-replace `InvoiceItem`/recalc ให้เอง — แต่ implementation
> จริงของ `reviseCorrection()` ไม่เคย publish event นี้ (ตรวจพบระหว่างรีวิวโค้ด ไม่ใช่แค่ทฤษฎี) ผลคือ
> `InvoiceItem`/`grandTotal`/`totalAmount` ไม่เคยอัปเดตจริง แก้แล้วโดยเปลี่ยนเป็น `mode: 'computed'` — strategy
> คืน `amount`/`sourceId` ที่ได้จาก cross-domain call ตรงๆ ให้ orchestrator ทำ soft-replace/recalc เอง
> รายละเอียดเต็มอยู่ที่ `docs/feature/adjusy-invoice-meter.md`
>
> **Gap ที่พบใหม่ (ยังไม่แก้):** `InvoiceItemReviseOrchestrator.execute()` และ `InvoiceItemReviseSchema`
> ปัจจุบันรับ `invoiceItemId`/`input` แค่ **1 รายการต่อ 1 request** เท่านั้น (ดู
> `server/billing/applications/dto/invoiceItemRevise.dto.ts`,
> `server/billing/applications/invoice-item-revise/invoiceItemRevise.orchestrator.ts`) แต่ requirement จริงต้องการ
> แก้ได้หลายรายการพร้อมกันในการ submit ครั้งเดียว เช่น แก้ทั้งค่าไฟ (ELECTRIC) และค่าน้ำ (WATER) หรือ METER คู่กับ
> ADJUSTMENT ของห้องเดียวกันในบิลเดียวกัน — ผู้ใช้กด "บันทึก" ครั้งเดียวจากหน้า Edit Invoice ต้องแก้ได้ทุกอย่างที่
> เปลี่ยนในบิลนั้นพร้อมกัน ไม่ใช่ต้องเปิด flow แยกทีละ `InvoiceItem` แผนแก้ไขอยู่ในหัวข้อ "Generic Skeleton"
> ด้านล่าง (เปลี่ยน DTO จาก object เดี่ยวเป็น `items: [...]` array, เปลี่ยน orchestrator ให้ loop ต่อรายการแล้ว
> recalc `grandTotal`/`totalAmount` **ครั้งเดียว**หลัง apply ทุกรายการ แทนที่จะ recalc ทีละรายการ, และเปลี่ยน
> `IInvoiceRepository.reviseItem()` เอกพจน์ให้เป็น `reviseItems()` พหูพจน์)
>
> **ตัดสินใจแล้ว: ใช้ Unit of Work pattern ที่มีอยู่แล้วในโปรเจกต์** (`server/share/domain/unitOfWork/` —
> `IUnitOfWork`/`IUnitOfWorkFactory`/`PrismaUnitOfWork`, ปัจจุบันใช้จริงแค่จุดเดียวคือ
> `SignupEmailUseCase`) แทนที่จะปล่อยให้ `InvoicePrismaRepository` เปิด `$transaction` ของตัวเองแบบเดิม —
> ย้าย transaction boundary ไปอยู่ที่ `InvoiceItemReviseUseCase` แทน ผลคือ cross-domain write ของ METER
> (เขียน `MeterReading` ที่ `server/meter`) กับการเขียนฝั่ง billing (`InvoiceItem`/`Invoice`/`BillingCycle`)
> จะกลายเป็น **`$transaction` เดียวกันจริงๆ** (ไม่ใช่แค่ atomic ฝั่ง billing แล้วยอมรับความเสี่ยงระหว่างสอง
> domain แบบที่เคยเขียนไว้ใน `docs/feature/adjusy-invoice-meter.md` Risk #4) รายละเอียดอยู่ในหัวข้อ "Generic
> Skeleton → Unit of Work" ด้านล่าง
>
> **แทนที่ Part 4.2 เดิม** ใน `docs/feature/billing/audit-trail-duplicate-name-and-sync.md` (แนวทาง sync
> ผ่าน `updateBillingCycle()` + name/`previousSourceId` matching) — เปลี่ยนมุมมองจาก "แก้ source แล้วไล่ sync
> เข้า invoice" เป็น "แก้ invoice โดยตรงที่จุดเดียว" แทน ซึ่งแก้ 2 ใน 3 ปัญหาที่ค้างไว้ท้ายเอกสารนั้นไปในตัว:
> - **Atomicity** — ทุก category รวมถึง `METER` ตอนนี้ recalc `InvoiceItem`/`Invoice.grandTotal`/
>   `BillingCycle.totalAmount` แบบ atomic ผ่าน `mode: 'computed'` (ดูหัวข้อ "Generic Skeleton" ด้านล่าง) — และ
>   หลังนำ Unit of Work มาใช้ (ดู callout ด้านบน) ฝั่ง `MeterReading` (cross-domain write ของ METER) ก็รวมอยู่ใน
>   `$transaction` เดียวกันด้วย ไม่เหลือสอง write แยกกันข้าม domain อีกต่อไป
> - **RoomSubscription reference-date mismatch** — guard ย้ายไปอยู่ที่ `InvoiceStatus`/`BillingCycle` แทนการเดา
>   reference date จาก source แต่ละตัว (ดู "Safety Mechanisms" ด้านล่าง)
>
> ปัญหาข้อ 3 เดิม ("คุ้มกับ scope นี้ไหม") ยังต้องพิจารณาต่อ — Roadmap ด้านล่างเลือกเริ่มจาก scope เล็กสุดก่อนเพื่อ
> ทดสอบสมมติฐานนี้

## Core Philosophy

- **Single entry point** — การแก้ไข `InvoiceItem` ของบิลที่ publish ไปแล้ว ต้องผ่าน orchestrator เดียว
  ไม่กระจายไปตาม orchestrator ของแต่ละ source (`CommonExpense`/`RoomSubscription`/`Adjustment`/
  `SpecialCharge`/Meter) แบบที่ Part 4.2 เดิมวางแผนไว้
- **Audit trail ผูกกลับ source เสมอ** — ทุกการแก้ไขต้องรู้ว่ามาจาก category ไหน อ้างอิง source เดิม (`sourceId`)
  และปล่อยให้ reviewer ไล่ chain กลับไปดู "ก่อน-หลัง" ได้ ไม่ใช่แค่แก้ตัวเลขบน invoice เฉยๆ
- **แยก scope ชัดเจนจาก Part 3/4.1** — แก้ source ตรงๆ (create/update `RoomSubscription` ฯลฯ) ยังใช้ flow เดิม
  สำหรับ config ที่ยังไม่ถูก generate เป็นบิล (หรือบิลยังเป็น `DRAFT`) feature นี้เป็น flow ใหม่เฉพาะกรณี "บิล
  publish ไปแล้ว แล้วต้องแก้ไขย้อนหลัง" เท่านั้น

## Generic Skeleton — `InvoiceItemReviseOrchestrator` + Strategy per Category

**Entry point เดียวจริง ๆ ในระดับโค้ด ไม่ใช่แค่แนวคิด:** orchestrator เดียว (`InvoiceItemReviseOrchestrator`),
action เดียว (`invoiceItemRevise.action.ts`), DTO เดียว (`invoiceItemRevise.dto.ts`, discriminated union ตาม
`category`) — **ไม่มี orchestrator/action แยกต่อ category** ส่วนที่ต่างกันต่อ category (เดิมเรียกว่า "step 0")
ถูกย้ายเข้าไปเป็น **Strategy** ที่ orchestrator dispatch ไปตาม `InvoiceItem.category` แทนที่จะแยก orchestrator
ทั้งก้อน:

```ts
interface IInvoiceItemReviseStrategy {
    readonly categories: ItemCategory[];
    revise(item: InvoiceItemEntity, input: unknown, ctx: {workSpaceId: string; actorId: string}):
        Promise<InvoiceItemReviseResult>;
}

type InvoiceItemReviseResult =
    | {mode: 'computed'; amount: number; sourceId?: string | null}  // orchestrator ทำ soft-replace + recalc เอง
    | {mode: 'delegated'};                                           // strategy อัปเดต Invoice ให้เองแล้ว ผ่าน cascade ข้าม domain
```

**Batch ต่อ request (ยังไม่ implement — ดู Gap callout ด้านบนสุดของเอกสาร):** 1 request แก้ได้หลายรายการในบิล
เดียวกัน (ต่างหมวดกันได้ เช่น ELECTRIC + WATER + ADJUSTMENT พร้อมกัน) แทนที่จะเป็น `invoiceItemId`/`input` เดี่ยว
แบบที่โค้ดปัจจุบันเป็น:

```ts
type InvoiceItemReviseCommand = {
    invoiceId: string;
    reason: string;
    items: Array<{invoiceItemId: string; category: ItemCategory; input: unknown}>; // ต้องมีอย่างน้อย 1 รายการ
};
```

`InvoiceItemReviseOrchestrator.execute({invoiceId, reason, items, actorId})`:

1. โหลด `Invoice` ปัจจุบันครั้งเดียว พร้อม `InvoiceItem[]` ทั้งหมด (ไม่โหลดแยกทีละรายการใน `items`)
2. safety guard บน `Invoice.status` (ดูหัวข้อ Safety Mechanisms) **ครั้งเดียวสำหรับทั้ง request** — บิลแก้ไม่ได้
   ก็แก้ไม่ได้ทั้ง batch ไม่ใช่ guard แยกต่อรายการ
3. loop ทีละ `items[i]`: หา `InvoiceItem` ปัจจุบันจาก `invoiceItemId` (ต้อง `isActive`), เลือก strategy ตาม
   `items[i].category` แล้วเรียก `strategy.revise(item, items[i].input, ctx)` — เก็บผลลัพธ์แต่ละรายการไว้ใน
   ลิสต์ (ตัว strategy เองไม่เปลี่ยน คงทำงานอิสระต่อ 1 `InvoiceItem` เหมือนเดิม ไม่รู้จัก batch)
4. ตามผลลัพธ์รวมของทุกรายการใน batch:
   - **`mode: 'computed'`** (ปัจจุบันใช้กับทุก category ที่ implement แล้ว รวมถึง `METER`/`UTILITY` — และ
     ที่ config อยู่ใน billing domain เอง `SPECIAL_CHARGE`, `ADJUSTMENT`, `ROOM_SUBSCRIPTION`,
     `COMMON_EXPENSE`) — strategy คำนวณ/ดึง `amount` (และ `sourceId` ถ้ามี source ข้าม domain อย่าง METER)
     มาให้แล้ว orchestrator รวมผลลัพธ์ทุกรายการที่ `mode: 'computed'` เรียก repository method ใหม่ (พหูพจน์)
     `reviseItems(invoiceId, results[], reason, actorId, workSpaceId)` แทน `reviseItem()` เดิม (เอกพจน์) — ทำ
     soft-replace ทุก `InvoiceItem` ในลิสต์ (`isActive=false` ของเดิมแต่ละตัว, สร้างแถวใหม่
     `{reason: REASON_CORRECTION, referenceId: เดิม.id, amount, sourceId}` ต่อรายการ) แล้ว recalc
     `Invoice.grandTotal`/`BillingCycle.totalAmount` **ครั้งเดียว** จากผลรวมทุกรายการ — **ทั้งหมดใน
     `$transaction` เดียวฝั่ง billing** ไม่ว่า strategy จะต้องเขียนข้าม domain มาก่อนกี่รายการก็ตาม (ดู METER
     ด้านล่าง — เขียน `MeterReading` ก่อนแล้วคืน `amount`/`sourceId` มาให้ orchestrator ใช้ต่อ)
   - **`mode: 'delegated'`** (ยังไม่มี category ไหนใช้จริง — สำรองไว้สำหรับกรณีที่ strategy **ไม่สามารถ**
     คืนผลลัพธ์แบบ synchronous ได้ เช่น ต้องรอ async process ของ domain อื่นจริง ๆ) — เดิมตั้งใจให้ `METER` ใช้
     mode นี้โดยคาดว่า cross-domain write จะ trigger event cascade (`MeterRecordSavedEvent` →
     `BillingCycleUpdateOnMeterSavedHandler`) ให้ soft-replace/recalc เองแทน แต่พบว่า implementation จริงของ
     cross-domain call ไม่เคย publish event นั้น (ดู `docs/feature/adjusy-invoice-meter.md`) — **METER จึงใช้
     `mode: 'computed'` แทน** เหมือน category อื่นทั้งหมด ไม่ใช่ตัวอย่างของ `delegated` อีกต่อไป — ถ้าในอนาคตมี
     category ที่คืน `delegated` จริง ยังไม่ตัดสินใจว่าจะรวมเข้า batch เดียวกับ `computed` ได้อย่างไร (ดู Open
     Questions)
5. return `Invoice` ที่อัปเดตแล้วครั้งเดียว (`InvoiceItem[]` ใหม่ทั้งหมดของ batch นี้, `grandTotal` ใหม่) แทนที่
   จะ return ทีละรายการแบบเดิม

**สถานะปัจจุบัน (ยังไม่แก้ตามแผนนี้):** โค้ดจริงตอนนี้ — `invoiceItemRevise.dto.ts`
(`InvoiceItemReviseSchema`), `invoiceItemRevise.orchestrator.ts` (`execute()`), และ
`IInvoiceRepository.reviseItem()` — ยังเป็น **1 request : 1 `InvoiceItem`** เท่านั้น ไม่มี `items` array และ
ยังไม่ใช้ Unit of Work (ดูหัวข้อถัดไป) ต้องแก้พร้อมกัน 4 จุดตอน implement: DTO (`invoiceItemId`/`input` เดี่ยว →
`items: [...]`), orchestrator (loop + เก็บผลลัพธ์แทนเรียก `reviseItem()` ทันทีทีละรายการ), repository
(`reviseItem()` เอกพจน์ → `reviseItems()` พหูพจน์ที่รับ `results[]` แล้ว recalc `grandTotal`/`totalAmount` ครั้งเดียว
โดยไม่เปิด `$transaction` ของตัวเองอีกต่อไป), และ usecase/container (ห่อด้วย `IUnitOfWork.runInTransaction()`)

### Unit of Work — ทำไมต้องใช้ และทำ cross-domain atomicity ได้อย่างไร

โปรเจกต์นี้มี Unit of Work pattern อยู่แล้วที่ `server/share/domain/unitOfWork/` (`IUnitOfWork`,
`IUnitOfWorkFactory`, `PrismaUnitOfWork`, `PrismaUnitOfWorkFactory`) แต่ปัจจุบันมีคนใช้จริงแค่จุดเดียวคือ
`server/auth/applications/sigup-email/signupEmail.usecase.ts` (ต้องสร้าง tenant/workspace/profile อะตอมมิก
พร้อมกัน) — batch revise นี้เป็นจุดที่สองที่ต้องใช้ เพราะเหตุผลเดียวกัน: ต้องเขียนข้าม domain (meter +
billing) แบบ all-or-nothing

**สภาพเดิมที่เป็นปัญหา:** `InvoicePrismaRepository` constructor รับ `PrismaClient` เท่านั้น (ไม่ใช่
`PrismaClientLike`) เพราะ `reviseItem()` เปิด `this.client.$transaction(...)` ของตัวเอง (ตาม pattern
"Generation/Aggregation Repository" ใน `CLAUDE.md`) — แปลว่า transaction boundary เป็นของ repository เอง
ทำให้ cross-domain write ของ METER (`MeterInvoiceReviseStrategy` เขียน `MeterReading` ผ่าน
`IMeterRecordReviseRepository` ก่อน) ไม่มีทางอยู่ใน transaction เดียวกับ billing-side ได้เลย ต่อให้เปลี่ยนเป็น
`mode: 'computed'` แล้วก็ตาม (ดู Risk #4 ที่เคยยอมรับไว้ใน `docs/feature/adjusy-invoice-meter.md`)

**แผนใหม่ — ย้าย transaction boundary ออกจาก repository ไปที่ `InvoiceItemReviseUseCase` แทน** (mirror
`SignupEmailUseCase` เป๊ะๆ):

```ts
// invoiceItemRevise.usecase.ts — ก่อน: ถือ orchestrator instance เดียวคงที่
// หลัง: ถือ unitOfWorkFactory + factory function ที่สร้าง orchestrator ใหม่ทุกครั้งที่เรียก (ผูกกับ tx ของรอบนั้น)
export class InvoiceItemReviseUseCase {
    constructor(
        private readonly unitOfWorkFactory: IUnitOfWorkFactory,
        private readonly orchestratorFactory: (tx: ITransactionClient) => InvoiceItemReviseOrchestrator,
        private readonly logger: WinstonLogger,
    ) {}

    async handle(command: InvoiceItemReviseCommand, workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext): Promise<InvoiceProps> {
        const unitOfWork = this.unitOfWorkFactory.create();
        try {
            const result = await unitOfWork.runInTransaction(async (tx) => {
                const orchestrator = this.orchestratorFactory(tx);
                return orchestrator.execute(command, workSpaceId, actorId);
            });
            // logAuditSuccess เหมือนเดิม
            return result.toJSON();
        } catch (error) {
            // logAuditFail + logError เหมือนเดิม แล้ว throw ต่อ
            throw error;
        }
    }
}
```

```ts
// invoice.container.ts — ประกอบ orchestratorFactory ที่ผูก repository ทุกตัวกับ tx เดียวกัน
const unitOfWorkFactory = new PrismaUnitOfWorkFactory(prisma);
const invoiceItemReviseOrchestratorFactory = (tx: ITransactionClient): InvoiceItemReviseOrchestrator => {
    const txInvoiceRepository = new InvoicePrismaRepository(tx);            // ผูก tx เดียวกัน
    const txMeterRecordReviseRepository = new MeterRecordPrismaRepository(tx); // ไม่ต้องแก้ meter domain เลย —
    const meterInvoiceReviseStrategy = new MeterInvoiceReviseStrategy(txMeterRecordReviseRepository); // รองรับ PrismaClientLike อยู่แล้ว
    return new InvoiceItemReviseOrchestrator(txInvoiceRepository, {UTILITY: meterInvoiceReviseStrategy});
};
const invoiceItemReviseUseCase = new InvoiceItemReviseUseCase(unitOfWorkFactory, invoiceItemReviseOrchestratorFactory, logger);
```

การเปลี่ยนแปลงที่ตามมา:

- **`InvoicePrismaRepository` constructor เปลี่ยนจาก `PrismaClient` → `PrismaClientLike`** (กลับไปใช้ pattern
  มาตรฐานของ Repository Pattern ใน `CLAUDE.md` แทน exception ของ Generation/Aggregation Repository) — วิธี
  อื่นๆ ของ repository นี้ (`list`/`findById`/`markPaid`/`cancel`/`createSingle`/`countNonPaid`) ไม่กระทบ
  เพราะไม่มีตัวไหนพึ่ง `this.client.$transaction()` อยู่แล้ว (`createSingle` เขียนผ่าน nested write ของ
  Prisma ในคำสั่งเดียว อะตอมมิกอยู่แล้วโดยไม่ต้องมี `$transaction` ครอบ)
- **`reviseItem()` (เอกพจน์) → `reviseItems()` (พหูพจน์)** ไม่เปิด `this.client.$transaction()` เองอีกต่อไป —
  ใช้ `this.client.<model>` ตรงๆ ได้เลย เพราะ `this.client` **คือ** `tx` ที่ `UseCase` ส่งมาจาก
  `unitOfWork.runInTransaction()` อยู่แล้ว (สำคัญ: ต้องเรียก `reviseItems()` ผ่านทาง UoW เท่านั้น ห้ามสร้าง
  `InvoicePrismaRepository` ตัวนี้ด้วย `prisma` singleton ตรงๆ มาเรียก `reviseItems()` เอง เพราะจะไม่มี
  transaction ครอบให้)
- **`MeterRecordPrismaRepository` ไม่ต้องแก้อะไรเลย** — constructor รับ `PrismaClientLike` อยู่แล้ว และ
  `reviseCorrection()` เขียนด้วย `this.client.<model>` ตรงๆ ไม่มี `$transaction` ซ้อนอยู่ข้างใน (ตรวจโค้ดจริง
  แล้ว) จึงรับ `tx` จากภายนอกได้ทันทีโดยไม่มี Prisma nested-transaction hazard

**ผลลัพธ์:** เมื่อ orchestrator ล้มเหลวระหว่าง loop (เช่น item ที่ 3 ใน batch หา `InvoiceItem` ไม่เจอ) ทั้ง
`$transaction` จะ rollback ทั้งหมด **รวมถึง `MeterReading` ที่ item ที่ 1-2 เขียนไปแล้วด้วย** — แก้ Risk #4 ที่
เคยยอมรับไว้ใน `docs/feature/adjusy-invoice-meter.md` ("Two-write consistency ระหว่าง meter กับ billing")
ได้จริง ไม่ใช่แค่ retry-safe อีกต่อไป

`mode: 'delegated'` ยังไม่เกี่ยวกับ UoW นี้ (ยังไม่มี category ไหนใช้จริง) — ถ้าในอนาคตมี category ที่ต้องใช้
mode นี้จริง จะต้องคุยแยกว่าจะรวมเข้า batch/UoW เดียวกันได้อย่างไร (ดู Open Questions)

## One-off vs Recurring Split

| ประเภท | ตัวอย่าง | แก้ที่ `InvoiceItem` พอไหม | เหตุผล |
|---|---|---|---|
| **Ad-hoc charges** | `SpecialCharge` | พอ | invoice คือ record ของเหตุการณ์นั้นเอง ไม่มี config ที่ต้อง "ไม่ให้ผิดซ้ำ" ในรอบถัดไป |
| **Meter-based readings** | Utility (มิเตอร์ไฟ/น้ำ) | ไม่พอ | amount เป็น composite (usage × rate) — ต้องแก้ที่ reading หรือ rate แล้ว **คำนวณใหม่** ไม่ใช่ overwrite ตัวเลขตรงๆ |
| **Recurring configs** | `RoomSubscription`, `CommonExpense` | ไม่พอ | ถ้าไม่ sync กลับ source, รอบบิลถัดไป generate ใหม่จะผิดซ้ำเดิมทุกเดือน |
| **Recurring แบบมีขอบเขต (bounded)** | `Adjustment` (12 Jul 2026 — ดู `docs/feature/billing/edit-invoice-adjustment.md`) | ไม่พอ | เดิมจัดเป็น ad-hoc (`appliedAt` เดียว) แต่ requirement ใหม่ต้องมีผลได้หลายเดือนติดกันผ่าน `startMonth`/`endMonth` — sync กลับ source เสมอ พร้อม guard แบบ split-aware partial lock (ต่างจาก recurring config ทั่วไปที่ lock ทั้งแถวได้เลย) |

**ผลต่อ Generic Skeleton:** ad-hoc = step 0 ไม่ต้องทำอะไรเพิ่ม; recurring = step 0 ต้อง soft-replace source
ควบคู่กันในธุรกรรมเดียวกัน; meter/utility = step 0 ต้อง recompute จาก usage/rate ไม่ใช่รับ `newAmount` ตรงๆ
จาก input (รายละเอียดจริงรอคุยตอนถึง roadmap ข้อ METER/UTILITY)

## Safety Mechanisms

เลิกใช้ per-model flag (เช่น `SpecialCharge.isPaid`) เป็นตัวบล็อกการแก้ไข เพราะกระจาย logic ไปตาม entity
แต่ละตัว ขัดกับหลัก single entry point — ย้าย guard ไปอยู่ระดับ **Invoice/BillingCycle** แทน ให้ guard เดียวใช้ได้
กับทุก category:

- **`InvoiceStatus` (`DRAFT`/`PUBLISHED`/`PAID`) เป็น guard หลัก** (อัปเดต 12 Jul 2026 — ดู callout ต้นเอกสาร)
  - `DRAFT` — แก้ได้ **เฉพาะผ่าน `InvoiceItemReviseOrchestrator`** เช่นเดียวกับ `PUBLISHED` — หน้า
    `/meter-record` (แก้ source ตรง) lock ทันทีที่มี `Invoice`/`BillingCycle` เกิดขึ้นสำหรับรอบนั้นแล้ว
    ไม่ว่าสถานะไหน (`MeterEditableGuardService.assertEditable()`)
  - `PUBLISHED` — แก้ได้ **เฉพาะผ่าน `InvoiceItemReviseOrchestrator`** เท่านั้น (เหมือนเดิม)
  - `PAID` — hard lock ทุกกรณี (เหมือน `MeterEditableGuardService` ที่มีอยู่แล้ว)
- **`ExpireDate`** (field ใหม่ที่ต้องพิจารณาเพิ่ม — อยู่ที่ `Invoice` หรือ `BillingCycle` ยังไม่สรุป) — กำหนด
  หน้าต่างเวลาที่ยังแก้ไขได้แม้จะ `PUBLISHED` แล้ว (เช่น ภายใน N วันหลัง publish หรือก่อนถึง `dueDate`) กันปัญหา
  แก้บิลเก่าย้อนหลังแบบไม่มีขอบเขต

## Roadmap

เรียงจาก scope เล็กสุด → ใหญ่สุด เพื่อพิสูจน์ generic skeleton ก่อนเจอความซับซ้อนของ recurring/composite:

> **สถานะปัจจุบัน:** เริ่มออกแบบละเอียดที่ข้อ 3 (METER) ก่อนตามลำดับที่ตั้งไว้ด้านล่าง เพราะเป็น category เดียว
> ที่ต้องพิสูจน์ cross-domain write ผ่าน Cross-Domain DI Contract ซึ่งเป็นความเสี่ยงทางสถาปัตยกรรมสูงสุดของทั้ง
> roadmap — ผลจากการ implement จริงพบว่า cross-domain write ยังคืนผลลัพธ์แบบ synchronous ได้ปกติ จึงใช้
> `mode: 'computed'` เหมือน category อื่นได้เลย ไม่ต้องใช้ `mode: 'delegated'` ตามที่ดราฟต์แรกคาดไว้ (ดูหัวข้อ
> "Generic Skeleton" ด้านบน) — `InvoiceItemReviseOrchestrator`/action/DTO ที่สร้างตอนทำข้อ 3 คือ shell เดียวกับที่
> ข้อ 1-2 จะใช้ ไม่ใช่ orchestrator เฉพาะ METER ดังนั้นตอนกลับมาทำ `SPECIAL_CHARGE`/`ADJUSTMENT` ภายหลัง จะเป็น
> การเพิ่ม strategy ใหม่ (`mode: 'computed'`) เข้า orchestrator เดิม ไม่ต้อง refactor entry point ใหม่ —
> รายละเอียดข้อ 3 อยู่ที่ `docs/feature/adjusy-invoice-meter.md`

1. **SPECIAL_CHARGE** (One-off) — ไม่มี recurring config ให้ sync, ไม่มี composite calculation — ใช้พิสูจน์
   generic skeleton ตัวเปล่าๆ
2. **ADJUSTMENT** — **Implement แล้ว** (12 Jul 2026, ดู `docs/feature/billing/edit-invoice-adjustment.md`)
   — จัดหมวดใหม่จากที่วางแผนไว้เดิม: ไม่ใช่ one-off อีกต่อไป แต่กลายเป็น **"Recurring แบบมีขอบเขต" (bounded
   period)** ผ่าน `startMonth`/`endMonth` (แทน `appliedAt` เดิมที่ถูกลบออก) พร้อม guard แบบ **split-aware
   partial lock** (ต่างจาก METER ที่ lock ทั้งแถวได้ง่ายเพราะ 1 แถว = 1 เดือนเสมอ) และ **`InvoiceItemReviseOrchestrator`
   ถูกขยายให้รองรับ `op: 'update' | 'delete' | 'create'` แทนที่จะมีแค่ revise เดิม** — เป็นจุดที่ตอบ Open
   Question "Delete/void ของ InvoiceItem" ด้านล่างไปในตัว (implement แล้ว ไม่ใช่แค่ตัดสินใจ)
3. **METER** (Usage-based/Composite) — เพิ่มความซับซ้อนแรก: amount ไม่ใช่ตัวเลขตรงๆ ต้อง recompute จาก
   usage × rate
4. **ROOM_SUBSCRIPTION** (Recurring) — **Implement แล้ว** (ดู `docs/feature/billing/edit-invoice-room-subscription.md`)
   — เคสแรกที่เป็น "Recurring แบบไม่มีขอบเขตเวลา" เต็มรูปแบบ (ไม่มี `startMonth`/`endMonth` เหมือน `Adjustment`,
   ไม่มี `occurredAt` เหมือน `SpecialCharge`) `InvoiceItem` เป็น frozen snapshot เสมอจึงไม่มีความเสี่ยงเชิง
   ตัวเลขบนบิลจากการแก้ config ย้อนหลัง — guard (binary whole-record lock ผ่าน `createdAt` anchor) จึงมีไว้เพื่อ
   บังคับ audit trail มากกว่า correctness `op: 'create'` ผ่าน Edit Invoice สร้าง `RoomSubscription` จริง
   (recurring ต่อจากนี้ไป ไม่ scope แค่ 1 เดือนแบบ Adjustment/SpecialCharge) และ `op: 'delete'` มี intent แยก
   `removeFromBill` (บิลนี้บิลเดียว) vs `cancelSubscription` (ยกเลิกถาวร)
5. **COMMON_EXPENSE** (Workspace-wide/Recurring) — recurring เหมือนข้อ 4 แต่ blast radius ใหญ่กว่า (แก้ครั้งเดียว
   กระทบหลายห้องพร้อมกัน, ต้อง recompute การแบ่งเงินตาม `FIXED`/`PER_ROOM`/`PER_PERSON`)
6. **UTILITY** (Complex composite) — รวมทั้ง composite calculation (ข้อ 3) และผูกกับ `UtilitySetting` ที่เป็น
   workspace-wide config — ทำหลังสุดเพราะรวมความซับซ้อนของทุกข้อก่อนหน้า

## Open Questions (ยังไม่ตัดสินใจ — รอคุยตอนเริ่มแต่ละ roadmap item)

- `ExpireDate` อยู่ที่ `Invoice` หรือ `BillingCycle`? ค่า default เป็นเท่าไหร่ (หรือให้ config ต่อ workspace)?
- Ad-hoc (`SpecialCharge`) ต้อง sync กลับ source ด้วยไหม หรือแก้แค่ `InvoiceItem` พอ (`Adjustment` ตัดสินใจ
  ไปแล้วว่า sync กลับ source เสมอ ผ่าน `reviseCorrection`/`createForInvoice`/`deactivateSource` — ดู
  `docs/feature/billing/edit-invoice-adjustment.md`)?
- **Batch ภายในบิลเดียว — Implement แล้ว:** 1 request แก้ได้หลายรายการในบิลเดียวกัน ต่างหมวดกันได้ (เช่น
  ELECTRIC + WATER, หรือ METER + ADJUSTMENT) ผ่าน `items: [...]` array ที่แต่ละรายการมี `op: 'update' |
  'delete' | 'create'` — ดูหัวข้อ "Generic Skeleton" ด้านบนและ `docs/feature/billing/edit-invoice-adjustment.md`
- `COMMON_EXPENSE` correction ที่กระทบหลายห้องพร้อมกัน (**คนละ `Invoice` กัน** ต่างจาก batch ภายในบิลเดียวข้างบน)
  — ยังไม่ตัดสินใจว่าจะเรียก `execute()` วนทีละ invoice (แต่ละ invoice เป็น batch ของตัวเอง 1 รายการ) หรือควรมี
  batch API แยกต่างหากที่ข้าม `Invoice` ได้ในการเรียกครั้งเดียว
- Delete/void ของ `InvoiceItem` — **Implement แล้วสำหรับ ADJUSTMENT** ผ่าน `op: 'delete'`/`op: 'create'` (ดู
  `docs/feature/billing/edit-invoice-adjustment.md`) — METER ยังไม่รองรับ (`create`/`deactivateSource` เป็น
  optional บน `IInvoiceItemReviseStrategy`, `MeterInvoiceReviseStrategy` ยัง implement แค่ `revise()`)
