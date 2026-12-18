# Duplicate-Name Guard + Cross-Sync to Already-Generated Bills

> สืบเนื่องจาก `docs/feature/billing/implement-audit-trail.md` (Part 1–3 — audit trail ของ `InvoiceItem` +
> `CommonExpense`/`Adjustment`/`RoomSubscription`/`SpecialCharge`/`UtilitySetting` — **implement เสร็จแล้ว**)
>
> **สถานะ:** Part 4.1 (Duplicate-Name Guard) — ✅ **implement เสร็จแล้ว** (EP-25 ถึง EP-28, ดูสรุปท้าย Part 4.1)
> Part 4.2 (Sync ไปยัง Already-Generated Bills) — ยังไม่ implement ตามคำขอ (จะคุยออกแบบต่อรอบหน้า — ดู
> "ประเด็นที่ต้อง brainstorm ต่อ" ท้ายเอกสาร ก่อนเริ่มเขียนโค้ด)

## Overview

สอง requirement เพิ่มเติมจากการคุยกัน:

1. **Duplicate-name guard** — ก่อน create/update ต้องเช็คชื่อซ้ำภายใน scope ที่เหมาะสม (ตาม pattern
   `RoomCreateOrchestrator.findByName` → `RoomNameExistError` ที่มีอยู่แล้วใน `server/rooms`)
2. **Sync ไปยัง Already-Generated Bills** — เมื่อ `RoomSubscription`/`Adjustment`/`SpecialCharge` ถูกสร้างหรือแก้ไข
   (soft-replace) และมี `BillingCycle` สถานะ `DRAFT`/`PUBLISHED` อยู่แล้วสำหรับช่วงเวลานั้น ต้อง sync `InvoiceItem`
   ที่เคย publish ไปแล้วให้ตรงกับข้อมูลล่าสุด — เรียก `updateBillingCycle()` เดิม (primitive เดียวกับที่
   `server/meter` ใช้) **ตรงๆ ผ่าน dependency injection** ไม่ใช้ domain event

**ทำไมไม่ใช้ domain event ทั้งที่ meter ใช้:** `meter` ต้อง publish event เพราะเป็นคนละ domain กับ `billing` (ห้าม
import repository ของ billing ตรงๆ ตาม ESLint guard) แต่ `RoomSubscription`/`Adjustment`/`SpecialCharge`
orchestrator กับ `BillingCyclePrismaRepository` **อยู่ใน `server/billing` domain เดียวกันทั้งคู่** — ไม่มีข้อจำกัด
cross-domain ใดๆ ที่บังคับต้องใช้ event รอบแรกเลือกใช้ event อยู่ดีเพื่อ "แยก concern" และ "consistency กับ meter"
แต่หลังพิจารณาแยกจาก precedent ของ meter แล้วพบว่าไม่คุ้ม — ดูเหตุผลเต็มใน Part 4.2 (หัวข้อ "เปลี่ยนใจระหว่างออกแบบ")

---

## Part 4.1 — Duplicate-Name Guard

### Decision (คุยกันแล้ว)

| Model | Scope | เหตุผล |
|---|---|---|
| `CommonExpense` | ต่อ `workSpaceId` (เหมือน `Room`) | เป็นรายการ workspace-wide ไม่ผูกห้อง |
| `RoomSubscription` | ต่อ `roomId` (ภายใน workspace เดียวกัน) | ชื่อเดียวกันในคนละห้องเป็นเรื่องปกติ (เช่น "ค่าที่จอดรถ" ในหลายห้อง) |
| `Adjustment` | ต่อ `roomId` | เหตุผลเดียวกับ `RoomSubscription` |
| `SpecialCharge` | **ไม่เช็ค** | ใช้ field `description` แบบ free-text ไม่ใช่ `name` — เหตุการณ์ซ้ำ (เช่น ทำกุญแจหายสองครั้ง) เป็นข้อมูลที่ถูกต้องได้ ไม่ควรบล็อก |
| `UtilitySetting` | มีอยู่แล้ว | เช็คด้วย `findByType` + `UtilitySettingExistError` อยู่แล้วตอน create (คนละ field แต่ concept เดียวกัน) — DB-level ยังมี partial unique index (EP-24) เป็น safety net สุดท้ายอยู่แล้วด้วย ไม่ต้องเพิ่ม |

เช็คทั้งตอน **create** (ไม่มี exclude) และ **update** (exclude ตัวเองด้วย `id` ปัจจุบัน — ไม่งั้นจะ error ตัวเองซ้ำตัวเองทุกครั้งที่แก้ไขโดยไม่เปลี่ยนชื่อ)

`findByName` ต้องกรอง**เฉพาะหัวของ chain** (ตรรกะเดียวกับ `list()` ใน Part 3 EP-23) ไม่ใช่แค่ `isActive: true` —
เหตุผลเดียวกัน: record ที่ถูก toggle ปิดไว้ (`isActive: false`) แต่ยังเป็นหัวของ chain ก็ยังถือว่า "ชื่อนี้ถูกใช้อยู่"

### EP-25 · Domain Errors — `<Model>NameExistError`

```ts
// server/billing/domain/errors/billing.error.ts (เพิ่มต่อจาก error เดิม)
export class CommonExpenseNameExistError extends DomainError {
    readonly code = 'error.billing.commonExpenseNameExist';
    constructor() { super('error.billing.commonExpenseNameExist', 400); }
}
export class RoomSubscriptionNameExistError extends DomainError {
    readonly code = 'error.billing.roomSubscriptionNameExist';
    constructor() { super('error.billing.roomSubscriptionNameExist', 400); }
}
export class AdjustmentNameExistError extends DomainError {
    readonly code = 'error.billing.adjustmentNameExist';
    constructor() { super('error.billing.adjustmentNameExist', 400); }
}
```

> ต้องเพิ่ม key `error.billing.commonExpenseNameExist` ฯลฯ ใน `messages` (i18n)

### EP-26 · Repository — เพิ่ม `findByName`

ตัวอย่าง (`RoomSubscription`, ตัวแทน pattern ของทั้ง 3 model):

```ts
// server/billing/domain/repositories/roomSubscription.repository.ts
export interface IRoomSubscriptionRepository {
    findByName(name: string, roomId: string, workSpaceId: string, excludeId?: string): Promise<RoomSubscriptionEntity | null>; // ← เพิ่ม
    // ...เดิม
}
```

```ts
// server/billing/infrastructure/prisma/roomSubscription.prisma.repository.ts
public async findByName(name: string, roomId: string, workSpaceId: string, excludeId?: string): Promise<RoomSubscriptionEntity | null> {
    const referencedIds = await this.client.roomSubscription.findMany({
        where: {workSpaceId, referenceId: {not: null}, deletedAt: null},
        select: {referenceId: true},
    }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

    const found = await this.client.roomSubscription.findFirst({
        where: {
            name, roomId, workSpaceId,
            id: {
                notIn: excludeId ? [...referencedIds, excludeId] : referencedIds,
            },
            deletedAt: null,
        },
    });
    return found ? this.toDomain(found) : null;
}
```

`CommonExpense.findByName(name, workSpaceId, excludeId?)` ใช้ pattern เดียวกันแต่ไม่มี `roomId`;
`Adjustment.findByName(name, roomId, workSpaceId, excludeId?)` เหมือน `RoomSubscription` เป๊ะ

### EP-27 · Create Orchestrator — เช็คก่อน create

```ts
// server/billing/applications/room-subscription-create/roomSubscriptionCreate.orchestrator.ts
public async execute(command: RoomSubscriptionCommand): Promise<RoomSubscriptionEntity | null> {
    const nameExist = await this.roomSubscriptionRepository.findByName(command.name, command.roomId, command.workSpaceId as string);
    if (nameExist) {
        throw new RoomSubscriptionNameExistError();
    }
    // ...เดิม (reason: REASON_INITIAL, referenceId: null)
}
```

### EP-28 · Update Orchestrator — เช็คก่อน soft-replace (exclude ตัวเอง)

```ts
// server/billing/applications/room-subscription-update/roomSubscriptionUpdate.orchestrator.ts
public async execute(command: RoomSubscriptionCommand): Promise<RoomSubscriptionEntity | null> {
    const nameExist = await this.roomSubscriptionRepository.findByName(
        command.name, command.roomId, command.workSpaceId as string, command.id,
    );
    if (nameExist) {
        throw new RoomSubscriptionNameExistError();
    }
    // ...เดิม (เรียก repository.update())
}
```

ทำ pattern เดียวกันกับ `CommonExpense`, `Adjustment` (create + update orchestrator ทั้งคู่)

### Part 4.1 — Implementation Status

| EP | Status | หมายเหตุ |
|---|---|---|
| EP-25 | ✅ Done | `CommonExpenseNameExistError`/`RoomSubscriptionNameExistError`/`AdjustmentNameExistError` + i18n key ทั้ง key/th |
| EP-26 | ✅ Done | `findByName` เพิ่มใน interface + prisma repo ทั้ง 3 model — กรองหัวของ chain เหมือน `list()` |
| EP-27 | ✅ Done | Create orchestrator ×3 เช็คก่อนสร้าง |
| EP-28 | ✅ Done | Update orchestrator ×3 เช็คก่อน soft-replace (exclude ตัวเองด้วย `id`) |

**Files changed:**
```
server/billing/domain/errors/billing.error.ts                              ← EP-25
messages/key/error/billing.ts, messages/locales/th/error/billing.ts        ← EP-25 (i18n)
server/billing/domain/repositories/{roomSubscription,adjustment,commonExpense}.repository.ts   ← EP-26 (interface)
server/billing/infrastructure/prisma/{roomSubscription,adjustment,commonExpense}.prisma.repository.ts ← EP-26 (impl)
server/billing/applications/room-subscription-create/roomSubscriptionCreate.orchestrator.ts    ← EP-27
server/billing/applications/adjustment-create/adjustmentCreate.orchestrator.ts                 ← EP-27
server/billing/applications/common-expense-create/commonExpenseCreate.orchestrator.ts          ← EP-27
server/billing/applications/room-subscription-update/roomSubscriptionUpdate.orchestrator.ts    ← EP-28
server/billing/applications/adjustment-update/adjustmentUpdate.orchestrator.ts                 ← EP-28
server/billing/applications/common-expense-update/commonExpenseUpdate.orchestrator.ts          ← EP-28
```

**Tests:** `findByName` describe blocks added to the 3 existing `*.prisma.repository.spec.ts` files
(no-match / excludes superseded rows / excludes `excludeId` / returns match) + 6 new
`*.orchestrator.spec.ts` files (one per create/update orchestrator) covering the throw-on-duplicate and
exclude-self-on-update behavior. `pnpm test` (317/317), `pnpm lint` (no new errors — pre-existing errors are
only in an unrelated scratch file), `pnpm build` all green.

> `SpecialCharge` intentionally has no guard (free-text `description`, per Decision table above) —
> `UtilitySetting` already had its own `findByType` guard before this feature, unchanged here.

---

## Part 4.2 — Direct Sync ไปยัง Already-Generated Bills

### ⚠️ เปลี่ยนใจระหว่างออกแบบ — จาก Domain Event เป็น Direct DI

ดราฟต์แรกออกแบบให้ publish `BillingSourceCorrectedEvent` แล้วให้ `BillingCycleUpdateOnSourceCorrectedHandler` เรียก
`updateBillingCycle()` ต่อ (mirror `server/meter` เป๊ะ) — แต่เมื่อพิจารณาแยกจาก precedent ของ meter ล้วนๆ (ไม่เอา
"โค้ดเดิมทำแบบนี้" มาเป็นเหตุผล) พบว่า event **ไม่จำเป็นในเคสนี้** ตามเกณฑ์ DI Contract vs Domain Event ที่ CLAUDE.md
กำหนดไว้เอง:

- **Publisher กับ consumer อยู่ domain เดียวกัน** (`server/billing` ทั้งคู่) — ไม่มีข้อจำกัด ESLint boundary แบบที่
  meter→billing เจอ ซึ่งเป็นเหตุผลเดียวที่บังคับให้ meter ต้องใช้ event
- **มี handler เดียว ไม่ใช่ pub/sub ของจริง** — ไม่มี consumer อื่นที่ subscribe event นี้ ไม่ได้ประโยชน์จากการแยก
  publisher/subscriber ที่ event pattern ควรให้
- **`eventBus.publish()` ถูก `await` อยู่แล้ว** — ไม่ได้ async/decouple จริงตามที่ตั้งใจ เสีย overhead ของ indirection
  (event class, handler class, ต้อง subscribe ซ้ำทั้ง 3 container, ปัญหา `createEventBus()` ไม่ใช่ singleton ที่
  ต้องระวังเป็นพิเศษ) โดยไม่ได้อะไรกลับมาเลย
- **ล้มเหลวแล้วต้องรู้ ไม่ใช่ "เงียบไปก็ได้"** — ถ้า sync เข้าบิลที่ generate ไปแล้วล้มเหลว invoice จะเก็บข้อมูลเก่าค้าง
  (ไม่ตรงกับ source จริงอีกต่อไป) ซึ่งเป็น correctness bug ไม่ใช่ side-effect ที่ "eventual consistency ยอมรับได้"
  ตามเกณฑ์ในตาราง (`ใช้ Cross-Domain DI Contract เมื่อ...` vs `ใช้ Domain Event เมื่อ...` ใน CLAUDE.md) — error จึงควร
  propagate ตรงเข้า orchestrator/usecase's try/catch + audit log ที่มีอยู่แล้ว ไม่ใช่หายไปใน handler ที่แยก error
  boundary ออกไปจากผู้เรียก

**สรุป:** เปลี่ยนจาก publish event → เรียก `billingCycleRepository.updateBillingCycle()` ตรงๆ จาก orchestrator
(inject `IBillingCycleRepository` ผ่าน constructor เหมือนที่ inject `editableGuard` อยู่แล้ว) — **ตัด
`BillingSourceCorrectedEvent` และ `BillingCycleUpdateOnSourceCorrectedHandler` ออกทั้งคู่** ไม่ต้องสร้างไฟล์เหล่านี้
อีกต่อไป ผลคือ `IEventBus` ไม่ถูก inject เข้า 3 orchestrator นี้เลย (ต่างจากฝั่ง meter ที่ยังต้องใช้ event เหมือนเดิม
เพราะข้อจำกัด cross-domain ยังอยู่)

---

### Decision (คุยกันแล้ว)

- **Scope:** เฉพาะ `RoomSubscription`, `Adjustment`, `SpecialCharge` — ทั้ง 3 เป็น single-room, single-item
  correction ที่ map เข้ากับ `updateBillingCycle()` ที่มีอยู่แล้วได้ตรงๆ (เหมือน pattern ของ meter)
  - **`CommonExpense` ไม่รวม** เพราะ correction ต้องคำนวณแบ่งเงินข้ามทุกห้องใหม่ (`FIXED`/`PER_ROOM`/`PER_PERSON`)
    — เป็น `BillingCalculationService` recompute logic ไม่ใช่แค่ swap item เดียว ขอบเขตใหญ่กว่านี้มาก เก็บไว้ทำรอบหน้า
  - **`UtilitySetting` ไม่รวม** เพราะ `MeterRecordEntity` เก็บ `unitPrice` แบบ snapshot ตอนบันทึกแล้ว — แก้
    `UtilitySetting` ภายหลังไม่มีผลย้อนหลังกับ `MeterRecord`/`InvoiceItem` ที่บันทึกไปแล้ว ไม่มีอะไรให้ sync
- **Delete ไม่ trigger sync** — `updateBillingCycle()` ปัจจุบันรองรับแค่ upsert (correct-existing หรือ
  create-new) ไม่มี path สำหรับ "ลบ item เพราะต้นทางถูกลบ" ยังไม่ทำรอบนี้ (ขอบเขตใหญ่กว่า ต้องตัดสินใจเพิ่มว่า
  "ลบ" ควร deactivate-without-replacement แล้ว grandTotal คำนวณใหม่ยังไง)

### ⚠️ ปัญหาที่เจอระหว่างออกแบบ — Matching Key ของ `updateBillingCycle`

`updateBillingCycle()` (Part 1, EP-4) match `InvoiceItem` ที่จะแทนที่ด้วย **`name`** ไม่ใช่ `sourceId` — ใช้ได้กับ
meter เพราะ `name` เป็น label คงที่ (`ค่าไฟฟ้า`/`ค่าน้ำประปา`) ไม่เคยเปลี่ยน แต่ `RoomSubscription`/`Adjustment`/
`SpecialCharge` ใช้ pattern soft-replace เดียวกับ `InvoiceItem`/`MeterRecord` — **id เปลี่ยนทุกครั้งที่แก้ไข**
(Part 3, Breaking Change) เช่นเดียวกับ meter เอง

**ทางเลือกที่พิจารณาแล้วตัด:** เปลี่ยน matching key เป็น `sourceId` ตรงๆ (id ปัจจุบันของ entity) — **จะพังยิ่งกว่าเดิม**
เพราะ `sourceId` เปลี่ยนทุกครั้งที่แก้ไขเหมือนกัน (soft-replace) ไม่ใช่แค่ตอน rename — ทุกการแก้ไขจะหา item เดิม
ไม่เจอเลย ไม่ใช่แค่ตอน rename เท่านั้น

**ทางที่เลือก — two-id pattern (ไม่ต้องเพิ่ม schema field):**

ตอน soft-replace orchestrator มี `existing.id` (หัว chain ก่อนแก้ไข ซึ่งตรงกับ `InvoiceItem.sourceId` ที่บันทึกไว้
จากรอบก่อนหน้าอยู่แล้ว) และ `created.id` (หัว chain หลังแก้ไข) อยู่ในมือทั้งคู่ — ส่งทั้งสองค่าไปใน event:

```
previousSourceId = existing.id   → ใช้ "หา" item เดิมที่ต้องแทนที่ (ตรงกับ sourceId ที่ InvoiceItem เก็บไว้อยู่แล้ว)
sourceId          = created.id   → ใช้ "บันทึก" ลง item ใหม่ (รอบถัดไปจะกลายเป็น previousSourceId)
```

Chain นี้ถูกต้องไม่ว่าจะแก้ไขกี่รอบ เพราะทุกรอบ "อัปเดต" ค่าที่เก็บไว้ให้ตรงกับของถัดไปเสมอ — สำหรับ **create** (ไม่มี
`existing`) `previousSourceId = null` → fallback ไปแมตช์ด้วย `name` เหมือนเดิม (ครอบคลุมเคส "เพิ่มรายการใหม่หลังบิล
สร้างไปแล้ว" ซึ่ง `updateBillingCycle()` เดิมรองรับอยู่แล้วผ่าน branch `else` — ดู Part 1, EP-4)

`updateBillingCycle()` เดิม (meter เรียกใช้อยู่) **ไม่ต้องแก้ที่ผู้เรียก** — เพิ่ม field `previousSourceId` แบบ
optional ใน item type, ถ้าไม่ส่งมา (meter ไม่ส่ง) ก็ fallback ไป match ด้วย `name` เหมือนเดิมทุกประการ (backward
compatible 100%)

### EP-29 · `IBillingCycleRepository` — ขยาย item type + เพิ่ม `findOpenCycleByDate`

```ts
// server/billing/domain/repositories/billingCycle.repository.ts
updateBillingCycle(
    workSpaceId: string,
    items: {
        roomId: string; name: string; amount: number;
        category: string; sourceId: string | null;
        previousSourceId?: string | null; // ← เพิ่ม — ใช้ match item เดิมแทน name เมื่อมีค่า
    }[],
    cycleMonth: number,
    cycleYear: number,
    actorId: string,
): Promise<BillingCycleEntity | null>;

// ← เพิ่มใหม่ — หา cycle ที่ยังเปิดอยู่ (DRAFT/PUBLISHED) ที่ครอบคลุมวันที่ที่กำหนด
findOpenCycleByDate(workSpaceId: string, date: Date): Promise<{cycleMonth: number; cycleYear: number} | null>;
```

**เหตุผลที่ต้องมี `findOpenCycleByDate`:** meter รู้ `cycleMonth`/`cycleYear` ตรงๆ จาก command อยู่แล้ว (ผู้ใช้เลือก
รอบบิลตอนบันทึกมิเตอร์) แต่ `RoomSubscription`/`Adjustment`/`SpecialCharge` ไม่มี field นี้ — ต้อง derive จากวันที่
ที่เกี่ยวข้องแทน:

| Model | วันที่อ้างอิง |
|---|---|
| `Adjustment` | `appliedAt` (ของ entity ที่ persist แล้ว ไม่ใช่ raw command เพราะ default เป็น `now()` ที่ DB) |
| `SpecialCharge` | `occurredAt` (เหตุผลเดียวกัน) |
| `RoomSubscription` | `new Date()` (ไม่มี date field ของตัวเอง — ใช้ "ตอนนี้" เพราะ subscription มีผลต่อเนื่อง ไม่ผูกวันที่เหตุการณ์) |

```ts
// server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts
public async findOpenCycleByDate(workSpaceId: string, date: Date): Promise<{cycleMonth: number; cycleYear: number} | null> {
    const cycle = await this.client.billingCycle.findFirst({
        where: {
            workSpaceId,
            status: {in: ['DRAFT', 'PUBLISHED']},
            startDate: {lte: date},
            endDate: {gt: date},
            deletedAt: null,
        },
    });
    return cycle ? {cycleMonth: cycle.cycleMonth, cycleYear: cycle.cycleYear} : null;
}
```

### EP-30 · `updateBillingCycle()` — match ด้วย `previousSourceId` ก่อน fallback เป็น `name`

```ts
// server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts — ภายใน loop ของ updateBillingCycle
const existingItem = await tx.invoiceItem.findFirst({
    where: {
        invoiceId: invoice.id,
        isActive: true,
        ...(item.previousSourceId
            ? {sourceId: item.previousSourceId}
            : {name: item.name}),
    },
});
// ...ส่วนที่เหลือเหมือนเดิมทุกประการ (deactivate + create ด้วย reason=REASON_CORRECTION, referenceId=existingItem.id)
```

> **`BillingSourceCorrectedEvent` + `BillingCycleUpdateOnSourceCorrectedHandler` (ดราฟต์แรกเคยมี EP แยกให้ทั้งคู่)
> ถูกตัดออกทั้งคู่** — ดูเหตุผลในหัวข้อ "เปลี่ยนใจระหว่างออกแบบ" ด้านบน เรียก
> `billingCycleRepository.updateBillingCycle()` ตรงๆ จาก orchestrator แทน (ดู EP-34/EP-36)

---

### ⚠️ เพิ่มเข้ามาระหว่างคุยออกแบบ — Hard-Block เมื่อ Cycle เป็น PAID แล้ว (เหมือน meter)

ตอนแรกวางแผนว่าถ้า cycle ที่เกี่ยวข้องเป็น `PAID` ก็แค่ "ไม่ publish event" (บันทึกการแก้ไขได้ตามปกติ แต่ไม่ sync เข้า
บิลที่จ่ายแล้ว) — แต่หลังจากดู `MeterRecordUpdateOrchestrator` จริงพบว่า meter **บล็อกการแก้ไขทั้งหมดตั้งแต่ต้น**
ผ่าน `MeterEditableGuardService.assertEditable()` (throw `MeterRecordBillingCyclePaidError`) ไม่ใช่แค่ข้ามการ sync
เฉยๆ — คุยกันแล้วว่าให้ `RoomSubscription`/`Adjustment`/`SpecialCharge` ทำแบบเดียวกัน: **บล็อกทั้ง create และ update
ทันทีถ้าช่วงเวลาที่เกี่ยวข้องมี cycle สถานะ `PAID` แล้ว** ไม่ใช่แค่ข้าม sync

**Reference date ที่ใช้เช็ค (ค่าเดียวกับที่ใช้หา `findOpenCycleByDate`):**

| Model | Reference date สำหรับ guard |
|---|---|
| `RoomSubscription` | `new Date()` (ไม่มี date field ของตัวเอง) |
| `Adjustment` | `command.appliedAt ?? new Date()` |
| `SpecialCharge` | `command.occurredAt ?? new Date()` |

ใช้ค่าจาก **command ที่ submit เข้ามา** (ค่าใหม่) ไม่ใช่ค่าเดิมของ record ก่อนแก้ไข — mirror พฤติกรรมของ
`MeterRecordUpdateOrchestrator` ที่เช็คด้วย `command.cycleMonth`/`command.cycleYear` (ค่าที่ submit) เท่านั้น
เพื่อความสม่ำเสมอกับ pattern เดิม

### EP-31 · `IBillingCycleRepository` — เพิ่ม `existsPaidCycleByDate`

```ts
// server/billing/domain/repositories/billingCycle.repository.ts
existsPaidCycleByDate(workSpaceId: string, date: Date): Promise<boolean>; // ← เพิ่ม
```

```ts
// server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts
public async existsPaidCycleByDate(workSpaceId: string, date: Date): Promise<boolean> {
    const count = await this.client.billingCycle.count({
        where: {workSpaceId, status: 'PAID', startDate: {lte: date}, endDate: {gt: date}, deletedAt: null},
    });
    return count > 0;
}
```

### EP-32 · Domain Error ใหม่ — `BillingCyclePaidLockError` (ใช้ร่วมกันทั้ง 3 model)

```ts
// server/billing/domain/errors/billing.error.ts
export class BillingCyclePaidLockError extends DomainError {
    readonly code = 'error.billing.billingCyclePaidLock';
    constructor() { super('error.billing.billingCyclePaidLock', 400); }
}
```

> ใช้ error class เดียวร่วมกันทั้ง 3 model (ต่างจาก `<Model>NameExistError` ที่แยกคนละ class ต่อ model) เพราะ
> concept เดียวกันเป๊ะ ("ช่วงเวลานี้ปิดบัญชีแล้ว แก้ไขไม่ได้") ไม่ต้องแยกตาม entity — ทั้ง 3 orchestrator อยู่ใน
> `server/billing` domain เดียวกันอยู่แล้ว ไม่มีปัญหาเรื่อง cross-domain import แบบที่ meter ต้องมี
> `MeterRecordBillingCyclePaidError` ของตัวเอง

### EP-33 · Domain Service ใหม่ — `BillingSourceEditableGuardService`

```ts
// server/billing/domain/services/billingSourceEditableGuard.service.ts
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {BillingCyclePaidLockError} from "@/server/billing/domain/errors/billing.error";

export class BillingSourceEditableGuardService {
    constructor(private readonly billingCycleRepository: IBillingCycleRepository) {}

    public async assertEditable(workSpaceId: string, referenceDate: Date): Promise<void> {
        const hasPaidCycle = await this.billingCycleRepository.existsPaidCycleByDate(workSpaceId, referenceDate);
        if (hasPaidCycle) throw new BillingCyclePaidLockError();
    }
}
```

โครงสร้างเหมือน `MeterEditableGuardService` เป๊ะ ต่างแค่ resolve ด้วย date แทน cycleMonth/cycleYear ตรงๆ (เพราะ
3 model นี้ไม่มี field นั้นในตัวเอง — ดูตาราง reference date ด้านบน)

---

### EP-34 · Create Orchestrator — เรียก `updateBillingCycle()` ตรงๆ ถ้ามี cycle เปิดอยู่

```ts
// server/billing/applications/room-subscription-create/roomSubscriptionCreate.orchestrator.ts
export class RoomSubscriptionCreateOrchestrator {
    constructor(
        private readonly roomSubscriptionRepository: IRoomSubscriptionRepository,
        private readonly billingCycleRepository: IBillingCycleRepository, // ← เพิ่ม
        private readonly editableGuard: BillingSourceEditableGuardService, // ← เพิ่ม
    ) {}

    public async execute(command: RoomSubscriptionCommand, actorId: string): Promise<RoomSubscriptionEntity | null> {
        // ต้องเรียกก่อนสุด (เหมือน MeterRecordCreateOrchestrator) — ห้ามสร้าง/แก้ไขถ้าช่วงเวลาที่เกี่ยวข้อง PAID แล้ว
        await this.editableGuard.assertEditable(command.workSpaceId as string, new Date());

        const nameExist = await this.roomSubscriptionRepository.findByName(command.name, command.roomId, command.workSpaceId as string);
        if (nameExist) throw new RoomSubscriptionNameExistError();

        const entity = RoomSubscriptionEntity.create({...command, reason: REASON_INITIAL, referenceId: null});
        const result = await this.roomSubscriptionRepository.create(entity);
        if (!result) throw new Error('Failed to create room subscription');

        const openCycle = await this.billingCycleRepository.findOpenCycleByDate(command.workSpaceId as string, new Date());
        if (openCycle) {
            // เรียกตรง — ไม่ผ่าน event bus (ดูเหตุผลใน "เปลี่ยนใจระหว่างออกแบบ" ด้านบน) — error จาก sync จะ throw
            // ขึ้นไปหา usecase's try/catch ตามปกติ ไม่หายไปเงียบๆ
            await this.billingCycleRepository.updateBillingCycle(
                command.workSpaceId as string,
                [{roomId: result.roomId, name: result.name, amount: result.amount, category: 'SUBSCRIPTION', sourceId: result.id!, previousSourceId: null}],
                openCycle.cycleMonth, openCycle.cycleYear, actorId,
            );
        }
        return result;
    }
}
```

> **หมายเหตุ:** `execute()` ต้องรับ `actorId` เพิ่ม (เดิมไม่มี เพราะไม่เคยต้องใช้) — usecase ต้องส่งผ่านมาจาก
> `audit?.actorId` เหมือนกับที่ domain อื่น (`billingCycle.actorId`, `invoice.actorId`) เก็บ actor ที่ทำ mutation

### EP-35 · `findById` — ต้องมีก่อนเรียก Update Orchestrator

ต้องมี `findById(id, workSpaceId)` ใน `IRoomSubscriptionRepository`/`IAdjustmentRepository`/
`ISpecialChargeRepository` เพื่อดึง `before.id` **ก่อน** เรียก `update()` (ซึ่งจะ soft-replace เปลี่ยน id ไปแล้ว) —
repository ทั้ง 3 ยังไม่มี method นี้ (ดู Part 3 ที่ไม่เคยต้องใช้ `findById` เพราะตอนนั้นยังไม่มี use case ที่ต้องอ่าน
ค่า "ก่อนแก้ไข" แยกจาก entity ที่ submit เข้ามา)

```ts
// server/billing/infrastructure/prisma/roomSubscription.prisma.repository.ts
public async findById(id: string, workSpaceId: string): Promise<RoomSubscriptionEntity | null> {
    const found = await this.client.roomSubscription.findFirst({
        where: {id, workSpaceId, deletedAt: null},
    });
    return found ? this.toDomain(found) : null;
}
```

ไม่ต้อง unique ด้วย `isActive`/head-of-chain เพราะ id ที่ frontend ส่งมาคือ head อยู่แล้วเสมอตาม pattern เดิม

### EP-36 · Update Orchestrator — เรียก `updateBillingCycle()` พร้อม `previousSourceId`

```ts
// server/billing/applications/room-subscription-update/roomSubscriptionUpdate.orchestrator.ts
public async execute(command: RoomSubscriptionCommand, actorId: string): Promise<RoomSubscriptionEntity | null> {
    // ต้องเรียกก่อนสุดเช่นกัน — ค่าใหม่ที่ submit เข้ามาเป็น reference date (mirror MeterRecordUpdateOrchestrator)
    await this.editableGuard.assertEditable(command.workSpaceId as string, new Date());

    const nameExist = await this.roomSubscriptionRepository.findByName(command.name, command.roomId, command.workSpaceId as string, command.id);
    if (nameExist) throw new RoomSubscriptionNameExistError();

    // ต้องรู้ before.id ก่อน repository.update() จะ soft-replace มันไปแล้ว
    const before = await this.roomSubscriptionRepository.findById(command.id!, command.workSpaceId as string);
    const entity = RoomSubscriptionEntity.create(command);
    const after = await this.roomSubscriptionRepository.update(entity);
    if (!after) throw new Error('Failed to update room subscription');

    const openCycle = await this.billingCycleRepository.findOpenCycleByDate(command.workSpaceId as string, new Date());
    if (openCycle && before) {
        await this.billingCycleRepository.updateBillingCycle(
            command.workSpaceId as string,
            [{roomId: after.roomId, name: after.name, amount: after.amount, category: 'SUBSCRIPTION', sourceId: after.id!, previousSourceId: before.id!}],
            openCycle.cycleMonth, openCycle.cycleYear, actorId,
        );
    }
    return after;
}
```

`Adjustment`/`SpecialCharge` orchestrator ทำ pattern เดียวกันทุกประการ ต่างแค่ `category` (`ADJUSTMENT`/
`SPECIAL_CHARGE`) และ reference date — ทั้ง `editableGuard.assertEditable(...)` (เรียกก่อนสุด) และ
`findOpenCycleByDate(...)`/`updateBillingCycle(...)` (เรียกหลัง create/update สำเร็จ) ใช้
`command.appliedAt ?? new Date()` / `command.occurredAt ?? new Date()` แทน `new Date()` ตรงๆ (ดูตาราง reference
date ใน EP-33)

### EP-37 · DI Container — wire `billingCycleRepo` + `editableGuard` ตรงเข้า orchestrator (ไม่มี eventBus)

```ts
// server/billing/di/roomSubscription.container.ts
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {BillingSourceEditableGuardService} from "@/server/billing/domain/services/billingSourceEditableGuard.service";

export const roomSubscriptionContainer = () => {
    // ...เดิม
    const billingCycleRepo = new BillingCyclePrismaRepository(prisma);
    const editableGuard = new BillingSourceEditableGuardService(billingCycleRepo);

    const roomSubscriptionCreateOrchestrator = new RoomSubscriptionCreateOrchestrator(
        roomSubscriptionPrismaRepository, billingCycleRepo, editableGuard,
    );
    // ...เดิม
}
```

ไม่ต้อง `createEventBus()`/`subscribe()` เลย — ตัด footgun เรื่อง eventBus ไม่ใช่ singleton (ที่ pattern ของ meter
ต้องระวังเป็นพิเศษ) ออกไปทั้งหมดสำหรับ 3 container นี้ (`roomSubscription`/`adjustment`/`specialCharge`)

---

## Summary Table

| # | ไฟล์/จุด | การเปลี่ยนแปลง | ความสำคัญ |
|---|---|---|---|
| EP-25 | `billing.error.ts` | เพิ่ม `<Model>NameExistError` ×3 | Required |
| EP-26 | `*.repository.ts` interface + prisma repo ×3 | เพิ่ม `findByName` | Required |
| EP-27 | Create orchestrator ×3 | เช็ค `findByName` ก่อน create | Required |
| EP-28 | Update orchestrator ×3 | เช็ค `findByName` (exclude self) ก่อน update | Required |
| EP-29 | `billingCycle.repository.ts` | เพิ่ม `previousSourceId` ใน item type + `findOpenCycleByDate` | **Core** |
| EP-30 | `billingCycle.prisma.repository.ts` → `updateBillingCycle` | match ด้วย `previousSourceId` ก่อน fallback `name` | **Core** |
| EP-31 | `billingCycle.repository.ts` | เพิ่ม `existsPaidCycleByDate` | **Core** |
| EP-32 | `billing.error.ts` | เพิ่ม `BillingCyclePaidLockError` (ใช้ร่วมกัน 3 model) | **Core** |
| EP-33 | `domain/services/billingSourceEditableGuard.service.ts` | ไฟล์ใหม่ — hard-block เมื่อ PAID (mirror meter) | **Core** |
| EP-34 | Create orchestrator ×3 (`RoomSubscription`/`Adjustment`/`SpecialCharge`) | เรียก `editableGuard.assertEditable()` ก่อนสุด แล้วเรียก `updateBillingCycle()` ตรงๆ ถ้ามี open cycle | **Core** |
| EP-35 | `roomSubscription`/`adjustment`/`specialCharge` repository ×3 | เพิ่ม `findById` | Required |
| EP-36 | Update orchestrator ×3 | เรียก `editableGuard.assertEditable()` ก่อนสุด แล้วเรียก `updateBillingCycle()` ตรงๆ พร้อม `previousSourceId=before.id` | **Core** |
| EP-37 | DI container ×3 | wire `billingCycleRepo` + `editableGuard` ตรงเข้า orchestrator — **ไม่มี** `eventBus`/`subscribe` | **Core** |

---

## Data Flow

```
User สร้าง/แก้ไข RoomSubscription (หรือ Adjustment/SpecialCharge)
  → Orchestrator: editableGuard.assertEditable(workSpaceId, referenceDate)
      └── มี cycle PAID ครอบคลุม referenceDate อยู่ → throw BillingCyclePaidLockError (จบทันที ไม่บันทึกอะไรเลย)
  → findByName guard → (soft-replace) create/update
  → billingCycleRepository.findOpenCycleByDate(workSpaceId, referenceDate)
      ├── ไม่พบ cycle เปิดอยู่ (DRAFT/PUBLISHED) → จบ (ยังไม่มีบิลให้ sync)
      └── พบ → billingCycleRepository.updateBillingCycle(  ← เรียกตรง ไม่ผ่าน event bus
              workSpaceId,
              [{..., sourceId: after.id, previousSourceId: before?.id ?? null}],
              cycleMonth, cycleYear, actorId,
          )
              ├── match InvoiceItem ด้วย previousSourceId (ถ้ามี) หรือ name (fallback)
              ├── deactivate item เดิม + create item ใหม่ (reason=REASON_CORRECTION, sourceId=after.id)
              └── recompute grandTotal / totalAmount (เหมือน Part 1 เดิมทุกประการ)
      → ถ้า sync ล้มเหลว exception จะ propagate ขึ้นไปหา orchestrator เรียกตรงๆ (ไม่มี handler/event boundary
        แยกออกไปคอยกลืน error) → usecase's try/catch จับได้ตามปกติ, logAuditFail แล้ว throw ต่อ
```

---

## Out of Scope (รอบนี้) — บันทึกไว้เผื่อทำต่อ

- **`CommonExpense` sync** — ต้องมี logic ใหม่ recompute แบ่งเงินข้ามทุกห้อง (`FIXED`/`PER_ROOM`/`PER_PERSON`)
  แนะนำให้ reuse `BillingCalculationService`'s per-category calculation แทนที่จะเขียนแยก แต่ scope ใหญ่กว่านี้มาก
  ควรแยกเป็น feature ของตัวเอง
- **`UtilitySetting` sync** — ไม่มี use case จริง (ไม่มีผลย้อนหลัง) ข้ามได้เลย
- **Delete → sync (ลบ item จากบิลที่ generate ไปแล้ว)** — ต้องเพิ่ม removal path ใน `updateBillingCycle()`
  (ตอนนี้เป็น upsert-only) และตัดสินใจเรื่อง grandTotal — เก็บไว้พิจารณารอบหน้าถ้าต้องการ
- **Meter's `updateBillingCycle` call site ก็ยังไม่ได้ปรับให้ส่ง `previousSourceId`** — ไม่จำเป็นเพราะ name-matching
  ของ meter ทำงานถูกต้องอยู่แล้ว (label คงที่) แต่ถ้าจะ harden เพิ่มในอนาคตก็ทำได้โดยไม่กระทบอะไร (field เป็น optional)

---

## ⚠️ ประเด็นที่ต้อง brainstorm ต่อ ก่อนเริ่ม implement Part 4.2

Part 4.1 เสร็จแล้ว ส่วน Part 4.2 (Direct Sync) ยังไม่เริ่มเขียนโค้ดตามคำขอ — ระหว่างรีวิวพบ 3 จุดที่ควรคุยกันให้จบก่อน
เริ่ม เพราะกระทบทั้งความถูกต้องและขอบเขตงาน:

1. **PAID-lock guard ของ `RoomSubscription` (EP-33) น่าจะผิด** — ใช้ `new Date()` (วันนี้) เป็น reference date เพราะ
   `RoomSubscription` ไม่มี field วันที่ของตัวเอง แต่ subscription เป็น config ต่อเนื่อง ไม่ใช่ transaction ณ จุดเวลา
   เดียวแบบ `Adjustment`/`SpecialCharge`/meter — ผลคือจะบล็อกการแก้ไข subscription ได้ตลอดช่วงที่ cycle ปัจจุบันเป็น
   `PAID` แล้ว (ซึ่งอาจกินเวลาส่วนใหญ่ของเดือน) ทั้งที่การแก้ไขนั้นตั้งใจจะมีผลกับรอบถัดไป ไม่ได้ตั้งใจแก้ข้อมูลของบิลที่จ่าย
   ไปแล้ว และ sync ก็ไม่มีทางแตะ cycle ที่ `PAID` อยู่แล้ว (`findOpenCycleByDate` กรองเฉพาะ `DRAFT`/`PUBLISHED`) —
   guard นี้จึงอาจบล็อกโดยไม่ได้ปกป้องอะไรจริง ต้องตัดสินใจว่าจะตัด guard นี้ออกจาก `RoomSubscription` (เหลือแค่
   `Adjustment`/`SpecialCharge` ที่มี reference date จริง) หรือออกแบบเงื่อนไขใหม่ให้ตรงกว่านี้
2. **ไม่มี atomicity ระหว่าง soft-replace กับ sync** — `repository.update()`/`create()` commit ใน `$transaction`
   ของตัวเองก่อน แล้ว `updateBillingCycle()` เปิด `$transaction` แยกต่างหากอีกที ถ้า sync fail entity ที่บันทึกไปแล้ว
   จะไม่ถูก rollback — โยน error กลับไปให้ผู้เรียกรู้ (ดีกว่าไม่รู้เลยแบบ event) แต่ไม่ใช่ atomicity จริง ต้องตัดสินใจว่า
   ยอมรับสภาพนี้ (documented limitation เหมือน meter) หรือจะรีแฟกเตอร์ให้ทั้งสอง repository รับ external transaction
   client ร่วมกันได้ (งานใหญ่กว่ามาก)
3. **ตรวจสอบความจำเป็นก่อนลงมือ** — แก้ subscription/adjustment/special-charge หลังบิลของงวดนั้นถูกสร้างไปแล้ว
   (`DRAFT`/`PUBLISHED`) น่าจะเป็นเคสไม่บ่อย ลองประเมินว่าคุ้มกับของที่ต้อง implement (guard classes, `findById`
   เพิ่ม 3 repo, wiring เข้า 6 orchestrator) หรือควรจะ scope ให้เล็กลง/เลื่อนไปก่อนจนกว่าจะเห็น pattern การใช้งานจริง
