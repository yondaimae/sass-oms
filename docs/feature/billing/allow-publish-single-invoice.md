# เพิ่มปุ่ม "เผยแพร่บิล" รายห้อง — ปิด gap ที่ invoice ตกหล่นเข้ารอบ publish/paid แล้วไม่มีทางไปต่อ

> **สถานะ:** ✅ Implemented — user รัน `make migrate-dev` + `make prisma-generate` แล้ว (2026-08-22),
> `tsc --noEmit` ยืนยันแล้วว่า error ที่เคยรออยู่หายไป เหลือแค่ manual E2E verification

## บริบท/ปัญหา

ต่อยอดจาก `docs/feature/billing/allow-missed-room-invoice-after-publish.md` (อนุญาตสร้าง invoice ห้องที่
ตกหล่นเข้ารอบที่ publish/paid ไปแล้ว) — user พบ gap ใหม่ที่เกิดจาก fix นั้นโดยตรง: invoice ที่สร้างใหม่นี้มี
status `DRAFT` เสมอ (`billingCycle.prisma.repository.ts:297` — `status: 'DRAFT'`) แต่ **ไม่มีทางไหนเลยที่จะ
เปลี่ยน status ของมันต่อไปได้อีก** เพราะ action ที่มีอยู่ทั้งหมดที่แก้ status ทำงานที่ระดับ **cycle ทั้งก้อน**
ไม่ใช่ต่อ invoice:

- `BillingCyclePublishOrchestrator.execute()` (`billingCyclePublish.orchestrator.ts:17-19`) — guard
  `existing.status !== 'DRAFT'` → throw `BillingCycleNotDraftError` ถ้า cycle ไม่ใช่ DRAFT แล้ว (เคย publish
  ไปแล้วครั้งหนึ่ง)
- `BillingCycleMarkPaidOrchestrator.execute()` — guard `existing.status !== 'PUBLISHED'` → throw
  `BillingCycleNotPublishedError` ถ้า cycle ไม่ใช่ PUBLISHED (เช่น ถูก mark paid ไปแล้ว)
- ทั้งสอง repository method (`publish()`, `markAllWithStatus()` — `billingCycle.prisma.repository.ts:379-416`)
  เป็น bulk update (`tx.invoice.updateMany({where: {billingCycleId: id}, ...})`) เปลี่ยนทุก invoice ในรอบ
  พร้อมกันทีเดียว ไม่มี WHERE กรองตาม status เดิมของแต่ละ invoice เลย

ผลคือ: ถ้า cycle publish ไปแล้วแล้วมีห้องตกหล่นถูกเพิ่มเข้ามาทีหลัง (DRAFT) → ไม่มีปุ่มไหนให้กด publish ซ้ำ
(cycle ไม่ใช่ DRAFT แล้ว) ถ้า cycle ถูก mark paid ไปแล้วด้วย → แย่กว่านั้นคือ mark-paid ก็เรียกไม่ได้เช่นกัน
(cycle ไม่ใช่ PUBLISHED แล้ว) — invoice ห้องนั้นติดค้างที่ DRAFT ถาวร ไม่มีทางไปต่อเลย

### สิ่งที่ระบบมีอยู่แล้วซึ่งเป็น precedent ตรงตัว

`InvoiceMarkPaidOrchestrator` (`server/billing/applications/invoice-mark-paid/invoiceMarkPaid.orchestrator.ts`)
คือ action **ต่อ invoice เดียว** ที่มีอยู่แล้ว (ไม่ใช่ bulk) — เรียกจาก `ConfirmPaymentDialog` ผ่าน
`invoiceMarkPaidAction`, guard บน `Invoice.status` โดยตรง (`invoiceRepository.markPaid()` ที่
`invoice.prisma.repository.ts:66-90` — `findFirst({where: {id, status: 'PUBLISHED', ...}})`, คืน `null` ถ้า
invoice ไม่ใช่ PUBLISHED → orchestrator throw `InvoiceNotPublishedError`) — **แต่ path นี้ใช้ได้ก็ต่อเมื่อ
invoice เป็น PUBLISHED อยู่แล้วเท่านั้น** ซึ่งเป็นสาเหตุที่คุยกันไว้ว่าทำไม invoice ที่ตกหล่นต้องผ่าน PUBLISHED
ก่อนเสมอ ไม่ข้ามไป PAID ตรงๆ — เพื่อให้ path "ยืนยันการชำระเงิน" ที่มีอยู่แล้วนี้ใช้งานได้ปกติกับ invoice ทุกใบ
ไม่ว่าจะถูกสร้างตอนไหนก็ตาม

**สิ่งที่ขาดหายไปคือ counterpart ของ `InvoiceMarkPaidOrchestrator` ฝั่ง publish** — action ต่อ invoice เดียว
ที่เปลี่ยน DRAFT → PUBLISHED โดยไม่แตะ cycle เลย ระบบมี error class `InvoiceNotPublishedError` (ใช้แล้วใน
markPaid) แต่ยังไม่มี `InvoiceNotDraftError` (ต้องสร้างใหม่)

## แนวทางแก้ไข

### 1. Prisma schema — เพิ่ม enum value (ต้องรัน migration เอง)

`prisma/schema/billing.prisma` — เพิ่ม `INVOICE_PUBLISH` ใน `BillingCycleEventAction` enum (ข้าง
`INVOICE_MARK_PAID` ที่มีอยู่แล้ว) สำหรับบันทึกลง `BillingCycleEvent` (audit trail ที่มีอยู่แล้ว ตาม
`docs/feature/billing/billing-audit-trial.md`):

```prisma
enum BillingCycleEventAction {
  GENERATE
  PUBLISH
  MARK_PAID
  DELETE
  INVOICE_BATCH_CREATE
  INVOICE_MARK_PAID
  INVOICE_PUBLISH   // ← เพิ่มบรรทัดนี้
  INVOICE_CANCEL
  INVOICE_REGENERATE
  INVOICE_ITEM_REVISE
}
```

> ผมจะแก้แค่ schema ไฟล์นี้เท่านั้น — รบกวนรัน `make migrate-dev name=add_invoice_publish_event_action` และ
> `make prisma-generate` เองหลัง approve แผนนี้ (ตาม convention เดิมของโปรเจกต์)

### 2. Domain error ใหม่ — `server/billing/domain/errors/billing.error.ts`

```ts
export class InvoiceNotDraftError extends DomainError {
    readonly code = 'error.billing.invoiceNotDraft';
    constructor() { super('error.billing.invoiceNotDraft', 400); }
}
```

### 3. Repository — `server/billing/domain/repositories/invoice.repository.ts` + `invoice.prisma.repository.ts`

เพิ่ม method `publishSingle` (ตั้งชื่อคู่กับ `createSingle` ที่มีอยู่แล้ว, แยกจาก
`billingCycleRepository.publish()` ที่เป็น bulk ระดับ cycle) — mirror `markPaid()` เป๊ะๆ แค่กลับทิศทาง
status:

```ts
// interface
publishSingle(id: string, workSpaceId: string, actorId: string): Promise<InvoiceEntity | null>;
```

```ts
// prisma impl
public async publishSingle(id: string, workSpaceId: string, actorId: string): Promise<InvoiceEntity | null> {
    const existing = await this.client.invoice.findFirst({
        where: {id, status: 'DRAFT', deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
    });
    if (!existing) return null;

    const updated = await this.client.$transaction(async (tx) => {
        const invoice = await tx.invoice.update({
            where: {id},
            data: {status: 'PUBLISHED'},
            include: {items: true},
        });
        await tx.billingCycleEvent.create({
            data: {workSpaceId, billingCycleId: invoice.billingCycleId, invoiceId: invoice.id, action: 'INVOICE_PUBLISH', actorId},
        });
        return invoice;
    });
    return this.toDomain(updated);
}
```

**ไม่แตะ `cycle.status` เลย** — ต่างจาก `billingCycleRepository.publish()`/`markAllWithStatus()` ที่ bulk
update ทั้งก้อน จงใจ**ไม่ทำ cascade กลับไปที่ cycle** ในงานนี้ (เช่น "ถ้า publish invoice ตัวสุดท้ายที่ยังเป็น
DRAFT ในรอบที่ cycle.status ยังเป็น DRAFT อยู่ ให้ bump cycle เป็น PUBLISHED อัตโนมัติ") เพราะ:
- สถานการณ์จริงที่ user เจอ คือ cycle เป็น PUBLISHED/PAID ไปแล้วตั้งแต่ก่อนห้องตกหล่นถูกสร้าง — ไม่มี "cycle
  ที่ยัง DRAFT" ให้ cascade อยู่แล้วในเคสนี้
- ถ้าจะทำ cascade ให้ปลอดภัยจริง (ไม่ downgrade invoice ที่ PAID ไปแล้วกลับเป็น PUBLISHED โดยไม่ตั้งใจ ในกรณี
  ที่ user เผลอใช้ปุ่มนี้ publish invoice ทีละใบ**ก่อน**ที่ cycle จะถูก publish แบบ bulk) ต้องเขียน
  bulk-update ตัวใหม่ที่กรองเฉพาะ invoice ที่ยัง DRAFT เท่านั้น (ต่างจาก `publish()` เดิมที่ update ทุก invoice
  แบบไม่กรอง status) — เป็นงานคนละ scope กับ bug ที่ report มา ไม่ทำล่วงหน้า (กัน over-engineer)

### 4. Use-case module ใหม่ — `server/billing/applications/invoice-publish/`

```ts
// invoicePublish.orchestrator.ts
export class InvoicePublishOrchestrator {
    constructor(private readonly invoiceRepository: IInvoiceRepository) {}

    public async execute(command: DeleteIdCommand, workSpaceId: string, actorId: string): Promise<InvoiceEntity> {
        const result = await this.invoiceRepository.publishSingle(command, workSpaceId, actorId);
        if (!result) throw new InvoiceNotDraftError();
        return result;
    }
}
```

`invoicePublish.usecase.ts` — audit logging layer, mirror `InvoiceMarkPaidUseCase` เป๊ะๆ (action:
`'InvoicePublish'`, entityType: `'Invoice'`)

### 5. Server Action — `server/billing/infrastructure/actions/invoicePublish.action.ts`

mirror `invoiceMarkPaid.action.ts` เป๊ะๆ (เปลี่ยนแค่ usecase ที่เรียก)

### 6. DI container — `server/billing/di/invoice.container.ts`

เพิ่ม `invoicePublishOrchestrator`/`invoicePublishUseCase` (ประกอบด้วย `invoicePrismaRepository` ตัวเดียว
ไม่ต้องมี dependency อื่น) แล้ว export `invoicePublishUseCase` เพิ่มใน return object

### 7. Frontend

`RoomActionsMenu.tsx` — เพิ่ม prop `onPublishInvoice: () => void` และ menu item ใหม่เมื่อ
`invoiceStatus === 'DRAFT'` (icon `Send` จาก lucide-react):

```tsx
{invoiceStatus === 'DRAFT' && (
    <DropdownMenuItem onClick={onPublishInvoice} className="gap-2">
        <Send className="h-4 w-4"/>เผยแพร่บิล
    </DropdownMenuItem>
)}
```

วางไว้เป็น direct action ไม่มี confirm dialog (ตรงกับแนวทาง ease-of-use ที่คุยกันไว้ — ไม่เพิ่ม ceremony ให้
action ที่ audit trail คุมอยู่แล้ว) — DRAFT invoice จะเห็นทั้ง "แก้ไขบิล" (มีอยู่แล้ว) และ "เผยแพร่บิล" (ใหม่)
พร้อมกัน ให้แก้ก่อนค่อย publish ได้ถ้าต้องการ

`BillingRoomList.tsx` — เพิ่ม prop `onOpenPublishInvoice: (roomId, roomNumber) => void` ส่งต่อเข้า
`RoomActionsMenu` ทั้ง 2 จุด (mobile card + desktop table)

`BillingPageClient.tsx` — เพิ่ม handler (pattern เดียวกับ `handleOpenConfirmPayment`):

```ts
const handlePublishInvoice = async (room: RoomBillingData) => {
    const invoice = invoiceByRoomId.get(room.id);
    if (!invoice?.id) return;
    try {
        const res = await invoicePublishAction({id: invoice.id});
        if (isResponseError(res)) { toast.error(t(res.message)); return; }
        toast.success('เผยแพร่บิลสำเร็จ');
        setIsCycleFetch(true);
    } catch {
        toast.error(t(MessageKeyMap.error.common));
    }
};
```

## Tests

### Business rule tests

- **Rule A** — `it('throws InvoiceNotDraftError when the invoice is not currently DRAFT')`: mock
  `publishSingle` คืน `null` (จำลอง invoice ที่เป็น PUBLISHED/PAID อยู่แล้ว หรือไม่พบ) → orchestrator ต้อง
  throw `InvoiceNotDraftError`
- **Rule B** — `it('returns the published invoice when the invoice was DRAFT')`: mock `publishSingle` คืน
  invoice ที่ status เปลี่ยนเป็น PUBLISHED แล้ว → orchestrator คืนค่านั้นตรงๆ ไม่มี side effect อื่น (ไม่เรียก
  billingCycleRepository ใดๆ เลย — ยืนยันว่าไม่มี cascade ไปที่ cycle ตามที่ตัดสินใจข้อ 3)
- **Rule C** (frontend, `RoomActionsMenu.spec.tsx`) — `it.each([...])`: แสดงปุ่ม "เผยแพร่บิล" เฉพาะเมื่อ
  `invoiceStatus === 'DRAFT'` เท่านั้น (ไม่โชว์ตอน `null`/`PUBLISHED`/`PAID`)
- **Rule D** (frontend) — `it('calls onPublishInvoice when the publish action is clicked')`

### Wiring/plumbing tests

- `invoicePublish.usecase.spec.ts` — re-throw error จาก orchestrator (mirror pattern เดิมทุก usecase)
- ไม่เพิ่ม integration test สำหรับ `publishSingle()` ใน `invoice.prisma.repository.spec.ts` รอบนี้ (ต้องมี
  `TEST_DATABASE_URL`/`make supabase-start` ซึ่ง environment นี้รันไม่ได้ — เหมือน repository method อื่นๆ
  ที่ verify ผ่าน manual/integration suite แยกที่ user รันเอง)

## Verification

1. รัน `make migrate-dev name=add_invoice_publish_event_action` แล้ว `make prisma-generate` ก่อน (schema
   เปลี่ยน) — **ผมจะไม่รันเอง** ตาม convention เดิม
2. `pnpm exec vitest run` ผ่านทั้งหมด
3. `pnpm exec tsc --noEmit` ไม่มี error ใหม่
4. `pnpm exec eslint` ไฟล์ที่แก้/เพิ่ม ไม่มี error ใหม่
5. Manual บน `pnpm dev`: ทำ flow จาก `allow-missed-room-invoice-after-publish.md` ต่อ — หลังเพิ่ม invoice
   ห้องตกหล่นเข้ารอบที่ publish/paid ไปแล้ว (status DRAFT) → เห็นปุ่ม "เผยแพร่บิล" ในเมนู Actions ของห้องนั้น
   → กด → invoice เปลี่ยนเป็น PUBLISHED, cycle.status ไม่เปลี่ยน → เมนู Actions อัปเดตเป็น "ยืนยันการชำระเงิน"
   (ตาม `RoomActionsMenu` logic เดิม) → กดยืนยันชำระเงินได้ปกติเหมือน invoice ใบอื่นทุกประการ (ยังไม่ได้ทำ —
   ต้อง migrate ก่อน)

## สรุปผลการ implement

ทำตามแผนทุกจุด เดินตาม TDD จริง (เขียน spec ก่อนทุกไฟล์ ยืนยัน red ก่อน implement):

1. **`invoicePublish.orchestrator.spec.ts`** (ใหม่) — Rule A (throw `InvoiceNotDraftError` เมื่อ
   `publishSingle` คืน `null`) + Rule B (คืน invoice ที่ publish แล้ว ไม่มี side effect ที่ cycle) — ยืนยัน
   red ก่อน (`Cannot find module './invoicePublish.orchestrator'`)
2. **`invoicePublish.usecase.spec.ts`** (ใหม่) — re-throw error จาก orchestrator — ยืนยัน red ก่อนเช่นกัน
3. **`RoomActionsMenu.spec.tsx`** — เพิ่ม Rule C (ไม่แสดงปุ่ม "เผยแพร่บิล" ตอน `null`/`PUBLISHED`/`PAID`,
   แสดงเฉพาะ `DRAFT`) + Rule D (`onPublishInvoice` ถูกเรียกตอนกด) — ยืนยัน red ก่อน (2 test ใหม่ fail จริง
   เพราะปุ่มยังไม่มี)
4. Implement ตามลำดับ: `InvoiceNotDraftError` (`billing.error.ts`) → `publishSingle()` ใน
   `IInvoiceRepository`/`InvoicePrismaRepository` (mirror `markPaid()` กลับทิศทาง, ไม่แตะ cycle.status) →
   `INVOICE_PUBLISH` enum ใน `prisma/schema/billing.prisma` → `InvoicePublishOrchestrator`/
   `InvoicePublishUseCase` → `invoicePublish.action.ts` → wiring ใน `invoice.container.ts` →
   `RoomActionsMenu.tsx` (prop + menu item icon `Send`) → `BillingRoomList.tsx` (thread prop ทั้ง mobile
   card และ desktop table — พลาดจุด desktop table ไปตอนแรกเพราะ indentation ต่างกันทำให้
   `replace_all` ไม่จับ ต้องแก้เพิ่มอีกจุด) → `BillingPageClient.tsx` (handler `handlePublishInvoice` + wire
   prop)
5. ทุก spec ไฟล์ที่ mock `IInvoiceRepository` (7 ไฟล์: slip-create, invoice-item-revise, invoice-preview,
   invoice-cancel, invoice-batch-create, invoice-regenerate, invoice-mark-paid) ต้องเพิ่ม `publishSingle:
   vi.fn()` เข้า mock object เพราะ interface เปลี่ยน — ไม่ได้ระบุไว้ในแผน แต่เป็นผลตรงไปตรงมาจากการเพิ่ม
   method ใหม่ใน interface
6. `BillingPageClient.spec.tsx` ต้องเพิ่ม `vi.mock('@/server/billing/infrastructure/actions/invoicePublish.action', ...)`
   เพิ่มอีก 1 module (เหมือน pattern ที่เจอตอนงาน server-render — static import ของ dialog/action ใหม่ทุกตัว
   ต้อง mock ก่อน component จะ render ได้ในเทส)

### สิ่งที่ปรับจากแผนตอน implement จริง

- `invoicePublishAction(invoice.id)` — แผนร่างไว้เป็น `invoicePublishAction({id: invoice.id})` แต่ตรวจสอบ
  `ConfirmPaymentDialog.tsx:66` (`invoiceMarkPaidAction(data.invoiceId)`) แล้วพบว่า `DeleteIdCommand = string`
  (ไม่ใช่ object) — แก้ call site ให้ส่ง string ตรงๆ ตาม convention เดิม

### ผลการรัน Quality Gates

- `pnpm exec vitest run` — 149 test files / 794 tests ผ่านทั้งหมด (เพิ่มจาก baseline 786)
- `pnpm exec tsc --noEmit` — มี type error ใหม่ **1 รายการที่คาดไว้แล้ว**:
  `invoice.prisma.repository.ts(123,100): Type '"INVOICE_PUBLISH"' is not assignable to type
  'BillingCycleEventAction'` — เกิดจาก Prisma client ที่ generate ไว้ยังไม่รู้จัก enum value ใหม่ (28 error
  รวม = 27 baseline เดิม + 1 รายการนี้) จะหายไปเองหลังรัน `make prisma-generate`
- `pnpm exec eslint` (ไฟล์ที่แก้/เพิ่มทั้งหมด) — 0 error, 1 warning เดิม (pre-existing, ไม่ใช่ regression)

### หลัง migrate (2026-08-22)

- Migration `prisma/migrations/20260822151639_invoice_add_enum_invoice_publish/` รันสำเร็จแล้ว, `make
  prisma-generate` รันแล้ว
- `pnpm exec tsc --noEmit` — error ที่เคยรออยู่ (`Type '"INVOICE_PUBLISH"' is not assignable to type
  'BillingCycleEventAction'`) หายไปแล้ว เหลือ 27 error เดิม (baseline, ไม่เกี่ยวกับงานนี้) เท่าเดิมกับก่อน
  migrate
- `pnpm exec vitest run` — 149 test files / 794 tests ผ่านทั้งหมด (ไม่เปลี่ยนจากก่อน migrate)
- `pnpm exec eslint` เฉพาะไฟล์ที่แก้/เพิ่มในงานนี้ — clean (0 error, 1 warning pre-existing)
  > หมายเหตุ: รัน `pnpm lint` (= `eslint .`) เต็ม repo แล้วพบ 34 error ใน `scratch-test-logo-upload.mjs` ที่
  > root — เป็นไฟล์ scratch ที่มีอยู่ก่อนแล้ว ไม่ได้แก้ไขในงานนี้ (ไม่อยู่ใน `git status` diff เลย) จึงไม่ใช่
  > regression จากงานนี้ ไม่ได้แตะไฟล์นั้น

### ยังไม่ได้ทำ

Manual E2E verification บน `pnpm dev` (ข้อ 5 ใน Verification) — พร้อมทำได้แล้วตอนนี้ (migration เสร็จแล้ว) แต่
ยังไม่ได้ลงมือทดสอบจริงผ่าน browser
