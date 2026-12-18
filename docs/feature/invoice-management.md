# Feature: Invoice Creation & Management

## Story

Implement a robust system for generating and managing invoices with the following business constraints:

1. **Billing Window** — Invoice creation is only allowed starting from the `cutOffDay` defined in `BillingConfig`.
2. **Batch Processing** — Limit invoice generation to a maximum of 50 rooms per batch. Admin can select specific rooms via checkbox UI. If not all rooms are processed, subsequent batches add invoices to the **same** billing cycle.
3. **Cancellation** — Allow cancellation of individual invoices on a per-room basis (not allowed if status is `PAID`).
4. **Re-generation** — Allow re-generating an invoice for a specific room within the same billing cycle after a cancellation (validates no active invoice already exists for that room+cycle).

---

## Files to Review Before Starting

These are the most critical files to read and understand before touching any code.

### Backend — Billing Domain

| File | Why |
|------|-----|
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` | `persistGeneration` creates a cycle + ALL invoices atomically. New methods `findOrCreateForPeriod` and `appendInvoicesToCycle` must be added without breaking the existing method. |
| `server/billing/infrastructure/prisma/invoice.prisma.repository.ts` | Current repo only has `list`, `markPaid`, `findByRoomAndCycle`. Need `cancel` and `createSingle`. |
| `server/billing/domain/repositories/billingCycle.repository.ts` | `IBillingCycleRepository` interface — extend with 3 new methods. |
| `server/billing/domain/repositories/invoice.repository.ts` | `IInvoiceRepository` interface — extend with 2 new methods. |
| `server/billing/domain/errors/billing.error.ts` | Existing domain errors — add 4 new ones. |
| `server/billing/applications/billing-cycle-generate/billingCycleGenerate.orchestrator.ts` | Understand how `MAX_ROOMS_PER_GENERATION = 50` and `BillingCycleExistError` are used — the new batch flow differs from this. |
| `server/billing/domain/services/billingCalculation.service.ts` | Pure calculation service — reused as-is. Review `BillingGenerationData` and `ComputedInvoiceData` interfaces. |
| `server/billing/di/invoice.container.ts` | DI wiring for invoice use-cases — update to include 3 new use-cases. |

### Cross-Domain Reference

| File | Why |
|------|-----|
| `server/meter/domain/contracts/billingConfig.repository.ts` | Reference contract pattern to copy for billing domain's `IBillingConfigRepository`. |
| `server/billing/infrastructure/prisma/billingConfig.prisma.repository.ts` | `findByWorkSpaceId` returns `{ cutOffDay: number }` — inject this impl into new orchestrators. |

### Frontend

| File | Why |
|------|-----|
| `app/billing/page.tsx` | Current page generates ALL rooms at once with no selection. Full revamp needed: checkbox selection, invoice status per room, cancel/re-generate actions. |

---

## Execution Policy

1. **Analyze**: อ่าน `CLAUDE.md` และไฟล์ที่ระบุข้างต้นก่อนเริ่ม Task ทุกข้อ
2. **Sequential Execution**: ทำตามลำดับ Task ด้านล่างทีละข้อ
3. **Wait for Approval**: หลังจบแต่ละ Task ให้ **หยุดรอการยืนยัน** ก่อนเริ่ม Task ถัดไปเสมอ
4. **Quality Gates**: รัน `pnpm lint` และ `pnpm build` ให้ผ่านก่อนรายงานผลทุก Task

---

## Task Breakdown

---

### Task 1 — Domain Layer: New Errors & Repository Contracts

**Goal:** ขยาย domain layer ด้วย error classes ใหม่, cross-domain contract, และ interface methods ใหม่ โดยยังไม่เขียน implementation.

#### 1.1 เพิ่ม Domain Errors ใน `server/billing/domain/errors/billing.error.ts`

```ts
// เพิ่ม 4 errors ต่อไปนี้

export class BillingWindowNotOpenError extends DomainError {
    readonly code = 'error.billing.billingWindowNotOpen';
    constructor() { super('error.billing.billingWindowNotOpen', 400); }
}

export class InvoiceAlreadyExistError extends DomainError {
    readonly code = 'error.billing.invoiceAlreadyExist';
    constructor() { super('error.billing.invoiceAlreadyExist', 400); }
}

export class InvoiceNotCancellableError extends DomainError {
    readonly code = 'error.billing.invoiceNotCancellable';
    constructor() { super('error.billing.invoiceNotCancellable', 400); }
}

export class InvoiceNotFoundError extends DomainError {
    readonly code = 'error.billing.invoiceNotFound';
    constructor() { super('error.billing.invoiceNotFound', 404); }
}
```

#### 1.2 สร้าง Cross-Domain Contract ใหม่

- **สร้างไฟล์**: `server/billing/domain/contracts/billingConfig.repository.ts`

```ts
export interface IBillingConfigRepository {
    findByWorkSpaceId(workSpaceId: string): Promise<{ cutOffDay: number }>;
}
```

#### 1.3 ขยาย `IBillingCycleRepository` ใน `server/billing/domain/repositories/billingCycle.repository.ts`

เพิ่ม 3 method signatures:

```ts
findOrCreateForPeriod(
    workSpaceId: string,
    startDate: Date,
    endDate: Date,
    dueDate: Date,
): Promise<BillingCycleEntity>;

appendInvoicesToCycle(
    cycleId: string,
    workSpaceId: string,
    invoices: ComputedInvoiceData[],
): Promise<BillingCycleEntity>;

fetchGenerationDataForRooms(
    workSpaceId: string,
    roomIds: string[],
    month: number,
    year: number,
): Promise<BillingGenerationData>;
```

#### 1.4 ขยาย `IInvoiceRepository` ใน `server/billing/domain/repositories/invoice.repository.ts`

เพิ่ม 2 method signatures:

```ts
cancel(id: string, workSpaceId: string): Promise<InvoiceEntity | null>;

createSingle(
    billingCycleId: string,
    roomId: string,
    grandTotal: number,
    items: InvoiceItemProps[],
): Promise<InvoiceEntity>;
```

**Checklist Task 1:**
- [ ] `billing.error.ts` — 4 new error classes
- [ ] `server/billing/domain/contracts/billingConfig.repository.ts` — new file
- [ ] `billingCycle.repository.ts` — 3 new method signatures
- [ ] `invoice.repository.ts` — 2 new method signatures
- [ ] `pnpm lint` ผ่าน
- [ ] `pnpm build` ผ่าน (interfaces ใหม่จะทำให้ PrismaRepository compile error — แก้ใน Task 2)

> **หมายเหตุ**: `pnpm build` อาจ fail เพราะ PrismaRepository ยังไม่ implement methods ใหม่ ให้ข้ามไปทำ Task 2 ก่อนแล้วค่อย run build รวมกัน

---

### Task 2 — Infrastructure Layer: Repository Implementation

**Goal:** implement methods ใหม่ใน Prisma repository ทั้งสอง

#### 2.1 `BillingCyclePrismaRepository` — เพิ่ม 3 methods

**ไฟล์**: `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts`

**`findOrCreateForPeriod`** — ค้นหา BillingCycle ที่มีอยู่แล้วในช่วงเวลาเดียวกัน ถ้าไม่มีให้สร้างใหม่ (status: DRAFT, totalAmount: 0):
```ts
// ใช้ findFirst แล้วถ้าไม่มีค่อย create — ไม่ใช้ upsert เพราะ unique key ซับซ้อน
```

**`appendInvoicesToCycle`** — เพิ่ม invoices เข้า cycle ที่มีอยู่แล้ว ในฐานะ `$transaction`:
1. `tx.invoice.create` สำหรับแต่ละ invoice พร้อม `items`
2. Recalculate `totalAmount` จาก invoices ทั้งหมดใน cycle (รวม pre-existing) แล้ว `tx.billingCycle.update`
3. Return `this.detail(cycleId, workSpaceId)`

**`fetchGenerationDataForRooms`** — เหมือน `fetchGenerationData` แต่กรอง rooms ด้วย `roomId: { in: roomIds }`:
- ใช้ `cycleMonth = month`, `cycleYear = year` สำหรับ MeterReading query
- ใช้ `startDate = new Date(year, month-1, 1)` / `endDate = new Date(year, month, 1)` สำหรับ Adjustment/SpecialCharge query

#### 2.2 `InvoicePrismaRepository` — เพิ่ม 2 methods

**ไฟล์**: `server/billing/infrastructure/prisma/invoice.prisma.repository.ts`

**`cancel`** — soft delete invoice:
1. `findFirst` ตาม `{ id, deletedAt: null, cycle: { workSpaceId, deletedAt: null } }`
2. ถ้าไม่พบ หรือ `status === 'PAID'` → return `null`
3. `update({ where: { id }, data: { deletedAt: new Date() }, include: { items: true } })`
4. Return `toDomain(updated)`

**`createSingle`** — สร้าง invoice เดี่ยว:
```ts
const created = await this.client.invoice.create({
    data: {
        billingCycleId,
        roomId,
        grandTotal,
        status: 'DRAFT',
        items: { create: items.map((item) => ({ name: item.name, amount: item.amount, category: item.category, sourceId: item.sourceId })) },
    },
    include: { items: true },
});
return this.toDomain(created);
```

**Checklist Task 2:**
- [ ] `BillingCyclePrismaRepository.findOrCreateForPeriod` implemented
- [ ] `BillingCyclePrismaRepository.appendInvoicesToCycle` implemented (with `$transaction`)
- [ ] `BillingCyclePrismaRepository.fetchGenerationDataForRooms` implemented
- [ ] `InvoicePrismaRepository.cancel` implemented
- [ ] `InvoicePrismaRepository.createSingle` implemented
- [ ] `pnpm lint` ผ่าน
- [ ] `pnpm build` ผ่าน

---

### Task 3 — Application Layer: DTOs & Use Cases

**Goal:** สร้าง 3 use-cases ใหม่ ตาม domain pattern

#### 3.1 สร้าง DTO ใหม่

**สร้างไฟล์**: `server/billing/applications/dto/invoiceBatch.dto.ts`

```ts
import { z } from 'zod';
import { MessageKeyMap } from '@/messages';

export const InvoiceBatchCreateSchema = z.object({
    workSpaceId: z.string().optional(),
    startDate: z.coerce.date({ required_error: MessageKeyMap.validate.required }),
    endDate: z.coerce.date({ required_error: MessageKeyMap.validate.required }),
    dueDate: z.coerce.date({ required_error: MessageKeyMap.validate.required }),
    roomIds: z.array(z.string()).min(1).max(50),
});
export type InvoiceBatchCreateCommand = z.infer<typeof InvoiceBatchCreateSchema>;

export const InvoiceCancelSchema = z.object({
    workSpaceId: z.string().optional(),
    id: z.string(),
});
export type InvoiceCancelCommand = z.infer<typeof InvoiceCancelSchema>;

export const InvoiceRegenerateSchema = z.object({
    workSpaceId: z.string().optional(),
    billingCycleId: z.string(),
    roomId: z.string(),
});
export type InvoiceRegenerateCommand = z.infer<typeof InvoiceRegenerateSchema>;
```

#### 3.2 Use Case: `invoice-batch-create`

**สร้างไฟล์**:
- `server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator.ts`
- `server/billing/applications/invoice-batch-create/invoiceBatchCreate.usecase.ts`

**`InvoiceBatchCreateOrchestrator.execute(command)`:**

```
1. ดึง billingConfig.cutOffDay จาก IBillingConfigRepository
2. ตรวจ billing window: new Date().getDate() < cutOffDay → throw BillingWindowNotOpenError
3. findOrCreateForPeriod(workSpaceId, startDate, endDate, dueDate) → cycle
4. ถ้า cycle.status !== 'DRAFT' → throw BillingCycleNotDraftError
5. สำหรับแต่ละ roomId ใน command.roomIds:
   a. findByRoomAndCycle(roomId, cycle.id) → ถ้ามี invoice อยู่แล้ว → skip (เก็บ log, ไม่ throw)
   b. เก็บ roomId ที่ผ่านการตรวจ → eligibleRoomIds
6. fetchGenerationDataForRooms(workSpaceId, eligibleRoomIds, month, year)
   โดย month = startDate.getMonth() + 1, year = startDate.getFullYear()
7. billingCalculationService.calculate(data) → computedInvoices
8. appendInvoicesToCycle(cycle.id, workSpaceId, computedInvoices) → updatedCycle
9. return updatedCycle
```

Constructor รับ: `IBillingCycleRepository`, `IInvoiceRepository`, `BillingCalculationService`, `IBillingConfigRepository`

#### 3.3 Use Case: `invoice-cancel`

**สร้างไฟล์**:
- `server/billing/applications/invoice-cancel/invoiceCancel.orchestrator.ts`
- `server/billing/applications/invoice-cancel/invoiceCancel.usecase.ts`

**`InvoiceCancelOrchestrator.execute(command: { id, workSpaceId })`:**

```
1. invoiceRepository.cancel(id, workSpaceId) → result
2. ถ้า result เป็น null:
   - ค้นหา invoice ว่ามีจริงหรือไม่ (findByRoomAndCycle จะหาไม่ได้ เพราะ cancel ตาม id)
   - throw InvoiceNotFoundError ถ้าไม่มีเลย
   - throw InvoiceNotCancellableError ถ้ามีแต่ PAID
3. return result (cancelled invoice entity)
```

> **Note**: `InvoicePrismaRepository.cancel` return `null` ทั้งกรณี "ไม่พบ" และ "PAID" ดังนั้น orchestrator ต้องแยกสองกรณีนี้ออกจากกัน โดยเพิ่ม method `findById` ใน `IInvoiceRepository` หรือใช้ logic ภายใน cancel เองที่ throw แทน — **ตัดสินใจก่อน implementation**: ให้ `cancel` return `null` เฉพาะ "ไม่พบ" และ throw `InvoiceNotCancellableError` ถ้า PAID โดยตรงใน PrismaRepository

#### 3.4 Use Case: `invoice-regenerate`

**สร้างไฟล์**:
- `server/billing/applications/invoice-regenerate/invoiceRegenerate.orchestrator.ts`
- `server/billing/applications/invoice-regenerate/invoiceRegenerate.usecase.ts`

**`InvoiceRegenerateOrchestrator.execute(command: { billingCycleId, roomId, workSpaceId })`:**

```
1. ดึง billingConfig.cutOffDay → ตรวจ billing window → throw BillingWindowNotOpenError ถ้ายังไม่ถึง
2. detail(billingCycleId, workSpaceId) → cycle (ต้อง exist และ status === 'DRAFT')
3. findByRoomAndCycle(roomId, billingCycleId) → ถ้ามี invoice อยู่แล้ว → throw InvoiceAlreadyExistError
4. month = cycle.startDate.getMonth() + 1, year = cycle.startDate.getFullYear()
5. fetchGenerationDataForRooms(workSpaceId, [roomId], month, year)
6. billingCalculationService.calculate(data) → [computed]
7. appendInvoicesToCycle(billingCycleId, workSpaceId, [computed]) → updatedCycle
8. return updatedCycle
```

Constructor รับ: `IBillingCycleRepository`, `IInvoiceRepository`, `BillingCalculationService`, `IBillingConfigRepository`

**Checklist Task 3:**
- [ ] `invoiceBatch.dto.ts` — 3 schemas + types
- [ ] `invoice-batch-create/invoiceBatchCreate.orchestrator.ts`
- [ ] `invoice-batch-create/invoiceBatchCreate.usecase.ts`
- [ ] `invoice-cancel/invoiceCancel.orchestrator.ts`
- [ ] `invoice-cancel/invoiceCancel.usecase.ts`
- [ ] `invoice-regenerate/invoiceRegenerate.orchestrator.ts`
- [ ] `invoice-regenerate/invoiceRegenerate.usecase.ts`
- [ ] `pnpm lint` ผ่าน
- [ ] `pnpm build` ผ่าน

---

### Task 4 — DI Container & Server Actions

**Goal:** เดินสายไฟ DI container และสร้าง server actions สำหรับ 3 use-cases ใหม่

#### 4.1 อัพเดท `invoice.container.ts`

**ไฟล์**: `server/billing/di/invoice.container.ts`

เพิ่ม:
```ts
import { BillingConfigPrismaRepository } from '@/server/billing/infrastructure/prisma/billingConfig.prisma.repository';
import { InvoiceBatchCreateOrchestrator } from '...'
import { InvoiceBatchCreateUseCase } from '...'
import { InvoiceCancelOrchestrator } from '...'
import { InvoiceCancelUseCase } from '...'
import { InvoiceRegenerateOrchestrator } from '...'
import { InvoiceRegenerateUseCase } from '...'

// ใน invoiceContainer():
const billingConfigRepository = new BillingConfigPrismaRepository(prisma);

const invoiceBatchCreateOrchestrator = new InvoiceBatchCreateOrchestrator(
    billingCyclePrismaRepository,
    invoicePrismaRepository,
    billingCalculationService,
    billingConfigRepository, // IBillingConfigRepository from billing domain contract
);
const invoiceBatchCreateUseCase = new InvoiceBatchCreateUseCase(invoiceBatchCreateOrchestrator, logger);

const invoiceCancelOrchestrator = new InvoiceCancelOrchestrator(invoicePrismaRepository);
const invoiceCancelUseCase = new InvoiceCancelUseCase(invoiceCancelOrchestrator, logger);

const invoiceRegenerateOrchestrator = new InvoiceRegenerateOrchestrator(
    billingCyclePrismaRepository,
    invoicePrismaRepository,
    billingCalculationService,
    billingConfigRepository,
);
const invoiceRegenerateUseCase = new InvoiceRegenerateUseCase(invoiceRegenerateOrchestrator, logger);

return {
    // ... existing
    invoiceBatchCreateUseCase,
    invoiceCancelUseCase,
    invoiceRegenerateUseCase,
};
```

#### 4.2 สร้าง Server Actions

**สร้างไฟล์**:
- `server/billing/infrastructure/action/invoiceBatchCreate.action.ts`
- `server/billing/infrastructure/action/invoiceCancel.action.ts`
- `server/billing/infrastructure/action/invoiceRegenerate.action.ts`

ทุก action ใช้ pattern เดียวกับ `billingCycleGenerate.action.ts`:
- `'use server'` at top
- `withTrace(..., mapErrorToResponse)`
- `getRequestMeta()` → `cookies()` → `getSupabaseServer()` → `authorizedHelper()` → zod parse → usecase → `revalidatePath('/billing')`

**Checklist Task 4:**
- [ ] `invoice.container.ts` updated (3 new use-cases wired)
- [ ] `invoiceBatchCreate.action.ts`
- [ ] `invoiceCancel.action.ts`
- [ ] `invoiceRegenerate.action.ts`
- [ ] `pnpm lint` ผ่าน
- [ ] `pnpm build` ผ่าน

---

### Task 5 — Frontend: Revamp Billing Page

**Goal:** เพิ่ม checkbox selection, invoice status per room, cancel/re-generate per row

**ไฟล์**: `app/billing/page.tsx`

#### 5.1 State เพิ่มใหม่

```ts
const [selectedRoomIds, setSelectedRoomIds] = useState<Set<string>>(new Set());
const [cycleInvoices, setCycleInvoices] = useState<IResponseInvoice[]>([]); // invoices ของ cycle ปัจจุบัน
const [isCancellingId, setIsCancellingId] = useState<string | null>(null);
const [isRegeneratingId, setIsRegeneratingId] = useState<string | null>(null);
```

#### 5.2 Derived State

```ts
// Map roomId → invoice ของ cycle ปัจจุบัน
const invoiceByRoomId = useMemo(() => {
    const map = new Map<string, IResponseInvoice>();
    cycleInvoices.forEach((inv) => map.set(inv.roomId, inv));
    return map;
}, [cycleInvoices]);

// แสดง generate เฉพาะเมื่อ today >= cutoffDay
const isBillingWindowOpen = useMemo(() => {
    const today = new Date();
    return today.getDate() >= (billingConfig?.cutOffDay ?? 25);
}, [billingConfig]);

const selectedCount = selectedRoomIds.size;
const canGenerate = isBillingWindowOpen && !isGenerating && selectedCount > 0 && selectedCount <= MAX_ROOMS_PER_GENERATION;
```

#### 5.3 Fetch Invoices ของ Cycle ปัจจุบัน

เมื่อ `existingCycle` เปลี่ยน → fetch `invoiceListAction({ filter: { billingCycleId: existingCycle.id, workSpaceId } })`

#### 5.4 UI Changes — Table

เพิ่ม column `เลือก` (checkbox) ใน TableHeader และ TableRow:

```tsx
// Header
<TableHead className="w-12">
    <Checkbox
        checked={selectedRoomIds.size === filteredRooms.length && filteredRooms.length > 0}
        onCheckedChange={(checked) => {
            if (checked) setSelectedRoomIds(new Set(filteredRooms.map((r) => r.id)));
            else setSelectedRoomIds(new Set());
        }}
    />
</TableHead>

// Row
<TableCell>
    <Checkbox
        checked={selectedRoomIds.has(room.id)}
        onCheckedChange={(checked) => {
            setSelectedRoomIds((prev) => {
                const next = new Set(prev);
                checked ? next.add(room.id) : next.delete(room.id);
                return next;
            });
        }}
        disabled={!!invoiceByRoomId.get(room.id)} // ถ้ามี invoice แล้วให้ disable
    />
</TableCell>
```

เพิ่ม column `Invoice` แสดงสถานะ:

```tsx
// ใน TableRow
const invoice = invoiceByRoomId.get(room.id);
// แสดง: Badge DRAFT/PUBLISHED/PAID ถ้ามี invoice
// ถ้ามี invoice (DRAFT): แสดงปุ่ม "ยกเลิก" → handleCancelInvoice(invoice.id)
// ถ้าไม่มี invoice และ cycle มีอยู่แล้ว: แสดงปุ่ม "ออกบิล" → handleRegenerate(cycleId, roomId)
```

#### 5.5 Generate Button

เปลี่ยน `handleGenerate` ให้เรียก `invoiceBatchCreateAction`:

```ts
const handleGenerate = async () => {
    if (!canGenerate) return;
    setIsGenerating(true);
    const result = await invoiceBatchCreateAction({
        startDate: derivedStartDate,
        endDate: derivedEndDate,
        dueDate: derivedDueDate,
        roomIds: Array.from(selectedRoomIds),
    });
    if (isResponseError(result)) { toast.error(t(result.message)); return; }
    toast.success('สร้าง Invoice สำเร็จ');
    setSelectedRoomIds(new Set());
    setIsFetch(true);
};
```

#### 5.6 Cancel & Re-generate Handlers

```ts
const handleCancelInvoice = async (invoiceId: string) => {
    setIsCancellingId(invoiceId);
    const result = await invoiceCancelAction({ id: invoiceId });
    if (isResponseError(result)) { toast.error(t(result.message)); }
    else { toast.success('ยกเลิก Invoice สำเร็จ'); setIsFetch(true); }
    setIsCancellingId(null);
};

const handleRegenerateInvoice = async (cycleId: string, roomId: string) => {
    setIsRegeneratingId(roomId);
    const result = await invoiceRegenerateAction({ billingCycleId: cycleId, roomId });
    if (isResponseError(result)) { toast.error(t(result.message)); }
    else { toast.success('ออกบิลใหม่สำเร็จ'); setIsFetch(true); }
    setIsRegeneratingId(null);
};
```

#### 5.7 Billing Window Warning

เพิ่ม Banner เมื่อ `!isBillingWindowOpen`:

```tsx
{!isBillingWindowOpen && billingConfig && (
    <div className="mb-4 flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>
            ยังไม่ถึงวันที่อนุญาตให้ออกบิล (เปิดให้ออกบิลได้ตั้งแต่วันที่ {billingConfig.cutOffDay} ของเดือน)
        </span>
    </div>
)}
```

**Checklist Task 5:**
- [ ] Checkbox column ทำงานถูกต้อง (เลือก/ไม่เลือก, Select All)
- [ ] Invoice status badge แสดงต่อ row
- [ ] Cancel button ทำงาน + refetch
- [ ] Re-generate button ทำงาน + refetch
- [ ] Generate button ส่งเฉพาะ selectedRoomIds
- [ ] Billing window warning banner ทำงาน
- [ ] Mobile card view รองรับด้วย (ใช้ Checkbox + status badge ใน card)
- [ ] `pnpm lint` ผ่าน
- [ ] `pnpm build` ผ่าน

---

### Task 6 — Unit Tests

**Goal:** ครอบคลุม business logic ที่ซับซ้อนใน 3 orchestrators ใหม่

#### 6.1 `invoiceBatchCreate.orchestrator.spec.ts`

ตำแหน่ง: `server/billing/applications/invoice-batch-create/`

Test cases:
- throws `BillingWindowNotOpenError` เมื่อ `today.getDate() < cutOffDay`
- skip rooms ที่มี invoice อยู่แล้ว (ไม่ throw error)
- throws `BillingCycleNotDraftError` เมื่อ cycle status ไม่ใช่ DRAFT
- เรียก `appendInvoicesToCycle` ด้วย roomIds ที่ eligible เท่านั้น
- สร้าง cycle ใหม่ถ้าไม่มีอยู่แล้ว (via `findOrCreateForPeriod`)

#### 6.2 `invoiceCancel.orchestrator.spec.ts`

ตำแหน่ง: `server/billing/applications/invoice-cancel/`

Test cases:
- return cancelled entity เมื่อสำเร็จ
- throws `InvoiceNotFoundError` เมื่อ repo return null (invoice ไม่มี)
- throws `InvoiceNotCancellableError` เมื่อ status เป็น PAID

#### 6.3 `invoiceRegenerate.orchestrator.spec.ts`

ตำแหน่ง: `server/billing/applications/invoice-regenerate/`

Test cases:
- throws `BillingWindowNotOpenError`
- throws `InvoiceAlreadyExistError` เมื่อ room มี active invoice ใน cycle นั้น
- throws `BillingCycleNotDraftError` เมื่อ cycle ไม่ใช่ DRAFT
- สร้าง invoice สำเร็จ เมื่อไม่มี active invoice

**Checklist Task 6:**
- [ ] `invoiceBatchCreate.orchestrator.spec.ts` — ≥5 test cases
- [ ] `invoiceCancel.orchestrator.spec.ts` — ≥3 test cases
- [ ] `invoiceRegenerate.orchestrator.spec.ts` — ≥4 test cases
- [ ] `pnpm test` ผ่าน 100%

---

## Architecture Summary

```
billing/
├── domain/
│   ├── contracts/
│   │   └── billingConfig.repository.ts          ← NEW (cross-domain contract)
│   ├── errors/
│   │   └── billing.error.ts                     ← MODIFIED (+4 errors)
│   └── repositories/
│       ├── billingCycle.repository.ts            ← MODIFIED (+3 methods)
│       └── invoice.repository.ts                ← MODIFIED (+2 methods)
├── applications/
│   ├── dto/
│   │   └── invoiceBatch.dto.ts                  ← NEW
│   ├── invoice-batch-create/                    ← NEW use-case
│   │   ├── invoiceBatchCreate.orchestrator.ts
│   │   ├── invoiceBatchCreate.orchestrator.spec.ts
│   │   └── invoiceBatchCreate.usecase.ts
│   ├── invoice-cancel/                          ← NEW use-case
│   │   ├── invoiceCancel.orchestrator.ts
│   │   ├── invoiceCancel.orchestrator.spec.ts
│   │   └── invoiceCancel.usecase.ts
│   └── invoice-regenerate/                      ← NEW use-case
│       ├── invoiceRegenerate.orchestrator.ts
│       ├── invoiceRegenerate.orchestrator.spec.ts
│       └── invoiceRegenerate.usecase.ts
├── infrastructure/
│   ├── prisma/
│   │   ├── billingCycle.prisma.repository.ts    ← MODIFIED (+3 methods)
│   │   └── invoice.prisma.repository.ts         ← MODIFIED (+2 methods)
│   └── action/
│       ├── invoiceBatchCreate.action.ts         ← NEW
│       ├── invoiceCancel.action.ts              ← NEW
│       └── invoiceRegenerate.action.ts          ← NEW
└── di/
    └── invoice.container.ts                     ← MODIFIED (+3 use-cases)

app/
└── billing/
    └── page.tsx                                 ← MODIFIED (checkbox UI, cancel/regen)
```

---

## Execution Instructions

เมื่อเริ่มงาน ให้ยืนยันว่า:

> "ฉันได้อ่าน `CLAUDE.md` และไฟล์ที่ระบุในส่วน 'Files to Review' แล้ว และพร้อมจะเริ่ม Task 1 [Domain Layer: New Errors & Repository Contracts] ตาม Pattern ที่กำหนด"
