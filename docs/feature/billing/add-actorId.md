# Implement `actorId` — BillingCycle, Invoice, InvoiceItem

## ภาพรวม

Schema แก้ไว้แล้วใน `prisma/schema.prisma` (ยังไม่ได้ `prisma generate` / commit) — มี migration ค้างอยู่ที่ยังไม่ commit:
`prisma/migrations/20260702075938_add_actor_id_on_billing_domain/migration.sql`

```prisma
model BillingCycle {
  ...
  invoices Invoice[]

  actorId   String   // ← ใหม่ (required, ไม่มี default)
  createdAt DateTime  @default(now())
  ...
}

model Invoice {
  ...
  items InvoiceItem[]

  actorId   String   // ← ใหม่
  createdAt DateTime  @default(now())
  ...
}

model InvoiceItem {
  ...
  sourceId    String?

  actorId   String   // ← ใหม่
  createdAt DateTime  @default(now())
  ...
}
```

`actorId` เก็บ **user id ของคนที่ทำให้แถวนี้ถูกสร้าง** (generate/regenerate รอบบิล, สร้าง invoice, สร้าง invoice item) — คนละอันกับ `AuditLog.actorId` (log กลางของทั้งระบบ) แต่ **มาจาก source เดียวกัน** (เหมือน pattern ที่ทำไปแล้วกับ `MeterReading.actorId` ใน [`docs/feature/meter/add-actorId.md`](../meter/add-actorId.md) — งานนี้ทำตาม pattern เดียวกันเป๊ะๆ)

### ผลกระทบที่ตรวจพบ (Effect Point สำคัญ)

1. **ทุก action ใน `server/billing/infrastructure/action/` (17 ไฟล์) ยังใช้ pattern เก่า** — เรียก `cookies()` + `getSupabaseServer()` + `authorizedHelper()` ตรงๆ ทีละไฟล์ แทนที่จะใช้ `getAuthorizedActionContext()` (ที่ถูกเพิ่มเข้ามาแล้วตอนทำ meter actorId ใน `server/share/libs/actionContext.ts`) → `AuditLog.actorId` เป็น `null` เสมอสำหรับทุก action ของ billing domain
2. **3 use-case ที่ create แถวใหม่ในตาราง `BillingCycle`/`Invoice`/`InvoiceItem`** ต้องได้รับ `actorId` เป็น parameter จริงเพื่อเขียนลง column ใหม่ (ไม่ใช่แค่ audit log):
   - `BillingCycleGenerateOrchestrator` → `persistGeneration()`
   - `InvoiceBatchCreateOrchestrator` → `findOrCreateForPeriod()` + `appendInvoicesToCycle()`
   - `InvoiceRegenerateOrchestrator` → `appendInvoicesToCycle()`
3. **Cross-domain: มิเตอร์แก้ไขค่าที่กระทบบิลที่ publish ไปแล้ว** — `MeterRecordCreateOrchestrator`/`MeterRecordUpdateOrchestrator` (`server/meter/`) publish `MeterRecordSavedEvent` → `BillingCycleUpdateOnMeterSavedHandler` (`server/billing/applications/billing-cycle-update/`) เรียก `updateBillingCycle()` ซึ่ง `create` แถว `InvoiceItem` ใหม่ (correction item) — ต้องมี `actorId` ด้วย แต่ event `MeterRecordSavedEvent` ปัจจุบัน **ไม่มี** field นี้ ทั้งที่ต้นทาง (`meterRecordCreate`/`meterRecordUpdate` orchestrator) มี `actorId` อยู่แล้วในมือ (เพิ่มไปตอนทำ meter actorId) — ต้อง thread ผ่าน event
4. **`createSingle()` ใน `IInvoiceRepository`/`InvoicePrismaRepository`** ไม่มี caller ที่ใช้งานจริงในโค้ด production (เจอแค่ใน mock ของ spec files) แต่ยังต้องแก้ให้คอมไพล์ผ่านหลัง `prisma generate` เพราะ signature ของ Prisma `InvoiceItemCreateWithoutInvoiceInput` จะบังคับ `actorId`
5. **พบ mock repo ที่ไม่ตรง interface อยู่ก่อนแล้ว (ไม่เกี่ยวกับ actorId โดยตรง แต่ต้องแก้พร้อมกันเพราะแตะไฟล์เดียวกัน)** — `invoiceBatchCreate.orchestrator.spec.ts` และ `invoiceRegenerate.orchestrator.spec.ts` มี `makeBillingCycleRepo()` ที่ขาด `markAllWithStatus`, `updateBillingCycle`, `existsDraftAndPublishCycle`, `existsPaidCycle`; `invoiceCancel.orchestrator.spec.ts`/`invoiceRegenerate.orchestrator.spec.ts` มี `makeInvoiceRepo()` ที่ขาด `countNonPaid` — สิ่งเหล่านี้ผ่าน `vitest run` ได้เพราะ transform (esbuild) ไม่ type-check แต่จะ fail ที่ `tsc --noEmit`/`pnpm build` (Quality Gate ข้อ 2) ต้องเติมให้ครบตอนแก้ไฟล์เดียวกันนี้เพื่อ actorId

งานนี้จึงมีผลลัพธ์ควบกัน 3 อย่าง: (1) เติม `actorId` ให้ทั้ง 3 ตาราง (2) แก้ `AuditLog.actorId` ที่เป็น `null` เสมอของ billing domain ทั้งหมด (3) เก็บ side-quest มี pre-existing mock ที่ขาด method ในไฟล์ที่ต้องแก้อยู่แล้ว

---

## Design Decision

- **ไม่รับ `actorId` จาก client** — derive จาก session ฝั่ง server เท่านั้น เหมือน pattern เดิมของ meter
- **`actorId` = "ใครทำให้แถวนี้ถูกสร้าง" (immutable ณ เวลาสร้าง)** ไม่ใช่ "ใครแก้ไขล่าสุด" — เพราะ `BillingCycle`/`Invoice`/`InvoiceItem` ไม่มี full-update flow แบบ `MeterReading` (ที่ client ส่งทุก field ใหม่มา replace) การแก้ไขข้อมูลทำผ่านการสร้างแถวใหม่ + `referenceId` ชี้กลับ (soft-replace pattern เดียวกับ meter correction) → เพราะฉะนั้น status-transition ops (`publish`, `markPaid`, `markAllWithStatus`, `softDelete`, `cancel`) **ไม่แตะ `actorId` ของแถวเดิม** — "ใครกดปุ่มนั้น" ไปอยู่ที่ `AuditLog.actorId` แทน (เหมือนที่ meter ตัดสินใจไว้กับ delete)
- **Create ใหม่ (3 orchestrator หลัก) เท่านั้นที่ต้องรับ `actorId` เป็น domain parameter** — `BillingCycleGenerate`, `InvoiceBatchCreate`, `InvoiceRegenerate`
- **Correction item จาก meter event ก็ต้องมี actorId จริง** — thread ผ่าน `MeterRecordSavedEvent` (เพิ่ม field ใหม่) ไม่ใช่ hardcode system actor เพราะ actor ตัวจริงมีอยู่แล้วในมือของ meter orchestrator ตอน publish event
- **domain service `BillingCalculationService` ไม่ต้องแตะ** — ยังเป็น pure function คำนวณ `ComputedInvoiceData[]`/`InvoiceItemProps[]` ไม่ผูกกับ actor; `actorId` ถูกใส่ที่ repository layer ตอน persist เท่านั้น (เหมือน pattern เดิม)
- **ทุก action ของ billing (รวม slip ด้วย เพื่อความสม่ำเสมอ) ให้เปลี่ยนมาเรียก `getAuthorizedActionContext()`** แทนการเรียก `authorizedHelper()` ตรงๆ — ได้ `actorId` มาแก้ audit log gap ฟรีทุก action แม้บาง action (list/detail/publish/markPaid/cancel/slip) จะไม่มี domain param ใหม่ก็ตาม

---

## Effect Points

### 0. Prisma Schema — `prisma/schema.prisma`

**สถานะ:** แก้ไขแล้ว (`actorId String` เพิ่มใน `BillingCycle`, `Invoice`, `InvoiceItem`) มี migration ค้างอยู่ที่ยังไม่ commit: `prisma/migrations/20260702075938_add_actor_id_on_billing_domain/migration.sql`

**ต้องทำ:** รัน `make prisma-generate` — จะทำให้ `Prisma.BillingCycleCreateInput` / `Prisma.InvoiceCreateInput` / `Prisma.InvoiceItemCreateWithoutInvoiceInput` (และ `...CreateManyInput` ที่เกี่ยวข้อง) เปลี่ยนเป็น required `actorId` ซึ่งจะทำให้ `billingCycle.prisma.repository.ts` และ `invoice.prisma.repository.ts` **คอมไพล์ไม่ผ่านทันที** จนกว่าจะแก้ตาม effect point 5/6

**หมายเหตุความเสี่ยง migration:** `ALTER TABLE ... ADD COLUMN "actorId" TEXT NOT NULL` แบบไม่มี default — ถ้า table มีข้อมูลอยู่แล้วใน DB (prod/staging) migration จะรันไม่ผ่าน ต้องตรวจสอบก่อน deploy (เหมือนที่ระบุไว้ใน meter's plan)

---

### 1. Action Context — `server/share/libs/actionContext.ts`

**สถานะ:** มีอยู่แล้ว (`getAuthorizedActionContext()` return `{ip, userAgent, workSpaceId, actorId}`) — เพิ่มไปตอนทำ meter actorId ไม่ต้องแก้ไฟล์นี้เพิ่ม

**ต้องทำ:** เปลี่ยนทั้ง 17 action ไฟล์ใน `server/billing/infrastructure/action/` ให้เรียก `getAuthorizedActionContext(traceId)` แทนการเรียก `cookies()` + `getSupabaseServer()` + `authorizedHelper()` ตรงๆ (ลบ import ที่ไม่ใช้แล้ว: `cookies`, `getSupabaseServer`, `authorizedHelper`, `getRequestMeta`)

---

### 2. Entities

**`server/billing/domain/entities/billingCycle.entity.ts`** — เพิ่ม `actorId?: string` ใน `BillingCycleProps` + getter:

```ts
export interface BillingCycleProps {
    id?: string;
    workSpaceId?: string;
    startDate: Date;
    endDate: Date;
    dueDate: Date;
    cycleMonth: number;
    cycleYear: number;
    status: BillStatus;
    totalAmount?: number;
    invoices?: InvoiceProps[];
    actorId?: string;      // ← ใหม่
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}
```

```ts
get actorId() {
    return this.props.actorId;
}
```

**`server/billing/domain/entities/invoice.entity.ts`** — เพิ่ม `actorId?: string` ใน `InvoiceProps` + getter ใน `InvoiceEntity` เช่นเดียวกัน

**`server/billing/domain/entities/invoiceItem.entity.ts`** — `InvoiceItemProps` เป็น plain interface (ไม่มี class/getter) เพิ่ม field ตรงๆ:

```ts
export interface InvoiceItemProps {
    id?: string;
    invoiceId?: string;
    name: string;
    amount: number;
    category: ItemCategory;
    sourceId?: string | null;
    isActive?: boolean;
    reason?: string;
    referenceId?: string | null;
    actorId?: string;      // ← ใหม่
    createdAt?: Date;
}
```

> ใส่เป็น `optional` ทั้ง 3 ที่ (ไม่ใช่ required) เพราะ `BillingCalculationService.calculate()` สร้าง `InvoiceItemProps[]` แบบ pure function ที่ไม่รู้จัก actor — `actorId` ถูกเติมทีหลังตอน repository persist เท่านั้น (ดู effect point 5)

---

### 3. Output DTO — `server/billing/applications/dto/billingCycle.dto.ts` / `invoice.dto.ts`

เพิ่ม `actorId` แบบ optional ใน response interface เพื่อให้ frontend โชว์ "สร้างโดย" ได้ในอนาคต (ทำได้ฟรีเพราะ entity มี field แล้ว ไม่บังคับ):

```ts
export interface IResponseInvoice {
    id?: string;
    billingCycleId?: string;
    roomId: string;
    grandTotal: number;
    status: z.infer<typeof BillStatusSchema>;
    items?: IResponseInvoiceItem[];
    actorId?: string;    // ← ใหม่ (optional)
    createdAt?: Date;
}

export interface IResponseBillingCycle {
    ...
    actorId?: string;    // ← ใหม่ (optional)
    createdAt?: Date;
    updatedAt?: Date;
}
```

`IResponseInvoiceItem = InvoiceItemProps` (type alias อยู่แล้ว) → ได้ `actorId` อัตโนมัติจาก effect point 2

ไม่มี client-facing input schema ไหนต้องแก้ (ไม่มีฟอร์มไหนให้ผู้ใช้กรอก `actorId` — ทุก use-case ที่เกี่ยวข้องรับ `actorId` เป็น parameter แยกจาก command เดิม)

---

### 4. Domain Repository Interfaces

**`server/billing/domain/repositories/billingCycle.repository.ts`** — เพิ่ม `actorId: string` เป็น parameter สุดท้ายของ 4 methods ที่ create แถวใหม่:

```ts
export interface IBillingCycleRepository {
    ...
    persistGeneration(workSpaceId: string, startDate: Date, endDate: Date, dueDate: Date, cycleMonth: number, cycleYear: number, invoices: ComputedInvoiceData[], actorId: string): Promise<BillingCycleEntity>;

    findOrCreateForPeriod(workSpaceId: string, startDate: Date, endDate: Date, dueDate: Date, cycleMonth: number, cycleYear: number, actorId: string): Promise<BillingCycleEntity>;

    appendInvoicesToCycle(cycleId: string, workSpaceId: string, invoices: ComputedInvoiceData[], actorId: string): Promise<BillingCycleEntity>;
    ...
    updateBillingCycle(workSpaceId: string, items: {...}[], cycleMonth: number, cycleYear: number, actorId: string): Promise<BillingCycleEntity | null>;
    ...
}
```

> `findOrCreateForPeriod` — เมื่อ cycle มีอยู่แล้ว (`existing`) **ไม่ต้อง** overwrite `actorId` เดิม (แถวมีอยู่แล้ว ใครสร้างคนแรกคือเจ้าของ) ใส่ `actorId` เฉพาะตอน `create` เท่านั้น

**`server/billing/domain/repositories/invoice.repository.ts`** — เพิ่ม `actorId: string` ให้ `createSingle`:

```ts
createSingle(billingCycleId: string, roomId: string, grandTotal: number, items: InvoiceItemProps[], actorId: string): Promise<InvoiceEntity>;
```

---

### 5. Prisma Repository — `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts`

**`persistGeneration`** — เพิ่ม param `actorId`, ใส่ใน `billingCycle.create` และทุก `invoice.create` (item ระดับ `InvoiceItemCreateWithoutInvoiceInput` ก็ต้องมี):

```ts
public async persistGeneration(workSpaceId: string, startDate: Date, endDate: Date, dueDate: Date, cycleMonth: number, cycleYear: number, invoices: ComputedInvoiceData[], actorId: string): Promise<BillingCycleEntity> {
    const totalAmount = ...;
    const billingCycleId = await this.client.$transaction(async (tx) => {
        const cycle = await tx.billingCycle.create({
            data: {workSpaceId, startDate, endDate, dueDate, cycleMonth, cycleYear, status: 'DRAFT', totalAmount, actorId},
        });

        for (const invoice of invoices) {
            const items: Prisma.InvoiceItemCreateWithoutInvoiceInput[] = invoice.items.map((item) => ({
                name: item.name,
                amount: item.amount,
                category: item.category,
                sourceId: item.sourceId,
                reason: item.reason as string,
                actorId,           // ← ใหม่
            }));

            await tx.invoice.create({
                data: {
                    billingCycleId: cycle.id,
                    roomId: invoice.roomId,
                    grandTotal: invoice.grandTotal,
                    status: 'DRAFT',
                    actorId,       // ← ใหม่
                    items: {create: items},
                },
            });
        }
        return cycle.id;
    });
    ...
}
```

**`findOrCreateForPeriod`** — เพิ่ม param `actorId`, ใส่เฉพาะตอน `create` (ไม่แตะ `existing`):

```ts
public async findOrCreateForPeriod(workSpaceId: string, startDate: Date, endDate: Date, dueDate: Date, cycleMonth: number, cycleYear: number, actorId: string): Promise<BillingCycleEntity> {
    const existing = await this.client.billingCycle.findFirst({
        where: {workSpaceId, startDate, endDate, deletedAt: null},
    });
    if (existing) return this.toDomain(existing);
    const created = await this.client.billingCycle.create({
        data: {workSpaceId, startDate, endDate, dueDate, cycleMonth, cycleYear, status: 'DRAFT', totalAmount: 0, actorId},
    });
    return this.toDomain(created);
}
```

**`appendInvoicesToCycle`** — เพิ่ม param `actorId`, ใส่ใน `invoice.create` + item ทุกตัว:

```ts
public async appendInvoicesToCycle(cycleId: string, workSpaceId: string, invoices: ComputedInvoiceData[], actorId: string): Promise<BillingCycleEntity> {
    await this.client.$transaction(async (tx) => {
        for (const invoice of invoices) {
            const items: Prisma.InvoiceItemCreateWithoutInvoiceInput[] = invoice.items.map((item) => ({
                name: item.name,
                amount: item.amount,
                category: item.category,
                sourceId: item.sourceId,
                isActive: item.isActive ?? true,
                reason: item.reason ?? 'บันทึกประจำเดือน',
                referenceId: item.referenceId ?? null,
                actorId,           // ← ใหม่
            }));
            await tx.invoice.create({
                data: {
                    billingCycleId: cycleId,
                    roomId: invoice.roomId,
                    grandTotal: invoice.grandTotal,
                    status: 'DRAFT',
                    actorId,       // ← ใหม่
                    items: {create: items},
                },
            });
        }
        ...
    });
    ...
}
```

**`updateBillingCycle`** — เพิ่ม param `actorId` (มาจาก event แทน action context — ดู effect point 8), ใส่ในทั้ง 2 branch ของ `invoiceItem.create` (soft-replace / new):

```ts
public async updateBillingCycle(
    workSpaceId: string,
    items: {...}[],
    cycleMonth: number,
    cycleYear: number,
    actorId: string,
): Promise<BillingCycleEntity | null> {
    ...
    await this.client.$transaction(async (tx) => {
        for (const item of items) {
            ...
            if (existingItem) {
                await tx.invoiceItem.update({where: {id: existingItem.id}, data: {isActive: false}});
                await tx.invoiceItem.create({
                    data: {
                        invoiceId: invoice.id,
                        name: item.name,
                        amount: item.amount,
                        category: item.category as ItemCategory,
                        sourceId: item.sourceId,
                        isActive: true,
                        reason: REASON_CORRECTION,
                        referenceId: existingItem.id,
                        actorId,       // ← ใหม่
                    },
                });
            } else {
                await tx.invoiceItem.create({
                    data: {
                        invoiceId: invoice.id,
                        name: item.name,
                        amount: item.amount,
                        category: item.category as ItemCategory,
                        sourceId: item.sourceId,
                        isActive: true,
                        reason: 'บันทึกประจำเดือน',
                        actorId,       // ← ใหม่
                    },
                });
            }
            ...
        }
        ...
    });
    ...
}
```

**`toDomain()`** — เพิ่ม `actorId: prismaData.actorId` ใน `BillingCycleEntity.create({...})` และใน mapping ของ `invoice`/`item` ภายใน (spread ปัจจุบันระบุ field ทีละตัว ไม่ใช่ `...`) ต้องเพิ่มบรรทัดแมพตรงๆ ทั้ง 3 ระดับ

---

### 6. Prisma Repository — `server/billing/infrastructure/prisma/invoice.prisma.repository.ts`

**`createSingle`** — เพิ่ม param `actorId`, ใส่ใน `invoice.create` + item ทุกตัว:

```ts
public async createSingle(billingCycleId: string, roomId: string, grandTotal: number, items: InvoiceItemProps[], actorId: string): Promise<InvoiceEntity> {
    const created = await this.client.invoice.create({
        data: {
            billingCycleId,
            roomId,
            grandTotal,
            status: 'DRAFT',
            actorId,           // ← ใหม่
            items: {
                create: items.map((item) => ({
                    name: item.name,
                    amount: item.amount,
                    category: item.category,
                    sourceId: item.sourceId,
                    isActive: item.isActive ?? true,
                    reason: item.reason ?? 'บันทึกประจำเดือน',
                    referenceId: item.referenceId ?? null,
                    actorId,       // ← ใหม่
                })),
            },
        },
        include: {items: true},
    });
    return this.toDomain(created);
}
```

**`toDomain()`** — เพิ่ม `actorId: prismaData.actorId` ใน `InvoiceProps` และในแต่ละ `InvoiceItemProps` (mapping ปัจจุบันระบุ field ทีละตัว)

---

### 7. Orchestrators ที่ต้องรับ `actorId`

**`server/billing/applications/billing-cycle-generate/billingCycleGenerate.orchestrator.ts`:**

```ts
public async execute(command: BillingCycleGenerateCommand, actorId: string): Promise<BillingCycleEntity> {
    ...
    return this.billingCycleRepository.persistGeneration(workSpaceId, command.startDate, command.endDate, command.dueDate, command.cycleMonth, command.cycleYear, invoices, actorId);
}
```

**`server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator.ts`:**

```ts
public async execute(command: InvoiceBatchCreateCommand, actorId: string): Promise<BillingCycleEntity> {
    ...
    const cycle = await this.billingCycleRepository.findOrCreateForPeriod(
        workSpaceId, startDate, endDate, nowDate, command.cycleMonth, command.cycleYear, actorId,
    );
    ...
    return this.billingCycleRepository.appendInvoicesToCycle(cycle.id as string, workSpaceId, computedInvoices, actorId);
}
```

**`server/billing/applications/invoice-regenerate/invoiceRegenerate.orchestrator.ts`:**

```ts
public async execute(command: InvoiceRegenerateCommand, actorId: string): Promise<BillingCycleEntity> {
    ...
    return this.billingCycleRepository.appendInvoicesToCycle(command.billingCycleId, workSpaceId, computedInvoices, actorId);
}
```

> Orchestrator อื่นทั้งหมด (`BillingCycleDelete`, `BillingCyclePublish`, `BillingCycleMarkPaid`, `InvoiceCancel`, `InvoiceMarkPaid`, `BillingCycleList/Detail/FindByPeriod`, `InvoicePreview`, `InvoiceList`) **ไม่ต้องแก้ signature** — ไม่ได้ create แถวใหม่ที่ต้องเซ็ต `actorId`

---

### 8. Cross-domain: Meter → Billing event

**`server/meter/domain/events/meterRecordSaved.event.ts`** — เพิ่ม `actorId` เข้า constructor:

```ts
export class MeterRecordSavedEvent extends DomainEvent {
    readonly eventName = 'meter.record.saved';

    constructor(
        readonly workSpaceId: string,
        readonly items: MeterRecordSavedItem[],
        readonly cycleMonth: number,
        readonly cycleYear: number,
        readonly actorId: string,      // ← ใหม่
    ) {
        super();
    }
}
```

**`server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`** และ **`meter-record-update/meterRecordUpdate.orchestrator.ts`** — ทั้งคู่มี `actorId` เป็น parameter ของ `execute()` อยู่แล้ว (จาก meter's actorId feature) แก้แค่จุด publish event ให้ส่ง `actorId` เพิ่ม:

```ts
await this.eventBus.publish(new MeterRecordSavedEvent(workSpaceId, items, cycleMonth, cycleYear, actorId));
```

**`server/billing/applications/billing-cycle-update/billingCycleUpdateOnMeterSaved.handler.ts`** — ส่ง `event.actorId` ต่อไป `updateBillingCycle()`:

```ts
export class BillingCycleUpdateOnMeterSavedHandler implements IEventHandler<MeterRecordSavedEvent> {
    constructor(private readonly billingCycleRepository: IBillingCycleRepository) {
    }

    async handle(event: MeterRecordSavedEvent): Promise<void> {
        const items = event.items.map((item) => ({
            roomId: item.roomId,
            name: item.name,
            amount: item.amount,
            category: 'UTILITY' as const,
            sourceId: item.sourceId,
        }));
        await this.billingCycleRepository.updateBillingCycle(event.workSpaceId, items, event.cycleMonth, event.cycleYear, event.actorId);
    }
}
```

> ไม่กระทบ `IBillingCycleUpdateRepository` (contract ของ meter domain ที่มีแค่ `existsDraftAndPublishCycle`/`existsPaidCycle`) เพราะ `updateBillingCycle` ถูกเรียกจาก handler ที่อยู่ใน billing domain เอง ผ่าน `IBillingCycleRepository` โดยตรง ไม่ใช่ cross-domain contract

---

### 9. UseCases ที่ต้องรับ-ส่ง `actorId`

**`billingCycleGenerate.usecase.ts`:**

```ts
async handle(command: BillingCycleGenerateCommand, actorId: string, traceId?: string, audit?: AuditContext): Promise<IResponseBillingCycle | ResponseError> {
    try {
        const result = await this.orchestrator.execute(command, actorId);
        ...
    }
}
```

**`invoiceBatchCreate.usecase.ts`** และ **`invoiceRegenerate.usecase.ts`** — เปลี่ยนแบบเดียวกัน (`handle(command, actorId, traceId?, audit?)` → `orchestrator.execute(command, actorId)`)

> UseCase อื่นทั้งหมดไม่ต้องแก้ signature — `audit?.actorId` เดิมพอสำหรับ audit log (จะมีค่าจริงหลังแก้ action ใน effect point 10)

---

### 10. Actions — ย้ายทั้งหมดมาใช้ `getAuthorizedActionContext()`

**กลุ่ม A — มี domain param `actorId` ใหม่ (3 ไฟล์):**

`server/billing/infrastructure/action/billingCycleGenerate.action.ts`:

```ts
'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {BillingCycleGenerateCommand, BillingCycleGenerateSchema} from "@/server/billing/applications/dto/billingCycle.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {billingContainer} from "@/server/billing/di/billing.container";

export const billingCycleGenerateAction = async (command: BillingCycleGenerateCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const newCommand = await BillingCycleGenerateSchema.parseAsync({...command, workSpaceId});
            const {billingCycleGenerateUseCase} = billingContainer();
            const result = await billingCycleGenerateUseCase.handle(newCommand, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath("/billing/billing-cycle");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

`invoiceBatchCreate.action.ts` / `invoiceRegenerate.action.ts` — แก้แบบเดียวกัน (`useCase.handle(newCommand, actorId, traceId, {ip, userAgent, actorId})`)

**กลุ่ม B — ไม่มี domain param ใหม่ แก้แค่ context + เติม `actorId` เข้า `audit` (14 ไฟล์):**

`billingCycle.action.ts`, `billingCycleDelete.action.ts`, `billingCycleDetail.action.ts`, `billingCycleFindByPeriod.action.ts`, `billingCycleList.action.ts`, `billingCycleMarkPaid.action.ts`, `billingCyclePublish.action.ts`, `invoiceCancel.action.ts`, `invoiceList.action.ts`, `invoiceMarkPaid.action.ts`, `invoicePreview.action.ts`, `slipCreate.action.ts`, `slipDelete.action.ts`, `slipList.action.ts`, `slipUpdate.action.ts`

ตัวอย่าง (`invoiceCancel.action.ts`):

```ts
'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {InvoiceCancelCommand, InvoiceCancelSchema} from "@/server/billing/applications/dto/invoiceBatch.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";

export const invoiceCancelAction = async (command: InvoiceCancelCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const newCommand = await InvoiceCancelSchema.parseAsync({...command, workSpaceId});
            const {invoiceCancelUseCase} = invoiceContainer();
            const result = await invoiceCancelUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath('/billing');
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

> pattern เดียวกันสำหรับที่เหลือ — เปลี่ยนแค่ 3 บรรทัดแรกของ body (`getAuthorizedActionContext` แทน 3 บรรทัดเดิม) แล้วเติม `actorId` เข้า object `audit` (`{ip, userAgent, actorId}`) ที่ส่งเข้า `useCase.handle(...)` เดิม — ลบ import `cookies`, `getSupabaseServer`, `authorizedHelper`, `getRequestMeta` ที่ไม่ใช้แล้ว

---

### 11. DI Container

**`server/billing/di/billing.container.ts`** / **`server/billing/di/invoice.container.ts`** — ไม่ต้องแก้ (constructor ของ orchestrator ไม่เปลี่ยน dependency ใหม่ มีแค่ method signature ของ `execute()` ที่เปลี่ยน ซึ่งไม่กระทบการ wiring)

**`server/meter/di/meterRecord.container.ts`** — ไม่ต้องแก้ (event handler ยัง inject `billingCycleRepo` ตัวเดิม)

---

### 12. Unit / Integration Tests ที่ต้องอัปเดต

**`billingCycleGenerate.orchestrator.spec.ts`** — ทุกจุดที่เรียก `orchestrator.execute(BASE_COMMAND)` (5 จุด) → เพิ่ม argument ที่ 2 (`'actor-1'`) และแก้ assertion:

```ts
expect(repo.persistGeneration).toHaveBeenCalledWith(
    'ws-1', START_DATE, END_DATE, DUE_DATE, 6, 2026, expect.any(Array), 'actor-1',
);
```

**`invoiceBatchCreate.orchestrator.spec.ts`** — ทุกจุดที่เรียก `orchestrator.execute(BASE_COMMAND)` (~10 จุด) → เพิ่ม `'actor-1'` และแก้ assertion `findOrCreateForPeriod`/`appendInvoicesToCycle` ให้มี `actorId` เป็น arg สุดท้าย พร้อม **เติม method ที่ขาดใน `makeBillingCycleRepo()`**: `markAllWithStatus`, `updateBillingCycle`, `existsDraftAndPublishCycle`, `existsPaidCycle` (pre-existing gap ตาม effect point ที่ตรวจพบตอนต้น) และ **เติม `countNonPaid` ใน `makeInvoiceRepo()`**

**`invoiceRegenerate.orchestrator.spec.ts`** — เหมือนกัน: เพิ่ม `'actor-1'` เป็น arg ที่ 2 ของ `execute()` ทุกจุด, แก้ assertion ของ `appendInvoicesToCycle`, เติม method ที่ขาดใน `makeBillingCycleRepo()` (`markAllWithStatus`, `updateBillingCycle`, `existsDraftAndPublishCycle`, `existsPaidCycle`) และ `makeInvoiceRepo()` (`countNonPaid`)

**`invoiceCancel.orchestrator.spec.ts`** — เติม `countNonPaid` ใน `makeInvoiceRepo()` (ไม่ต้องแก้ตัว orchestrator/test logic เพราะ `InvoiceCancelOrchestrator` ไม่รับ `actorId`)

**`billingCycle.updateBillingCycle.spec.ts`** (integration-style, mock `$transaction`) — ทุกจุดที่เรียก `repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026)` → เพิ่ม `'actor-1'` เป็น arg ที่ 5 และเพิ่ม assertion ว่า `tx.invoiceItem.create` ถูกเรียกด้วย `actorId: 'actor-1'` ทั้ง 2 branch (soft-replace / new item)

**ใหม่ — เพิ่ม describe block สำหรับ actorId ใน `billingCycleGenerate.orchestrator.spec.ts` และ `invoiceBatchCreate.orchestrator.spec.ts`:**

```ts
describe('actorId', () => {
    it('passes actorId from execute() through to the repository create call', async () => {
        ...
        await orchestrator.execute(BASE_COMMAND, 'actor-1');
        const call = vi.mocked(repo.persistGeneration).mock.calls[0];
        expect(call[7]).toBe('actor-1'); // last arg
    });
});
```

**Meter side — `meterRecordCreate.orchestrator.spec.ts` / `meterRecordUpdate.orchestrator.spec.ts`** — จุดที่ assert `eventBus.publish` ถูกเรียกด้วย `MeterRecordSavedEvent(...)` ต้องเพิ่ม `actorId` เป็น argument ตัวที่ 5 ของ constructor ใน assertion (ถ้ามี test ที่ตรวจ event payload ตรงๆ)

**ไม่มี spec อยู่ก่อนสำหรับ** `invoice.prisma.repository.ts` และ `billingCycle.prisma.repository.ts` (`persistGeneration`/`findOrCreateForPeriod`/`appendInvoicesToCycle`) — ตาม Quality Gate ข้อ Coverage ควรพิจารณาเพิ่ม integration test อย่างน้อย 1 case ต่อ method ยืนยันว่า `actorId` ถูกเขียนลง DB จริง (ใช้ pattern เดียวกับ `billingCycle.updateBillingCycle.spec.ts` ที่ mock `$transaction`/`tx`) — ไม่ใช่ required สำหรับ scope นี้แต่แนะนำให้ทำเพิ่ม

---

## ลำดับการแก้ไข

| ลำดับ | ไฟล์ | เหตุผล |
|-------|------|--------|
| 0 | `prisma/schema.prisma` | มีอยู่แล้ว — ต้องรัน `make prisma-generate` |
| 1 | `server/billing/domain/entities/billingCycle.entity.ts` | เพิ่ม `actorId` prop + getter |
| 2 | `server/billing/domain/entities/invoice.entity.ts` | เพิ่ม `actorId` prop + getter |
| 3 | `server/billing/domain/entities/invoiceItem.entity.ts` | เพิ่ม `actorId` field (optional) |
| 4 | `server/billing/applications/dto/billingCycle.dto.ts` / `invoice.dto.ts` | เพิ่ม `actorId` optional ใน response interface |
| 5 | `server/billing/domain/repositories/billingCycle.repository.ts` | เพิ่ม `actorId` param ใน 4 methods |
| 6 | `server/billing/domain/repositories/invoice.repository.ts` | เพิ่ม `actorId` param ใน `createSingle` |
| 7 | `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` | ใส่ `actorId` ใน create calls (แก้ compile error จาก step 0), แก้ `toDomain()` |
| 8 | `server/billing/infrastructure/prisma/invoice.prisma.repository.ts` | ใส่ `actorId` ใน `createSingle`, แก้ `toDomain()` |
| 9 | `server/billing/applications/billing-cycle-generate/billingCycleGenerate.orchestrator.ts` | เพิ่ม param `actorId` |
| 10 | `server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator.ts` | เพิ่ม param `actorId` |
| 11 | `server/billing/applications/invoice-regenerate/invoiceRegenerate.orchestrator.ts` | เพิ่ม param `actorId` |
| 12 | `server/meter/domain/events/meterRecordSaved.event.ts` | เพิ่ม `actorId` field |
| 13 | `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts` | ส่ง `actorId` เข้า `MeterRecordSavedEvent` |
| 14 | `server/meter/applications/meter-record-update/meterRecordUpdate.orchestrator.ts` | ส่ง `actorId` เข้า `MeterRecordSavedEvent` |
| 15 | `server/billing/applications/billing-cycle-update/billingCycleUpdateOnMeterSaved.handler.ts` | ส่ง `event.actorId` ต่อไป `updateBillingCycle()` |
| 16 | `server/billing/applications/billing-cycle-generate/billingCycleGenerate.usecase.ts` | รับ-ส่ง `actorId` |
| 17 | `server/billing/applications/invoice-batch-create/invoiceBatchCreate.usecase.ts` | รับ-ส่ง `actorId` |
| 18 | `server/billing/applications/invoice-regenerate/invoiceRegenerate.usecase.ts` | รับ-ส่ง `actorId` |
| 19 | `server/billing/infrastructure/action/*.action.ts` (17 ไฟล์) | เปลี่ยนมาใช้ `getAuthorizedActionContext()`, ส่ง `actorId` เข้า usecase (กลุ่ม A) / audit (กลุ่ม B) |
| 20 | `*.spec.ts` ที่เกี่ยวข้อง | อัปเดต call site, เติม mock ที่ขาด method, เพิ่ม test case สำหรับ `actorId` |

---

## Quality Gate

```bash
make prisma-generate    # หลังแก้ prisma schema (ทำให้ actorId เป็น required ใน generated types)
pnpm build               # ตรวจ TypeScript strict ทั้งโปรเจกต์
pnpm test                # ตรวจ unit test ทั้งหมด (รวม test ใหม่ของ actorId + mock ที่แก้ไข)
pnpm lint                 # ตรวจ ESLint
```

---

## หมายเหตุ

- **ห้าม** เพิ่ม `actorId` เป็น field ที่ client กรอกในฟอร์มไหน — ต้อง derive จาก session เท่านั้น
- แยกให้ชัดระหว่าง `actorId` (param ใหม่ → เขียนลง column ของ `BillingCycle`/`Invoice`/`InvoiceItem`, required เพราะ DB บังคับ) กับ `audit.actorId` (เดิม → เขียนลง `AuditLog.actorId`, optional/best-effort) — เป็นค่าเดียวกันจาก action เดียวกัน แต่คนละ column คนละตาราง อย่ารวมเป็น param เดียวโดยตัด `audit` ทิ้ง
- Orchestrator ที่เป็น status-transition ล้วน (`publish`, `markPaid`, `markAllWithStatus`, `softDelete`, `cancel`) **ไม่ต้องแก้ signature** เพราะไม่มี domain write ใหม่ที่ต้องใช้ `actorId` — แก้แค่ action ให้ `audit.actorId` มีค่า
- Cross-domain event (`MeterRecordSavedEvent`) เป็นจุดที่ต้องระวังที่สุด เพราะแก้ constructor จะกระทบทั้ง publish site (2 orchestrator ใน `server/meter/`) และ subscribe site (`server/billing/`) พร้อมกัน — ต้องแก้ทั้ง 3 ไฟล์นี้ในรอบเดียวกัน ไม่งั้นคอมไพล์ไม่ผ่าน
- ระหว่างทางเจอ mock repo ใน spec files ที่ไม่ตรง interface อยู่ก่อนแล้ว (`invoiceBatchCreate.orchestrator.spec.ts`, `invoiceRegenerate.orchestrator.spec.ts`, `invoiceCancel.orchestrator.spec.ts`) — ปัญหานี้ไม่ได้เกิดจาก `actorId` โดยตรง แต่ `vitest run` ไม่ช่วยจับเพราะไม่ type-check ระหว่าง transform ต้องแก้พร้อมกันเพราะ Quality Gate บังคับ `pnpm build` ต้องผ่าน 100%
- Migration `20260702075938_add_actor_id_on_billing_domain` เป็น `ALTER TABLE ... ADD COLUMN "actorId" TEXT NOT NULL` แบบไม่มี default — เหมือนกรณี meter ถ้า table มีข้อมูลอยู่แล้วใน DB (prod/staging) จะรันไม่ผ่าน ต้องตรวจสอบก่อน deploy
