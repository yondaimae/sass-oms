# Edit Invoice: SpecialCharge Policy (+ Adjustment Lineage Retrofit)

> **สถานะ:** ✅ Implemented (ตรวจจากโค้ดจริง 2026-10-03 ระหว่าง production readiness check — `SpecialChargeInvoiceReviseStrategy` (`server/billing/applications/invoice-item-revise/strategies/specialChargeRevise.strategy.ts`)) — บรรทัดสถานะเดิมค้างเป็น "ดราฟต์" ทั้งที่ implement แล้ว
>
> (สถานะเดิม: สถานะ: **รอ approve** — ห้าม implement จนกว่าจะ review เอกสารนี้แล้ว)
>
> แบ่งเป็น **2 phase แยกกัน** เพื่อลด blast radius: Phase 1 (guard + lineage + waive) ไม่แตะ generator เลย,
> ทดสอบ/deploy จบได้เป็นอิสระ ก่อนเริ่ม Phase 2 (defer + carry-over) ซึ่งเป็นส่วนเดียวที่แตะ core generation
> transaction ที่ทุก billing flow ใช้ร่วมกัน

## 1. Analysis (สถานะปัจจุบัน)

### 1.1 SpecialCharge — ช่องโหว่ที่พบ

โค้ดจริงที่ตรวจแล้ว (`server/billing/infrastructure/prisma/specialCharge.prisma.repository.ts`,
`server/billing/domain/repositories/specialCharge.repository.ts`):

- `update()` มี "soft-replace" pattern อยู่แล้ว (deactivate แถวเก่า + สร้างแถวใหม่ผูก `referenceId`) แต่
  **ไม่มี guard ใดๆ เลย** ต่อว่าแถวนี้ถูก invoice ไปแล้วหรือยัง — ถ้าแก้หลัง invoice ไปแล้ว `InvoiceItem.sourceId`
  เดิมจะยังชี้ไปที่แถวเก่าที่ถูก deactivate (amount ผิดจากที่แสดงบนบิลจริง) — บั๊กคลาสเดียวกับที่ Adjustment เจอ
- `softDelete()` ไม่มี guard เช่นกัน
- `InvoiceItemReviseOrchestrator` (`server/billing/di/invoice.container.ts:98`) มี strategy ผูกไว้แค่ `METER`
  กับ `ADJUSTMENT` — `SPECIAL_CHARGE` ยังแก้ผ่าน Edit Invoice ไม่ได้เลยตอนนี้
- `isPaid` เป็น field ธรรมดาที่แก้ผ่าน `update()` ทั่วไป ไม่มี per-item payment tracking ใดๆ — ระบบจ่ายเงินที่มีอยู่
  จริง (`invoiceMarkPaid`, `billingCycleMarkPaid`, `Slip`) ผูกกับ `invoiceId` ทั้งก้อนเท่านั้น ไม่มี per-item

### 1.2 Generation query (ของเดิม ไม่เปลี่ยนใน Phase 1)

`billingCycle.prisma.repository.ts` (3 จุด: `fetchGenerationDataForRoom`, `fetchGenerationData`,
`fetchGenerationDataForRooms`) เลือก SpecialCharge ด้วย:

```ts
this.client.specialCharge.findMany({
    where: {roomId: room.id, isActive: true, deletedAt: null, occurredAt: {gte: startDate, lt: endDate}},
})
```

คือ "แถวไหน occurredAt ตกอยู่ในช่วงวันที่ของ cycle นี้ ก็เอามาออกบิล" — ค่านี้เป็น anchor หลักของ lock logic
ใน Phase 1 (ไม่เพิ่ม field ใหม่) และของ carry-over query ใน Phase 2

### 1.3 Adjustment — ช่องโหว่ lineage ที่พบเพิ่ม

โค้ดจริงที่ตรวจแล้ว (`adjustment.prisma.repository.ts`, `invoiceItemRevise.orchestrator.ts`):

- `deactivateSource()` (เรียกตอนลบ adjustment item ผ่าน Edit Invoice) ทำแค่ `UPDATE ... SET isActive=false` — ไม่แตะ
  `reason` เลย แปลว่า **ไม่มี audit signal ว่าทำไมแถวนี้ถึง inactive**
- Workflow "shrink แล้ว create ใหม่" (วิธีที่ได้รับอนุญาตให้ "ย้าย" adjustment แบบมี range ไปเดือนอนาคตหลัง lock)
  ใช้ `create()` ธรรมดาสำหรับแถวใหม่ — **ไม่มี `referenceId` ผูกกลับไปแถวเดิมเลย** แม้จะเป็น workflow ที่ระบบ
  แนะนำเอง ก็ยังทำให้ lineage ขาดตอน
- `deactivateSource()` ทำงานกับทั้ง record (ไม่ scope ตามเดือน) — known edge case, **ไม่แก้ในแผนนี้** (ไม่มี
  carry-over concept สำหรับ Adjustment และยังไม่มีคนรายงานปัญหานี้จริง)

## 2. Decisions Recap (จากการสนทนา)

| ประเด็น | การตัดสินใจ |
|---|---|
| Schema | **ไม่เพิ่ม field ใหม่** — reuse `occurredAt` (lock anchor), `referenceId` (lineage), `reason` (state marker) ที่มีอยู่แล้ว |
| Lock scope | Binary/whole-record (ไม่ split-aware เหมือน Adjustment) — SpecialCharge เป็น one-off ไม่มี "อนาคต" ให้ preserve |
| `isPaid` | **Freeze ทั้ง record เมื่อ invoice ไปแล้ว** (ไม่แยก field) — แก้ได้เฉพาะผ่าน Edit Invoice revise op เท่านั้น |
| Add Payment (per-item) | **เลื่อนออกไปก่อน** — ไม่ทำรอบนี้ ใช้ Edit Invoice revise op ที่มีอยู่แทน |
| Delete-while-unpaid | แยกเป็น 2 action ชัดเจน: **Waive** (ยกเลิก ไม่เก็บ terminal) vs **Defer** (เลื่อนไปงวดหน้า) — ไม่ auto-carry ทุกครั้งที่ลบ |
| Carry-over scope | **SpecialCharge เท่านั้น** — Adjustment ไม่มี `isPaid`/unpaid concept และ ranged adjustment recur เองอยู่แล้ว |
| Adjustment lineage | แก้ 2 gap ที่พบ (§1.3) ให้ครบ แต่ไม่เพิ่ม carry-over ให้ Adjustment |
| **Rollout** | **แบ่ง 2 phase** — Phase 1 (guard+lineage+waive, ไม่แตะ generator) ก่อน, Phase 2 (defer+carry-over) แยกทีหลัง |

## 3. Lineage/Reference Convention (ใช้ร่วมกันทั้ง 2 entity, ทยอยเพิ่มตาม phase)

ทั้ง `Adjustment` และ `SpecialCharge` มี field `referenceId String?` และ `reason String` อยู่แล้วในสคีมา —
แผนนี้ทำให้ทั้งคู่มี **audit-reason convention เดียวกันครบทุก state transition** โดยไม่แตะ schema `reason`
ถูกใช้เป็น **state marker ที่ query ได้** (ไม่ใช่แค่ label โชว์ผู้ใช้) ดังนั้นต้อง match string constant เป๊ะ
ห้ามเขียน reason อิสระทับใน action พวกนี้

```ts
// server/billing/domain/constants/auditReason.constant.ts
export const REASON_INITIAL = 'บันทึกประจำเดือน';       // มีอยู่แล้ว
export const REASON_CORRECTION = 'แก้ไขข้อมูล';          // มีอยู่แล้ว — revise ผ่าน Settings/Edit Invoice
export const REASON_ADDED = 'เพิ่มรายการผ่านการแก้ไขบิล';  // มีอยู่แล้ว — create ใหม่ผ่าน Edit Invoice

// Phase 1
export const REASON_REMOVED_FROM_INVOICE = 'ลบออกจากบิลผ่านการแก้ไขบิล'; // Adjustment deactivateSource
export const REASON_WAIVED = 'ยกเลิกรายการ ไม่เรียกเก็บเงิน';            // SpecialCharge waive (terminal)

// Phase 2
export const REASON_DEFERRED = 'เลื่อนเก็บเงินไปงวดถัดไป';               // SpecialCharge defer (รอ carry)
export const REASON_CARRIED_OVER = 'ยกยอดจากงวดก่อนหน้า';                // แถวที่ generator สร้างจาก carry-over
```

lineage chain ตรวจสอบด้วย pattern ที่มีอยู่แล้วในโค้ด (`list()`'s "หา referenceId ที่ถูกอ้างแล้วมา exclude"):
แถวเก่าที่มีแถวใหม่กว่า `referenceId` ชี้มาหา ถือว่า superseded/carried แล้ว ไม่ต้องประมวลผลซ้ำ

---

## Phase 1 — Guard + Lineage + Waive (ไม่แตะ generator)

**เป้าหมาย:** ปิดช่องโหว่ "แก้/ลบ SpecialCharge หลัง invoice แล้ว invoice เพี้ยนแบบไม่รู้ตัว" ให้ครบ — เท่ากับ
parity ที่ Adjustment มีอยู่แล้วทุกวันนี้ (ไม่รวม carry-over) จบ phase นี้แล้ว deploy ได้อิสระ ไม่ต้องรอ Phase 2

### P1.1 SpecialCharge: Editable Guard (binary lock)

ใหม่: `server/billing/domain/services/specialChargeEditableGuard.service.ts`

> **อัปเดต 29 ต.ค. 2569:** ล็อกด้วยเดือนปฏิทินของ `occurredAt` (`isMonthLocked`) แทน `findCycleContainingDate` (ช่วงรอบ) ให้ตรงกับที่ generation อ่าน — ดู
> `docs/fix/billing/draft-removals-and-charge-month.md` Rule B

```ts
export class SpecialChargeEditableGuardService {
    constructor(private readonly billingCycleRepository: IBillingCycleRepository) {}

    private async isLocked(workSpaceId: string, occurredAt: Date): Promise<boolean> {
        return (await this.billingCycleRepository.findCycleContainingDate(workSpaceId, occurredAt)) !== null;
    }

    // ห้ามสร้างแถวใหม่ที่ occurredAt ตกอยู่ใน cycle ที่ generate ไปแล้ว — ต้องเพิ่มผ่าน Edit Invoice (op: 'create') แทน
    public async assertCreatable(workSpaceId: string, occurredAt: Date): Promise<void> {
        if (await this.isLocked(workSpaceId, occurredAt)) throw new SpecialChargeBillingCycleLockedError();
    }

    // Freeze ทั้ง record เมื่อ invoice ไปแล้ว (รวม isPaid) — ไม่มี partial edit เหมือน Adjustment
    public async assertUpdatable(workSpaceId: string, occurredAt: Date): Promise<void> {
        if (await this.isLocked(workSpaceId, occurredAt)) throw new SpecialChargeBillingCycleLockedError();
    }

    public async assertDeletable(workSpaceId: string, occurredAt: Date): Promise<void> {
        if (await this.isLocked(workSpaceId, occurredAt)) throw new SpecialChargeBillingCycleLockedError();
    }
}
```

ใหม่ใน `IBillingCycleRepository`: `findCycleContainingDate(workSpaceId: string, date: Date): Promise<{id: string; cycleMonth: number; cycleYear: number} | null>`
implement ด้วย `billingCycle.findFirst({where: {workSpaceId, startDate: {lte: date}, endDate: {gt: date}, deletedAt: null}})`
— ใช้เงื่อนไข date-range เดียวกับที่ generation query ใช้เลือก SpecialCharge อยู่แล้ว (§1.2) เพื่อไม่ให้ definition
ของ "locked" เพี้ยนไปจาก "จริงๆ ถูก invoice ไปแล้วหรือยัง"

ใหม่: `SpecialChargeBillingCycleLockedError`, `SpecialChargeNotFoundError` ใน `billing.error.ts` (ตาม pattern
`AdjustmentBillingCycleLockedError`/`AdjustmentNotFoundError`)

Orchestrator ที่ต้องแก้ (`special-charge-create/update/delete`): inject guard, เรียก `assert*` ก่อนเรียก repository
เหมือน pattern ของ Adjustment orchestrators ทุกประการ

### P1.2 SpecialCharge: InvoiceItemReviseOrchestrator wiring (revise / create / waive)

ใหม่: `server/billing/applications/invoice-item-revise/strategies/specialChargeRevise.strategy.ts`

```ts
export class SpecialChargeInvoiceReviseStrategy implements IInvoiceItemReviseStrategy {
    constructor(private readonly specialChargeRepository: ISpecialChargeRepository) {}

    async revise(item, input, ctx) {
        // เหมือน reviseCorrection ของ Adjustment: deactivate แถวเดิม (reason: REASON_CORRECTION) + สร้างใหม่ผูก referenceId
    }

    async create(roomId, input, ctx: CreateContext) {
        // สร้าง SpecialCharge ใหม่, occurredAt = ctx.cycleStartDate, reason: REASON_ADDED, referenceId: null
    }

    async deactivateSource(sourceId, ctx) {
        // Phase 1: ลบ = waive เสมอ → isActive:false, reason: REASON_WAIVED (terminal, ไม่มี defer จนกว่าจะถึง Phase 2)
    }
}
```

ใหม่ใน `ISpecialChargeRepository`: `findById`, `reviseCorrection`, `createForInvoice`, `deactivateSource`
(ชุดเดียวกับที่ `IAdjustmentRepository` มีอยู่แล้ว — ชื่อ/shape เหมือนกันทุกประการเพื่อความสม่ำเสมอ)

`invoice.container.ts`: เพิ่ม `SpecialChargePrismaRepository(tx)` + `SpecialChargeInvoiceReviseStrategy`
ผูกใต้ key `SPECIAL_CHARGE` — เหมือน `ADJUSTMENT` ทุกประการ (same-domain, share transaction เดียวกัน ไม่ต้องมี
Cross-Domain DI Contract)

**`CreateContext` extension** — `create` op ต้องรู้ `occurredAt` ที่แน่นอนอยู่ใน cycle window จริง (ไม่ derive
จาก `cycleMonth` string เอง เพราะ cycle อาจไม่ตรง calendar month พอดี):

```ts
export interface CreateContext extends ReviseContext {
    cycleMonth: string;
    cycleStartDate: Date; // ใหม่ — ใช้เป็น occurredAt ที่แน่นอนว่าอยู่ใน cycle window จริง (SpecialCharge เท่านั้น)
}
```

`InvoiceItemReviseOrchestrator` เติมค่านี้จาก `cycle.startDate` ตรงจุดเดียวกับที่ resolve `cycleMonth` อยู่แล้ว
(`billingCycleRepository.detail(...)`) — เป็น additive field, `AdjustmentInvoiceReviseStrategy.create()` ไม่ต้องแก้
อะไร (ignore field ใหม่ได้เลย)

### P1.3 Adjustment: Lineage Retrofit (แก้ 2 gap จาก §1.3)

1. `AdjustmentPrismaRepository.deactivateSource()` — เพิ่ม `reason: REASON_REMOVED_FROM_INVOICE` เข้าไปใน
   `data: {isActive: false, reason: REASON_REMOVED_FROM_INVOICE}` (ปัจจุบันตั้งแค่ `isActive`)
2. Shrink-then-create workflow — เมื่อ frontend เรียก `adjustmentCreateAction` เพื่อสร้างแถวใหม่ต่อจากแถวที่เพิ่ง
   shrink (ผ่าน Settings), ต้องส่ง `previousId` (id ของแถวที่ถูก shrink) มาด้วยเพื่อให้ backend set `referenceId`
   ให้ — เพิ่ม field optional `previousId?: string` ใน `AdjustmentSchema`, orchestrator ส่งต่อเข้า `create()`
   เป็น `referenceId` ถ้ามี (ไม่บังคับ เพราะ create ปกติที่ไม่เกี่ยวกับ shrink-workflow ไม่ต้องมี)

   > **[อัปเดต 2026-09-30] ตัด `previousId` ออกแล้ว** — UI ไม่เคย wire workflow นี้ และการรับ id จาก client ตรงๆ
   > เปิดช่องให้ชี้ `referenceId` ไปที่ adjustment ของ workspace อื่นได้ (ล็อกไม่ให้อีกฝั่งแก้ไข) รวมถึงซ่อนแถวที่ยัง
   > active อยู่จากหน้า Settings ทั้งที่ยังถูกคิดเงิน ถ้าต้องการ shrink-then-create ในอนาคตให้ออกแบบเป็น use-case
   > ฝั่ง server ที่กำหนด lineage เอง ดู `docs/fix/billing/adjustment-previous-id-unvalidated.md`

### P1.4 Database Changes

**ไม่มี migration ใหม่เลย** — reuse field ที่มีอยู่แล้วทั้งหมด (`referenceId`, `reason`, `occurredAt`, `isPaid`)
field เดียวที่ยังไม่มีคือ query method ใหม่ (`findCycleContainingDate`) ซึ่งไม่ใช่ schema change

### P1.5 Frontend

- **Settings → SpecialCharge page**: เพิ่ม lock banner เหมือน Adjustment (boolean ไม่ใช่ month string) — ปุ่มแก้ไข/
  ลบ disable ทั้งหมดถ้า locked, บอกให้ไปแก้ผ่าน Edit Invoice แทน
- **Edit Invoice dialog**: เพิ่ม special-charge item เข้าไปในโครงเดิม (revise amount/description ได้, ลบ = waive)
  และเพิ่ม UI สำหรับสร้าง special charge ใหม่ตรงๆ บน invoice (`op: 'create'`, category: SPECIAL_CHARGE) คู่กับของ
  adjustment ที่มีอยู่แล้วใน `EditInvoiceDialog.tsx` — **ยังไม่มีปุ่ม "เลื่อนไปงวดหน้า" ใน phase นี้**

### P1.6 Roadmap

1. Audit reason constants: `REASON_REMOVED_FROM_INVOICE`, `REASON_WAIVED`
2. `IBillingCycleRepository.findCycleContainingDate` + impl
3. `SpecialChargeEditableGuardService` + errors (P1.1)
4. Wire guard เข้า `special-charge-create/update/delete` orchestrators
5. `ISpecialChargeRepository` เพิ่ม `findById`/`reviseCorrection`/`createForInvoice`/`deactivateSource`
6. `SpecialChargeInvoiceReviseStrategy` (P1.2) + wiring ใน `invoice.container.ts`; `CreateContext` เพิ่ม `cycleStartDate`
7. Adjustment lineage retrofit (P1.3) — 2 จุดเล็ก
8. Frontend: Settings lock banner, Edit Invoice revise/waive/create UI (P1.5)
9. Tests: guard service, revise strategy, orchestrator (update/delete/create ops), repository integration test

### P1.7 Risks

- **Race condition**: `assertUpdatable`/`assertDeletable`/`assertCreatable` เช็คแค่ ณ ขณะเรียก ถ้ามีคน generate
  cycle คู่ขนานระหว่างนั้น อาจเกิด race แบบเดียวกับ Adjustment (ยอมรับความเสี่ยงนี้เหมือนที่ Adjustment ยอมรับมาแล้ว
  ไม่ใส่ lock พิเศษเพิ่ม)

---

## Phase 2 — Defer + Carry-over (แตะ core generator)

**เป้าหมาย:** เพิ่มความสามารถ "เลื่อนเก็บเงินไปงวดถัดไป" บน SpecialCharge ที่ยังไม่จ่าย — เริ่มทำได้ก็ต่อเมื่อ
Phase 1 deploy และนิ่งแล้ว เพราะเป็นส่วนเดียวที่แตะ `persistGeneration`/`fetchGenerationData*` ซึ่งทุก billing
flow (batch-create, preview, regenerate) ใช้ร่วมกัน

### P2.1 Edit Invoice: เพิ่ม intent ให้ delete op

`op: 'delete'` ของ `InvoiceItemReviseSchema` เพิ่ม field `intent` **เฉพาะตอน category เป็น SPECIAL_CHARGE**
(field อื่นไม่ต้องส่ง, strategy ที่ไม่รองรับ intent จะ ignore):

```ts
z.object({
    op: z.literal('delete'),
    invoiceItemId: z.string().min(1),
    intent: z.enum(['waive', 'defer']).optional(), // ใช้เฉพาะ SPECIAL_CHARGE — ADJUSTMENT/METER ignore, default = waive
}),
```

`IInvoiceItemReviseStrategy.deactivateSource` เพิ่ม parameter รับ intent (optional, backward-compatible กับ
`AdjustmentInvoiceReviseStrategy` ที่ ignore มันได้เลย):

```ts
deactivateSource?(sourceId: string, ctx: ReviseContext, intent?: 'waive' | 'defer'): Promise<void>;
```

`SpecialChargeInvoiceReviseStrategy.deactivateSource` ขยายจาก Phase 1:
- `intent: 'waive'` (default) → `isActive: false`, `reason: REASON_WAIVED` — terminal, generator ไม่แตะอีก
- `intent: 'defer'` → `isActive: false`, `reason: REASON_DEFERRED` — รอ generator หยิบไปสร้างต่อในงวดถัดไป

Orchestrator ฝั่ง `InvoiceItemReviseOrchestrator` ไม่ต้องรู้เรื่อง intent เลย — ส่งต่อ `itemCommand.intent` ให้
strategy ตรงๆ เท่านั้น

### P2.2 Generator: หยิบ deferred item มาสร้างต่อ

**ส่วนที่กระทบ core generation path มากที่สุดของทั้งแผน** — ต้องแก้ทั้ง fetch และ persist:

**Fetch (`fetchGenerationData*` ทั้ง 3 method ใน `billingCycle.prisma.repository.ts`)** — เพิ่ม query คู่ขนานกับ
ของเดิม (ยังคง read-only, ไม่เปิด transaction):

```ts
this.client.specialCharge.findMany({
    where: {roomId: room.id, isActive: false, reason: REASON_DEFERRED, deletedAt: null},
    // exclude แถวที่ถูก carry ไปแล้ว (มีแถวใหม่กว่า referenceId ชี้มาหาแล้ว) — ใช้ pattern เดียวกับ list()
})
```

ผลลัพธ์ map เข้า `BillingGenerationData.rooms[].specialCharges[]` เหมือนแถวปกติ แต่พ่วง flag บอกว่าเป็น
"deferred carry candidate" (เช่น `deferredSourceId: string`) เพื่อให้ `persistGeneration` รู้ว่าต้อง **สร้างแถว
SpecialCharge ใหม่จริงๆ ใน transaction** (ไม่ใช่แค่ reference แถวเดิมเหมือน special charge ปกติที่มีอยู่แล้ว)

**Persist (`persistGeneration`)** — ภายใน `$transaction` เดิมที่สร้าง `BillingCycle`+`Invoice`+`InvoiceItem` อยู่แล้ว
เพิ่ม step: ถ้า item มี `deferredSourceId`, สร้าง `SpecialCharge` ใหม่ก่อน (`occurredAt` = cycle นี้เอง `startDate`,
`referenceId: deferredSourceId`, `reason: REASON_CARRIED_OVER`, `isActive: true`, inherit `description`/`amount`
จากแถวเดิม) แล้วค่อยใช้ id ใหม่นั้นเป็น `InvoiceItem.sourceId`

ทำไมต้องสร้างแถวใหม่แทนการ reuse แถวเดิม (reactivate): เพราะแถวเดิม `occurredAt` ยังคงชี้เดือนก่อนหน้า — ถ้า
reactivate เฉยๆ แถวนั้นจะไม่ถูกเลือกใน generation query ของ cycle ปัจจุบัน (occurredAt ไม่อยู่ใน range) และจะทำให้
"locked" check (P1.1) สับสนระหว่างสอง cycle ที่ทับซ้อนกัน — สร้างแถวใหม่ผูก lineage สะอาดกว่า เหมือน pattern
`createForInvoice` ของ Adjustment เป๊ะ

**ทำไมเช็ค `isPaid` ที่เวลา generate ไม่ใช่ตอน defer:** เผื่ออนาคตที่มี "Add Payment" แล้ว tenant จ่ายเงินระหว่างรอ
carry — query ควร filter `isPaid: false` ด้วยเพื่อไม่ให้ carry ของที่จ่ายแล้วไปซ้ำ (ตอนนี้ยังไม่มี Add Payment
เคสนี้จึงไม่เกิดจริง แต่ query เขียนให้ปลอดภัยไว้ก่อน)

### P2.3 Roadmap

1. Audit reason constants: `REASON_DEFERRED`, `REASON_CARRIED_OVER`
2. `InvoiceItemReviseSchema` เพิ่ม `intent` บน delete op (P2.1)
3. `SpecialChargeInvoiceReviseStrategy.deactivateSource` รองรับ `intent`
4. Generator fetch เพิ่ม deferred-carry query ใน `fetchGenerationData*` ทั้ง 3 method (P2.2)
5. Generator persist เพิ่ม step สร้าง SpecialCharge ใหม่จาก deferred source ก่อนสร้าง InvoiceItem (P2.2)
6. Frontend: Edit Invoice เพิ่มปุ่ม "เลื่อนไปงวดหน้า" แยกจากปุ่ม waive เดิม
7. Tests: generator fetch/persist unit+integration (เน้น carry-over path), multi-round chain (A→B→C), E2E
   happy path (defer เดือนนี้ → generate เดือนหน้า → เห็นรายการ carry มา)

### P2.4 Risks & Edge Cases

- **Multi-round carry**: item defer 2-3 รอบติดกันต้องยังคง chain `referenceId` ถูกต้อง (A → B → C) และ query
  "ยังไม่ถูก carry" ต้องมองแค่ tip ของ chain แต่ละครั้ง — ทดสอบ chain ลึก 3 ชั้นเป็นอย่างน้อย
- **ห้อง/ผู้เช่าย้ายออกระหว่างรอ carry**: ถ้า room ถูก mark ย้ายออกก่อนถึงรอบถัดไป ต้องตัดสินใจว่า defer item ที่ค้าง
  จะยังถูก carry ไปหรือไม่ — **นอกขอบเขตแผนนี้**, ตั้งเป็น known limitation (generator แค่ query ตาม room ปกติ ถ้า
  room ไม่ได้ถูก generate cycle ต่อ ก็จะยังค้างเป็น deferred ไปเรื่อยๆ ไม่ลอยหาย)
- **Generation ข้าม cycle ที่ไม่ติดกัน** (เช่น หยุด generate ไปเดือนนึง): carry-over ยังทำงานถูก เพราะ query หา
  "deferred ที่ยังไม่ถูก carry" แบบ fresh ทุกครั้งตอน generate ไม่ผูกกับ "เดือนถัดไป" ตรงตัว
- **Race condition** เดียวกับ P1.7 ยังคงมีอยู่ ไม่ได้แก้เพิ่มใน phase นี้
