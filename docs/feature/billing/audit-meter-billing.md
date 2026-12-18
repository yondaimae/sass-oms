# Audit: Meter Record ↔ Billing Page Consistency

## Overview

`app/meter-record/page.tsx` และ `app/billing/page.tsx` ผูกกันด้วยคีย์เดียวกันคือ `(cycleMonth, cycleYear, roomId)` — meter page บันทึกเลขมิเตอร์ ส่วน billing page อ่านมิเตอร์นั้นมาคำนวณ/แสดงผล invoice ของรอบบิลเดียวกัน
Server-side guard (`existsPaidCycle`) ป้องกันไม่ให้สร้าง/แก้ไข MeterRecord เมื่อรอบบิลอยู่ในสถานะ `PAID` แล้ว — ส่วนนี้ทำงานถูกต้องและมี test คุมอยู่แล้ว

เอกสารนี้เป็นผลจากการ audit สอง page นี้เทียบกัน โฟกัส 4 แกน: **cross-page data consistency, state synchronization, error handling gap, และ logic alignment ของ Option B (DB-generated id → `sourceId`)**
พบว่าโครงสร้างหลัก (workspace scoping, cycle lookup, PAID guard) ถูกต้องและสอดคล้องกันแล้ว แต่มี **4 จุด (EP)** ที่ยังไม่ consistent ระหว่างสอง page ตามรายละเอียดด้านล่าง

**Decision (confirmed):** สถานะ `DRAFT` และ `PUBLISHED` ให้แก้ไข MeterRecord ได้ทุกฟีเจอร์เท่ากันหมด ไม่มี per-room หรือ per-feature lock ย่อย — ล็อกเฉพาะตอน `PAID` เท่านั้น และต้องมี **guard เดียว** (single source of truth) ต่อฝั่ง frontend/backend แทนการเช็คซ้ำหลายจุด:
- **Frontend:** `isBillingLocked = billingCycle?.status === "PAID"` (มีอยู่แล้ว) — ตัด `lockedByInvoiceRoomIds` ทิ้ง (EP-3)
- **Backend:** `MeterEditableGuardService.assertEditable()` ตัวเดียว ใช้ร่วมกันทั้ง create/update/delete orchestrator (EP-4)

**สิ่งที่ตรวจแล้วว่าถูกต้อง (ไม่ต้องแก้):**
- `billingCycleFindByPeriodAction` (meter page) และ `billingCycleAction` (billing page) เรียก `IBillingCycleRepository.findByMonth(workSpaceId, cycleMonth, cycleYear)` ตัวเดียวกัน — cycle lookup ไม่มี drift
- ทั้งสอง action inject `workSpaceId` จริงจาก `authorizedHelper()` ฝั่ง server เสมอ — ไม่ขึ้นกับค่าที่ client ส่งมา
- `MeterRecordCreateOrchestrator` และ `MeterRecordUpdateOrchestrator` มี `existsPaidCycle` guard ก่อนเขียนข้อมูลทุกครั้ง แม้ client state จะ stale
- `fetchGenerationData*` (ใช้ตอน generate invoice จริง) filter `isActive: true` ถูกต้องอยู่แล้ว — เงินคำนวณจาก active record เท่านั้น
- `InvoicePreviewDialog` / `InvoiceCapture` จับคู่ `item.sourceId === record.id` แบบ exact match — Option B ใช้งานถูกต้องในจุดนี้

---

## Part 1 — Effect Point Analysis

### EP-1 · `server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts` — `findByCycle()` ⚠️ CORE

**ปัญหา:** method นี้ถูก inject เป็น `IMeterReadingRepository` ให้ `BillingCycleOrchestrator` (ผ่าน `server/billing/di/billing.container.ts`) เพื่อสร้างสรุปมิเตอร์ที่แสดงบน billing page — แต่ query ไม่ filter `isActive: true` และ `orderBy` เรียงแค่ `roomId: 'asc'` เท่านั้น ไม่มี tie-break ตามเวลา

เมื่อมีการแก้ไขมิเตอร์ (correction flow: record เก่า `isActive=false` + record ใหม่ `isActive=true`, คนละ id แต่ `roomId+type+cycleMonth+cycleYear` เดียวกัน) query นี้จะ return ทั้งสอง record ปนกัน แล้วให้ผู้เรียก `.find()` เอาตัวแรกที่เจอ — ไม่รับประกันว่าจะได้ตัวที่ active

```ts
// ก่อน — server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts:184-196
const data = await this.client.meterReading.findMany({
    where: {
        roomId: {in: roomId},
        cycleMonth,
        cycleYear,
        deletedAt: null,
    },
    orderBy: {roomId: 'asc'},
});

// หลัง — เพิ่ม isActive: true ให้ตรงกับ fetchGenerationData* (ที่ถูกอยู่แล้ว)
const data = await this.client.meterReading.findMany({
    where: {
        roomId: {in: roomId},
        cycleMonth,
        cycleYear,
        isActive: true,
        deletedAt: null,
    },
    orderBy: {roomId: 'asc'},
});
```

**Impact ปลายทาง:** `billingCycle.orchestrator.ts:35,53-54` (`meterByRoom` map + `meterDetail`) และ `app/billing/page.tsx:166-167` (`RoomBillingData.waterUsage`/`electricUsage`) จะได้เลขมิเตอร์ที่ active จริงเสมอ ตรงกับที่ meter page แสดง

---

### EP-2 · `app/billing/page.tsx` — สอง path การอ่านมิเตอร์ไม่ตรงกัน (internal inconsistency)

**ปัญหา:** billing page มีทางอ่านข้อมูลมิเตอร์ 2 ทางที่แยกกันเป็นอิสระ:

1. **Room-list summary** (`RoomBillingData.waterUsage`/`electricUsage`, `app/billing/page.tsx:166-167`) — มาจาก `findByCycle()` ที่ match ด้วย `(roomId, type)` แล้ว `.find()` ตัวแรก → ได้รับผลกระทบจาก EP-1
2. **Invoice preview/capture** (`InvoicePreviewDialog.tsx:90`, `InvoiceCapture.tsx:68`) — match ด้วย `record.id === item.sourceId` แบบ exact primary-key → ถูกต้องเสมอไม่ว่าจะมี correction กี่ครั้ง

ก่อนแก้ EP-1 ทั้งสอง path อาจแสดงเลขมิเตอร์ไม่ตรงกันสำหรับห้องเดียวกัน (list แสดงเลขเก่า, preview แสดงเลขที่ใช้คำนวณจริง)

**แก้ไข:** เป็นผลพลอยได้จาก EP-1 โดยตรง — ไม่ต้องแก้โค้ดเพิ่ม เพียงยืนยันด้วย manual test ว่าหลัง EP-1 แล้วตัวเลขสองจุดตรงกันสำหรับห้องที่เคยมีการแก้ไขมิเตอร์

---

### EP-3 · `app/meter-record/page.tsx` — `lockedByInvoiceRoomIds` ขัดกับ decision ✅ RESOLVED

**Decision (confirmed):** `DRAFT` และ `PUBLISHED` แก้ไขได้ทุกฟีเจอร์เท่ากันหมด (ไม่มี per-room lock แยกย่อย) — ล็อกทั้งหน้าเมื่อ `PAID` เท่านั้น เป็น **single guard** ตัวเดียวฝั่ง frontend คือ `isBillingLocked`

เดิม `lockedByInvoiceRoomIds` เพิ่ม logic แยกสำหรับ lock เฉพาะบางห้องตอน `DRAFT` (ถ้า invoice ของห้องนั้นหลุดจาก `DRAFT` ไปแล้ว) — logic นี้ขัดกับ decision ใหม่ที่ต้องการให้ `DRAFT`/`PUBLISHED` แก้ไขได้ **ทั้งหมด** จึงต้อง**ลบทิ้ง** ไม่ใช่แก้เงื่อนไข

```ts
// ปัจจุบัน — app/meter-record/page.tsx:449-463 — มี 2 guard ซ้อนกัน
const isBillingLocked = billingCycle?.status === "PAID";

const lockedByInvoiceRoomIds = useMemo(() => {
    if (!billingCycle || billingCycle.status !== "DRAFT") return new Set<string>();
    return new Set(
        (billingCycle.invoices ?? [])
            .filter((inv) => inv.status !== "DRAFT")
            .map((inv) => inv.roomId),
    );
}, [billingCycle]);

function isInputDisabled(roomId: string): boolean {
    if (isBillingLocked) return true;
    return lockedByInvoiceRoomIds.has(roomId);
}

// หลัง — เหลือ guard เดียว ไม่มี per-room lock
const isBillingLocked = billingCycle?.status === "PAID";

function isInputDisabled(_roomId: string): boolean {
    return isBillingLocked;
}
```

**Impact:** ลบ `lockedByInvoiceRoomIds` ทั้ง `useMemo` block, เปลี่ยน `isInputDisabled` เหลือ parameter เดียว (หรือไม่รับ parameter เลยถ้า caller อนุญาต — แต่คง signature `(roomId: string)` ไว้เพื่อไม่ต้องแก้ call site ทุกจุดใน `MeterCard`/table row) เพื่อไม่ทำให้ diff บวมเกินจำเป็น
ทุกจุดที่เรียก `isInputDisabled(room.id)` ไม่ต้องแก้ เพราะ signature เดิมยังใช้ได้ — มีผลแค่ return value ที่ไม่ผูกกับ `lockedByInvoiceRoomIds` อีกต่อไป

---

### EP-4 · Backend — รวม PAID guard เป็น **single guard** ใช้ร่วมกันทั้ง create/update/delete ⚠️ CORE

**ปัญหา (เดิม):** `MeterRecordCreateOrchestrator` และ `MeterRecordUpdateOrchestrator` ต่างคน copy logic เดียวกันซ้ำกันคนละที่ (`existsPaidCycle(...)` แล้ว `throw MeterRecordBillingCyclePaidError()`) และ `MeterRecordDeleteOrchestrator` ไม่มี guard นี้เลย → กฎ "แก้ไขได้เมื่อ DRAFT/PUBLISHED, ห้ามเมื่อ PAID" กระจายอยู่ 2 จุดและขาดอยู่ 1 จุด ไม่มี single source of truth

**แก้ไข:** ดึง logic ออกมาเป็น guard class ตัวเดียว ให้ทั้ง 3 orchestrator เรียกใช้ร่วมกัน — เพิ่ม/แก้/ลบ MeterRecord ต้องผ่าน guard เดียวกันนี้เท่านั้น

```ts
// ใหม่ — server/meter/domain/services/meterEditableGuard.service.ts
import {IBillingCycleUpdateRepository} from "@/server/meter/domain/contracts/billingCycleUpdate.repository";
import {MeterRecordBillingCyclePaidError} from "@/server/meter/domain/errors/meter.error";

export class MeterEditableGuardService {
    constructor(
        private readonly billingCycleRepository: IBillingCycleUpdateRepository,
    ) {
    }

    // single source of truth: DRAFT/PUBLISHED แก้ไขได้ทุกฟีเจอร์, PAID ห้ามทุกฟีเจอร์
    public async assertEditable(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<void> {
        const hasPaidCycle = await this.billingCycleRepository.existsPaidCycle(workSpaceId, cycleMonth, cycleYear);
        if (hasPaidCycle) throw new MeterRecordBillingCyclePaidError();
    }
}
```

**Create/Update — แทนที่ inline check ด้วย guard เดียวกัน:**

```ts
// meterRecordCreate.orchestrator.ts — เดิม
const hasPaidCycle = await this.billingCycleRepository.existsPaidCycle(workSpaceId, cycleMonth, cycleYear);
if (hasPaidCycle) throw new MeterRecordBillingCyclePaidError();

// meterRecordCreate.orchestrator.ts — หลัง
await this.meterEditableGuard.assertEditable(workSpaceId, cycleMonth, cycleYear);
```

```ts
// meterRecordUpdate.orchestrator.ts — เดิม
const hasPaidCycle = await this.billingCycleRepository.existsPaidCycle(workSpaceId, command.cycleMonth, command.cycleYear);
if (hasPaidCycle) throw new MeterRecordBillingCyclePaidError();

// meterRecordUpdate.orchestrator.ts — หลัง
await this.meterEditableGuard.assertEditable(workSpaceId, command.cycleMonth, command.cycleYear);
```

**Delete — เพิ่ม guard เดียวกันเป็นจุดที่ขาดอยู่:**

```ts
// meterRecordDelete.orchestrator.ts — หลัง
export class MeterRecordDeleteOrchestrator {
    constructor(
        private readonly meterRecordRepository: IMeterRecordRepository,
        private readonly meterEditableGuard: MeterEditableGuardService,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string): Promise<MeterRecordEntity | null> {
        const existing = await this.meterRecordRepository.findById(command.id, workSpaceId); // ← ต้องเพิ่ม method นี้ถ้ายังไม่มี
        if (!existing) throw new Error('Meter record not found');

        await this.meterEditableGuard.assertEditable(workSpaceId, existing.cycleMonth, existing.cycleYear);

        const result = await this.meterRecordRepository.softDelete(command, workSpaceId);
        if (!result) {
            throw new Error('Failed to delete meter record');
        }
        return result;
    }
}
```

**DI — สร้าง guard instance เดียว แชร์ให้ทั้ง 3 orchestrator (`server/meter/di/meterRecord.container.ts`):**

```ts
const meterEditableGuard = new MeterEditableGuardService(billingCycleRepo);

const meterRecordCreateOrchestrator = new MeterRecordCreateOrchestrator(
    meterRecordPrismaRepository, billingConfigRepo, roomRepo, utilitySettingRepo, eventBus,
    billingCycleRepo, meterEditableGuard, // ← inject guard เดียวกัน
);
const meterRecordUpdateOrchestrator = new MeterRecordUpdateOrchestrator(
    meterRecordPrismaRepository, eventBus, billingCycleRepo, meterEditableGuard,
);
const meterRecordDeleteOrchestrator = new MeterRecordDeleteOrchestrator(
    meterRecordPrismaRepository, meterEditableGuard,
);
```

**หมายเหตุขอบเขต:** `app/meter-record/page.tsx` ปัจจุบันไม่มีปุ่มลบ (import แค่ `meterRecordCreateAction`) จึงยังไม่มีช่องทางกดผ่าน UI แต่ `meterRecordDeleteAction` เป็น server action ที่เรียกตรงได้ — ต้องปิดช่องโหว่นี้ก่อนเปิดใช้ delete UI

**Impact:**
- ไฟล์ใหม่ 1 ไฟล์: `server/meter/domain/services/meterEditableGuard.service.ts`
- แก้ constructor 3 orchestrator (create/update/delete) ให้รับ `meterEditableGuard`
- `IMeterRecordRepository` ต้องมี method หา record เดี่ยวด้วย `id` (เช่น `findById`) ถ้ายังไม่มี — เช็คก่อน implement
- `billingCycleRepository` ยังต้องถูก inject เข้า create/update เหมือนเดิม (ใช้ทั้ง `existsPaidCycle` ผ่าน guard และ `existsDraftAndPublishCycle` โดยตรงสำหรับ event publishing) — ไม่ได้ตัดออก แค่ไม่เรียก `existsPaidCycle` ตรงๆ อีกต่อไป
- ต้องอัปเดต test mock ทั้ง 3 orchestrator spec ให้ inject `meterEditableGuard` (mock ด้วย `{assertEditable: vi.fn()}`) แทนการ mock `existsPaidCycle` แยกทีละที่

---

## Part 1 — Summary Table

| # | ไฟล์ | การเปลี่ยนแปลง | ความสำคัญ |
|---|------|----------------|----------|
| EP-1 | `meterRecord.prisma.repository.ts` → `findByCycle()` | เพิ่ม `isActive: true` ใน where clause | **Core** |
| EP-2 | `app/billing/page.tsx` (room-list summary) | ไม่ต้องแก้โค้ด — เป็นผลพลอยได้จาก EP-1, ต้อง manual verify | Verify only |
| EP-3 | `app/meter-record/page.tsx` → `lockedByInvoiceRoomIds` | ✅ Resolved — ลบทิ้ง เหลือ guard เดียวคือ `isBillingLocked` | **Core** |
| EP-4 | `meterRecordCreate/Update/Delete.orchestrator.ts` | ดึง PAID check ออกเป็น `MeterEditableGuardService` ตัวเดียว ใช้ร่วมกันทั้ง 3 orchestrator | **Core** |

---

## Fix Priority

1. **EP-1** — one-line fix, ผลกระทบสูงสุด (แก้ทั้ง cross-page consistency และ internal consistency ของ billing page เอง) ทำก่อน
2. **EP-4** — สร้าง `MeterEditableGuardService` แล้วต่อเข้า create/update (refactor) + delete (ปิดช่องโหว่ที่ขาด) ในคราวเดียว
3. **EP-3** — ลบ `lockedByInvoiceRoomIds` ฝั่ง frontend ให้เหลือ guard เดียว ทำคู่กับ EP-4 เพื่อให้ frontend/backend ยึด decision เดียวกัน (DRAFT/PUBLISHED = แก้ไขได้หมด, PAID = ล็อกหมด)

## Out of Scope (พบระหว่าง audit แต่ไม่เกี่ยวกับหัวข้อนี้โดยตรง)

- `meter-record/page.tsx` ยังไม่มี UI สำหรับเรียก `meterRecordUpdateAction` (import แค่ create action) — ไม่กระทบ audit นี้เพราะไม่มีช่องทางแก้ไข record เดี่ยวผ่านหน้านี้อยู่แล้ว
