# Fix: Batch writes ใน InvoiceItemRevise (reviseItems)

> **สถานะ:** ✅ Implemented — pnpm test (947 tests), pnpm lint, pnpm tsc --noEmit ผ่านทั้งหมด (ไม่มี error ใหม่ที่เกี่ยวกับไฟล์ที่แก้)

## บริบท/ปัญหา

`InvoiceItemReviseOrchestrator.execute()` (`server/billing/applications/invoice-item-revise/invoiceItemRevise.orchestrator.ts`)
เรียก `IInvoiceRepository.reviseItems()` ครั้งเดียวหลังจบ loop สร้าง `InvoiceItemReviseChanges` — ตัว
`InvoicePrismaRepository.reviseItems()` (`server/billing/infrastructure/prisma/invoice.prisma.repository.ts:165-250`)
เป็นคนเขียนข้อมูลจริงทั้งหมด และมี anti-pattern เดียวกับที่เพิ่งแก้ไปใน `appendInvoicesToCycle`
(ดู `docs/fix/billing/batch-invoice-persist-writes.md`) อยู่ 3 จุด:

**1) `allInvoices` recompute totalAmount ทั้ง cycle ด้วย `findMany` + JS reduce (บรรทัด 243-247)**

```ts
const allInvoices = await this.client.invoice.findMany({
    where: {billingCycleId: invoice.billingCycleId, deletedAt: null},
});
const totalAmount = roundMoney(allInvoices.reduce((sum, inv) => sum + inv.grandTotal.toNumber(), 0), 0);
await this.client.billingCycle.update({where: {id: invoice.billingCycleId}, data: {totalAmount}});
```

โหลด invoice ทุกใบใน cycle เข้าหน่วยความจำ (สูงสุด 100 ห้องต่อ cycle หลัง
`docs/fix/billing/batch-invoice-persist-writes.md`) ทั้งที่แก้แค่ invoice เดียว — เป็น bug ตัวเดียวกับที่
`appendInvoicesToCycle` เคยมีก่อนแก้ ไม่ได้ scale ตามจำนวน item ที่แก้ (U/D/C) แต่ scale ตามจำนวนห้องทั้ง
workspace

**2) `findFirst` ซ้ำต่อแถวใน loop ของ `updates`/`deletes` (บรรทัด 191-219)**

```ts
for (const {itemId, amount, sourceId} of changes.updates) {
    const existingItem = await this.client.invoiceItem.findFirst({
        where: {id: itemId, invoiceId, isActive: true, deletedAt: null},
    });
    if (!existingItem) return null;
    await this.client.invoiceItem.update({where: {id: existingItem.id}, data: {isActive: false}});
    await this.client.invoiceItem.create({data: {...}});
}
for (const {itemId} of changes.deletes) {
    const existingItem = await this.client.invoiceItem.findFirst({...});
    if (!existingItem) return null;
    await this.client.invoiceItem.update({where: {id: existingItem.id}, data: {isActive: false}});
}
```

`findFirst` นี้ตรวจสิ่งที่ orchestrator ตรวจไปแล้วซ้ำ — `InvoiceItemReviseOrchestrator.execute()`
(บรรทัด 43-44, 59-60) หา `item = invoice.items?.find(i => i.id === itemCommand.invoiceItemId && i.isActive)`
และ `throw InvoiceItemNotFoundError()` ถ้าไม่เจอ **ก่อน** จะ push เข้า `changes` และ
`InvoiceItemReviseUseCase.handle()` (`invoiceItemRevise.usecase.ts:34-37`) เปิด
`unitOfWork.runInTransaction()` ครอบทั้ง `orchestrator.execute()` (รวมการ fetch ตอนต้น) กับ write ของ
`reviseItems()` เป็น transaction เดียวกัน — ไม่มีช่องที่ item จะถูกลบ/แก้แทรกระหว่างสอง step นี้ได้ การ
`findFirst` ซ้ำจึงเป็นการอ่านที่ไม่มีประโยชน์ (ไม่ใช่ safety guard ที่ใช้งานได้จริง)

**3) `changes.creates` create ทีละแถวในลูป (บรรทัด 221-235)**

```ts
for (const {name, category, amount, sourceId} of changes.creates) {
    await this.client.invoiceItem.create({data: {...}});
}
```

item ใหม่ที่สร้างจาก op: 'create' แต่ละแถวยิง `INSERT` แยกกัน แทนที่จะรวมเป็น `createMany` เดียว — ไม่ต้อง
correlate id กลับ (ไม่มีใครใช้ id ที่สร้างใหม่ต่อ, `reviseItems()` จบด้วยการ `findById()` ใหม่ทั้งใบอยู่แล้ว)

**ผลรวม:** ทั้ง 3 จุดนี้อยู่ใน method เดียวและ transaction เดียวกัน แก้พร้อมกันได้ในรอบเดียว — ระหว่างแก้ #2
(เลิก `findFirst` ต่อแถว) พบว่าธรรมชาติของโค้ดเปิดทางให้รวม step "deactivate เดิม" +
"create ใหม่ (จาก update และ create)" เป็น `updateMany`/`createMany` ได้ทันที (ไม่ใช่แค่ตัด `findFirst`
ทิ้งเฉยๆ) จึงรวมเป็นแนวทางเดียวด้านล่าง

## แนวทางแก้ไข

### Layer 1 — Domain: `InvoiceItemReviseChanges` type (`server/billing/domain/repositories/invoice.repository.ts`)

เพิ่ม `name`/`category` เข้า `updates` (ต้องใช้สร้างแถวใหม่โดยไม่ query ซ้ำ — `deletes`/`creates` shape เดิม
ไม่เปลี่ยน):

```ts
export interface InvoiceItemReviseChanges {
    updates: Array<{ itemId: string; name: string; category: ItemCategory; amount: number; sourceId: string | null }>;
    deletes: Array<{ itemId: string }>;
    creates: Array<{ name: string; category: ItemCategory; amount: number; sourceId: string | null }>;
}
```

### Layer 2 — Application: `InvoiceItemReviseOrchestrator.execute()`

ส่ง `item.name`/`item.category` ที่มีอยู่แล้วใน scope (จาก `invoice.items?.find(...)` ด้านบน) เข้า
`changes.updates` แทนที่จะให้ repository ไป query เอง:

```ts
changes.updates.push({
    itemId: item.id!,
    name: item.name,
    category: item.category,
    amount: result.amount,
    sourceId: result.sourceId ?? null,
});
```

`deletes`/`creates` push เดิมไม่เปลี่ยน

### Layer 3 — Infrastructure: `InvoicePrismaRepository.reviseItems()`

```ts
public async reviseItems(invoiceId: string, changes: InvoiceItemReviseChanges, reason: string, actorId: string, workSpaceId: string): Promise<InvoiceEntity | null> {
    const invoice = await this.client.invoice.findFirst({
        where: {id: invoiceId, deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
    });
    if (!invoice) return null;

    await this.client.billingCycleEvent.create({data: {...}}); // ไม่เปลี่ยน

    // deactivate เดิมทั้งหมด (update + delete) เป็นคำสั่งเดียว — ไม่ findFirst ก่อนเพราะ orchestrator
    // validate ภายใน transaction เดียวกันไปแล้ว
    const deactivateIds = [...changes.updates.map((u) => u.itemId), ...changes.deletes.map((d) => d.itemId)];
    if (deactivateIds.length > 0) {
        await this.client.invoiceItem.updateMany({
            where: {id: {in: deactivateIds}, invoiceId, isActive: true, deletedAt: null},
            data: {isActive: false},
        });
    }

    // สร้างแถวใหม่ทั้งหมด (replacement ของ update + แถวใหม่จาก create) เป็นคำสั่งเดียว
    const createInputs: Prisma.InvoiceItemCreateManyInput[] = [
        ...changes.updates.map(({itemId, name, category, amount, sourceId}) => ({
            invoiceId, name, amount, category, sourceId, isActive: true, reason, referenceId: itemId, actorId,
        })),
        ...changes.creates.map(({name, category, amount, sourceId}) => ({
            invoiceId, name, amount, category, sourceId, isActive: true, reason, referenceId: null, actorId,
        })),
    ];
    if (createInputs.length > 0) {
        await this.client.invoiceItem.createMany({data: createInputs});
    }

    const itemsSum = await this.client.invoiceItem.aggregate({
        where: {invoiceId, isActive: true},
        _sum: {amount: true},
    });
    const grandTotal = roundMoney(itemsSum._sum.amount?.toNumber() ?? 0, 0);
    await this.client.invoice.update({where: {id: invoiceId}, data: {grandTotal}});

    const cycleTotals = await this.client.invoice.aggregate({
        where: {billingCycleId: invoice.billingCycleId, deletedAt: null},
        _sum: {grandTotal: true},
    });
    const totalAmount = roundMoney(cycleTotals._sum.grandTotal?.toNumber() ?? 0, 0);
    await this.client.billingCycle.update({where: {id: invoice.billingCycleId}, data: {totalAmount}});

    return this.findById(invoiceId, workSpaceId);
}
```

### Query/Write Effect ก่อน–หลัง (แยก 2 ประเภท: READ effect / WRITE effect)

| # | Operation | ประเภท | ก่อน | หลัง |
|---|---|---|---|---|
| 1 | ตรวจ invoice เป็นของ workspace | READ | `findFirst` × 1 | `findFirst` × 1 (ไม่เปลี่ยน) |
| 2 | audit event | WRITE | `create` × 1 | `create` × 1 (ไม่เปลี่ยน) |
| 3 | ตรวจ item มีอยู่จริงก่อนแก้/ลบ | READ | `findFirst` × (U+D) — ซ้ำกับที่ orchestrator ตรวจแล้ว | **ตัดทิ้ง** (0 query) |
| 4 | deactivate item เดิม (update+delete) | WRITE | `update` × (U+D) — ทีละแถว | `updateMany` × 1 |
| 5 | สร้าง item ใหม่ (update replacement + create) | WRITE | `create` × (U+C) — ทีละแถว | `createMany` × 1 |
| 6 | รวมยอด invoice นี้ | READ | `findMany` (items) + JS reduce | `aggregate` × 1 |
| 7 | อัปเดต grandTotal ของ invoice | WRITE | `update` × 1 (ไม่เปลี่ยน) | `update` × 1 (ไม่เปลี่ยน) |
| 8 | รวมยอดทั้ง cycle | READ | `findMany` **ทุก invoice ใน cycle** (สูงสุด 100 แถว) + JS reduce | `aggregate` × 1 |
| 9 | อัปเดต totalAmount ของ cycle | WRITE | `update` × 1 (ไม่เปลี่ยน) | `update` × 1 (ไม่เปลี่ยน) |
| 10 | re-fetch คืนผลลัพธ์ | READ | `findById` × 1 (ไม่เปลี่ยน) | `findById` × 1 (ไม่เปลี่ยน) |

**สรุป:** ก่อนแก้ = `7 + 3U + 2D + C` query (scale ตามจำนวน item ที่แก้ในแต่ละครั้ง **และ** ตามจำนวนห้อง
ทั้ง cycle ที่ข้อ 8) → หลังแก้ = **9 query คงที่** ไม่ว่าจะแก้กี่ item หรือ cycle นั้นมีกี่ห้อง (ยกเว้น item
count ที่ 0 ทำให้ query 4/5 หายไปเหลือ 7 query) — ไม่มีการเปลี่ยนพฤติกรรมทางธุรกิจ เป็นการลด round trip ล้วนๆ

## Tests

### Business rule tests (พฤติกรรมต้องเหมือนเดิมทุกกรณี แค่เปลี่ยนวิธีเขียนข้อมูล)

ตำแหน่งไฟล์ใหม่: `server/billing/infrastructure/prisma/invoice.prisma.repository.spec.ts` (mock Prisma client
ตาม pattern เดียวกับ `billingCycle.deferredCarryOver.spec.ts` — ไม่ใช่ real DB เพราะทั้ง repo นี้ไม่มี
integration test ต่อ DB จริงอยู่แล้วในโปรเจกต์ตอนนี้)

- **Rule A:** `op: update` — item เดิมถูก deactivate (`isActive:false`) และมี item ใหม่ถูกสร้างด้วย
  `referenceId` ชี้กลับไป itemId เดิม, `reason` ตรงกับที่ส่งมา, `amount`/`sourceId`/`name`/`category` ตรงกับค่าที่
  strategy คำนวณ/ของเดิม
- **Rule B:** `op: delete` — item เดิมถูก deactivate โดย**ไม่มี**การสร้าง item ใหม่แทนที่
- **Rule C:** `op: create` — มี item ใหม่ถูกสร้างด้วย `referenceId: null` (ไม่ผูกกับ item เดิมใดๆ)
- **Rule D:** `grandTotal` ของ invoice หลังแก้ = ผลรวม `amount` ของ item ที่ `isActive: true` เท่านั้น (ไม่รวมแถว
  ที่เพิ่ง deactivate ไป)
- **Rule E:** `totalAmount` ของ billing cycle หลังแก้ = ผลรวม `grandTotal` ของ **ทุก invoice ใน cycle นั้น**
  (ไม่ใช่แค่ invoice ที่กำลังแก้) — คุ้มครองว่า `aggregate` ยังคิดยอดรวมทั้ง cycle ถูกต้องเหมือน `findMany`+reduce
  เดิม ไม่ใช่แค่ invoice เดียว
- **Rule F:** เรียกด้วย batch ผสม (update + delete + create พร้อมกันใน `changes` เดียว) → item state สุดท้าย
  ถูกต้องครบทุก op ไม่มี op ไหนถูกข้าม
- **Rule G:** invoice ที่ไม่ได้อยู่ workspace นี้ (หรือถูกลบไปแล้ว) → คืน `null` โดยไม่มีการเขียนข้อมูลใดๆ
  เกิดขึ้นเลย (tenant isolation ต้องคงเดิม)
- **Rule H:** `changes` ที่ทุก array ว่างเปล่า (updates/deletes/creates = []) → ไม่เรียก `updateMany`/`createMany`
  เลย (guard `.length > 0` ทำงานถูก ไม่ยิง query เปล่า)

### Wiring/plumbing tests

- `updateMany` ถูกเรียกด้วย `where.id.in` = union ของ `updates.itemId` + `deletes.itemId` ทั้งหมด (ไม่ตกหล่น/ไม่ซ้ำ)
- `createMany` ถูกเรียกด้วย array ที่รวม replacement ของ `updates` (มี `referenceId: itemId`) และแถวจาก
  `creates` (มี `referenceId: null`) ครบทุกแถว
- `invoiceItem.aggregate`/`invoice.aggregate` ถูกเรียกด้วย `where` ที่ scope ถูก field (`invoiceId` /
  `billingCycleId`) ไม่ใช่ query ข้าม tenant
- `InvoiceItemReviseOrchestrator.execute()` (spec เดิมที่มีอยู่แล้ว —
  `invoiceItemRevise.orchestrator.spec.ts`) ต้องอัปเดต assertion ของ `changes.updates` ให้มี `name`/`category`
  เพิ่มเข้ามาในทุก test ที่เช็ค `reviseItems` ถูกเรียกด้วย argument อะไร (ไม่ใช่ business rule ใหม่ แค่ shape
  เปลี่ยน)

## Verification

- `pnpm vitest run server/billing/infrastructure/prisma/invoice.prisma.repository.spec.ts` —ต้องผ่านทุก Rule
  A-H (แดงก่อน เขียนจริงทีหลัง)
- `pnpm vitest run server/billing/applications/invoice-item-revise` — orchestrator spec เดิมต้องผ่านหลังอัปเดต
  assertion shape
- `pnpm test` (full suite) ต้องผ่าน 100%
- `pnpm lint` ต้องไม่มี error ใหม่
- `pnpm tsc --noEmit` ต้องไม่มี type error ใหม่ (เทียบ baseline ก่อนแก้ด้วย `git stash` เหมือนที่ทำใน
  `docs/fix/billing/batch-invoice-persist-writes.md`)
- Manual: เปิดหน้าใบแจ้งหนี้ → แก้ไขบิล (แก้ยอด 1 รายการ + ลบ 1 รายการ + เพิ่ม 1 รายการใหม่ในครั้งเดียว) →
  ยืนยันว่ายอดรวมของใบนั้นและยอดรวมของรอบบิลอัปเดตถูกต้องเหมือนก่อนแก้โค้ด
