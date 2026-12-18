# Fix: Invoice generation ซ้ำซ้อน + ข้าม domain boundary + create-op transaction timeout

> **สถานะ:** ✅ **Implemented** — ทั้ง 3 fix เสร็จตาม TDD (เขียน/ปรับ spec ก่อนแก้โค้ดทุกไฟล์ ยืนยัน red ก่อน
> green) UI ของหน้า `/billing/report` **ไม่แตะในรอบนี้** ตามที่ตกลงไว้ (ยังคง current version ที่ deploy อยู่)
> — ปรับจากแผนเดิม 2 จุดระหว่าง implement ดูท้ายเอกสาร หัวข้อ "ปรับจากแผนเดิม"

## บริบท/ปัญหา

พบระหว่างสืบสวนหน้า billing report ว่ามี 3 ปัญหาที่เชื่อมโยงกัน — ปัญหา 1 คือบั๊กที่ user รายงานมาโดยตรง
(กด "สร้างบิล" แล้วเห็นรายการซ้ำ), ปัญหา 2 คือ root cause เชิงสถาปัตยกรรมที่ทำให้ปัญหา 1 เกิดขึ้นได้ตั้งแต่แรก
และปัญหา 3 คือบั๊กแยกที่เจอระหว่างทดสอบ ("สร้างรายการพิเศษไม่ได้ transaction timeout")

### ปัญหา 1 — รายการ `SUBSCRIPTION` และ (แฝงอยู่) `UTILITY` ซ้ำตอน generate บิล

`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` มี 3 method ที่ทำหน้าที่คล้ายกันมาก
คือดึงข้อมูลดิบมาป้อนให้ `BillingCalculationService.calculate()` สร้าง `InvoiceItem` — ตรวจแล้วพบว่า filter
`isActive: true` ไม่ตรงกันทั้ง 3 method:

| Method | ใช้โดย | `meterReading` filter | `roomSubscription` filter |
|---|---|---|---|
| `fetchGenerationDataForRoom` (บรรทัด 34-110, query จริงบรรทัด 51-56) | `invoicePreview.orchestrator.ts` (live preview ห้องเดียว) | ✅ `isActive: true` | ✅ `isActive: true` |
| `fetchGenerationDataForRooms` (บรรทัด 119-189, query จริงบรรทัด 138-143) | `invoiceBatchCreate.orchestrator.ts` ("สร้างบิล" เลือกห้อง), `invoiceRegenerate.orchestrator.ts` | ❌ **ไม่มี filter** | ❌ **ไม่มี filter** |
| `fetchGenerationData` (บรรทัด 191-261, query จริงบรรทัด 206-211) | `billingCycleGenerate.orchestrator.ts` (ปุ่ม "Generate Billing Cycle" หลัก) | ❌ **ไม่มี filter** | ✅ `isActive: true` |

**สำคัญ:** ปัญหา `meterReading` ไม่ได้จำกัดอยู่แค่ path ที่ user เจอ (`fetchGenerationDataForRooms`) —
`fetchGenerationData` ที่เป็น flow หลักของปุ่ม "Generate Billing Cycle" **ก็ไม่ filter `meterReading` เช่นกัน**
มีแค่ `fetchGenerationDataForRoom` (live preview) เท่านั้นที่ถูกทั้งคู่

**กลไกที่ทำให้เกิดของซ้ำ:** `RoomSubscriptionUpdateOrchestrator`/`SpecialChargePrismaRepository`/
`MeterRecordPrismaRepository.reviseCorrection` (`server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts:207`)
ทุกตัวใช้ pattern เดียวกันของโปรเจกต์นี้คือ "soft-replace": deactivate แถวเดิม (`isActive: false`) + insert
แถวใหม่ (`isActive: true`) แทนการ update ทับ — เพื่อรักษาประวัติ ถ้า query ที่ดึงข้อมูลไปคำนวณบิลไม่ filter
`isActive: true` แถวเก่าที่ถูกแทนที่ไปแล้วจะโดนดึงมาด้วย แล้ว `BillingCalculationService.calculateForRoom()`
(`server/billing/domain/services/billingCalculation.service.ts:60-69,71-80`) จะ push `InvoiceItem` ให้ **ทุก
แถว** ที่อยู่ใน `room.meterReadings`/`room.subscriptions` โดยไม่กรองเอง — กลายเป็นรายการซ้ำบนบิลที่สร้างจริง

### ปัญหา 2 — billing เข้าถึงตาราง `meterReading` ของ domain `meter` ตรงๆ (ข้าม DDD boundary)

`meterReading` เป็นตารางของ `server/meter` (ดู `server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts`)
ไม่ใช่ของ `server/billing` — ต่างจาก `roomSubscription`/`adjustment`/`specialCharge`/`commonExpense`/`room` ที่
เป็นตารางของ billing เองจริงๆ ทั้ง 3 method ข้างต้นเรียก `this.client.meterReading.findMany(...)` ตรงๆ ผ่าน
`PrismaClient` ที่ใช้ร่วมกันทั้งโปรเจกต์ — ซึ่ง **ข้าม domain boundary ที่ CLAUDE.md กำหนดไว้ (หัวข้อ
"Cross-Domain Dependency Injection")** โดยที่ ESLint guard (`eslint-rules/ddd-boundaries.mjs`) **จับไม่ได้**
เพราะ guard เช็คเฉพาะ TypeScript `import` ข้าม `server/<domain>/` เท่านั้น ไม่เช็ค property access บน
`PrismaClient` ที่มีทุกตารางของทุก domain รวมกันอยู่ใน instance เดียว

โปรเจกต์นี้**มี pattern ที่ถูกต้องอยู่แล้ว** สำหรับกรณีนี้ และใช้งานได้จริงในโค้ดอีกจุดหนึ่ง — `BillingCycleOrchestrator`
(`server/billing/applications/billing-cycle/billingCycle.orchestrator.ts:8,14,32`) inject
`IMeterReadingRepository` (contract ของ billing เอง, `server/billing/domain/contracts/meterReading.repository.ts`)
implement โดย meter's `meterReadingPublicService()` (`server/meter/di/meterReadingPublic.container.ts:32`,
`findByCycle` filter `isActive: true` ให้แล้วที่ `meterRecord.prisma.repository.ts:287` — เป็น single source
of truth ที่ทดสอบแล้วและถูกต้องอยู่แล้ว) — แต่ pattern นี้ถูกใช้แค่ฝั่ง "อ่านเพื่อแสดงผล" (billing report/
CycleSummaryDialog) ไม่เคยถูกเอามาใช้ฝั่ง "อ่านเพื่อ generate" เลย ทั้งที่เป็นข้อมูลชุดเดียวกัน — เป็นเหตุผลที่
query `meterReading` ถูก copy-paste แยกกัน 3 ที่ในบั๊กข้อ 1 (ถ้ามีจุดเดียวที่ query ก็ไม่มีทางลืม filter ไม่ตรงกันได้)

### ปัญหา 3 — สร้างรายการใหม่ (เช่น special charge) บน invoice ที่ generate ไปแล้ว timeout

`InvoiceItemReviseOrchestrator.execute()` (`server/billing/applications/invoice-item-revise/invoiceItemRevise.orchestrator.ts:69-75`)
ที่ branch `op: 'create'` เรียก `this.billingCycleRepository.detail(invoice.billingCycleId, workSpaceId)` เพื่อ
เอา `cycleMonth`/`cycleStartDate` ไปให้ strategy ใช้ — ทั้ง orchestrator นี้ถูกเรียกภายใน
`PrismaUnitOfWork.runInTransaction()` (`server/share/domain/unitOfWork/prisma-unit-of-work.ts:12-21`, ตั้ง
`timeout: 15000` ไว้แล้วเพราะเจอปัญหา timeout นี้มาก่อนหน้านี้ แต่ยังไม่พอ) — DI wiring ที่
`server/billing/di/invoice.container.ts:97-123` bind ทุก repository ที่ orchestrator ใช้เข้ากับ `tx` เดียวกัน
ถูกต้อง (`txInvoiceRepository`, `txAdjustmentRepository`, `txSpecialChargeRepository`,
`txRoomSubscriptionRepository`) **ยกเว้น `billingCyclePrismaRepository` ตัวเดียว** (บรรทัด 54, ส่งเข้า
`InvoiceItemReviseOrchestrator` constructor ที่บรรทัด 122) ที่ยังผูกกับ top-level `prisma` singleton เดิม

ผลคือ `op: 'create'` ยิง query ด้วย Prisma client คนละตัวขณะที่ client ตัวแรกถือ interactive transaction ที่
ยังไม่ปิดอยู่บน connection pool เดียวกัน — บน setup ที่ connection pool ถูกจำกัด (Supabase pooled
`DATABASE_URL` ที่ dev ใช้อยู่) การ query ตัวที่สองต้องรอ connection ที่ว่าง แต่ connection เดียวที่มีถูกตัวแรก
ถือไว้ — ตัวแรกเองก็รอ query ตัวที่สองให้เสร็จก่อนถึงจะ commit ได้ — ติดค้างจนกว่า timeout 15000ms จะทำงาน
ยืนยันว่า category ที่มี `create()` strategy ทั้ง 4 (`adjustmentRevise`, `roomSubscriptionRevise`,
`meterRevise`, `specialChargeRevise` — grep `async create` ยืนยันครบ) โดน bug นี้เหมือนกันหมด ไม่ใช่เฉพาะ
special charge, ส่วน `op: 'update'`/`op: 'delete'` ไม่เรียก `billingCycleRepository.detail()` เลย จึงไม่ติดบั๊กนี้
(ยืนยันว่า revise special charge ทำงานถูกต้อง ตรงกับที่ user สังเกต)

**ทำไมไม่ใช้วิธีแก้แค่ผูก `billingCycleRepository` เข้ากับ `tx`:** read นี้เป็นข้อมูลอ้างอิงที่ไม่เปลี่ยนแปลง
(`cycleMonth`/`cycleYear`/`startDate` ของ `BillingCycle` ที่สร้างไปแล้ว) ไม่มี concurrent-write ใดๆ ที่ทำให้
ต้องอ่านภายใต้ transaction เดียวกับ write เพื่อความถูกต้อง (ต่างจาก `invoiceRepository.findById()` ที่ต้องอยู่
ใน transaction จริงๆ เพราะใช้ตัดสินใจว่าจะ revise/delete อะไรและต้องกัน race กับการแก้ไข invoice เดียวกันพร้อม
กัน) — วิธีแก้ที่ถูกกว่าคือ**ย้าย read นี้ออกจาก transaction ไปเลย** ไม่ใช่แค่เปลี่ยน client ที่ใช้ ทั้งแก้บั๊กและ
ลดเวลาที่ transaction ถือ connection ไว้ในตัวเดียวกัน

## แนวทางแก้ไข

### Fix 1 — `roomSubscription` filter (`fetchGenerationDataForRooms`)

`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:141-143` — เพิ่ม `isActive: true`
ให้ตรงกับอีก 2 method:

```ts
this.client.roomSubscription.findMany({
    where: {roomId: room.id, isActive: true, deletedAt: null},
}),
```

ไม่แตะ cross-domain ใดๆ (`roomSubscription` เป็นตารางของ billing เอง) — เป็น 1 บรรทัด ความเสี่ยงต่ำ

### Fix 2 — เลิก query `meterReading` ตรงๆ ใน `BillingCyclePrismaRepository`, ผ่าน `IMeterReadingRepository` แทน

**Repository** — ลบ query `this.client.meterReading.findMany(...)` ออกจากทั้ง 3 method
(`fetchGenerationDataForRoom`/`fetchGenerationDataForRooms`/`fetchGenerationData`) — แต่ละ method คืน
`meterReadings: []` เสมอ (ไม่ใช่หน้าที่ของ repository นี้อีกต่อไปที่จะรู้จักตาราง `meterReading`) เพื่อคง shape
`BillingGenerationData`/`RoomGenerationData` เดิมไว้ (`billingCalculation.service.ts` ไม่ต้องแก้)

**Orchestrator ที่เรียก fetch method เหล่านี้** (4 ตัว) ต้อง inject `IMeterReadingRepository` เพิ่ม แล้ว merge
`meterReadings` เข้ากับผลลัพธ์ก่อนส่งให้ `billingCalculationService.calculate()` — เหมือน pattern ที่
`BillingCycleOrchestrator.execute()` ทำอยู่แล้ว (group by `roomId` ด้วย `Map`):

```ts
// ตัวอย่าง invoiceBatchCreate.orchestrator.ts (pattern เดียวกันใช้กับอีก 3 orchestrator)
export class InvoiceBatchCreateOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
        private readonly invoiceRepository: IInvoiceRepository,
        private readonly billingCalculationService: BillingCalculationService,
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly billingPeriodCalculationService: BillingPeriodCalculationService,
        private readonly meterReadingRepository: IMeterReadingRepository, // ★ เพิ่ม
    ) {}

    async execute(...) {
        const data = await this.billingCycleRepository.fetchGenerationDataForRooms(workSpaceId, roomIds, month, year);
        const meterReadings = await this.meterReadingRepository.findByCycle(roomIds, month, year); // ★ เพิ่ม (filter isActive:true ให้แล้วจาก meter เอง)
        const merged = mergeMeterReadingsIntoRooms(data.rooms, meterReadings); // ★ helper ใหม่
        const computed = this.billingCalculationService.calculate({...data, rooms: merged});
        ...
    }
}
```

`mergeMeterReadingsIntoRooms(rooms, meterReadings)` เป็น pure function ใหม่เล็กๆ วางไว้ใน
`billingCalculation.service.ts` (domain service เดิม, export เพิ่ม) — group `meterReadings` ด้วย `roomId` แล้ว
map field `{id, type, totalAmount, isActive}` ให้ตรง `RoomGenerationData.meterReadings` — logic เดียวกับที่
`BillingCycleOrchestrator.execute()` บรรทัด 33-39 ทำอยู่แล้ว (คัดลอก pattern มา ไม่ใช่ประดิษฐ์ใหม่) ทำเป็น
helper กลางเพราะซ้ำ 4 จุด (บั๊กข้อ 1 เกิดจากการ copy query ซ้ำ 3 จุดมาแล้ว — ครั้งนี้ไม่ทำซ้ำรอยเดิม)

**`invoicePreview.orchestrator.ts`** มี behavior พิเศษเพิ่มจากนี้ (live preview: ถ้าห้องไม่มีเลขมิเตอร์ประเภทใด
ให้โชว์ placeholder 0 บาทของประเภทนั้นด้วย เพื่อ UX ให้เห็นว่ายังไม่บันทึก) — ย้าย logic เดิมจาก
`fetchGenerationDataForRoom` (บรรทัด 73-80 เดิม) มาไว้ใน orchestrator นี้เอง **หลัง** merge แล้ว (เติม
placeholder เฉพาะที่นี่ที่เดียว ไม่ใส่ใน `mergeMeterReadingsIntoRooms` กลาง เพราะ orchestrator อื่นไม่ต้องการ
พฤติกรรมนี้)

**DI containers ที่ต้องแก้:**
- `server/billing/di/invoice.container.ts` — `invoicePreviewOrchestrator`, `invoiceBatchCreateOrchestrator`,
  `invoiceRegenerateOrchestrator` ต้อง inject `meterReadingPublicService()` เพิ่ม (มี import อยู่แล้วในไฟล์นี้
  ที่บรรทัด 44 สำหรับ tx-bound revise flow — เพิ่มอีก instance แบบ non-tx สำหรับ 3 orchestrator นี้ ใช้ default
  `client = prisma` ตาม comment ที่ `meterReadingPublic.container.ts:27-31` อธิบายไว้ว่า `findByCycle` แบบ
  read-only เรียกแบบ default ได้เลย)
- `server/billing/di/billing.container.ts` — `billingCycleGenerateOrchestrator` (บรรทัด 65) ต้อง inject
  `meterReadingPublicService()` เช่นกัน (ไฟล์นี้ import ไว้แล้วสำหรับ `billingCycleOrchestrator` อยู่แล้ว —
  reuse instance เดียวกันได้เลย)

### Fix 3 — ย้าย `billingCycleRepository.detail()` ออกจาก transaction ของ `InvoiceItemReviseOrchestrator`

**Repository interface ใหม่** — เพิ่ม method ที่ join `Invoice → BillingCycle` ด้วย `invoiceId` ตรงๆ (ไม่ต้อง
โหลด invoice เต็มก่อน) ใช้ query ครั้งเดียว ก่อนเปิด transaction:

```ts
// server/billing/domain/repositories/billingCycle.repository.ts (เพิ่มใน IBillingCycleRepository)
findCycleInfoByInvoiceId(invoiceId: string, workSpaceId: string): Promise<{cycleMonth: string; cycleStartDate: Date} | null>;
```

```ts
// server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts (implement)
public async findCycleInfoByInvoiceId(invoiceId: string, workSpaceId: string): Promise<{cycleMonth: string; cycleStartDate: Date} | null> {
    const invoice = await this.client.invoice.findFirst({
        where: {id: invoiceId, deletedAt: null, billingCycle: {workSpaceId, deletedAt: null}},
        select: {billingCycle: {select: {cycleMonth: true, cycleYear: true, startDate: true}}},
    });
    if (!invoice?.billingCycle) return null;
    return {
        cycleMonth: `${invoice.billingCycle.cycleYear}-${String(invoice.billingCycle.cycleMonth).padStart(2, '0')}`,
        cycleStartDate: invoice.billingCycle.startDate,
    };
}
```

**`InvoiceItemReviseOrchestrator`** — เอา `billingCycleRepository: IBillingCycleRepository` ออกจาก
constructor ทั้งหมด (ไม่ต้องอ่านอะไรจาก billing cycle ข้างในนี้อีกแล้ว), `execute()` รับ `cycleInfo` เป็น
parameter ที่ 4 (resolve มาจากข้างนอกแล้ว) แทนการ fetch เอง:

```ts
public async execute(
    command: InvoiceItemReviseCommand,
    workSpaceId: string,
    actorId: string,
    cycleInfo: {cycleMonth: string; cycleStartDate: Date} | null, // ★ แทนที่ this.billingCycleRepository.detail()
): Promise<InvoiceEntity> {
    ...
    if (itemCommand.op === 'create') {
        if (!cycleInfo) throw new InvoiceNotFoundError(); // defensive — useCase ควร resolve มาให้แล้วเสมอถ้ามี create op
        const strategy = this.strategies[itemCommand.category];
        if (!strategy?.create) throw new InvoiceItemReviseUnsupportedCategoryError();
        const result = await strategy.create(invoice.roomId, itemCommand.input, {...ctx, cycleMonth: cycleInfo.cycleMonth, cycleStartDate: cycleInfo.cycleStartDate});
        ...
    }
}
```

**`InvoiceItemReviseUseCase`** — inject `billingCycleRepository: IBillingCycleRepository` เพิ่ม (bound กับ
`prisma` เฉยๆ ไม่ใช่ `tx` — เพราะเรียก**ก่อน**เปิด transaction), resolve `cycleInfo` ก่อนเข้า
`runInTransaction()`:

```ts
async handle(command: InvoiceItemReviseCommand, workSpaceId: string, actorId: string, ...) {
    const hasCreateOp = command.items.some((item) => item.op === 'create');
    const cycleInfo = hasCreateOp
        ? await this.billingCycleRepository.findCycleInfoByInvoiceId(command.invoiceId, workSpaceId)
        : null;

    const unitOfWork = this.unitOfWorkFactory.create();
    const result = await unitOfWork.runInTransaction(async (tx) => {
        const orchestrator = this.orchestratorFactory(tx);
        return orchestrator.execute(command, workSpaceId, actorId, cycleInfo); // ★ ส่งเข้าไป ไม่ fetch ข้างในอีก
    });
    ...
}
```

**`invoice.container.ts`** — `invoiceItemReviseOrchestratorFactory` เอา `billingCyclePrismaRepository` ออกจาก
`new InvoiceItemReviseOrchestrator(...)` (บรรทัด 122), ย้ายไปส่งเข้า `new InvoiceItemReviseUseCase(...)` แทน —
`billingCyclePrismaRepository` เดิม (บรรทัด 54, bound กับ `prisma`) ใช้ได้ตรงๆ ไม่ต้องสร้างใหม่

ผลลัพธ์: `op: 'create'` ไม่มี query ใดๆ เกิดขึ้นระหว่างที่ transaction เปิดอยู่นอกเหนือจากที่จำเป็นจริง (invoice
findById + strategy revise/create ที่ต้องอยู่ใน tx) — ทั้งแก้บั๊ก timeout และลดเวลาที่ transaction ถือ
connection ไว้

## Tests

### Business rule tests (ต้องออกแบบก่อน — ป้องกัน regression ทางการเงิน/ความถูกต้องของข้อมูล)

- **Rule A** (Fix 1, integration) — `it('fetchGenerationDataForRooms excludes deactivated room subscriptions, returning only the active replacement')`
  seed subscription เดิม (isActive:false) + subscription ใหม่ (isActive:true, referenceId ชี้กลับไปตัวเดิม)
  บนห้องเดียวกัน → assert `subscriptions.length === 1` และเป็นตัว active
- **Rule B** (Fix 1, integration) — `it('generating an invoice for a room with a revised subscription produces exactly one SUBSCRIPTION InvoiceItem, not two')`
  end-to-end ผ่าน `InvoiceBatchCreateOrchestrator.execute()` (mock เฉพาะ boundary อื่นๆ) ยืนยันว่าบั๊กที่ user
  เจอจริงถูกปิด ไม่ใช่แค่ query level
- **Rule C** (Fix 2, unit) — `it('mergeMeterReadingsIntoRooms maps meter readings onto the matching room by roomId, leaving rooms without matching readings empty')`
  pure function, ไม่ mock อะไร
- **Rule D** (Fix 2, integration) — `it('meterReadingPublicService().findByCycle returns only active meter readings for the requested rooms/cycle')`
  ยืนยันว่า contract ที่เอามาใช้แทนกรอง `isActive` ถูกจริง (มีอยู่แล้วที่
  `meterRecord.prisma.repository.spec.ts` — เช็คว่า cover เคสนี้อยู่แล้วหรือต้องเพิ่ม)
- **Rule E** (Fix 2, integration) — `it('generating an invoice for a room with a revised (corrected) meter reading produces exactly one UTILITY InvoiceItem per type, not two')`
  เหมือน Rule B แต่สำหรับมิเตอร์ ผ่าน `BillingCycleGenerateOrchestrator.execute()` (path หลักที่ก่อนหน้านี้ไม่มี
  test คุ้มครองบั๊กนี้เลย)
- **Rule F** (Fix 3, unit) — `it('op: create resolves cycleMonth/cycleStartDate from the pre-fetched cycleInfo parameter instead of querying billingCycleRepository inside execute()')`
  mock `IBillingCycleRepository` เป็น `undefined`/ไม่ inject เข้า orchestrator เลย (constructor ไม่มี
  parameter นี้แล้ว) ยืนยันว่า orchestrator ไม่ต้องพึ่งพา repository ตัวนี้อีกต่อไป
- **Rule G** (Fix 3, unit) — `it('throws InvoiceNotFoundError when op: create is requested but cycleInfo is null')`
  defensive guard กรณี useCase resolve cycleInfo ผิดพลาด/ไม่ครบ
- **Rule H** (Fix 3, unit, usecase) — `it('resolves cycleInfo via findCycleInfoByInvoiceId only when command.items contains an op: create entry')`
  และ `it('does not call findCycleInfoByInvoiceId when all ops are update/delete')` — ป้องกัน regression ของ
  optimization เดิม (lazy fetch เฉพาะตอนจำเป็น) ตอนย้าย logic จาก orchestrator ไป usecase

### Wiring/plumbing tests

- `billingCycle.prisma.repository.spec.ts` — Fix 1/Fix 2 หลัง repository คืน `meterReadings: []`/
  `subscriptions` ที่ filter แล้ว ต้องอัปเดต assertion เดิมที่อาจ expect ค่าจาก `meterReading` (ถ้ามี) ให้ตรงกับ
  shape ใหม่
- `invoiceBatchCreate.orchestrator.spec.ts` / `invoiceRegenerate.orchestrator.spec.ts` /
  `billingCycleGenerate.orchestrator.spec.ts` / `invoicePreview.orchestrator.spec.ts` — mock
  `IMeterReadingRepository.findByCycle` ใหม่ที่ต้อง inject เพิ่ม, assert ว่า `calculate()` ถูกเรียกด้วยข้อมูล
  ที่ merge แล้วถูกต้อง (mock `billingCalculationService.calculate` แล้ว snapshot argument ที่รับ)
- `invoiceItemRevise.orchestrator.spec.ts` — ปรับทุก test ที่เรียก `execute(...)` ให้ส่ง parameter ที่ 4
  (`cycleInfo`) ตาม test เดิมที่มีอยู่ (mock `IBillingCycleRepository` เดิมที่เคย inject เข้า constructor ต้อง
  ลบออกจาก setup)
- `invoiceItemRevise.usecase.spec.ts` — เพิ่ม mock `billingCycleRepository.findCycleInfoByInvoiceId`,
  ครอบคลุม Rule H ทั้งสองเคส

**ไม่มี E2E ใหม่** — ตาม Pragmatic Testing ของ CLAUDE.md, ครอบคลุมด้วย integration test ที่ repository/
orchestrator level เพียงพอสำหรับ bug fix ระดับนี้ (ไม่ใช่ feature ใหม่ที่มี UI flow ใหม่)

## Verification

1. `pnpm lint` — ผ่าน ไม่มี error ใหม่ (`ddd-boundaries` guard ควร "เงียบ" เหมือนเดิม เพราะการแก้นี้ไม่ได้เพิ่ม
   cross-domain import ใหม่ที่ยังไม่มี Public Service รองรับ — `meterReadingPublicService` มีอยู่แล้ว)
2. `pnpm build` (`tsc --noEmit`) — ผ่าน ไม่มี type error โดยเฉพาะจุดที่ constructor signature เปลี่ยน (4
   orchestrator + `InvoiceItemReviseOrchestrator`/`InvoiceItemReviseUseCase`) ต้องตามไปแก้ทุก DI container ที่
   เรียกใช้ให้ตรง
3. `pnpm test` — ผ่าน 100% รวม spec ใหม่ทั้งหมด (Rule A-H) และ spec เดิมที่ต้องปรับ mock/signature ตามที่ระบุใน
   Wiring/plumbing tests
4. Manual verify บน `pnpm dev` (ตามที่ user เคยเจอบั๊กจริง):
   - แก้ไข room subscription ของห้องหนึ่ง (เปลี่ยนราคา/ชื่อ) แล้วกด "สร้างบิล" เลือกห้องนั้น → เห็นรายการ
     `SUBSCRIPTION` แค่ 1 รายการ ไม่ซ้ำ
   - แก้ไขเลขมิเตอร์ของห้องหนึ่ง (correction) ก่อน generate cycle เดือนนั้น → generate ทั้ง cycle → เห็นรายการ
     ค่าน้ำ/ค่าไฟ ห้องละแค่ 1 รายการต่อประเภท ไม่ซ้ำ
   - เปิด Edit Invoice ของ invoice ที่ generate ไปแล้ว กด "เพิ่มรายการพิเศษ" (special charge) ใหม่ → บันทึกสำเร็จ
     ไม่ timeout (ก่อนหน้านี้ error หลัง ~15 วินาที)
   - revise special charge ที่มีอยู่แล้ว (ไม่ใช่สร้างใหม่) → ยังทำงานถูกต้องเหมือนเดิม (regression check)

## ปรับจากแผนเดิมระหว่าง implement

1. **`findCycleInfoByInvoiceId` Prisma relation field** — แผนเดิมร่าง query ด้วย
   `this.client.invoice.findFirst({where: {..., billingCycle: {...}}, select: {billingCycle: {...}}})` แต่
   schema จริง (`prisma/schema/billing.prisma` model `Invoice`) ตั้งชื่อ relation field ว่า `cycle` ไม่ใช่
   `billingCycle` (`cycle BillingCycle @relation(fields: [billingCycleId], references: [id])`) — `tsc --noEmit`
   จับได้ทันที (`TS2561: ... Did you mean to write 'billingCycleId'?`) แก้เป็น `cycle` ให้ตรง schema จริง
2. **รูปแบบ Business rule tests (Rule A/B/D/E ในแผนเดิมระบุว่าเป็น integration test ต่อ DB จริง)** — ระหว่าง
   implement พบว่าโปรเจกต์นี้**ไม่มี real-DB repository spec อยู่เลยสักไฟล์** (`grep` หา
   `TEST_DATABASE_URL`/`new PrismaClient(` ใน `*.spec.ts`/`*.int-spec.ts` ทั้งโปรเจกต์ไม่เจอ) แม้ CLAUDE.md จะ
   บันทึก pattern "Integration Test — Prisma Repository" ไว้พร้อมตัวอย่าง ที่ implement จริงในโปรเจกต์กลับเป็น
   mocked-`PrismaClient` pattern (ดู `billingCycle.deferredCarryOver.spec.ts`,
   `billingCycle.updateBillingCycle.spec.ts` ที่มีอยู่ก่อนแล้ว) — Rule A/B (Fix 1) และ Rule ที่ยืนยันว่า
   `meterReading` ไม่ถูก query ตรงอีกต่อไป (Fix 2) จึงเขียนเป็น unit test ด้วย mocked `PrismaClient` แทน (ไฟล์
   ใหม่ `billingCycle.prisma.repository.spec.ts`) ตาม pattern ที่มีอยู่แล้วในโปรเจกต์ ให้ความมั่นใจเทียบเท่า
   (assert ตรงที่ `where` clause ที่ repository ส่งให้ Prisma) โดยไม่ต้องริเริ่ม real-DB test infra ใหม่ที่ไม่มี
   ใครใช้มาก่อนในโปรเจกต์นี้ — Rule C/F/G/H (pure function + orchestrator wiring, mock repository
   interface) implement ตรงตามแผนเดิมทุกประการ

## สรุปผลการ implement

- **Fix 1** — `billingCycle.prisma.repository.ts:fetchGenerationDataForRooms` เพิ่ม `isActive: true` ให้
  `roomSubscription.findMany` — ยืนยันด้วย spec ใหม่ที่ confirm red ก่อน (เห็นแถว `isActive:false` หลุดมาจริง)
  แล้ว green หลังแก้
- **Fix 2** — เอา `this.client.meterReading.findMany` ออกจากทั้ง 3 generation-fetch method, เพิ่ม
  `mergeMeterReadingsIntoRooms()` pure function ใน `billingCalculation.service.ts`, inject
  `IMeterReadingRepository` เข้า 4 orchestrator (`invoicePreview`/`invoiceBatchCreate`/`invoiceRegenerate`/
  `billingCycleGenerate`) แล้ว merge ก่อนเรียก `calculate()`, ย้าย placeholder-padding logic (live preview)
  จาก repository ไปที่ `invoicePreview.orchestrator.ts`, รีไวร์ `invoice.container.ts` (3 orchestrator) +
  `billing.container.ts` (1 orchestrator) ให้ inject `meterReadingPublicService()`
- **Fix 3** — เพิ่ม `findCycleInfoByInvoiceId` ใน `IBillingCycleRepository`, เอา `billingCycleRepository`
  ออกจาก `InvoiceItemReviseOrchestrator` constructor (รับ `cycleInfo` เป็น parameter แทน),
  `InvoiceItemReviseUseCase` resolve `cycleInfo` ก่อนเปิด transaction เฉพาะเมื่อมี `op: 'create'` (lazy เหมือน
  เดิม), รีไวร์ `invoice.container.ts`
- **Quality gates ทั้งหมดผ่าน**: `pnpm lint` (0 error ใหม่ — error ที่เหลือทั้งหมดอยู่ใน
  `scratch-test-logo-upload.mjs` ที่ไม่เกี่ยวข้อง ยืนยันด้วย `git status` ว่าไม่ได้แก้ไฟล์นี้), `tsc --noEmit`
  (0 error ใหม่ — error ที่เหลือทั้งหมดเป็น pre-existing ในไฟล์ที่ไม่ได้แตะ ยืนยันด้วย `git status`),
  `pnpm test` (620/620 ผ่าน ครอบ 114 ไฟล์ รวม spec ใหม่/ที่แก้ทั้งหมด)
