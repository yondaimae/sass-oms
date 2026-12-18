# Edit Invoice — Adjustment (Bounded Period) — Plan

> **สถานะ:** ✅ Implemented (ตรวจจากโค้ดจริง 2026-10-03 ระหว่าง production readiness check — `AdjustmentInvoiceReviseStrategy` (`server/billing/applications/invoice-item-revise/strategies/adjustmentRevise.strategy.ts`)) — บรรทัดสถานะเดิมค้างเป็น "ดราฟต์" ทั้งที่ implement แล้ว
>
> (สถานะเดิม: **สถานะ:** ดราฟต์แผนเท่านั้น — **ยังไม่มีโค้ดถูกแก้** รอ approve ก่อนเริ่ม implement (ตามคำสั่งผู้ใช้))
> เอกสารนี้คือ Roadmap ข้อ 2 (ADJUSTMENT) ของ `docs/feature/billing/plan-adjust-invoice.md` แบบละเอียด —
> mirror pattern เดียวกับที่ implement ให้ METER ไปแล้วใน `docs/feature/billing/adjusy-invoice-meter.md`
> (Single Source of Truth ผ่าน `InvoiceItemReviseOrchestrator` เดียว)
>
> **ต่างจาก METER ตรงที่:** `Adjustment` อยู่ใน `server/billing/` domain เดียวกับ `Invoice` อยู่แล้ว (ไม่ใช่
> คนละ domain แบบ `server/meter`) ดังนั้น**ไม่ต้องใช้ Cross-Domain DI Contract** — strategy ใหม่ต่อกันตรงกับ
> `IAdjustmentRepository` ได้เลย แต่ยัง**ต้องใช้ Unit of Work** เพื่อรวม `Adjustment` write กับ
> `InvoiceItem`/`Invoice`/`BillingCycle` write เป็น `$transaction` เดียว (เหตุผลเดียวกับ METER)
>
> **Decisions (คุยกับผู้ใช้แล้ว 12 Jul 2026 — แทนที่ Open Questions เดิมท้ายเอกสาร):**
> 1. Overlap scope: เช็คซ้อนทับเฉพาะ `(roomId, name)` เดียวกัน (ข้อ 4.2 เดิมถูกแล้ว)
> 2. Partial-period lock: **split-aware** ไม่ใช่ whole-record lock แบบ METER ตรงๆ — ดูข้อ 5 (ออกแบบใหม่ทั้งหมด)
> 3. `appliedAt` — **ลบออกจาก schema เลย** (ไม่ query ใช้แล้ว เก็บไว้ไม่มีประโยชน์) — ต้อง backfill
>    `startMonth`/`endMonth` จากมันก่อนค่อย drop column ในลำดับ migration เดียวกัน
> 4. Create-time lock — ขยาย scope: **`InvoiceItemReviseOrchestrator` ต้องรองรับ `create`/`delete` ด้วย ไม่ใช่
>    แค่ `update`/revise เดิม** — ไม่งั้นเมื่อ Settings ถูกล็อกแล้วผู้ใช้จะไม่มีทางเพิ่ม/ลบ adjustment บนบิลที่
>    generate ไปแล้วเลย — ดูข้อ 7 (ออกแบบใหม่ทั้งหมด)
> 5. Lock threshold: ตาม policy ล่าสุดของ METER — มี `BillingCycle` (`DRAFT` รวมด้วย) = ล็อก

## 1. Analysis — สถานะปัจจุบัน (ตรวจจากโค้ดจริง)

### 1.1 Schema/Entity ปัจจุบัน (`prisma/schema/billing.prisma`)

```prisma
model Adjustment {
  id          String     @id @default(cuid())
  workSpaceId String
  roomId      String
  name        String
  amount      Decimal
  type        AdjustmentType   // DISCOUNT | SURCHARGE
  isActive    Boolean   @default(true)
  reason      String    @default("บันทึกประจำเดือน")
  referenceId String?
  appliedAt   DateTime  @default(now())   // ← ใช้เป็น "เดือนที่มีผล" ปัจจุบัน (single date)
  createdAt/updatedAt/deletedAt
}
```

`Adjustment` ปัจจุบันถูกจัดเป็น **"Ad-hoc charge"** ในตาราง One-off vs Recurring ของ
`plan-adjust-invoice.md` — มีผลแค่ **1 เดือน** ต่อ 1 แถว ผ่าน field `appliedAt`:

```ts
// billingCycle.prisma.repository.ts (fetchGenerationData* ทั้ง 3 method)
this.client.adjustment.findMany({
    where: {roomId, isActive: true, deletedAt: null, appliedAt: {gte: startDate, lt: endDate}},
})
```

**Requirement ใหม่เปลี่ยน category ของ `Adjustment` จาก "Ad-hoc" เป็น "Recurring แบบมีขอบเขต (bounded
period)"** — 1 แถวมีผลได้หลายเดือนติดกัน ผ่านช่วง `[startMonth, endMonth]` แทนวันเดียว คล้าย
`RoomSubscription`/`CommonExpense` แต่มีวันหมดอายุกำกับ (RoomSubscription/CommonExpense ปัจจุบันไม่มี
concept ของ "หมดอายุ" เลย — active ตลอดไปจนกว่าจะลบ)

### 1.2 Gap ที่พบ #1 — ไม่มี Editable Guard เลย (เหมือนที่ METER เจอมาก่อน)

`AdjustmentCreateOrchestrator`/`AdjustmentUpdateOrchestrator`/`AdjustmentDeleteOrchestrator` ปัจจุบัน
**ไม่เช็ค `BillingCycle`/`Invoice` เลย** — แก้ไข/ลบ `Adjustment` ได้อิสระไม่ว่าบิลของเดือนนั้นจะ generate
ไปแล้วหรือยัง (ไม่มี `MeterEditableGuardService`-เทียบเท่า) ยิ่งไปกว่านั้น `AdjustmentPrismaRepository.update()`
มี soft-replace chain อยู่แล้ว (`isActive=false` ของเดิม → สร้างแถวใหม่ referenceId ชี้กลับ) แต่**ไม่เคย sync
เข้า `InvoiceItem` ของบิลที่ generate ไปแล้วเลย** — ตรงกับ class ของปัญหาเดียวกับที่ METER เจอ (สอง flow
แยกกันไม่ sync) เพียงแต่ยังไม่เคยมีคน publish event ใดๆ ให้แม้แต่ทฤษฎี ดังนั้น**นี่คือบั๊กจริงที่มีอยู่แล้ว
วันนี้**: แก้ Adjustment ผ่าน Settings หลัง publish บิล → invoice เก่าไม่อัปเดตตาม

### 1.3 Gap ที่พบ #2 — `InvoiceItemReviseSchema.items[].input` hardcode เป็น `MeterReviseInputSchema`

```ts
// invoiceItemRevise.dto.ts (โค้ดปัจจุบัน)
// input schema สำหรับ category อื่น (SPECIAL_CHARGE/ADJUSTMENT/...) เพิ่มทีหลังตอนทำ roadmap ข้อ 1-2
// ตอนนี้ focus แค่ METER/UTILITY เท่านั้น จึง input เป็น MeterReviseInputSchema ทุกรายการใน batch
const InvoiceItemReviseItemSchema = z.object({
    invoiceItemId: z.string().min(1, ...),
    input: MeterReviseInputSchema,   // ← ทุกรายการใน batch ถูกบังคับ validate ด้วย schema เดียวกัน
});
```

ถ้าเพิ่ม `ADJUSTMENT` เข้า batch เดียวกับ `UTILITY` ตามที่ `plan-adjust-invoice.md` ตั้งใจไว้ (1 request แก้ได้
ทั้ง METER + ADJUSTMENT พร้อมกัน) — `input` ของรายการ `ADJUSTMENT` จะถูก validate ผิด schema ทันที (ต้องมี
`newPrevReading`/`newCurrReading` ทั้งที่ควรเป็น `name`/`amount`/`type`) **ต้องแก้จุดนี้ก่อนถึงจะเพิ่ม
category ที่สองได้จริง**

แก้โดยเปลี่ยน `input` เป็น `z.unknown()` ที่ระดับ DTO บน (เพราะ command ไม่ส่ง `category` มาจากฝั่ง client —
orchestrator derive category จาก `InvoiceItem.category` ที่โหลดมาแล้วเท่านั้น ตามที่ตัดสินใจไว้ใน
`plan-adjust-invoice.md` — DTO ชั้นบนจึง**ไม่สามารถ**ทำ discriminated union ตาม category ได้) แล้วให้แต่ละ
**Strategy** เป็นคน `.parse()` (หรือ `.safeParse()`) input ของตัวเองก่อนใช้งาน — จุดนี้แก้พร้อมกันไปด้วยว่า
`MeterInvoiceReviseStrategy` ปัจจุบัน `input as MeterReviseInput` (แค่ cast เฉยๆ ไม่มี runtime validate เลย)
ก็ควรเปลี่ยนเป็น `MeterReviseInputSchema.parse(input)` ให้ปลอดภัยเท่ากันในคราวเดียว

### 1.4 สรุป Gap ทั้งหมดที่ต้องแก้ในรอบนี้

| # | Gap | แก้ที่ไหน |
|---|---|---|
| 1 | ไม่มี editable guard บน Adjustment เลย | `AdjustmentEditableGuardService` ใหม่ (mirror METER) |
| 2 | `update()` soft-replace แต่ไม่ sync เข้า invoice ที่ publish แล้ว | ปิดทางแก้ตรงหลัง publish, บังคับผ่าน `InvoiceItemReviseOrchestrator` แทน (เหมือน METER) |
| 3 | `input` schema hardcode เป็น Meter เท่านั้น | เปลี่ยนเป็น `z.unknown()` + validate ใน strategy แต่ละตัว |
| 4 | ไม่มี concept ของ "ช่วงเวลาที่มีผล" หลายเดือน | เพิ่ม `startMonth`/`endMonth` |
| 5 | ไม่มีการกันชื่อ/ช่วงเวลาซ้อนทับกัน | เพิ่ม overlap check (ดูข้อ 4 ด้านล่าง) |

## 2. Requirement Recap (จากคำสั่งผู้ใช้)

1. **Database Migration** — เพิ่ม `startMonth`/`endMonth` (รูปแบบ `YYYY-MM`, ห้าม null, default ของ
   `endMonth` คือ `9999-12` หมายถึง "ไม่มีวันหมดอายุ")
2. **Logic Guards** — ล็อกหน้า Settings (`/settings/adjustment`) + บังคับให้การแก้ไข adjustment ที่กระทบบิล
   ต้องผ่าน `InvoiceItemReviseOrchestrator` เท่านั้น
3. **Audit Trail Strategy** — ทุกการแก้ไข adjustment บนบิลที่มีอยู่แล้วต้องถูก track และคำนวณถูกต้องภายใน
   orchestrator flow เดียวกัน
4. **Data Integrity** — ป้องกันช่วงเวลาที่ invalid หรือซ้อนทับกัน

## 3. Database Migration

### 3.1 Schema ใหม่

```prisma
model Adjustment {
  id          String     @id @default(cuid())
  workSpaceId String
  roomId      String
  name        String
  amount      Decimal
  type        AdjustmentType

  startMonth  String     // "YYYY-MM" — เดือนแรกที่มีผล, ห้าม null, ไม่มี default (ต้องระบุเสมอ)
  endMonth    String      @default("9999-12") // "YYYY-MM" — เดือนสุดท้ายที่มีผล (รวม), 9999-12 = ไม่มีวันหมดอายุ

  isActive    Boolean   @default(true)
  reason      String    @default("บันทึกประจำเดือน")
  referenceId String?
  // appliedAt ถูกลบออก (ตัดสินใจแล้ว — ดู 3.3) แทนที่ด้วย startMonth/endMonth ด้านบนทั้งหมด
  createdAt/updatedAt/deletedAt

  @@index([roomId, startMonth, endMonth])
}
```

**ทำไมเก็บเป็น `String` รูปแบบ `"YYYY-MM"` ไม่ใช่ `Int`คู่ (`startMonth`/`startYear`):**
เทียบเป็น string แบบ zero-padded (`"2026-01"`, `"2026-12"`, `"9999-12"`) ใช้ lexicographic comparison
(`<=`/`>=`) ได้ตรงกับ chronological order ทันทีโดยไม่ต้องแปลงเป็นตัวเลขคู่ก่อนเทียบ — เข้ากับรูปแบบที่
`cycleMonth`/`cycleYear` (Int) ของ `BillingCycle`/`Invoice` ใช้อยู่แล้วได้ง่าย (แปลง
`` `${cycleYear}-${String(cycleMonth).padStart(2,'0')}` `` ตอน query)

### 3.2 Backfill สำหรับแถวเดิม — **ห้ามใช้ default `9999-12` กับข้อมูลเดิม**

`endMonth` default `9999-12` มีไว้สำหรับ**แถวใหม่ที่ผู้ใช้ตั้งใจไม่ระบุวันหมดอายุ**เท่านั้น ถ้า migration
ใช้ default นี้กับแถวเก่าทั้งหมดที่มีอยู่ในระบบตอนนี้ (ซึ่งเดิมทีมีผลแค่ 1 เดือนผ่าน `appliedAt`) จะ
กลายเป็นเปลี่ยนพฤติกรรมของข้อมูลเดิมทั้งหมดให้ "มีผลตลอดไป" โดยไม่ตั้งใจ — เป็น breaking change ที่ทำให้
invoice เดือนถัดๆ ไปมี adjustment เดิมโผล่มาซ้ำ

**ตัดสินใจแล้ว: ลบ `appliedAt` ออกจาก schema ทั้งหมด** (ไม่เหลือใช้ query ใดๆ หลังเปลี่ยนมาใช้
`startMonth`/`endMonth` — ดูข้อ 6) แต่ต้อง backfill จากมัน**ก่อน**ที่จะ drop column ทำเป็น 3 migration steps
เรียงลำดับ (Prisma migration แยกไฟล์ตามลำดับ รันทีละไฟล์):

```sql
-- Migration 1: เพิ่มคอลัมน์ใหม่แบบ nullable ก่อน (ยังไม่ตั้ง NOT NULL/default)
ALTER TABLE "Adjustment" ADD COLUMN "startMonth" TEXT;
ALTER TABLE "Adjustment" ADD COLUMN "endMonth" TEXT;

-- Migration 2: backfill จาก appliedAt เดิม (endMonth = startMonth เสมอสำหรับข้อมูลเก่า ไม่ใช้ 9999-12)
UPDATE "Adjustment"
SET "startMonth" = to_char("appliedAt", 'YYYY-MM'),
    "endMonth"   = to_char("appliedAt", 'YYYY-MM')
WHERE "startMonth" IS NULL;

-- Migration 3: ตั้ง NOT NULL + default (endMonth เท่านั้น) แล้ว drop appliedAt
ALTER TABLE "Adjustment" ALTER COLUMN "startMonth" SET NOT NULL;
ALTER TABLE "Adjustment" ALTER COLUMN "endMonth" SET NOT NULL;
ALTER TABLE "Adjustment" ALTER COLUMN "endMonth" SET DEFAULT '9999-12';
ALTER TABLE "Adjustment" DROP COLUMN "appliedAt";
```

## 4. Data Integrity — ป้องกัน Invalid/Overlapping Period

### 4.1 Invalid period (startMonth > endMonth)

Zod-level validation (`AdjustmentSchema`):

```ts
const YearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, MessageKeyMap.validate.invalidFormat);

export const AdjustmentSchema = z.object({
    // ...
    startMonth: YearMonthSchema,
    endMonth: YearMonthSchema.default('9999-12'),
}).refine((data) => data.startMonth <= data.endMonth, {
    message: 'startMonth ต้องไม่มากกว่า endMonth',
    path: ['endMonth'],
});
```

### 4.2 Overlapping period — ขอบเขตการเช็ค

**ตัดสินใจแล้ว: เช็คซ้อนทับเฉพาะ `(roomId, name)` เดียวกัน** (ขยายจาก `findByName` เดิมที่เช็ค
ชื่อซ้ำแบบไม่สนเวลาอยู่แล้ว) — Adjustment คนละชื่อในห้องเดียวกัน (เช่น ส่วนลด + ค่าปรับ) ซ้อนทับเดือนกันได้
ปกติ (ต่างรายการ ต่างเหตุผล) แต่ชื่อเดียวกันซ้อนทับเดือนกันไม่ได้ (จะกำกวมว่าอันไหนคือค่าที่ถูกต้องของเดือนนั้น)

Repository method ใหม่ (ต่อยอด `findByName` เดิมที่กันแถวที่ถูก soft-replace ไปแล้วออกจากการเช็คอยู่แล้ว):

```ts
// IAdjustmentRepository
findOverlapping(
    name: string, roomId: string, workSpaceId: string,
    startMonth: string, endMonth: string, excludeId?: string,
): Promise<AdjustmentEntity | null>;
```

```ts
// AdjustmentPrismaRepository.findOverlapping() — เงื่อนไข overlap มาตรฐาน: NOT (endA < startB OR startA > endB)
where: {
    name, roomId, workSpaceId,
    id: {notIn: excludeId ? [...referencedIds, excludeId] : referencedIds}, // เหมือน findByName
    deletedAt: null,
    NOT: {
        OR: [
            {endMonth: {lt: startMonth}},
            {startMonth: {gt: endMonth}},
        ],
    },
}
```

เรียกใน `AdjustmentCreateOrchestrator`/`AdjustmentUpdateOrchestrator` แทน/คู่กับ `findByName` เดิม — throw
`AdjustmentPeriodOverlapError` (error class ใหม่, รูปแบบเดียวกับ `AdjustmentNameExistError`)

### 4.3 Errors ใหม่ (`server/billing/domain/errors/billing.error.ts`)

```ts
export class AdjustmentPeriodOverlapError extends DomainError {
    readonly code = 'error.billing.adjustmentPeriodOverlap';
    constructor() { super('error.billing.adjustmentPeriodOverlap', 400); }
}

export class AdjustmentBillingCycleLockedError extends DomainError {
    readonly code = 'error.billing.adjustmentBillingCycleLocked';
    constructor() { super('error.billing.adjustmentBillingCycleLocked', 400); }
}
```

(`AdjustmentPeriodInvalidError` ไม่ต้องมีแยก — ใช้ zod `ValidationError` ปกติจาก `.refine()` ข้อ 4.1 พอ
เหมือน pattern อื่นๆ ในโปรเจกต์)

## 5. Single Source of Truth — Settings Page Lock (Split-aware Partial Lock)

### 5.1 ทำไมไม่ copy whole-record lock ของ METER ตรงๆ

METER ล็อกทั้งแถวได้ง่ายเพราะ 1 `MeterReading` = **exactly 1 เดือน** เสมอ — ไม่มีเดือนไหนใน "แถวเดียวกัน"
ที่ invoice แล้วบางส่วนไม่ invoice บางส่วน `Adjustment` ต่างออกไป: 1 แถวครอบคลุมได้หลายเดือน ทำให้เกิด
border case ที่ METER ไม่เคยเจอ — ตัวอย่างจริง: Adjustment ครอบ ม.ค.–มิ.ย. พอถึง เม.ย. มี invoice
publish ไปแล้วสำหรับ ม.ค.–มี.ค. แต่ เม.ย.–มิ.ย. ยังไม่ generate ผู้ใช้อยากเปลี่ยนจำนวนเงินเริ่ม พ.ค.
เป็นต้นไป — ถ้า lock ทั้งแถวแบบ METER ผู้ใช้จะติดล็อกไปเลยแม้แต่ endMonth ก็ขยับไม่ได้ ทั้งที่ พ.ค.–มิ.ย.
ยังไม่เคยถูก invoice จริงๆ

**ตัดสินใจแล้ว: Split-aware partial lock** — คำนวณ "เดือนล่าสุดที่ยัง lock อยู่" (`lockedUntilMonth`)
จากช่วงเดิมของแถวนั้น แล้วอนุญาตแก้ไขเฉพาะส่วนที่ไม่กระทบเดือนที่ invoice ไปแล้ว การเปลี่ยนจำนวนเงินเริ่ม
เดือนใหม่ทำเป็น **2 การเรียก** ที่มีอยู่แล้วในระบบ (ไม่ต้องมี API พิเศษ):
1. **Update** แถวเดิม — คง `name`/`amount`/`type` เดิมทั้งหมด แค่ลด `endMonth` ลงมาไม่เกิน (ไม่ต่ำกว่า)
   `lockedUntilMonth` (เช่น เดิม ม.ค.–มิ.ย. → เหลือ ม.ค.–เม.ย.)
2. **Create** แถวใหม่ — ชื่อเดียวกัน จำนวนเงินใหม่ เริ่มเดือนถัดจากที่แถวเดิมจบ (เช่น พ.ค.–มิ.ย.) — ผ่านเงื่อนไข
   overlap check ข้อ 4.2 ได้เองเพราะช่วงเวลาไม่ทับกับแถวเดิมที่ถูกย่อไปแล้ว

ไม่ต้องมี "split button"/endpoint พิเศษ — Settings UI แค่เรียก update แล้ว create ต่อกัน 2 ครั้ง (ดู 5.4)

### 5.2 `AdjustmentEditableGuardService`

```ts
// server/billing/domain/services/adjustmentEditableGuard.service.ts
export class AdjustmentEditableGuardService {
    constructor(private readonly billingCycleRepository: IBillingCycleRepository) {}

    // คืน YYYY-MM ล่าสุดใน [startMonth, endMonth] ที่มี BillingCycle อยู่แล้ว (DRAFT รวมด้วย ตาม policy ข้อ 5)
    // คืน null ถ้าไม่มีเดือนไหนถูก invoice เลย (แก้/ลบได้อิสระเต็มที่)
    public async findLockedUntilMonth(workSpaceId: string, startMonth: string, endMonth: string): Promise<string | null> {
        return this.billingCycleRepository.findLatestCycleMonthInPeriod(workSpaceId, startMonth, endMonth);
    }

    // ใช้กับ Create — ห้ามสร้างแถวใหม่ที่ period คาบเกี่ยวเดือนที่ invoice ไปแล้วเลย (ต้องไปเพิ่มผ่าน Edit Invoice แทน — ดูข้อ 7)
    public async assertCreatable(workSpaceId: string, startMonth: string, endMonth: string): Promise<void> {
        const lockedUntil = await this.findLockedUntilMonth(workSpaceId, startMonth, endMonth);
        if (lockedUntil !== null) throw new AdjustmentBillingCycleLockedError();
    }

    // ใช้กับ Update — อนุญาตเฉพาะการ "ย่อ endMonth ลงมา" โดยไม่แตะ name/amount/type/startMonth เดิม
    public async assertUpdatable(
        workSpaceId: string,
        current: {startMonth: string; endMonth: string; name: string; amount: number; type: string},
        next: {startMonth: string; endMonth: string; name: string; amount: number; type: string},
    ): Promise<void> {
        const lockedUntil = await this.findLockedUntilMonth(workSpaceId, current.startMonth, current.endMonth);
        if (lockedUntil === null) return; // ยังไม่มีเดือนไหนถูก invoice เลย — แก้อะไรก็ได้อิสระ

        const identityUnchanged = next.name === current.name && next.amount === current.amount && next.type === current.type;
        const startUnchanged = next.startMonth === current.startMonth;
        const endNotBelowLocked = next.endMonth >= lockedUntil; // ห้ามย่อจนต่ำกว่าเดือนที่ invoice ไปแล้ว (จะลบข้อมูลย้อนหลัง)

        if (!identityUnchanged || !startUnchanged || !endNotBelowLocked) {
            throw new AdjustmentBillingCycleLockedError();
        }
    }

    // ใช้กับ Delete — ลบได้เฉพาะแถวที่ยังไม่มีเดือนไหนถูก invoice เลยเท่านั้น
    public async assertDeletable(workSpaceId: string, startMonth: string, endMonth: string): Promise<void> {
        const lockedUntil = await this.findLockedUntilMonth(workSpaceId, startMonth, endMonth);
        if (lockedUntil !== null) throw new AdjustmentBillingCycleLockedError();
    }
}
```

ไม่ต้องมี cross-domain contract (`IBillingCycleUpdateRepository` แบบ meter) เพราะ `Adjustment` อยู่ domain
เดียวกับ `BillingCycle`/`Invoice` อยู่แล้ว — ใช้ `IBillingCycleRepository` ตรงได้เลย

**Method ใหม่ที่ต้องเพิ่มใน `IBillingCycleRepository`** (แทนที่ `existsCycleInPeriod` แบบ boolean เดิม —
ต้องรู้ "เดือนไหน" ไม่ใช่แค่ "มีไหม" เพื่อคำนวณ `lockedUntilMonth`):

```ts
findLatestCycleMonthInPeriod(workSpaceId: string, startMonth: string, endMonth: string): Promise<string | null>;
```

```ts
// BillingCyclePrismaRepository
public async findLatestCycleMonthInPeriod(workSpaceId: string, startMonth: string, endMonth: string): Promise<string | null> {
    const cycles = await this.client.billingCycle.findMany({
        where: {workSpaceId, deletedAt: null},
        select: {cycleMonth: true, cycleYear: true},
    });
    const matches = cycles
        .map((c) => `${c.cycleYear}-${String(c.cycleMonth).padStart(2, '0')}`)
        .filter((ym) => ym >= startMonth && ym <= endMonth);
    if (matches.length === 0) return null;
    return matches.sort().at(-1)!;
}
```

> **เกณฑ์ lock เดียวกับ METER ล่าสุด (12 Jul 2026 policy):** มี `BillingCycle` อยู่ในช่วงนั้น**ไม่ว่าสถานะไหน**
> (`DRAFT`/`PUBLISHED`/`PAID`) ก็นับเป็น "ถูก invoice แล้ว" สำหรับเดือนนั้น ไม่ใช่แค่ `PUBLISHED`/`PAID`

### 5.3 Wire เข้า orchestrator ทั้ง 3 ตัว

- `AdjustmentCreateOrchestrator` — เรียก `assertCreatable(workSpaceId, command.startMonth, command.endMonth)`
  ก่อน `findOverlapping()` เดิม
- `AdjustmentUpdateOrchestrator` — โหลดแถวเดิมก่อน แล้วเรียก `assertUpdatable(workSpaceId, existing, command)`
  (ต้องรู้ค่าปัจจุบันของแถวเพื่อเทียบ identity/period ตามข้อ 5.2)
- `AdjustmentDeleteOrchestrator` — โหลดแถวก่อนลบเพื่อรู้ `startMonth`/`endMonth` แล้วเรียก
  `assertDeletable(workSpaceId, existing.startMonth, existing.endMonth)`

### 5.4 Frontend `/settings/adjustment`

Mirror `MeterRecordAlerts`/`isBillingLocked` pattern ของ `/meter-record` แต่ต้องรองรับ partial lock:
- โหลด `lockedUntilMonth` ต่อแถว (action ใหม่ เช่น `adjustmentLockedUntilAction` ที่ wrap
  `findLockedUntilMonth`) เพื่อแสดงผลต่างกัน:
  - `lockedUntilMonth === null` → แก้ไข/ลบได้ปกติทุกอย่าง
  - `lockedUntilMonth !== null` → disable ช่อง `name`/`amount`/`type`/`startMonth`, ปุ่มลบ; เหลือแค่ช่อง
    `endMonth` ที่แก้ได้ (จำกัดค่าต่ำสุด = `lockedUntilMonth`) พร้อมปุ่ม "สร้างรายการใหม่ต่อจากนี้" ที่ prefill
    ฟอร์ม create ด้วย `name` เดิม + `startMonth` = เดือนถัดจาก `endMonth` ที่เพิ่งย่อ (workflow 2-step ของ 5.1
    ทำเป็น guided flow เดียวในหน้า UI ไม่ต้องให้ผู้ใช้คำนวณเดือนเอง)
  - ข้อความอธิบายลิงก์ไปหน้า Billing → Edit Invoice สำหรับกรณีต้องแก้ค่าของเดือนที่ invoice ไปแล้วจริงๆ

## 6. Billing Generation — เปลี่ยน query filter จาก `appliedAt` เป็น `startMonth`/`endMonth`

`billingCycle.prisma.repository.ts` ทั้ง 3 method (`fetchGenerationDataForRoom`/`fetchGenerationData`/
`fetchGenerationDataForRooms`) เปลี่ยนจาก:

```ts
this.client.adjustment.findMany({
    where: {roomId, isActive: true, deletedAt: null, appliedAt: {gte: startDate, lt: endDate}},
})
```

เป็น:

```ts
const ym = `${year}-${String(month).padStart(2, '0')}`;
this.client.adjustment.findMany({
    where: {roomId, isActive: true, deletedAt: null, startMonth: {lte: ym}, endMonth: {gte: ym}},
})
```

## 7. Audit Trail Strategy — `AdjustmentInvoiceReviseStrategy` + Create/Delete Support

> **ขยาย scope จากดราฟต์แรก (Decision #4):** `InvoiceItemReviseOrchestrator`/`EditInvoiceDialog` เดิมรองรับ
> แค่ "แก้ item ที่มีอยู่แล้ว" (`revise`) เท่านั้น — เมื่อ Settings ถูกล็อกตามข้อ 5 แล้ว ผู้ใช้ต้องมีทาง
> **เพิ่ม**/**ลบ** adjustment บนบิลที่ generate ไปแล้วด้วย ไม่งั้นจะติดล็อกโดยไม่มีทางแก้ไขเลยในบางกรณี (เช่น
> ลืมใส่ส่วนลดตอน generate, หรือใส่ผิดต้องการลบทิ้ง) — จุดนี้คือการเปลี่ยนแปลงที่ใหญ่ที่สุดของแผนนี้เทียบกับ
> METER เดิมที่รองรับแค่ revise

### 7.1 DTO ใหม่ — เพิ่ม operation discriminator (`invoiceItemRevise.dto.ts`)

```ts
export const AdjustmentReviseInputSchema = z.object({
    name: z.string().min(1, MessageKeyMap.validate.required),
    amount: DecimalInputSchema,
    type: AdjustmentTypeSchema, // 'DISCOUNT' | 'SURCHARGE'
});
export type AdjustmentReviseInput = z.infer<typeof AdjustmentReviseInputSchema>;

// แก้ Gap #1.3 — input รับได้ทุก shape ที่ระดับบน แต่ละ strategy validate เอง
// เพิ่ม op เพื่อรองรับ create/delete — update/delete ยังไม่ต้องส่ง category (derive จาก InvoiceItem ที่โหลดมา
// เหมือนเดิม) create ต้องส่ง category เพราะยังไม่มี InvoiceItem ให้ derive จาก
const InvoiceItemReviseItemSchema = z.discriminatedUnion('op', [
    z.object({op: z.literal('update'), invoiceItemId: z.string().min(1), input: z.unknown()}),
    z.object({op: z.literal('delete'), invoiceItemId: z.string().min(1)}),
    z.object({op: z.literal('create'), category: ItemCategorySchema, input: z.unknown()}),
]);

export const InvoiceItemReviseSchema = z.object({
    invoiceId: z.string().min(1, MessageKeyMap.validate.required),
    reason: z.string().min(1, MessageKeyMap.validate.required),
    items: z.array(InvoiceItemReviseItemSchema).min(1),
});
```

### 7.2 Strategy interface ขยายเพิ่ม `create()`/`delete()` (`invoiceItemRevise.strategy.ts`)

```ts
export interface IInvoiceItemReviseStrategy {
    revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult>;

    // optional — category ที่ยังไม่รองรับ create/delete (เช่น METER ตอนนี้) ไม่ต้อง implement, orchestrator
    // throw AdjustmentReviseUnsupportedOperationError (ชื่อ generic ใช้ร่วมทุก category) ถ้าไม่มี method นี้
    create?(roomId: string, input: unknown, ctx: ReviseContext): Promise<{name: string; amount: number; sourceId?: string | null}>;
    deactivateSource?(sourceId: string, ctx: ReviseContext): Promise<void>;
}
```

`MeterInvoiceReviseStrategy` **ไม่ implement** `create`/`deactivateSource` (ยังไม่มี requirement ให้เพิ่ม/ลบ
มิเตอร์ผ่าน Edit Invoice ตอนนี้ — เฉพาะ revise เหมือนเดิม) `AdjustmentInvoiceReviseStrategy` implement ครบ
ทั้ง 3

### 7.3 Repository methods ใหม่ (`IAdjustmentRepository`)

```ts
reviseCorrection(command: {
    previousSourceId: string; name: string; amount: number; type: AdjustmentType;
    actorId: string; workSpaceId: string;
}): Promise<{sourceId: string; amount: number}>;

// สำหรับ op: 'create' — สร้างแถวใหม่ scope แค่ 1 เดือน (startMonth = endMonth = เดือนของ invoice ที่กำลังแก้)
// ไม่ผ่าน findOverlapping/uniqueness check แบบ Settings ปกติ เพราะสร้างผ่าน Edit Invoice โดยตรง มี invoiceId
// เป็น context อยู่แล้ว
createForInvoice(command: {
    roomId: string; name: string; amount: number; type: AdjustmentType; cycleMonth: string /* YYYY-MM */;
    actorId: string; workSpaceId: string;
}): Promise<{sourceId: string; amount: number}>;

// สำหรับ op: 'delete' — ปิด source เพื่อไม่ให้โผล่ซ้ำถ้ามีการ regenerate ในอนาคต
deactivateSource(sourceId: string, workSpaceId: string): Promise<void>;
```

`reviseCorrection()`/`createForInvoice()`/`deactivateSource()` ทั้ง 3 **ไม่เปิด `$transaction` เอง** (รับ
`tx` จาก UoW ของ caller เหมือน Meter) `reviseCorrection()` mirror `MeterRecordPrismaRepository
.reviseCorrection()` เป๊ะๆ (soft-replace, คง `startMonth`/`endMonth` เดิม แก้แค่ `name`/`amount`/`type`)

**Amount sign:** เหมือนเดิม — `DISCOUNT` แปลงเป็นลบก่อนคืน `amount` ให้ orchestrator ใช้ตรง (ทั้ง revise และ
create)

### 7.4 Strategy

```ts
// server/billing/applications/invoice-item-revise/strategies/adjustmentRevise.strategy.ts
export class AdjustmentInvoiceReviseStrategy implements IInvoiceItemReviseStrategy {
    constructor(private readonly adjustmentRepository: IAdjustmentRepository) {}

    public async revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult> {
        if (!item.sourceId) throw new Error('InvoiceItem is missing sourceId required for adjustment revise');
        const parsed = AdjustmentReviseInputSchema.parse(input);
        const result = await this.adjustmentRepository.reviseCorrection({
            previousSourceId: item.sourceId,
            name: parsed.name,
            amount: parsed.type === 'DISCOUNT' ? -parsed.amount : parsed.amount,
            type: parsed.type,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });
        return {mode: 'computed', amount: result.amount, sourceId: result.sourceId};
    }

    public async create(roomId: string, input: unknown, ctx: ReviseContext & {cycleMonth: string}) {
        const parsed = AdjustmentReviseInputSchema.parse(input);
        const result = await this.adjustmentRepository.createForInvoice({
            roomId,
            name: parsed.name,
            amount: parsed.type === 'DISCOUNT' ? -parsed.amount : parsed.amount,
            type: parsed.type,
            cycleMonth: ctx.cycleMonth,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });
        return {name: parsed.name, amount: result.amount, sourceId: result.sourceId};
    }

    public async deactivateSource(sourceId: string, ctx: ReviseContext) {
        await this.adjustmentRepository.deactivateSource(sourceId, ctx.workSpaceId);
    }
}
```

### 7.5 `InvoiceItemReviseOrchestrator.execute()` — เพิ่ม branch ตาม `op`

```ts
for (const itemCommand of command.items) {
    if (itemCommand.op === 'update') {
        const item = invoice.items?.find((i) => i.id === itemCommand.invoiceItemId && i.isActive);
        if (!item) throw new InvoiceItemNotFoundError();
        const strategy = this.strategies[item.category];
        if (!strategy) throw new InvoiceItemReviseUnsupportedCategoryError();
        const result = await strategy.revise(item, itemCommand.input, ctx);
        if (result.mode !== 'computed') throw new Error('mode: delegated is not supported in batch invoice item revise yet');
        updateResults.push({itemId: item.id!, amount: result.amount, sourceId: result.sourceId ?? null});
    }
    if (itemCommand.op === 'delete') {
        const item = invoice.items?.find((i) => i.id === itemCommand.invoiceItemId && i.isActive);
        if (!item) throw new InvoiceItemNotFoundError();
        const strategy = this.strategies[item.category];
        if (strategy?.deactivateSource && item.sourceId) await strategy.deactivateSource(item.sourceId, ctx);
        deleteItemIds.push(item.id!); // orchestrator จะ isActive=false ตัวนี้ตรงๆ ไม่ต้องสร้างแถวแทนที่
    }
    if (itemCommand.op === 'create') {
        const strategy = this.strategies[itemCommand.category];
        if (!strategy?.create) throw new InvoiceItemReviseUnsupportedCategoryError();
        const result = await strategy.create(invoice.roomId, itemCommand.input, {...ctx, cycleMonth});
        createResults.push({name: result.name, category: itemCommand.category, amount: result.amount, sourceId: result.sourceId ?? null});
    }
}
```

`reviseItems()` ของ `IInvoiceRepository` ต้องขยายรับทั้ง 3 ประเภทผลลัพธ์ (`updateResults`/`deleteItemIds`/
`createResults`) แล้ว recalc `grandTotal`/`totalAmount` **ครั้งเดียว** จากผลรวมทุกอย่าง — เหมือนเดิมที่ soft-
replace `update`, เพิ่ม isActive=false ตรงๆ ไม่มีแถวแทนที่สำหรับ `delete`, และสร้างแถวใหม่ (ไม่มี referenceId
เดิม, `reason` เป็นค่าใหม่เช่น `REASON_ADDED`) สำหรับ `create`

### 7.6 `AdjustmentPrismaRepository` — แก้ constructor เป็น `PrismaClientLike`

เหมือนที่ `InvoicePrismaRepository` โดนแก้ไปแล้วตอนทำ METER — เปลี่ยนจาก `PrismaClient` เป็น
`PrismaClient | ITransactionClient` **แต่ไม่ต้องแตะ `update()`/`create()`/`softDelete()` เดิมเลย** (method
เหล่านั้นยังถูกเรียกผ่าน instance ที่ผูกกับ `prisma` singleton จาก `adjustment.container.ts` ตามปกติ)
`reviseCorrection()`/`createForInvoice()`/`deactivateSource()` (method ใหม่ข้อ 7.3) เท่านั้นที่ไม่เปิด
`$transaction` เอง เพราะถูกเรียกเฉพาะผ่าน instance ที่สร้างจาก `tx` ของ UoW — **สอง instance คนละ client กัน
คนละที่เรียก** ไม่ชนกัน

### 7.7 Wiring — `invoice.container.ts`

```ts
const invoiceItemReviseOrchestratorFactory = (tx: ITransactionClient): InvoiceItemReviseOrchestrator => {
    const txInvoiceRepository = new InvoicePrismaRepository(tx);
    const txMeterRecordReviseRepository = new MeterRecordPrismaRepository(tx);
    const txAdjustmentRepository = new AdjustmentPrismaRepository(tx); // ← ใหม่ — same-domain, ไม่ต้อง cross-domain contract
    const meterInvoiceReviseStrategy = new MeterInvoiceReviseStrategy(txMeterRecordReviseRepository);
    const adjustmentInvoiceReviseStrategy = new AdjustmentInvoiceReviseStrategy(txAdjustmentRepository); // ← ใหม่
    return new InvoiceItemReviseOrchestrator(txInvoiceRepository, {
        UTILITY: meterInvoiceReviseStrategy,
        ADJUSTMENT: adjustmentInvoiceReviseStrategy, // ← ใหม่
    });
};
```

`InvoiceItemReviseUseCase` ไม่ต้องแก้ (ยังคง wrap ด้วย UoW เหมือนเดิม) — เฉพาะ `execute()` ของ orchestrator
(7.5) และ `reviseItems()` ของ repository ที่ต้องขยาย signature รับ 3 ผลลัพธ์แทน 1

## 8. Roadmap / ลำดับ Implementation (หลัง approve)

1. **Schema + Migration** — เพิ่ม `startMonth`/`endMonth` แบบ nullable → backfill จาก `appliedAt` → alter
   เป็น NOT NULL + default → **drop `appliedAt`** (3 ขั้นตามข้อ 3.2, `make migrate-dev
   name=adjustment_period_range`, ผู้ใช้รันเอง)
2. **Domain** — `AdjustmentProps`/`AdjustmentEntity` เพิ่ม field (ลบ `appliedAt` getter ออกด้วย),
   `AdjustmentSchema` เพิ่ม `YearMonthSchema` + `.refine()`, errors ใหม่ (`AdjustmentPeriodOverlapError`,
   `AdjustmentBillingCycleLockedError`)
3. **Repository** — `findOverlapping()` ใน `AdjustmentPrismaRepository`; `reviseCorrection()`/
   `createForInvoice()`/`deactivateSource()` ใน `AdjustmentPrismaRepository` (constructor →
   `PrismaClientLike`); `findLatestCycleMonthInPeriod()` ใน `BillingCyclePrismaRepository`/
   `IBillingCycleRepository`
4. **Guard** — `AdjustmentEditableGuardService` ใหม่ (`assertCreatable`/`assertUpdatable`/
   `assertDeletable` ตามข้อ 5.2), wire เข้า create/update/delete orchestrator ทั้ง 3 (ข้อ 5.3)
5. **Generation query** — เปลี่ยน `fetchGenerationData*` 3 จุดจาก `appliedAt` filter เป็น `startMonth`/
   `endMonth` range overlap
6. **Invoice Revise (core)** — แก้ DTO gap: `items` เปลี่ยนเป็น discriminated union ตาม `op`
   (`update`/`delete`/`create`), validate ใน strategy แต่ละตัว (รวม `MeterInvoiceReviseStrategy` เดิมที่
   ต้องเปลี่ยนจาก cast เป็น `.parse()` ด้วย), ขยาย `IInvoiceItemReviseStrategy` เพิ่ม `create?()`/
   `deactivateSource?()`, ขยาย `InvoiceItemReviseOrchestrator.execute()` ให้ branch ตาม `op` (ข้อ 7.5),
   ขยาย `IInvoiceRepository.reviseItems()` รับ 3 ผลลัพธ์
7. **Invoice Revise (adjustment)** — เพิ่ม `AdjustmentReviseInputSchema`/`AdjustmentInvoiceReviseStrategy`
   (implement ครบ 3 method), wire เข้า `invoice.container.ts`
8. **Frontend** — `/settings/adjustment` เพิ่ม input `startMonth`/`endMonth`, split-aware lock UI (ข้อ
   5.4 — โหลด `lockedUntilMonth`, disable field ตามเงื่อนไข, ปุ่ม "สร้างรายการใหม่ต่อจากนี้"); `EditInvoiceDialog`
   เพิ่มรองรับ `ADJUSTMENT` item ทั้ง update/create/delete (ปุ่มเพิ่มรายการใหม่ + ปุ่มลบต่อรายการ)
9. **Tests** — unit: entity/DTO period validation, guard service spec (`assertCreatable`/
   `assertUpdatable`/`assertDeletable` ครบ border case ข้อ 5.1), overlap repository spec, strategy spec
   (`revise`/`create`/`deactivateSource`), orchestrator spec เพิ่ม test สำหรับ multi-category batch
   (`UTILITY` update + `ADJUSTMENT` create/delete ในคำขอเดียว)
10. **Docs** — อัปเดต roadmap status ใน `plan-adjust-invoice.md` (mark ข้อ 2 ADJUSTMENT ว่า implement แล้ว)

## 9. Decisions Recap (คุยแล้ว 12 Jul 2026 — ไม่ใช่ Open Question อีกต่อไป)

| # | หัวข้อ | ตัดสินใจ |
|---|---|---|
| 1 | Overlap scope | เช็คเฉพาะ `(roomId, name)` เดียวกัน — คนละชื่อซ้อนทับเดือนกันได้ปกติ |
| 2 | Partial-period lock | **Split-aware** (ข้อ 5) — ไม่ใช่ whole-record lock แบบ METER ตรงๆ |
| 3 | `appliedAt` | ลบออกจาก schema เลย (ข้อ 3.2/3.3) |
| 4 | Create/Delete บน Edit Invoice | รองรับ — ขยาย `InvoiceItemReviseOrchestrator` ให้มี `op: create/update/delete` (ข้อ 7) |
| 5 | Lock threshold | ตาม policy METER ล่าสุด — `DRAFT` ล็อกด้วย |

**ยังเหลือรายละเอียดเล็กๆ ที่ตัดสินใจระหว่าง implement ได้ (ไม่ block การเริ่มงาน):**
- ชื่อ constant `REASON_ADDED`/ข้อความ reason ที่แน่นอนสำหรับ item ที่สร้างผ่าน `op: 'create'`
- UI ที่แน่นอนของปุ่ม "สร้างรายการใหม่ต่อจากนี้" ใน `/settings/adjustment` (auto-fill ครบไหม หรือแค่ prefill
  บางฟิลด์)

---

พร้อม implement ตาม roadmap ข้อ 8 (บนเอกสารนี้เอง เลขข้อ 8 = roadmap section)
