# Edit Invoice — Room Subscription (Recurring, Unbounded) — Plan

> **สถานะ:** ✅ Implemented (ตรวจจากโค้ดจริง 2026-10-03 ระหว่าง production readiness check — `RoomSubscriptionInvoiceReviseStrategy` (`server/billing/applications/invoice-item-revise/strategies/roomSubscriptionRevise.strategy.ts`)) — บรรทัดสถานะเดิมค้างเป็น "ดราฟต์" ทั้งที่ implement แล้ว
>
> (สถานะเดิม: **สถานะ:** ดราฟต์แผนเท่านั้น — **ยังไม่มีโค้ดถูกแก้** รอ approve ก่อนเริ่ม implement)
> เอกสารนี้คือ Roadmap ข้อ 4 (`ROOM_SUBSCRIPTION`) ของ `docs/feature/billing/plan-adjust-invoice.md` แบบละเอียด
> — mirror pattern เดียวกับ `docs/feature/billing/edit-invoice-adjustment.md` (recurring, sync กลับ source)
> และ `docs/feature/billing/edit-invoice-special-charge.md` (guard + lineage + delete-intent fork) แต่
> `RoomSubscription` มีจุดต่างสำคัญที่ทำให้ guard/delete-intent ต้องออกแบบใหม่บางส่วน — ดูข้อ 2
>
> **ยังไม่ได้คุยกับผู้ใช้เรื่อง decision ใดๆ ในเอกสารนี้** (ต่างจาก 2 เอกสารก่อนหน้าที่มี "Decisions Recap"
> เพราะคุยกันไปแล้ว) — ข้อ 3 ด้านล่างจึงเป็น **Open Decisions พร้อมคำแนะนำ** ไม่ใช่ข้อสรุปที่ฟันธงแล้ว

## 1. Analysis — สถานะปัจจุบัน (ตรวจจากโค้ดจริง)

### 1.1 Schema/Entity ปัจจุบัน (`prisma/schema/billing.prisma`)

```prisma
model RoomSubscription {
  id          String     @id @default(cuid())
  roomId      String
  workSpaceId String
  name        String     // เช่น "ค่าที่จอดรถ"
  amount      Decimal
  isActive    Boolean    @default(true)
  reason      String     @default("บันทึกประจำเดือน") @db.Text
  referenceId String?
  createdAt/updatedAt/deletedAt

  @@index([roomId])
}
```

**ไม่มี field วันที่ผูกกับ "ช่วงเวลาที่มีผล" เลยสักตัว** (ต่างจาก `Adjustment` ที่มี `startMonth`/`endMonth`
และ `SpecialCharge` ที่มี `occurredAt`) — `RoomSubscription` เป็น **"Recurring แบบไม่มีขอบเขต"** ตัวแรกในระบบ:
1 แถวมีผลตั้งแต่ถูกสร้าง (`isActive: true`) ไปเรื่อยๆ จนกว่าจะถูกแทนที่/ลบ ไม่มี "วันหมดอายุ" ในตัวเอง —
generation query ยืนยันเรื่องนี้ (`billingCycle.prisma.repository.ts`, ทั้ง 3 method):

```ts
this.client.roomSubscription.findMany({
    where: {roomId: room.id, isActive: true, deletedAt: null},
})
```

ไม่มี date filter ใดๆ เลย — ต่างจาก `Adjustment`/`SpecialCharge` — **ข้อนี้ไม่ต้องแก้อะไรเลยตอน implement
แผนนี้** (ดูข้อ 4.5)

### 1.2 `update()` มี lineage บางส่วนอยู่แล้ว แต่ `softDelete()` ยังขาด

โค้ดจริงที่ตรวจแล้ว (`server/billing/infrastructure/prisma/roomSubscription.prisma.repository.ts`):

- **`update()` มี soft-replace pattern อยู่แล้วและทำถูกต้องกว่าที่ `Adjustment`/`SpecialCharge` เคยเป็นตอนเริ่ม
  ต้นเสียอีก** — deactivate แถวเก่า (`isActive:false`) + สร้างแถวใหม่ผูก `referenceId` กับ
  `reason: REASON_CORRECTION` ในทรานแซกชันเดียว (บรรทัด 121-135) และมี guard กันแก้แถวที่ถูกแทนที่ไปแล้ว
  (`supersededBy` check) อยู่แล้วด้วย
- **`softDelete()` ยังไม่ครบ** — ปัจจุบันตั้งแค่ `deletedAt`, **ไม่ตั้ง `isActive: false` และไม่ตั้ง `reason`**
  ใดๆ เลย (บรรทัด 151-154) แม้ generation query จะกรอง `deletedAt: null` อยู่แล้วจึงไม่กระทบการออกบิล
  (ไม่ใช่บั๊กเชิงตัวเลข) แต่เป็น data-hygiene gap แบบเดียวกับ Adjustment P1.3 (`deactivateSource` เดิมไม่ set
  `reason`) — เสียโอกาสมี audit signal ว่า "ทำไมรายการนี้ถึงหยุดเก็บเงิน"
- **ไม่มี Editable Guard เลย** ทั้ง create/update/delete — เหมือน Gap #1 ที่ `Adjustment`/`SpecialCharge` เจอมา
  ก่อน (`RoomSubscriptionCreateOrchestrator`/`UpdateOrchestrator`/`DeleteOrchestrator` เช็คแค่
  `findByName` ซ้ำ ไม่เช็ค `BillingCycle` เลย)

### 1.3 `InvoiceItemReviseOrchestrator` ยังไม่มี strategy ของ `SUBSCRIPTION`

`server/billing/di/invoice.container.ts` — `strategies` map ผูกไว้แค่ `UTILITY`/`ADJUSTMENT`/
`SPECIAL_CHARGE` เท่านั้น `SUBSCRIPTION` (ค่า `ItemCategory` จริงตาม `invoiceItem.entity.ts` — **ไม่ใช่**
`ROOM_SUBSCRIPTION`) ยังไม่มีทางแก้ผ่าน Edit Invoice เลยตอนนี้

### 1.4 Generation/Regenerate flow — ยืนยันว่า InvoiceItem เป็น frozen snapshot เสมอ

ตรวจ `invoiceRegenerate.orchestrator.ts` แล้ว: `regenerate` **ปฏิเสธทันทีถ้าห้องนั้นมี `Invoice` อยู่แล้วใน
cycle นี้** (`InvoiceAlreadyExistError`, บรรทัด 38-44) — แปลว่าไม่มี code path ไหนในระบบที่ "re-read"
`RoomSubscription` ปัจจุบันมาทับ `InvoiceItem` ที่ generate ไปแล้วโดยไม่ผ่าน `InvoiceItemReviseOrchestrator`
**ข้อเท็จจริงนี้สำคัญต่อการออกแบบ guard ในข้อ 2/3** — ต่างจาก `Adjustment`/`SpecialCharge` ตรงที่ความเสี่ยง
"ตัวเลขบนบิลผิดจริง" นั้น**ต่ำกว่า** (แก้ config หลังบิล generate ไปแล้ว ไม่ทำให้ invoice เดือนนั้นเพี้ยน
เพราะเป็น snapshot ที่แข็งตัวแล้ว)

## 2. ทำไม RoomSubscription ออกแบบต่างจาก Adjustment/SpecialCharge ไม่ได้ copy ตรงๆ

| ประเด็น | `SpecialCharge` | `Adjustment` | `RoomSubscription` |
|---|---|---|---|
| ขอบเขตเวลา | 1 แถว = 1 เหตุการณ์ (`occurredAt`) | 1 แถว = ช่วง `[startMonth, endMonth]` | **ไม่มีเลย** — มีผลตั้งแต่สร้างจนกว่าจะถูกแทนที่/ลบ |
| ผลกระทบของการแก้ config ต่อบิลที่ generate ไปแล้ว | ไม่กระทบ (ad-hoc, ไม่ recur) | ไม่กระทบเดือนที่ผ่านไปแล้ว แต่กระทบเดือนอนาคตถ้า `endMonth` ยังไม่ถึง | ไม่กระทบเดือนที่ generate ไปแล้วเลย (ข้อ 1.4) — กระทบแค่เดือนถัดไปที่ยังไม่ generate |
| เหตุผลหลักที่ต้อง lock | ป้องกัน "แก้ค่าที่ invoice ไปแล้วแบบไม่มี audit trail เชื่อมกลับบิล" | เหมือนกัน + ป้องกันย่อ/ขยายช่วงเวลาย้อนหลัง | **เหตุผลเดียวคือ audit-trail/consistency** — ไม่มีความเสี่ยงเชิงตัวเลขบนบิลเลย (ข้อ 1.4) |
| "delete" ควรหมายถึงอะไร | Waive (ครั้งนี้ terminal) vs Defer (เลื่อนไปงวดหน้า) | ยังไม่มี concept นี้ (ranged, ไม่ auto-carry) | **เหมือน SpecialCharge แต่กลับทิศ**: "ลบแค่บิลนี้บิลเดียว" (เดือนหน้ายังเก็บต่อ) vs "ยกเลิกบริการถาวร" (เดือนหน้าไม่เก็บอีกแล้ว) — ดูข้อ 3.3 |

**สรุปนัยสำคัญ:** เพราะ `InvoiceItem` เป็น frozen snapshot เสมอ (ข้อ 1.4) การแก้ `RoomSubscription` ผ่าน
Settings **ไม่มีทางทำให้ตัวเลขบนบิลที่ generate ไปแล้วผิดได้เลย** ไม่ว่าจะมี guard หรือไม่ — ต่างจาก
`Adjustment`/`SpecialCharge` ที่เอกสารเดิมอ้างเหตุผลนี้เป็นหลัก ดังนั้น guard ของ `RoomSubscription` (ถ้าจะมี)
มีเป้าหมายแคบกว่าเดิม: **บังคับให้การแก้ไขค่าที่ "เพิ่งถูกใช้ไปแล้ว" ต้องทิ้ง audit trail ที่ผูกกับบิลจริงไว้
(ผ่าน Edit Invoice) แทนที่จะแก้เงียบๆ ผ่าน Settings โดยไม่มีใครรู้ว่าทำไม** — เป็นเรื่อง data governance ไม่ใช่
correctness bug เหมือน 2 ตัวก่อน — สำคัญพอที่จะถามผู้ใช้ตรงๆ ว่าต้องการ guard เข้มแค่ไหน (ข้อ 3.1)

## 3. Open Decisions (ต้องตัดสินใจก่อน implement)

### 3.1 Guard scope — ต้อง lock update()/delete() ผ่าน Settings แค่ไหน

**ตัวเลือก A (แนะนำ) — Binary whole-record lock มิเรอร์ `SpecialCharge`:** เพิ่ม
`RoomSubscriptionEditableGuardService` เช็คว่า "แถวนี้เคยถูกใช้ในบิลที่ generate ไปแล้วหรือยัง" โดย reuse
`IBillingCycleRepository.findLatestCycleMonthInPeriod(workSpaceId, ym(existing.createdAt), '9999-12')`
ที่มีอยู่แล้ว (ไม่ต้องเพิ่ม repository method ใหม่เลย — ใช้ `createdAt` ของแถวเป็น anchor แทน `startMonth` ที่
`Adjustment` มีจริง) ถ้าเจอ (ไม่ null) = ล็อก `update()`/`softDelete()` ทั้งคู่ ต้องไปแก้ผ่าน Edit Invoice แทน —
`create()` **ไม่ล็อกเลย** (เหตุผล: แถวใหม่ไม่มีทางย้อนไปกระทบเดือนที่ผ่านไปแล้ว ไม่มี field ให้ระบุวันย้อนหลังด้วย
ต่างจาก `Adjustment.startMonth` ที่ผู้ใช้กำหนดย้อนหลังได้)

- ข้อดี: consistent กับ policy ของทั้ง `Adjustment`/`SpecialCharge` (มี `BillingCycle` แล้ว = ล็อก), cheap
  (ไม่มี schema change, reuse method เดิม), บังคับ audit trail ทุกครั้งที่แก้ของที่เคยออกบิลแล้ว
- ข้อเสีย: เข้มกว่าที่ "จำเป็นจริงๆ" ในแง่ correctness (ข้อ 1.4/2 แสดงว่า update() ธรรมดาไม่เคยทำให้บิลเก่าเพี้ยน)
  ผู้ใช้ Settings อาจรู้สึกว่าโดนบล็อกการ "แค่ขึ้นราคาสำหรับเดือนหน้า" ทั้งที่ปลอดภัยจริงๆ

**ตัวเลือก B — ไม่ล็อก update()/delete() เลย:** ปล่อย Settings แก้ได้อิสระเหมือนเดิม (เพราะพิสูจน์แล้วว่า
ปลอดภัยเชิงตัวเลข) เพิ่มแค่ `reviseCorrection`/`createForInvoice`/`deactivateSource` สำหรับ Edit Invoice
เท่านั้น โดยไม่มี guard ฝั่ง Settings เลย

- ข้อดี: UX เดิมไม่เปลี่ยน, ลด scope การ implement
- ข้อเสีย: ไม่ consistent กับ policy ที่วางไว้แล้วสำหรับ `Adjustment`/`SpecialCharge`, เสี่ยง "แก้ config เงียบๆ
  โดยไม่มีใครรู้ว่าทำไมตัวเลขเดือนก่อนกับตอนนี้ไม่ตรงกัน" แม้จะไม่กระทบตัวเลขบนบิลจริงก็ตาม

> **คำแนะนำ:** เลือก **ตัวเลือก A** — ต้นทุนต่ำมาก (reuse ของเดิมหมด ไม่มี schema change) และรักษาความ
> consistent ของ policy ทั้งระบบไว้ แต่เป็นจุดที่อยากให้ผู้ใช้ยืนยันเพราะเหตุผลเชิง correctness อ่อนกว่า 2
> ฟีเจอร์ก่อนหน้าจริง (ข้อ 2)

### 3.2 Create ผ่าน Edit Invoice ควรสร้าง `RoomSubscription` จริงด้วยไหม (ไม่ใช่แค่ `InvoiceItem`)

`Adjustment`/`SpecialCharge` เวลา `op: 'create'` จะสร้าง source แถวใหม่ (bounded/ad-hoc) แต่ยังต้องรอ
`endMonth`/เดือนถัดไปเพื่อจะ recur เอง — สำหรับ `RoomSubscription` (recurring เต็มรูปแบบไม่มีวันหมดอายุ) ถ้า
สร้างผ่าน Edit Invoice แล้ว**ไม่**สร้าง `RoomSubscription` แถวจริงคู่กัน เดือนถัดไปรายการนี้จะหายไปจากบิล
ทันที (ผิดจากธรรมชาติของ "subscription")

> **คำแนะนำ:** `op: 'create'` สำหรับ `SUBSCRIPTION` **ต้อง** สร้าง `RoomSubscription` แถวจริง (isActive:true,
> reason: `REASON_ADDED`) ควบคู่กับ `InvoiceItem` เสมอ — ไม่ใช่แค่รายการเฉพาะบิลเดียวเหมือน ad-hoc — นี่คือ
> ความต่างสำคัญจาก `create()` ของ `Adjustment`/`SpecialCharge` ที่ scope แค่ 1 เดือน/1 บิล

### 3.3 Delete-intent fork — "ลบแค่บิลนี้" vs "ยกเลิกบริการถาวร"

มิเรอร์ `SpecialCharge` Phase 2 (`waive`/`defer`) แต่ความหมายกลับทิศกัน เพราะ `RoomSubscription` recur
โดย default (ไม่เหมือน `SpecialCharge` ที่ terminal โดย default):

- **`intent: 'removeFromBill'`** (ค่า default ถ้าไม่ส่งมา) — ลบเฉพาะ `InvoiceItem` ของบิลนี้บิลเดียว
  (เช่น เดือนนี้บิลผิดเพราะรวมรายการที่ไม่ควรมี) **`RoomSubscription` ต้นทางยังคง `isActive:true` เหมือนเดิม**
  — เดือนถัดไปยังถูกเก็บเงินตามปกติ
- **`intent: 'cancelSubscription'`** — ลบ `InvoiceItem` ของบิลนี้ **และ** `deactivateSource()` ทำให้
  `RoomSubscription` ต้นทาง `isActive:false` (`reason` ใหม่ เช่น `REASON_SUBSCRIPTION_CANCELLED`) — เดือน
  ถัดไปไม่ถูกเก็บเงินอีกต่อไป (เคสจริง: ผู้เช่ายกเลิกที่จอดรถ/เน็ตเสริม เริ่มเดือนนี้)

> **คำแนะนำ:** implement ทั้ง 2 intent ตั้งแต่แรก — เป็น use case ที่เกิดขึ้นจริงบ่อยกว่า
> waive-vs-defer ของ SpecialCharge เสียอีก (ยกเลิกบริการเสริมกลางคันเป็นเรื่องปกติของหอพัก)

## 4. Design (ตาม decision ที่แนะนำในข้อ 3 — ปรับได้ถ้าผู้ใช้เลือกตัวเลือกอื่น)

### 4.1 `RoomSubscriptionEditableGuardService`

ใหม่: `server/billing/domain/services/roomSubscriptionEditableGuard.service.ts`

```ts
export class RoomSubscriptionEditableGuardService {
    constructor(private readonly billingCycleRepository: IBillingCycleRepository) {
    }

    // createdAt ของแถวเป็น anchor เดียวที่มี (ไม่มี startMonth ให้ใช้แบบ Adjustment) — หา "เดือนล่าสุดที่
    // ถูก invoice ไปแล้ว" นับตั้งแต่แถวนี้เริ่มมีผล จนถึงปัจจุบัน/อนาคต (ไม่มีวันหมดอายุ = endMonth '9999-12')
    private async findLockedUntilMonth(workSpaceId: string, createdAt: Date): Promise<string | null> {
        if (isBillingCycleLockBypassed()) return null;
        const ym = `${createdAt.getFullYear()}-${String(createdAt.getMonth() + 1).padStart(2, '0')}`;
        return this.billingCycleRepository.findLatestCycleMonthInPeriod(workSpaceId, ym, '9999-12');
    }

    // create ไม่ล็อกเลย (ดูข้อ 3.1) — ไม่มีเมธอด assertCreatable

    public async assertUpdatable(workSpaceId: string, createdAt: Date): Promise<void> {
        if ((await this.findLockedUntilMonth(workSpaceId, createdAt)) !== null) {
            throw new RoomSubscriptionBillingCycleLockedError();
        }
    }

    public async assertDeletable(workSpaceId: string, createdAt: Date): Promise<void> {
        if ((await this.findLockedUntilMonth(workSpaceId, createdAt)) !== null) {
            throw new RoomSubscriptionBillingCycleLockedError();
        }
    }
}
```

ไม่ต้องเพิ่ม method ใหม่ใน `IBillingCycleRepository` เลย (ต่างจาก Adjustment/SpecialCharge ที่ต้องเพิ่ม
`findLatestCycleMonthInPeriod`/`findCycleContainingDate` ใหม่ — ตอนนี้มีทั้งคู่อยู่แล้ว)

Wire เข้า orchestrator:
- `RoomSubscriptionUpdateOrchestrator` — โหลดแถวเดิมก่อน (`findById` ใหม่ — ดูข้อ 4.4) แล้วเรียก
  `assertUpdatable(workSpaceId, existing.createdAt)` ก่อน `findByName` เดิม
- `RoomSubscriptionDeleteOrchestrator` — โหลดแถวก่อนลบเพื่อรู้ `createdAt` แล้วเรียก
  `assertDeletable(workSpaceId, existing.createdAt)`
- `RoomSubscriptionCreateOrchestrator` — ไม่แก้ (ไม่มี guard ตามข้อ 3.1)

### 4.2 Lineage retrofit — `softDelete()`

`RoomSubscriptionPrismaRepository.softDelete()` เพิ่ม `isActive: false` และ `reason` เข้าไปใน
`data: {deletedAt: new Date()}` เดิม:

```ts
const deleted = await this.client.roomSubscription.update({
    where: {id},
    data: {deletedAt: new Date(), isActive: false, reason: REASON_REMOVED_FROM_INVOICE},
});
```

(reuse `REASON_REMOVED_FROM_INVOICE` ที่มีอยู่แล้วจาก `auditReason.constant.ts` — ความหมาย "ลบออกจากระบบ"
ตรงกับที่ใช้แล้วสำหรับ `Adjustment.deactivateSource()`)

### 4.3 Repository methods ใหม่ (`IRoomSubscriptionRepository`)

```ts
findById(id: string, workSpaceId: string): Promise<RoomSubscriptionEntity | null>; // ใหม่ — guard ต้องใช้

// ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (op: 'update') — ไม่เปิด $transaction เอง, รับ tx จาก UoW
reviseCorrection(command: {
    previousSourceId: string; name: string; amount: number; actorId: string; workSpaceId: string;
}): Promise<{ sourceId: string; amount: number }>;

// ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (op: 'create') — สร้าง RoomSubscription จริง (recurring
// ต่อจากนี้ไป ไม่ใช่ scope แค่ 1 เดือนแบบ Adjustment/SpecialCharge) ดูข้อ 3.2
createForInvoice(command: {
    roomId: string; name: string; amount: number; actorId: string; workSpaceId: string;
}): Promise<{ sourceId: string; amount: number }>;

// ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (op: 'delete') — intent ตามข้อ 3.3
// 'removeFromBill' (default) = ไม่แตะ source เลย, 'cancelSubscription' = isActive:false + reason ใหม่
deactivateSource(sourceId: string, workSpaceId: string, intent?: 'removeFromBill' | 'cancelSubscription'): Promise<void>;
```

`reviseCorrection()`/`createForInvoice()`/`deactivateSource()` ทั้ง 3 **ไม่เปิด `$transaction` เอง** (mirror
`AdjustmentPrismaRepository`/`SpecialChargePrismaRepository` เป๊ะๆ) — `RoomSubscriptionPrismaRepository`
constructor ต้องเปลี่ยนจาก `PrismaClient` เป็น `PrismaClient | ITransactionClient` (`update()` เดิมที่เปิด
`$transaction` เองยังใช้ instance ที่ผูกกับ `prisma` singleton จาก `roomSubscription.container.ts` ตามปกติ
ไม่กระทบ — เหมือนที่ `AdjustmentPrismaRepository` โดนแก้ไปแล้ว)

**`deactivateSource(sourceId, workSpaceId, intent)`** สำคัญ: `'removeFromBill'` (หรือไม่ส่ง `intent` มา)
**ไม่ต้องทำอะไรกับ `RoomSubscription` เลย** (แค่ orchestrator ฝั่ง Invoice `isActive=false` ตัว `InvoiceItem`
เอง) — ต่างจาก `SpecialCharge.deactivateSource` ที่ทุก intent ต้องแตะ source เพราะ `SpecialCharge` ไม่มี
"เดือนหน้ายังเก็บต่อ" เป็นค่า default (ad-hoc) `deactivateSource()` ของ `RoomSubscription` จึงเป็น no-op
เมื่อ `intent === 'removeFromBill'`

### 4.4 Strategy — `server/billing/applications/invoice-item-revise/strategies/roomSubscriptionRevise.strategy.ts`

```ts
export class RoomSubscriptionInvoiceReviseStrategy implements IInvoiceItemReviseStrategy {
    constructor(private readonly roomSubscriptionRepository: IRoomSubscriptionRepository) {
    }

    public async revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult> {
        if (!item.sourceId) throw new Error('InvoiceItem is missing sourceId required for room subscription revise');
        const parsed = RoomSubscriptionReviseInputSchema.parse(input);
        const result = await this.roomSubscriptionRepository.reviseCorrection({
            previousSourceId: item.sourceId,
            name: parsed.name,
            amount: parsed.amount,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });
        return {mode: 'computed', amount: result.amount, sourceId: result.sourceId};
    }

    public async create(roomId: string, input: unknown, ctx: CreateContext): Promise<InvoiceItemCreateResult> {
        const parsed = RoomSubscriptionReviseInputSchema.parse(input);
        const result = await this.roomSubscriptionRepository.createForInvoice({
            roomId, name: parsed.name, amount: parsed.amount, actorId: ctx.actorId, workSpaceId: ctx.workSpaceId,
        });
        return {name: parsed.name, amount: result.amount, sourceId: result.sourceId};
    }

    // intent ตามข้อ 3.3 — ไม่ส่งมา/'removeFromBill' = แก้แค่บิลนี้, 'cancelSubscription' = ปิด source ถาวร
    public async deactivateSource(sourceId: string, ctx: ReviseContext, intent?: 'waive' | 'defer'): Promise<void> {
        // ต้องขยาย IInvoiceItemReviseStrategy.deactivateSource ให้ intent เป็น union รวม
        // 'removeFromBill' | 'cancelSubscription' (ของ SUBSCRIPTION) กับ 'waive' | 'defer' (ของ
        // SPECIAL_CHARGE) เดิม — หรือเปลี่ยนเป็น string ธรรมดาแล้วให้แต่ละ strategy กำหนด literal ของตัวเอง
        // (ดู "ผลกระทบต่อไฟล์เดิม" ข้อ 4.6)
        await this.roomSubscriptionRepository.deactivateSource(sourceId, ctx.workSpaceId, intent as never);
    }
}
```

### 4.5 DTO ใหม่ (`invoiceItemRevise.dto.ts`)

```ts
export const RoomSubscriptionReviseInputSchema = z.object({
    name: z.string().min(1, MessageKeyMap.validate.required),
    amount: DecimalInputSchema,
});
export type RoomSubscriptionReviseInput = z.infer<typeof RoomSubscriptionReviseInputSchema>;
```

`op: 'delete'` intent field ต้องรองรับทั้งชุดของ `SPECIAL_CHARGE` (`'waive' | 'defer'`) และของ
`SUBSCRIPTION` (`'removeFromBill' | 'cancelSubscription'`) — ขยาย enum รวม:

```ts
z.object({
    op: z.literal('delete'),
    invoiceItemId: z.string().min(1),
    intent: z.enum(['waive', 'defer', 'removeFromBill', 'cancelSubscription']).optional(),
}),
```

(แต่ละ strategy ที่ไม่รู้จัก literal ของ category อื่น ignore ได้เหมือนเดิม — `MeterInvoiceReviseStrategy`/
`AdjustmentInvoiceReviseStrategy` ไม่ implement `deactivateSource` หรือ ignore parameter นี้อยู่แล้ว)

### 4.6 ผลกระทบต่อไฟล์เดิม

| ไฟล์ | เปลี่ยนอะไร |
|---|---|
| `invoiceItemRevise.strategy.ts` | `deactivateSource(sourceId, ctx, intent?: 'waive' \| 'defer' \| 'removeFromBill' \| 'cancelSubscription')` — ขยาย union type ของ `intent` |
| `roomSubscription.repository.ts` | เพิ่ม `findById`/`reviseCorrection`/`createForInvoice`/`deactivateSource` |
| `roomSubscription.prisma.repository.ts` | constructor → `PrismaClient \| ITransactionClient`; เพิ่ม 4 method ข้างต้น; แก้ `softDelete()` (ข้อ 4.2) |
| `roomSubscriptionUpdate.orchestrator.ts` | เพิ่ม `RoomSubscriptionEditableGuardService` เข้า constructor, เรียก `assertUpdatable` ก่อน `findByName` |
| `roomSubscriptionDelete.orchestrator.ts` | เพิ่ม `RoomSubscriptionEditableGuardService`, เรียก `assertDeletable` ก่อน `softDelete` |
| `roomSubscription.container.ts` | ประกอบ `RoomSubscriptionEditableGuardService` เข้า update/delete orchestrator |
| `billing.error.ts` | เพิ่ม `RoomSubscriptionBillingCycleLockedError`, `RoomSubscriptionNotFoundError` |
| `auditReason.constant.ts` | เพิ่ม `REASON_SUBSCRIPTION_CANCELLED` (เช่น `'ยกเลิกบริการเสริม ไม่เรียกเก็บเงินต่อ'`) |
| `invoiceItemRevise.dto.ts` | เพิ่ม `RoomSubscriptionReviseInputSchema`; ขยาย `intent` enum ของ `op: 'delete'` (ข้อ 4.5) |
| `invoice.container.ts` | เพิ่ม `RoomSubscriptionPrismaRepository(tx)` + `RoomSubscriptionInvoiceReviseStrategy` ผูกใต้ key `SUBSCRIPTION` |

`InvoiceItemReviseOrchestrator.execute()`/`IInvoiceRepository.reviseItems()` **ไม่ต้องแก้อะไรเลย** — generic
skeleton (`update`/`delete`/`create` ops) รองรับ category ใหม่ได้ทันทีแค่เพิ่ม strategy เข้า map (พิสูจน์แล้ว
ตอนเพิ่ม `SPECIAL_CHARGE`) `CreateContext` เดิม (`cycleMonth`/`cycleStartDate`) ไม่ถูกใช้โดย
`RoomSubscriptionInvoiceReviseStrategy.create()` เลย (ไม่มี field วันที่ให้ scope) — ignore ได้เหมือนที่
`AdjustmentInvoiceReviseStrategy.create()` ignore `cycleStartDate`

### 4.7 Generation query — ไม่ต้องแก้ (ยืนยันซ้ำจากข้อ 1.1/1.4)

`fetchGenerationDataForRoom`/`fetchGenerationData`/`fetchGenerationDataForRooms` ทั้ง 3 จุดคง query
`roomSubscription.findMany({where: {roomId, isActive: true, deletedAt: null}})` เดิมไว้ทั้งหมด — ไม่มี
carry-over/deferred concept แบบ `SpecialCharge` Phase 2 เพราะ `RoomSubscription` ไม่มี "พลาดแล้วเลื่อนไป
งวดหน้า" (ถ้าจะเก็บย้อนหลัง ใช้ `op: 'create'` ผ่าน Edit Invoice ของบิลที่ถูกต้องแทน)

### 4.8 Frontend

- **`/settings/room-subscription`**: เพิ่ม lock banner (boolean ต่อแถว, mirror รูปแบบของ
  `/settings/special-charge` ไม่ใช่ split-aware แบบ `/settings/adjustment` เพราะ guard เป็น binary ตามข้อ
  4.1) — โหลด `lockedUntil`/`isLocked` ต่อแถว (action ใหม่ wrap `assertUpdatable`/มี query อย่างเดียวไม่
  throw เช่น `findLockedStatus`), disable ปุ่มแก้ไข/ลบถ้า locked, ลิงก์ไปหน้า Billing → Edit Invoice
- **`app/billing/components/billing.types.ts`**: เพิ่ม `EditInvoiceSubscriptionItem` (`invoiceItemId`,
  `name`, `amount`) และ field `subscriptionItems: EditInvoiceSubscriptionItem[]` ใน `EditInvoiceData`
- **`app/billing/page.tsx`** (`handleOpenEditInvoice`): เพิ่ม filter block เดียวกับ `adjustmentItems`/
  `specialChargeItems` (`item.category === 'SUBSCRIPTION' && item.isActive && item.id`) และรวมเข้าเงื่อนไข
  "ไม่มีรายการให้แก้ไข" (`length === 0` check เดิม เพิ่ม `subscriptionItems.length === 0` เข้าไปด้วย)
- **`EditInvoiceDialog.tsx`**: เพิ่ม `subscriptionItemSchema`/`newSubscriptionSchema` (name+amount ไม่มี
  type enum เหมือน adjustment), field array `subscriptionItems`/`newSubscriptions`, UI block ต่อรายการมีปุ่ม
  ลบแบบ **2 ปุ่มแยกกัน** ("ลบแค่บิลนี้" / "ยกเลิกบริการถาวร") มิเรอร์ปุ่ม defer/waive ของ `specialChargeItems`
  แต่ label ต่างกันตามข้อ 3.3, ส่ง `intent: 'removeFromBill' | 'cancelSubscription'` ตามปุ่มที่กด

## 5. Roadmap / ลำดับ Implementation (หลัง approve ข้อ 3)

1. Audit reason constant ใหม่: `REASON_SUBSCRIPTION_CANCELLED`
2. Errors ใหม่: `RoomSubscriptionBillingCycleLockedError`, `RoomSubscriptionNotFoundError`
3. `IRoomSubscriptionRepository`/`RoomSubscriptionPrismaRepository` — เพิ่ม `findById`, constructor →
   `PrismaClient | ITransactionClient`, แก้ `softDelete()` (ข้อ 4.2), เพิ่ม `reviseCorrection`/
   `createForInvoice`/`deactivateSource` (ข้อ 4.3)
4. `RoomSubscriptionEditableGuardService` ใหม่ (ข้อ 4.1), wire เข้า update/delete orchestrator +
   `roomSubscription.container.ts`
5. DTO: `RoomSubscriptionReviseInputSchema`, ขยาย `intent` enum ของ `op: 'delete'` (ข้อ 4.5)
6. `IInvoiceItemReviseStrategy.deactivateSource` ขยาย union type ของ `intent`
7. `RoomSubscriptionInvoiceReviseStrategy` ใหม่ (ข้อ 4.4), wire เข้า `invoice.container.ts` (ข้อ 4.6)
8. Frontend: `/settings/room-subscription` lock banner, `billing.types.ts`/`page.tsx`/`EditInvoiceDialog.tsx`
   เพิ่มรองรับ `SUBSCRIPTION` (ข้อ 4.8)
9. Tests: guard service spec (ครอบ `assertUpdatable`/`assertDeletable`, bypass dev env), repository spec
   (`reviseCorrection`/`createForInvoice`/`deactivateSource` ทั้ง 2 intent), strategy spec, orchestrator spec
   เพิ่ม multi-category batch case (`SUBSCRIPTION` + category อื่นในคำขอเดียว), component test ของ
   `EditInvoiceDialog` ปุ่ม intent 2 แบบ
10. Docs: อัปเดตสถานะ roadmap ข้อ 4 ใน `plan-adjust-invoice.md` ว่า implement แล้ว

## 6. Risks & Edge Cases

- **Guard เข้มกว่าที่จำเป็นจริง (ข้อ 3.1 ตัวเลือก A)** — ถ้าผู้ใช้รู้สึกว่า UX ของ Settings ถูกบล็อกบ่อยเกินไป
  ทั้งที่ปลอดภัยเชิงตัวเลข ให้พิจารณากลับไปตัวเลือก B ภายหลังได้ (ไม่กระทบ schema/lineage ที่ implement ไปแล้ว
  เพราะ guard เป็น layer แยกต่างหาก ถอดออกได้โดยไม่กระทบ revise/create/deactivateSource)
- **`intent: 'removeFromBill'` ทำให้ `InvoiceItem` หายไปแต่ `RoomSubscription` ต้นทางยัง active** — ถ้าเดือน
  ถัดไป generate ใหม่ รายการนี้จะโผล่กลับมาบนบิลตามปกติ (by design ตามข้อ 3.3 ไม่ใช่บั๊ก) ต้องสื่อสารใน UI ให้
  ชัดว่าการลบนี้เป็นแค่ "เดือนนี้" ไม่ใช่ยกเลิกถาวร
- **Race condition เดียวกับ Adjustment/SpecialCharge (P1.7/P2.4)** — `assertUpdatable`/`assertDeletable` เช็ค
  แค่ ณ ขณะเรียก ยอมรับความเสี่ยงเดียวกัน ไม่เพิ่ม lock พิเศษ
- **`findLatestCycleMonthInPeriod` เป็น workspace-wide ไม่ scope ตาม `roomId`** — เหมือน guard ของ
  `Adjustment`/`SpecialCharge` ทุกประการ (known simplification ที่ยอมรับมาแล้ว) แปลว่าห้อง A แก้
  `RoomSubscription` อาจถูกล็อกเพราะห้อง B ในบิลเดียวกันถูก generate ไปแล้ว แม้ห้อง A เองยังไม่มี `Invoice`
  เลยก็ตาม — ยอมรับ trade-off เดิมเพื่อความเรียบง่าย ไม่ query เพิ่มระดับห้อง
