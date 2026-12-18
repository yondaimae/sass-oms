# Implement Audit Trail — Invoice

## Overview

`InvoiceItem` ใน Prisma schema มีฟิลด์ audit trail อยู่แล้ว (`isActive`, `reason`, `referenceId`) แต่โค้ดปัจจุบันยังไม่เขียน/อ่านฟิลด์เหล่านี้เลย  
Feature นี้คือการ **wire** ฟิลด์เหล่านั้นเข้ากับทุก layer ที่เกี่ยวข้อง และเปลี่ยน `updateBillingCycle` จาก in-place update → soft-replace เพื่อให้ประวัติ item ถูกเก็บไว้สมบูรณ์

---

## Part 1 — Effect Point Analysis

### Reason Constants

```ts
const REASON_INITIAL    = 'บันทึกประจำเดือน'; // สร้างครั้งแรก
const REASON_CORRECTION = 'แก้ไขข้อมูล';      // แก้ไขภายหลัง
```

### สรุป Pattern ที่ต้องการ

```
สร้างใหม่  : isActive = true,  reason = REASON_INITIAL,    referenceId = null
อัปเดต (meter) :
  - item เก่า → isActive = false  (ไม่แก้ reason/referenceId ของ item เก่า)
  - item ใหม่  → isActive = true,  reason = REASON_CORRECTION,  referenceId = previousItem.id
```

`referenceId` ของ item ใหม่ **ชี้ไปยัง item เก่า** (previous item id) — เป็น linked-list ของประวัติการแก้ไข  
`grandTotal` ของ Invoice คำนวณจาก **เฉพาะ `isActive = true`** เท่านั้น

---

### EP-1 · `domain/entities/invoiceItem.entity.ts`

**ปัญหา:** `InvoiceItemProps` ไม่มีฟิลด์ `isActive`, `reason`, `referenceId`

```ts
// ก่อน
export interface InvoiceItemProps {
    id?: string;
    invoiceId?: string;
    name: string;
    amount: number;
    category: ItemCategory;
    sourceId?: string | null;
    createdAt?: Date;
}

// หลัง — เพิ่ม 3 ฟิลด์
export interface InvoiceItemProps {
    id?: string;
    invoiceId?: string;
    name: string;
    amount: number;
    category: ItemCategory;
    sourceId?: string | null;
    isActive?: boolean;        // ← เพิ่ม
    reason?: string;           // ← เพิ่ม
    referenceId?: string | null; // ← เพิ่ม
    createdAt?: Date;
}
```

**Impact:** ทุกที่ที่ใช้ `InvoiceItemProps` จะต้อง pass ฟิลด์เหล่านี้ด้วย

---

### EP-2 · `domain/services/billingCalculation.service.ts`

**ปัญหา:** `calculateForRoom()` สร้าง `InvoiceItemProps[]` โดยไม่ set `isActive` / `reason`

```ts
const REASON_INITIAL = 'บันทึกประจำเดือน';

// ก่อน — items ทุกตัวไม่มี isActive, reason
items.push({ name: 'ค่าเช่าห้อง', amount: room.baseRent, category: 'BASE_RENT' });

// หลัง — ทุก item ใช้ REASON_INITIAL เหมือนกัน (สร้างครั้งแรก)
items.push({
    name: 'ค่าเช่าห้อง',
    amount: room.baseRent,
    category: 'BASE_RENT',
    isActive: true,
    reason: REASON_INITIAL,
});
```

**Items ทุก category** (`BASE_RENT`, `UTILITY`, `SUBSCRIPTION`, `COMMON_EXPENSE`, `ADJUSTMENT`, `SPECIAL_CHARGE`) ใช้ `isActive: true` + `reason: REASON_INITIAL` เหมือนกันทั้งหมด

---

### EP-3 · `infrastructure/prisma/billingCycle.prisma.repository.ts` — `appendInvoicesToCycle`

**ปัญหา:** ไม่ส่ง `isActive`, `reason`, `referenceId` ตอน create InvoiceItem

```ts
// ก่อน
const items = invoice.items.map((item) => ({
    name: item.name, amount: item.amount,
    category: item.category, sourceId: item.sourceId,
}));

// หลัง — item จาก BillingCalculationService มี isActive/reason ครบแล้ว (EP-2)
const items = invoice.items.map((item) => ({
    name: item.name, amount: item.amount,
    category: item.category, sourceId: item.sourceId,
    isActive: item.isActive ?? true,
    reason: item.reason ?? 'บันทึกประจำเดือน',
    referenceId: item.referenceId ?? null,
}));
```

---

### EP-4 · `infrastructure/prisma/billingCycle.prisma.repository.ts` — `updateBillingCycle` ⚠️ CORE CHANGE

**ปัญหา:** ปัจจุบัน update in-place ทำให้ข้อมูลเดิมหาย ไม่มี audit trail

**เดิม (in-place update):**
```ts
if (existingItem) {
    await tx.invoiceItem.update({
        where: { id: existingItem.id },
        data: { amount: item.amount, category: ..., sourceId: ... },
    });
}
```

**ใหม่ (soft-replace):**
```ts
const REASON_CORRECTION = 'แก้ไขข้อมูล';

if (existingItem && existingItem.isActive) {
    // 1. deactivate item เก่า (ไม่แก้ reason/referenceId ของ item เก่า)
    await tx.invoiceItem.update({
        where: { id: existingItem.id },
        data: { isActive: false },
    });
    // 2. สร้าง item ใหม่ — referenceId ชี้ไปยัง previousItem.id
    await tx.invoiceItem.create({
        data: {
            invoiceId: invoice.id,
            name: item.name,
            amount: item.amount,
            category: item.category as ItemCategory,
            sourceId: item.sourceId,
            isActive: true,
            reason: REASON_CORRECTION,
            referenceId: existingItem.id, // ← ชี้ไปยัง item เก่า (previous item)
        },
    });
}
```

**grandTotal ต้องคำนวณเฉพาะ `isActive = true`:**
```ts
// ก่อน
const invoiceItems = await tx.invoiceItem.findMany({ where: { invoiceId: invoice.id } });

// หลัง
const invoiceItems = await tx.invoiceItem.findMany({
    where: { invoiceId: invoice.id, isActive: true },
});
```

---

### EP-5 · `infrastructure/prisma/billingCycle.prisma.repository.ts` — `toDomain`

**ปัญหา:** map InvoiceItem → `InvoiceItemProps` ไม่ include `isActive`, `reason`, `referenceId`

```ts
// ก่อน
items: invoice.items.map((item): InvoiceItemProps => ({
    id: item.id, invoiceId: item.invoiceId,
    name: item.name, amount: item.amount.toNumber(),
    category: item.category, sourceId: item.sourceId, createdAt: item.createdAt,
}))

// หลัง
items: invoice.items.map((item): InvoiceItemProps => ({
    id: item.id, invoiceId: item.invoiceId,
    name: item.name, amount: item.amount.toNumber(),
    category: item.category, sourceId: item.sourceId,
    isActive: item.isActive,       // ← เพิ่ม
    reason: item.reason,           // ← เพิ่ม
    referenceId: item.referenceId, // ← เพิ่ม
    createdAt: item.createdAt,
}))
```

---

### EP-6 · `infrastructure/prisma/invoice.prisma.repository.ts` — `createSingle`

**ปัญหา:** ไม่ส่ง `isActive`, `reason`, `referenceId` ตอน create

```ts
// ก่อน
create: items.map((item) => ({
    name: item.name, amount: item.amount,
    category: item.category, sourceId: item.sourceId,
}))

// หลัง
create: items.map((item) => ({
    name: item.name, amount: item.amount,
    category: item.category, sourceId: item.sourceId,
    isActive: item.isActive ?? true,
    reason: item.reason ?? 'บันทึกประจำเดือน',
    referenceId: item.referenceId ?? null,
}))
```

---

### EP-7 · `infrastructure/prisma/invoice.prisma.repository.ts` — `toDomain`

**ปัญหา:** เหมือน EP-5 — map ไม่ครบ

```ts
// เพิ่ม 3 ฟิลด์ใน toDomain ของ InvoicePrismaRepository
isActive: item.isActive,
reason: item.reason,
referenceId: item.referenceId,
```

---

### EP-8 · `server/meter/domain/events/meterRecordSaved.event.ts`

**ปัญหา:** `MeterRecordSavedItem` ไม่มี `referenceId` → handler ไม่รู้ว่า MeterReading นี้มี id อะไร

```ts
// ก่อน
export interface MeterRecordSavedItem {
    roomId: string;
    name: string;
    amount: number;
    sourceId: string;
}

// หลัง — เพิ่ม referenceId
export interface MeterRecordSavedItem {
    roomId: string;
    name: string;
    amount: number;
    sourceId: string;
    referenceId?: string | null; // ← MeterReading.id ที่ trigger การเปลี่ยนแปลง
}
```

**Impact:** ต้องตามไปแก้ตรงที่ emit event (Meter domain) ด้วย

---

### EP-9 · `applications/billing-cycle-update/billingCycleUpdateOnMeterSaved.handler.ts`

**ปัญหา:** map item จาก event ไม่ pass `referenceId`

```ts
// ก่อน
const items = event.items.map((item) => ({
    roomId: item.roomId, name: item.name,
    amount: item.amount, category: 'UTILITY' as const,
    sourceId: item.sourceId,
}));

// หลัง
const items = event.items.map((item) => ({
    roomId: item.roomId, name: item.name,
    amount: item.amount, category: 'UTILITY' as const,
    sourceId: item.sourceId,
    referenceId: item.referenceId ?? null, // ← pass ผ่านไปยัง repository
}));
```

---

### EP-10 · `domain/repositories/billingCycle.repository.ts` — interface `updateBillingCycle`

**ปัญหา:** signature ปัจจุบันไม่มี `referenceId` ใน item type

```ts
// ก่อน
updateBillingCycle(
    workSpaceId: string,
    items: { roomId: string; name: string; amount: number; category: string; sourceId: string | null }[],
    cycleMonth: number,
    cycleYear: number,
): Promise<BillingCycleEntity | null>;

// หลัง
updateBillingCycle(
    workSpaceId: string,
    items: {
        roomId: string; name: string; amount: number;
        category: string; sourceId: string | null;
        referenceId?: string | null; // ← เพิ่ม
    }[],
    cycleMonth: number,
    cycleYear: number,
): Promise<BillingCycleEntity | null>;
```

---

## Part 1 — Summary Table

| # | ไฟล์ | การเปลี่ยนแปลง | ความสำคัญ |
|---|------|----------------|----------|
| EP-1 | `domain/entities/invoiceItem.entity.ts` | เพิ่ม `isActive`, `reason`, `referenceId` ใน `InvoiceItemProps` | Required |
| EP-2 | `domain/services/billingCalculation.service.ts` | set `isActive: true`, `reason` ทุก item | Required |
| EP-3 | `billingCycle.prisma.repository.ts` → `appendInvoicesToCycle` | pass audit fields ตอน create | Required |
| EP-4 | `billingCycle.prisma.repository.ts` → `updateBillingCycle` | เปลี่ยนเป็น soft-replace + grandTotal filter isActive | **Core** |
| EP-5 | `billingCycle.prisma.repository.ts` → `toDomain` | map 3 ฟิลด์ใหม่ | Required |
| EP-6 | `invoice.prisma.repository.ts` → `createSingle` | pass audit fields ตอน create | Required |
| EP-7 | `invoice.prisma.repository.ts` → `toDomain` | map 3 ฟิลด์ใหม่ | Required |
| EP-8 | `meter/domain/events/meterRecordSaved.event.ts` | เพิ่ม `referenceId` ใน event item | Required |
| EP-9 | `billingCycleUpdateOnMeterSaved.handler.ts` | pass `referenceId` จาก event ไปยัง repository | Required |
| EP-10 | `domain/repositories/billingCycle.repository.ts` | เพิ่ม `referenceId` ใน interface | Required |

---

## Data Flow หลังแก้ไข

```
MeterRecord saved
  → emit MeterRecordSavedEvent { items: [...] }
  → BillingCycleUpdateOnMeterSavedHandler.handle()
  → billingCycleRepository.updateBillingCycle(...)
  → BillingCyclePrismaRepository.updateBillingCycle()
      ├── existingItem → isActive = false  (ไม่แก้ reason/referenceId เดิม)
      └── newItem      → isActive = true,  reason = 'แก้ไขข้อมูล',  referenceId = existingItem.id
      → grandTotal = SUM(isActive = true items only)

History chain (linked-list):
  item-v1 (isActive=false) ← item-v2 (isActive=false, referenceId=v1.id) ← item-v3 (isActive=true, referenceId=v2.id)
```

---

---

## Part 2 — Implementation Outcome

### Implementation Status

| EP | Status | หมายเหตุ |
|---|---|---|
| EP-1 | ✅ Done | เพิ่ม 3 fields ใน `InvoiceItemProps` |
| EP-2 | ✅ Done | ทุก item ใน `BillingCalculationService` ได้ `isActive: true` + `reason: REASON_INITIAL` |
| EP-3 | ✅ Done | `appendInvoicesToCycle` pass audit fields |
| EP-4 | ✅ Done | `updateBillingCycle` เปลี่ยนเป็น soft-replace |
| EP-5 | ✅ Done | `BillingCyclePrismaRepository.toDomain` map ครบ |
| EP-6 | ✅ Done | `InvoicePrismaRepository.createSingle` pass audit fields |
| EP-7 | ✅ Done | `InvoicePrismaRepository.toDomain` map ครบ |
| EP-8 | ❌ Cancelled | `referenceId` ใน event ไม่จำเป็น — repo คำนวณจาก `existingItem.id` เอง |
| EP-9 | ❌ Cancelled | ไม่ต้อง pass `referenceId` จาก handler |
| EP-10 | ❌ Cancelled | interface ไม่ต้องเปลี่ยน |

---

### Files Changed

```
server/billing/domain/entities/
  invoiceItem.entity.ts                         ← EP-1: เพิ่ม isActive, reason, referenceId

server/billing/domain/services/
  billingCalculation.service.ts                 ← EP-2: REASON_INITIAL + audit fields ทุก item

server/billing/infrastructure/prisma/
  billingCycle.prisma.repository.ts             ← EP-3: appendInvoicesToCycle
                                                   EP-4: updateBillingCycle soft-replace
                                                   EP-5: toDomain
  invoice.prisma.repository.ts                  ← EP-6: createSingle
                                                   EP-7: toDomain
```

---

### Test Coverage

**ไฟล์ใหม่:** `server/billing/infrastructure/prisma/billingCycle.updateBillingCycle.spec.ts`

| กลุ่ม | Test Case | สิ่งที่ verify |
|---|---|---|
| no draft cycle | returns null | ไม่เปิด `$transaction` |
| no invoice for room | skips item | ไม่แตะ `invoiceItem.*` |
| soft-replace (active exists) | queries with `isActive: true` | filter ถูก |
| | deactivates old | `update({data: {isActive: false}})` เท่านั้น ไม่แก้ reason/referenceId |
| | creates new with `REASON_CORRECTION` + `referenceId=oldId` | linked-list ถูก |
| | deactivates ก่อน creates | `invocationCallOrder` ตรงลำดับ |
| new item (no active exists) | ไม่ update | `update` ไม่ถูกเรียก |
| | creates with `REASON_INITIAL`, ไม่มี `referenceId` field | field ตรง |
| grandTotal | `findMany` filter `isActive: true` | aggregate จาก active items เท่านั้น |

**ไฟล์แก้ไข (collateral):** `server/billing/applications/billing-cycle-generate/billingCycleGenerate.orchestrator.spec.ts`
- `BASE_COMMAND` เพิ่ม `cycleMonth: 6, cycleYear: 2026` — orchestrator ใช้ทั้ง 2 field แต่ spec ไม่ได้ set
- assertion `persistGeneration` แก้จาก 5 args → 7 args (`..., cycleMonth, cycleYear, invoices`)
- `makeRepo()` เพิ่ม methods ที่หายไปจาก `IBillingCycleRepository` interface

---

### Known Gap — `persistGeneration` ไม่ได้รับการอัปเดต

`persistGeneration` ใน `BillingCyclePrismaRepository` สร้าง `InvoiceItem` เช่นกัน แต่ยังไม่ pass audit fields:

```ts
// billingCycle.prisma.repository.ts:254 — ยังเขียนแบบเดิม
const items = invoice.items.map((item) => ({
    name: item.name,
    amount: item.amount,
    category: item.category,
    sourceId: item.sourceId,
    // ← isActive, reason, referenceId หายไป
}));
```

**ผลกระทบ:** Invoice ที่สร้างผ่าน `BillingCycleGenerate` flow จะมี `isActive = false` (schema default)  
ทำให้ `updateBillingCycle` จะไม่พบ active item และจะสร้าง item ใหม่ด้วย `reason = REASON_INITIAL` แทน `REASON_CORRECTION`

**Action ที่ต้องทำ:** อัปเดต `persistGeneration` ให้ pass `isActive`/`reason`/`referenceId` เหมือนกับ `appendInvoicesToCycle` (EP-3)

---

### ⚠️ Data Migration Warning — Existing Data

**สถานการณ์:** `InvoiceItem` schema มี `isActive Boolean @default(false)` มาตั้งแต่ต้น  
→ ข้อมูลที่มีอยู่ทั้งหมดใน DB มี `isActive = false`

**ผลกระทบ:**
- `updateBillingCycle` filter `isActive: true` → ถ้า meter update trigger → ไม่พบ active item → สร้าง item ใหม่ด้วย `REASON_INITIAL` แทน `REASON_CORRECTION`
- grandTotal recalculation จะนับเฉพาะ item ใหม่ที่เพิ่งสร้าง ไม่นับ item เก่าที่ยังคงอยู่

**Migration ที่ต้องทำก่อน deploy:**

```sql
-- backfill isActive = true สำหรับ item ที่ยัง active (deletedAt IS NULL)
UPDATE "InvoiceItem"
SET "isActive" = true
WHERE "deletedAt" IS NULL
  AND "referenceId" IS NULL;
```

> หมายเหตุ: migration `20260701031316_alter_table_invoice_reference_id` ที่มีอยู่ทำเพียง `ALTER COLUMN "referenceId" DROP NOT NULL` เท่านั้น ยังไม่ได้ backfill `isActive`

---
---

# Part 3 — Audit Trail: CommonExpense / Adjustment / RoomSubscription / SpecialCharge / UtilitySetting

## Overview

ใช้ pattern **เดียวกับ `InvoiceItem` ทุกประการ** (Part 1–2): เพิ่ม `isActive` / `reason` / `referenceId` ที่ตัว
model เอง แล้วเปลี่ยน "update" จาก in-place update → **soft-replace** (deactivate แถวเก่า + สร้างแถวใหม่ที่
`referenceId` ชี้กลับไปแถวเก่า) เพื่อให้ประวัติการแก้ไขทุกครั้งถูกเก็บเป็นแถวจริงใน DB (query ย้อนดูได้โดยตรง ไม่ต้องพึ่ง
`AuditLog` ซึ่งเป็น log แบบ append-only แยกตาราง)

```
สร้างใหม่      : isActive = true,  reason = REASON_INITIAL,    referenceId = null
แก้ไข (update) :
  - แถวเก่า → isActive = false  (ไม่แก้ reason/referenceId ของแถวเก่า)
  - แถวใหม่  → isActive = true,  reason = REASON_CORRECTION,  referenceId = previousRow.id
```

`referenceId` ของแถวใหม่ **ชี้ไปยังแถวเก่า** (previous row id) — เป็น linked-list ของประวัติการแก้ไข เหมือนกับ
`InvoiceItem` เป๊ะ

### ทำไมถึงต่างจากที่เสนอไปรอบแรก

รอบแรกเสนอแค่ wiring `AuditLog.before/after` ให้ครบ (ไม่แก้ schema) เพราะ 5 model นี้มี audit infra กลาง
(`server/logger`) อยู่แล้ว — แต่นั่นให้แค่ "log การเปลี่ยนแปลง" แยกอยู่คนละตาราง ไม่ใช่ "ประวัติของ entity เอง" แบบที่
`InvoiceItem` ทำ (query จากตัวมันเองได้โดยตรง, ไม่หายไปพร้อม log retention) ตาม pattern ที่ต้องการ (เหมือน Part 1)
จึงต้องแก้ schema เพิ่ม field และเปลี่ยนพฤติกรรม update จริง ๆ

---

## Part 3.1 — Effect Point Analysis

### Reason Constants (ใช้ตัวเดียวกับ Part 1 — import จากที่เดียว ไม่ประกาศซ้ำ 6 ที่)

```ts
// server/billing/domain/constants/auditReason.constant.ts  ← ไฟล์ใหม่ ใช้ร่วมกันทั้ง InvoiceItem และ 5 model นี้
export const REASON_INITIAL = 'บันทึกประจำเดือน';
export const REASON_CORRECTION = 'แก้ไขข้อมูล';
```

> Part 1 ประกาศ `REASON_INITIAL`/`REASON_CORRECTION` inline ในแต่ละไฟล์ — เมื่อ pattern เดียวกันถูกใช้ซ้ำกับอีก 5
> model ควร extract ออกมาเป็น constant กลางไฟล์เดียว แล้วย้อนไปแก้ `billingCalculation.service.ts` และ
> `billingCycle.prisma.repository.ts` (Part 1) ให้ import จากตรงนี้แทนด้วย เพื่อไม่ให้ string literal กระจายซ้ำ 7 จุด

### สถานะ field ปัจจุบันของแต่ละ model (ก่อนแก้)

| Model | มี `isActive` แล้วหรือไม่ | มี `reason`/`referenceId` หรือไม่ | Unique constraint ที่ต้องระวัง |
|---|---|---|---|
| `CommonExpense` | ✅ มี (เป็น business toggle "เปิด/ปิดใช้งาน") | ❌ ไม่มี | ไม่มี |
| `RoomSubscription` | ✅ มี (เป็น business toggle) | ❌ ไม่มี | ไม่มี |
| `UtilitySetting` | ✅ มี (เป็น business toggle) | ❌ ไม่มี | ⚠️ `@@unique([workSpaceId, type])` — ชนกับ soft-replace โดยตรง (ดู EP-24) |
| `Adjustment` | ❌ ไม่มีเลย | ❌ ไม่มี | ไม่มี |
| `SpecialCharge` | ❌ ไม่มีเลย | ❌ ไม่มี | ไม่มี |

`CommonExpense`/`RoomSubscription`/`UtilitySetting` มี `isActive` อยู่แล้วแต่ใช้เป็น **business toggle** (ผู้ใช้กด
เปิด/ปิดเองผ่านฟอร์ม) คนละความหมายกับ `isActive` ของ `InvoiceItem` ที่แปลว่า "ยังไม่ถูกแก้ไขทับ" — ดู **Design
Decision** ด้านล่างว่าทำไมสองความหมายนี้รวมกันได้โดยไม่ขัดแย้ง

---

### Design Decision — `isActive` สองความหมายรวมกันได้อย่างไร

Invariant ของ soft-replace: **ทุกครั้งที่มีการ update จะ deactivate แถวก่อนหน้าเสมอ** (ไม่ว่าค่าที่แก้จะเป็นการ
"แก้จำนวนเงิน" หรือแค่ "toggle เปิด/ปิด") ดังนั้นแถวที่ไม่ใช่แถวล่าสุดของ chain จะไม่มีทาง `isActive = true` ได้อีกต่อไป
→ **`isActive = true` แปลว่า "เป็นทั้งแถวล่าสุด (latest version) และเปิดใช้งานอยู่" เสมอ** — ไม่มีทางที่แถวเก่าที่ถูก
แทนที่แล้วจะโผล่มาเป็น `true` ได้ ผลคือ:

- **Query สำหรับคำนวณบิล** (`billingCycle.prisma.repository.ts` ที่ filter `isActive: true` อยู่แล้วสำหรับ
  `CommonExpense`/`RoomSubscription`) **ทำงานถูกต้องโดยไม่ต้องแก้ query** — ได้เฉพาะแถวล่าสุดที่เปิดใช้งานจริง
- **Query สำหรับหน้า List/จัดการ** (ที่ต้องเห็น record ล่าสุดของทุก entity แม้จะถูก toggle ปิดไว้ เพื่อให้กดเปิดกลับได้)
  **ต้องเปลี่ยน** จาก filter `isActive` (ไม่พอ เพราะจะซ่อน record ที่ถูกปิดไว้ไปเลย) → filter "เป็นหัวของ chain"
  แทน คือไม่มีแถวอื่นที่ `referenceId` ชี้มาที่ตัวเอง (ดู EP-23)

---

### EP-18 · Prisma Schema — เพิ่ม `isActive`/`reason`/`referenceId`

```prisma
// prisma/schema/billing.prisma

model CommonExpense {
  // ...เดิม...
  reason      String    @db.Text @default("บันทึกประจำเดือน") // ← เพิ่ม
  referenceId String?                                          // ← เพิ่ม
}

model RoomSubscription {
  // ...เดิม...
  reason      String    @db.Text @default("บันทึกประจำเดือน") // ← เพิ่ม
  referenceId String?                                          // ← เพิ่ม
}

model UtilitySetting {
  // ...เดิม...
  reason      String    @db.Text @default("บันทึกประจำเดือน") // ← เพิ่ม
  referenceId String?                                          // ← เพิ่ม
  // @@unique([workSpaceId, type]) ← ลบทิ้ง (ดู EP-24 สำหรับ partial unique index ทดแทน)
}

model Adjustment {
  // ...เดิม...
  isActive    Boolean   @default(true)                         // ← เพิ่ม (ไม่เคยมีมาก่อน)
  reason      String    @db.Text @default("บันทึกประจำเดือน") // ← เพิ่ม
  referenceId String?                                          // ← เพิ่ม
}

model SpecialCharge {
  // ...เดิม...
  isActive    Boolean   @default(true)                         // ← เพิ่ม (ไม่เคยมีมาก่อน)
  reason      String    @db.Text @default("บันทึกประจำเดือน") // ← เพิ่ม
  referenceId String?                                          // ← เพิ่ม
}
```

> ต่างจาก `InvoiceItem` ที่ตั้ง `isActive Boolean @default(false)` (แล้วเจอปัญหา backfill ใน Part 2) — รอบนี้ตั้ง
> `@default(true)` ตั้งแต่แรกสำหรับ field ที่เพิ่มใหม่ (`Adjustment`, `SpecialCharge`) เพื่อไม่ให้เกิดปัญหาเดียวกัน
> ส่วน `reason` ตั้ง `@default("บันทึกประจำเดือน")` ให้ตรงกับ backfill ที่ต้องทำกับ 3 model ที่มี `isActive` อยู่แล้ว
> (ดู Data Migration Warning ท้ายเอกสาร)

### EP-19 · Domain Entities — เพิ่ม field ใน Props

```ts
// server/billing/domain/entities/adjustment.entity.ts
export interface AdjustmentProps {
    id?: string;
    roomId: string;
    workSpaceId?: string;
    name: string;
    amount: number;
    type: AdjustmentType;
    isActive?: boolean;          // ← เพิ่ม
    reason?: string;             // ← เพิ่ม
    referenceId?: string | null; // ← เพิ่ม
    appliedAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}
```

ทำเหมือนกันกับ `SpecialChargeProps` (เพิ่มทั้ง 3 field) และ `CoreExpenseProps`/`RoomSubscriptionProps`/
`UtilitySettingProps` (เพิ่มแค่ `reason`/`referenceId` เพราะมี `isActive` อยู่แล้ว) พร้อม getter `get reason()`
/`get referenceId()` ตาม pattern เดิมของแต่ละ entity

### EP-20 · Create Orchestrator — set `isActive: true`, `reason: REASON_INITIAL`, `referenceId: null`

```ts
// server/billing/applications/adjustment-create/adjustmentCreate.orchestrator.ts
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";

public async execute(command: AdjustmentCommand): Promise<string> {
    const entity = AdjustmentEntity.create({
        ...command,
        isActive: true,
        reason: REASON_INITIAL,
        referenceId: null,
    });
    const result = await this.adjustmentRepository.create(entity);
    // ...
}
```

ทำเหมือนกันกับอีก 4 model (`common-expense-create`, `room-subscription-create`, `special-charge-create`,
`utility-setting-create`)

### EP-21 · Update Orchestrator + Prisma Repository — soft-replace ⚠️ CORE CHANGE

**เดิม (in-place update, ตัวอย่าง `Adjustment`):**
```ts
async update(command: AdjustmentEntity): Promise<AdjustmentEntity | null> {
    const data = command.toJSON();
    const existing = await this.client.adjustment.findFirst({
        where: {id: data.id, workSpaceId: data.workSpaceId, deletedAt: null},
    });
    if (!existing) return null;
    const targetRoom = await this.client.room.findFirst({
        where: {id: data.roomId, workSpaceId: data.workSpaceId, deletedAt: null},
    });
    if (!targetRoom) return null;

    const updated = await this.client.adjustment.update({
        where: {id: data.id},
        data: this.toPersistence(command),
    });
    return this.toDomain(updated);
}
```

**ใหม่ (soft-replace ภายใน `$transaction` — ตาม pattern "Generation/Aggregation Repository" ใน CLAUDE.md เพราะ
ต้องเขียน 2 แถวพร้อมกันแบบ atomic):**
```ts
import {REASON_CORRECTION} from "@/server/billing/domain/constants/auditReason.constant";

async update(command: AdjustmentEntity): Promise<AdjustmentEntity | null> {
    const data = command.toJSON();
    const existing = await this.client.adjustment.findFirst({
        where: {id: data.id, workSpaceId: data.workSpaceId, isActive: true, deletedAt: null},
    });
    if (!existing) return null;
    const targetRoom = await this.client.room.findFirst({
        where: {id: data.roomId, workSpaceId: data.workSpaceId, deletedAt: null},
    });
    if (!targetRoom) return null;

    const created = await this.client.$transaction(async (tx) => {
        // 1. deactivate แถวเก่า (ไม่แก้ reason/referenceId เดิม)
        await tx.adjustment.update({
            where: {id: existing.id},
            data: {isActive: false},
        });
        // 2. สร้างแถวใหม่ — referenceId ชี้ไปยังแถวเก่า
        return tx.adjustment.create({
            data: {
                ...this.toPersistence(command),
                id: undefined,           // ← ให้ Prisma gen id ใหม่ ไม่ reuse id เดิม
                isActive: true,
                reason: REASON_CORRECTION,
                referenceId: existing.id,
            },
        });
    });
    return this.toDomain(created);
}
```

> **สำคัญ:** แถวใหม่มี **id ใหม่** เสมอ (คนละ id กับแถวที่ถูกแก้ไข) — ต่างจาก in-place update ที่ id เดิมไม่เปลี่ยน
> ผลกระทบต่อ frontend/consumer ดู "Breaking Change" ด้านล่าง

ทำ pattern เดียวกันกับ `RoomSubscription`, `SpecialCharge`, `CommonExpense` ส่วน `UtilitySetting` ดู EP-24
เพิ่มเติม (มี unique constraint ต้องจัดการ)

### EP-22 · Update Orchestrator (Application layer) — ไม่ต้องแก้มาก

Orchestrator เดิมเรียก `repository.update(entity)` อยู่แล้วและ return entity — เพราะ id เปลี่ยนไปตาม EP-21
Orchestrator **ไม่ต้องแก้ logic** เพิ่ม (repository จัดการ soft-replace ภายในให้ทั้งหมด) แต่ผลลัพธ์ที่ return กลับไป
จะมี `id` ใหม่ — usecase ที่ log audit หรือ action ที่ `revalidatePath` ต้องรองรับเคสนี้ (ไม่ผูก id เดิมไว้ที่ไหน)

### EP-23 · List Query — เปลี่ยนจาก filter `isActive` เป็น filter "หัวของ chain"

**ปัญหา:** หน้า List/จัดการต้องเห็น record ล่าสุดของทุก entity (แม้จะถูก toggle ปิดไว้) แต่ต้อง**ไม่เห็นแถวประวัติเก่า**
ที่ถูกแทนที่แล้ว — filter `isActive: true` อย่างเดียวไม่พอ (จะซ่อน record ที่ถูกปิดไปด้วย)

```ts
// server/billing/infrastructure/prisma/adjustment.prisma.repository.ts → list()
public async list(request: RequestListAdjustmentCommand): Promise<IResponseListAdjustment> {
    const {filter, skip, take, search} = request;

    // หา referenceId ทั้งหมดที่ถูกอ้างถึง (แถวที่ถูกแทนที่แล้ว) ภายใน workspace เดียวกัน
    const referencedIds = await this.client.adjustment.findMany({
        where: {workSpaceId: filter.workSpaceId, referenceId: {not: null}, deletedAt: null},
        select: {referenceId: true},
    }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

    const whereCondition: Prisma.AdjustmentWhereInput = {
        ...filter,
        id: referencedIds.length ? {notIn: referencedIds} : undefined, // ← ตัดแถวประวัติเก่าออก เหลือแค่หัว chain
        deletedAt: null,
    };
    // ...เดิม (count + findMany + toDomain)
}
```

ทำ pattern เดียวกันกับ `list()` ของ `commonExpense`, `roomSubscription`, `specialCharge`, `utilitySetting` —
ข้อมูลต่อ workspace มีจำนวนน้อย (หลักสิบ–ร้อยแถว) จึงไม่จำเป็นต้องเขียน correlated `NOT EXISTS` subquery ด้วย raw SQL

### EP-24 · `UtilitySetting` เฉพาะ — Unique Constraint ชนกับ Soft-Replace ⚠️

`@@unique([workSpaceId, type])` เดิมป้องกันไม่ให้มี `ELECTRIC`/`WATER` ซ้ำต่อ workspace — แต่ soft-replace ต้องมี
2 แถวพร้อมกันชั่วขณะ (แถวเก่า `isActive=false` + แถวใหม่ `isActive=true`) ซึ่ง**ชนกับ unique constraint เดิมทันที**

**แก้:** ลบ `@@unique([workSpaceId, type])` ออกจาก Prisma schema แล้วสร้าง **partial unique index** ผ่าน raw SQL
migration แทน (Prisma schema syntax ไม่รองรับ partial index โดยตรง):

```sql
-- migration.sql (เขียนเพิ่มเองใน migration ที่ generate จาก prisma migrate dev)
CREATE UNIQUE INDEX "UtilitySetting_workSpaceId_type_active_key"
ON "billing"."UtilitySetting" ("workSpaceId", "type")
WHERE "isActive" = true AND "deletedAt" IS NULL;
```

รับประกัน constraint เดิมยังคงอยู่ (ห้ามมี `ELECTRIC` ที่ `isActive=true` 2 แถวพร้อมกันในเวิร์กสเปซเดียวกัน) แต่ยอมให้
แถวประวัติเก่า (`isActive=false`) อยู่ร่วมกันได้หลายแถว — ต้อง deactivate แถวเก่าก่อน insert แถวใหม่เสมอ (ลำดับใน
`$transaction` ของ EP-21 ทำถูกอยู่แล้ว: update ก่อน create)

**ผลกระทบข้าม domain (สำคัญมาก):** `findByType(workSpaceId, type)` ถูกเรียกจาก
`server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts` (cross-domain contract
`IBillingConfigRepository`-style ใน `server/meter/domain/contracts/utilitySetting.repository.ts`) เพื่อดึง
**ราคาต่อหน่วย (unit price) ไปคำนวณค่ามิเตอร์เป็นเงินจริง** โค้ดปัจจุบัน:

```ts
// เดิม — ไม่ filter isActive เพราะเดิมมีแค่แถวเดียวต่อ (workSpaceId, type) จาก unique constraint
public async findByType(workSpaceId: string, type: UtilitySettingType): Promise<UtilitySettingEntity | null> {
    const existing = await this.client.utilitySetting.findFirst({
        where: {workSpaceId, type, deletedAt: null},
    });
    return existing ? this.toDomain(existing) : null;
}
```

เมื่อลบ unique constraint แล้ว query นี้จะมีได้หลายแถวต่อ `(workSpaceId, type)` (ประวัติเก่า) — `findFirst` แบบไม่มี
`isActive`/`orderBy` จะ**คืนแถวโดยสุ่ม/ไม่แน่นอน** เสี่ยงเอาราคาเก่าไปคำนวณบิลผิด ต้องแก้เป็น:

```ts
public async findByType(workSpaceId: string, type: UtilitySettingType): Promise<UtilitySettingEntity | null> {
    const existing = await this.client.utilitySetting.findFirst({
        where: {workSpaceId, type, isActive: true, deletedAt: null}, // ← เพิ่ม isActive: true
    });
    return existing ? this.toDomain(existing) : null;
}
```

> นี่คือจุดเสี่ยงสูงสุดของ Part 3 — ถ้าพลาดจุดนี้ การคำนวณค่าไฟ/น้ำจะผิดทันทีหลัง deploy ต้องมี integration test
> ครอบคลุมเคส "มีแถวประวัติเก่าอยู่ + มีแถวล่าสุด → `findByType` ต้องคืนแถวล่าสุดเท่านั้น" (ดู Test Coverage)

---

## Part 3.1 — Summary Table

| # | ไฟล์/จุด | การเปลี่ยนแปลง | ความสำคัญ |
|---|---|---|---|
| EP-18 | `prisma/schema/billing.prisma` | เพิ่ม `isActive`(2 model ใหม่)/`reason`/`referenceId` ทั้ง 5 model, ลบ `@@unique` ของ `UtilitySetting` | **Core** |
| EP-19 | `domain/entities/*.entity.ts` (×5) | เพิ่ม field ใน Props + getter | Required |
| EP-20 | `applications/<model>-create/*.orchestrator.ts` (×5) | set `isActive/reason/referenceId` ตอนสร้าง | Required |
| EP-21 | `infrastructure/prisma/*.prisma.repository.ts` (×5) `update()` | เปลี่ยนเป็น soft-replace ใน `$transaction` | **Core** |
| EP-22 | `applications/<model>-update/*.orchestrator.ts` (×5) | ไม่ต้องแก้ logic (id เปลี่ยนตามธรรมชาติ) | Info only |
| EP-23 | `infrastructure/prisma/*.prisma.repository.ts` (×5) `list()` | filter หัวของ chain แทน `isActive` ตรง ๆ | **Core** |
| EP-24 | `UtilitySetting` เท่านั้น: schema + `findByType()` (`billing`) ที่ `server/meter` เรียกใช้ข้าม domain | partial unique index + เพิ่ม `isActive: true` ใน `findByType` | **Core / High Risk** |
| — | `domain/constants/auditReason.constant.ts` | ไฟล์ใหม่ (ใช้ร่วม Part 1 + Part 3) | Required |

---

## Breaking Change — id เปลี่ยนทุกครั้งที่ update

ต่างจาก Part 1 (`InvoiceItem` ไม่มี concept "แก้ไขแล้วกลับไปแก้ต่อจาก UI" เพราะเกิดจาก system เท่านั้น) 5 model นี้ถูก
แก้ไขผ่านฟอร์มโดยผู้ใช้โดยตรง (`RoomSubscriptionUpdateSchema`, `AdjustmentUpdateSchema`, ฯลฯ ล้วน require `id`)
เมื่อ update สร้างแถวใหม่เสมอ **id ที่ผู้ใช้เห็นจะเปลี่ยนหลังบันทึกทุกครั้ง** ต้องตรวจสอบผลกระทบที่ frontend:

- pattern มาตรฐานของโปรเจกต์ (`isFetch` → refetch หลัง mutation) **รองรับเคสนี้อยู่แล้วโดยอัตโนมัติ** เพราะหน้า
  List refetch จาก server ใหม่ทุกครั้งหลัง update/create/delete (ไม่ cache id เดิมไว้ใน state)
- ต้องเช็คเฉพาะจุดที่ผูก `id` ไว้ตรง ๆ นอก pattern มาตรฐาน เช่น URL param ของหน้า edit (`/adjustments/[id]/edit`
  ถ้ามี) หรือ dialog ที่เปิดค้างด้วย id เดิมหลัง submit — ต้องปิด dialog/redirect ไปที่ id ใหม่หลังบันทึกสำเร็จ
- Foreign key ที่อ้างถึงแถวเหล่านี้ (เช่น `InvoiceItem.sourceId` ที่เก็บ id ของ `RoomSubscription`) **ไม่พังเพราะแถวเก่า
  ยังอยู่ใน DB จริง** (แค่ `isActive=false`, ไม่ได้ถูกลบ) — bill เก่าที่อ้าง id เดิมยังเปิดดูได้ปกติ

---

## Data Flow หลังแก้ไข

```
User แก้ไข Adjustment (หรือ CommonExpense/RoomSubscription/SpecialCharge/UtilitySetting)
  → AdjustmentUpdateOrchestrator.execute()
  → AdjustmentPrismaRepository.update()
      ├── findFirst({isActive: true}) → แถวเก่า (existing)
      └── $transaction:
            ├── update(existing.id) → isActive = false   (ไม่แก้ reason/referenceId เดิม)
            └── create(...)         → isActive = true, reason = 'แก้ไขข้อมูล', referenceId = existing.id
  → คืน entity ใหม่ (id ใหม่) กลับไปที่ orchestrator/usecase/action

History chain (linked-list ต่อ entity):
  row-v1 (isActive=false) ← row-v2 (isActive=false, referenceId=v1.id) ← row-v3 (isActive=true, referenceId=v2.id)

ดูประวัติทั้งหมดของ entity หนึ่ง ๆ:
  WITH RECURSIVE chain AS (
    SELECT * FROM "Adjustment" WHERE id = '<row-v3-id>'
    UNION ALL
    SELECT a.* FROM "Adjustment" a JOIN chain c ON a.id = c."referenceId"
  )
  SELECT * FROM chain ORDER BY "createdAt";
```

---

## Data Migration Warning — Backfill ข้อมูลเดิม

**Adjustment / SpecialCharge:** column `isActive`/`reason`/`referenceId` เป็นของใหม่ทั้งหมด ตั้ง
`isActive @default(true)` และ `reason @default('บันทึกประจำเดือน')` ไว้ที่ schema แล้ว → แถวเดิมทุกแถวที่มีอยู่จะได้
ค่า default อัตโนมัติตอน migrate ไม่ต้อง backfill เพิ่ม

**CommonExpense / RoomSubscription / UtilitySetting:** เพิ่มแค่ `reason`/`referenceId` (มี `isActive` อยู่แล้ว) ใช้
`@default('บันทึกประจำเดือน')` เช่นกัน ไม่ต้อง backfill เพิ่มเติม — **ต่างจาก `InvoiceItem` ใน Part 2 ที่เจอปัญหาเพราะ
`isActive @default(false)`** รอบนี้เลี่ยงปัญหานั้นได้ตั้งแต่ต้นเพราะตั้ง default เป็น `true`/ค่าที่ใช้งานได้จริงทันที

**`UtilitySetting` เท่านั้น** ต้องรัน migration SQL เพิ่มเพื่อสร้าง partial unique index (EP-24) **ก่อน** deploy
โค้ดที่ใช้ soft-replace — ถ้า deploy โค้ดก่อนสร้าง index ใหม่ ตัว unique constraint เดิม (`@@unique`) ที่ยังไม่ถูกลบ
จะทำให้ update ครั้งแรกหลัง deploy fail (constraint violation) ทันที ต้อง**ลบ unique เดิม + สร้าง partial index ใหม่
ในทรานแซกชันเดียวกันของ migration เดียวกัน** ไม่ปล่อยให้มีช่วงที่ไม่มี unique constraint ใด ๆ เลยคุ้มครองอยู่

---

## Test Coverage ที่ต้องเพิ่ม (ต่อ 1 model — คูณ 5)

| ระดับ | ไฟล์ | Test Case |
|---|---|---|
| Integration (repository) | `<name>.prisma.repository.spec.ts` | `update()`: deactivate แถวเก่าก่อน create แถวใหม่เสมอ (`invocationCallOrder`); แถวใหม่มี `id` ต่างจากเดิม, `reason=REASON_CORRECTION`, `referenceId=<oldId>`; แถวเก่าไม่ถูกแก้ `reason`/`referenceId`; ทั้งสอง operation อยู่ใน `$transaction` เดียว (rollback ได้ถ้า step ใด fail) |
| Integration (repository) | `<name>.prisma.repository.spec.ts` | `list()`: คืนเฉพาะหัวของ chain, ไม่คืนแถวประวัติเก่าที่ถูก `referenceId` ชี้ถึง |
| Integration (repository) — **`UtilitySetting` เท่านั้น** | `utilitySetting.prisma.repository.spec.ts` | `findByType()` คืนแถวล่าสุด (`isActive=true`) แม้มีแถวประวัติเก่าของ type เดียวกันอยู่หลายแถว; `update()` สองครั้งติดกันไม่ชน unique constraint (partial index ทำงานถูกต้อง) |
| Unit (orchestrator) | `<use-case>.orchestrator.spec.ts` | create: entity ที่ส่งเข้า repository มี `isActive:true, reason:REASON_INITIAL, referenceId:null` |

---

## Implementation Order (แนะนำ)

1. `domain/constants/auditReason.constant.ts` — extract `REASON_INITIAL`/`REASON_CORRECTION` ใช้ร่วมกัน (แล้ว
   ย้อนแก้ Part 1 ให้ import จากตรงนี้)
2. `prisma/schema/billing.prisma` — เพิ่ม field ทั้ง 5 model (EP-18) → `make migrate-dev name=add-audit-trail-billing-configs`
3. ทำทีละ model เรียง: `Adjustment` → `SpecialCharge` (2 ตัวนี้ไม่มี `isActive` เดิม ไม่ต้องกังวลเรื่อง dual-meaning)
   → `CommonExpense` → `RoomSubscription` → `UtilitySetting` **เป็นตัวสุดท้าย** (มี EP-24 เรื่อง unique constraint
   ซึ่งเสี่ยงสุดและกระทบ `server/meter` ข้าม domain)
4. รัน `pnpm test` + `pnpm lint` + `pnpm build` หลังทำแต่ละ model ก่อนไปตัวถัดไป
5. ก่อน deploy production: รัน migration SQL ของ `UtilitySetting` (EP-24) ก่อน แล้วค่อย deploy โค้ด (ห้ามสลับลำดับ)

> **Part 3 implementation status: ✅ Done** — schema migrated (`20260709034142_add_audit_trail_billing_configs` +
> `20260709034610_utility_setting_partial_unique_index`), Prisma Client regenerated, `pnpm build`/`pnpm test`
> (287/287) ผ่านหมด ดูรายละเอียดใน git history ของ branch นี้

---

## Part 4 — Duplicate-Name Guard + Cross-Sync to Already-Generated Bills

> ย้ายแผนไปอยู่ที่ `docs/feature/billing/audit-trail-duplicate-name-and-sync.md` แล้ว (ยังอยู่ในสถานะออกแบบ/
> plan-only ยังไม่ implement) — ดูรายละเอียด EP-25 ถึง EP-35 ทั้งหมดที่นั่น
