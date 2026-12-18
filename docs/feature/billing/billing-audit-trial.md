# Billing Cycle History Report — หน้า `/billing/audit-log`

> Sidebar เพิ่ม nav item "ประวัติการดำเนินการ" → `/billing/audit-log` ไว้แล้ว (uncommitted change ใน
> `components/dashboard/sidebar.tsx`) — เอกสารนี้คือแผนสร้างหน้าและ backend รองรับ
>
> **Revision history:**
> - Rev 1 — หน้า "invoice audit log" แบบตารางแบน อ่านจาก `logger.AuditLog` โดยตรง filter ด้วย `createdAt`
> - Rev 2 — เปลี่ยนมุมมองเป็น "ประวัติของรอบบิล (BillingCycle) หนึ่งเดือน" แบบรายงาน (การ์ดสรุป + timeline) ยังอ่าน
>   จาก `AuditLog` อยู่ แต่ scope ผ่าน `BillingCycle`/`Invoice` id แทน `createdAt` range
> - **Rev 3 (เอกสารนี้)** — แก้ที่ root cause: เลิกพึ่ง `logger.AuditLog` ทั้งหมด สร้างตาราง `BillingCycleEvent`
>   ที่ domain `billing` เป็นเจ้าของเอง เขียนเองตอน mutation เกิดขึ้นจริง (atomic ในทรานแซกชันเดียวกับ business
>   write) แทนการพึ่ง log กลางที่ไม่มี `workSpaceId`/FK และเขียนแบบ best-effort นอกทรานแซกชัน

## ทำไมต้องแก้ที่ root cause (สรุปจากบทสนทนาที่ตกลงกันแล้ว)

Rev 1/2 ใช้ `logger.AuditLog` เป็นแหล่งข้อมูล ซึ่งมีปัญหาเชิงโครงสร้าง 3 ข้อที่แก้ไม่ได้ตราบใดที่ยังอ่านจากตาราง
นั้น:

1. **ไม่มีคอลัมน์ `workSpaceId`** — ต้อง join ผ่าน `entityId` กลับไปที่ `BillingCycle`/`Invoice` เองทุกครั้งเพื่อ
   ยืนยัน scope (Rev 2's Key Decision #1) แทนที่จะ filter ตรงๆ
2. **ไม่มี FK จริง** — `entityId` เป็นแค่ string เก็บ id ไว้เฉยๆ ไม่ผูก referential integrity กับ
   `BillingCycle`/`Invoice` จริง ต้องกรอง `action` ด้วย allowlist เอง (Rev 2's Key Decision #2) เพราะตารางนี้
   เก็บ log ของทุก domain ปนกัน ไม่ได้ออกแบบมาเพื่อ query เฉพาะ billing
3. **เขียนแบบ best-effort นอกทรานแซกชัน** — `logAuditSuccess`/`logAuditFail` เรียกผ่าน Winston (async,
   fire-and-forget) **หลัง** business write commit ไปแล้ว ถ้า process crash ระหว่างนั้น log หายได้โดยไม่กระทบ
   ข้อมูลจริง (ยอมรับได้สำหรับ log ทั่วไป) แต่ **ไม่เหมาะเป็น source of truth ของรายงาน** ที่ต้องแม่นยำ 100%

**ทางแก้ที่ปรึกษากันแล้ว:** ให้ domain `billing` เป็นเจ้าของ event ของตัวเอง — สร้างตาราง `BillingCycleEvent`
ใหม่ที่มี `workSpaceId` + FK ไปยัง `BillingCycle`/`Invoice` จริง แล้วเขียนโดยตรงจาก repository ของ billing เอง
**ภายในทรานแซกชันเดียวกับ business write** (ไม่ใช่ log แยกหลังบ้าน)

### ทำไมไม่ใช้ pattern "soft-replace" แบบ `InvoiceItem`/`RoomSubscription` ฯลฯ

`RoomSubscription`/`Adjustment`/`SpecialCharge`/`CommonExpense`/`UtilitySetting`/`InvoiceItem` (ดู
`docs/feature/billing/implement-audit-trail.md`) ใช้ soft-replace (สร้างแถวใหม่ + id ใหม่ทุกครั้งที่แก้ไข) ได้
อย่างปลอดภัยเพราะ**ไม่มี FK จริงมาอ้างอิงแถวเหล่านี้** — `InvoiceItem.sourceId` เป็นแค่ string อ้างอิงหลวมๆ

`BillingCycle`/`Invoice` **มี FK จริง** ชี้เข้าหา (`Invoice.billingCycleId`, `InvoiceItem.invoiceId`,
`Slip.invoiceId`) — ถ้า soft-replace ทุกครั้งที่ status เปลี่ยน (`Generate→Publish→MarkPaid`) จะต้อง cascade
แก้ FK ของทุกแถวลูกทุกครั้งที่ transition เกิดขึ้น ซึ่งใหญ่กว่าและเสี่ยงกว่าปัญหาที่กำลังจะแก้มาก อีกทั้ง status
transition ไม่ใช่ "แทนที่ด้วยเวอร์ชันใหม่" (semantic ของ soft-replace) แต่เป็น "เดิน state machine ตัวเดิมไปข้างหน้า"
— id ของ entity ไม่ควรเปลี่ยนเลย จึง**ไม่ใช้ soft-replace กับสองตารางนี้** เปลี่ยนไปใช้ตารางประวัติแยกต่างหาก
(event table) แทน ซึ่งเป็น pattern มาตรฐานสำหรับ state machine (transition log) มากกว่า

### ไม่กระทบ `InvoiceItem` เดิม

`InvoiceItem`'s soft-replace chain **ไม่เปลี่ยนแปลงเลย** — ยังเป็นแหล่งข้อมูลหลักสำหรับ "รายการไหนถูกแก้ไข ค่าเดิม/
ค่าใหม่เท่าไหร่" เหมือนเดิมทุกประการ `BillingCycleEvent` แค่เพิ่ม **แถวบางๆ (thin pointer row)** ตอน
`InvoiceItemRevise` เกิดขึ้น (`action: 'INVOICE_ITEM_REVISE'`, `invoiceId`, `actorId`, `createdAt` — ไม่มี
before/after diff อยู่ในแถวนี้) เพื่อให้ timeline เห็นเหตุการณ์นี้เรียงเวลาได้ถูกต้อง ส่วนรายละเอียดที่แท้จริงของ
การแก้ไข ผู้ใช้ยังต้องดูจาก `InvoiceItem` chain เอง (คลิกดูรายละเอียด invoice นั้น) — ไม่ duplicate ข้อมูลระหว่าง
สองที่

> **⚠️ แก้ไขระหว่าง implement — thin pointer เปล่าๆ บอกไม่ได้ว่า "เกิดอะไรขึ้น":** ตอนใช้งานจริงพบว่าแถว
> `INVOICE_ITEM_REVISE` ที่มีแค่ action/invoiceId/actorId/createdAt ทำให้ timeline บอกได้แค่ "มีการแก้ไข" แต่ไม่บอกว่า
> แก้อะไร/กี่รายการ/เพราะอะไร — ผู้ใช้ต้องกดเข้าไปดู `InvoiceItem` chain เองทุกครั้งเพื่อรู้แค่ภาพรวม จึงเพิ่มการ
> populate คอลัมน์ `metadata` (มีอยู่แล้วในสคีมาเดิม แต่ยังไม่เคยใช้กับ event นี้) ด้วย
> `{reason, updatedCount, deletedCount, createdCount}` ตอน insert ใน `reviseItems()` — **ยังเป็นแค่สรุปจำนวน
> ไม่ใช่ before/after diff** (ไม่ขัดกับการตัดสินใจ "thin pointer" ด้านบน) timeline UI แสดงบรรทัดสรุปนี้ต่อท้าย
> action label เมื่อ `metadata` ไม่เป็น null (event เก่าก่อน fix นี้จะไม่มี metadata — UI fallback ไม่แสดงบรรทัดนั้น)

### ขอบเขต V1 — บันทึกเฉพาะ `SUCCESS`, ยังไม่บันทึก `FAIL`

Event ที่สำเร็จ insert ได้ในทรานแซกชันเดียวกับ business write เสมอ (atomic, rollback พร้อมกันถ้า fail) แต่ถ้า
mutation ล้มเหลว (เช่น throw `DomainError` ก่อนถึง repository) จะไม่มีทรานแซกชันให้ piggyback ด้วย ต้องเขียนแยก
เป็น fire-and-forget เหมือนเดิม ซึ่งเป็นปัญหาเดียวกับที่กำลังแก้อยู่ — **V1 นี้จึงบันทึกเฉพาะ SUCCESS เท่านั้น**
(ไม่มีคอลัมน์ `status` เลยในตาราง เพราะมีค่าเดียวเสมอ) การ debug ความล้มเหลวยังทำได้ผ่าน `AuditLog`/`ErrorLog`
เดิมเหมือนที่เป็นอยู่ — ถ้าต้องการเห็น failed attempts ในรายงานนี้ด้วยในอนาคต ค่อยออกแบบเพิ่ม (ต้องมี pattern แยก
ต่างหากสำหรับ non-transactional write ซึ่งมี tradeoff ของตัวเอง)

---

## Schema — ตารางใหม่ `BillingCycleEvent`

```prisma
// prisma/schema/billing.prisma

enum BillingCycleEventAction {
  GENERATE               // BillingCycleGenerateOrchestrator
  PUBLISH                // BillingCyclePublishOrchestrator
  MARK_PAID              // BillingCycleMarkPaidOrchestrator
  DELETE                 // BillingCycleDeleteOrchestrator
  INVOICE_BATCH_CREATE   // InvoiceBatchCreateOrchestrator
  INVOICE_MARK_PAID      // InvoiceMarkPaidOrchestrator
  INVOICE_CANCEL         // InvoiceCancelOrchestrator
  INVOICE_REGENERATE     // InvoiceRegenerateOrchestrator
  INVOICE_ITEM_REVISE    // InvoiceItemReviseOrchestrator — thin pointer เท่านั้น (ดูด้านบน)

  @@schema("billing")
}

model BillingCycleEvent {
  id             String                  @id @default(cuid())
  workSpaceId    String                  // ← มีจริง ต่างจาก AuditLog — filter ตรงๆ ได้เลยไม่ต้อง join แก้ปัญหา

  billingCycleId String
  cycle          BillingCycle            @relation(fields: [billingCycleId], references: [id])

  invoiceId      String?                 // null สำหรับ event ระดับ cycle (GENERATE/PUBLISH/MARK_PAID/DELETE)
  invoice        Invoice?                @relation(fields: [invoiceId], references: [id])

  action         BillingCycleEventAction
  actorId        String?                 @db.Uuid // scalar เท่านั้น — ไม่มี @relation ไป Profile (ดูด้านล่าง)
  metadata       Json?                   // เผื่อ context เพิ่มเติมเล็กน้อย เช่น {roomIds: [...]} ตอน batch create

  createdAt      DateTime                @default(now())

  @@index([billingCycleId])
  @@index([workSpaceId])
  @@index([invoiceId])
  @@schema("billing")
}
```

> **⚠️ แก้ไขระหว่าง implement — `actorId` ต้องเป็น scalar เท่านั้น ห้าม `@relation` ไป `Profile`:** ดราฟต์แรก
> ใส่ `actor Profile? @relation(fields: [actorId], references: [id], onDelete: SetNull)` ข้าม schema
> (`billing` → `users`) โดยอ้างอิง pattern ของ `logger.AuditLog` — แต่ `AuditLog` เป็นข้อยกเว้นเฉพาะของ shared
> cross-cutting infra (เขียนจากทุก domain ปนกัน) ไม่ใช่ pattern ที่ควร copy มาใช้กับตารางของ business domain
> จริงๆ อย่าง `BillingCycleEvent` — ดูทุก `actorId` อื่นในไฟล์นี้ (`BillingCycle`, `Invoice`, `InvoiceItem`) **ไม่มี
> ตัวไหนมี `@relation` ไป `Profile` เลย** เป็น scalar string ล้วนๆ ทั้งหมด ยึด convention เดิมนั้นแทน — ผลคือ
> **ไม่ต้องเพิ่ม back-relation ใน `model Profile`** เลย (`prisma/schema/users.prisma` ไม่ต้องแก้) ยัง fk
> `billingCycleId`/`invoiceId` (ชี้ใน schema `billing` เดียวกัน) ยังเป็น `@relation` จริงตามเดิม — เฉพาะ `actorId`
> เท่านั้นที่เปลี่ยน ยังต้องเพิ่ม `events BillingCycleEvent[]` ใน `model BillingCycle` + `model Invoice` เหมือนเดิม
> (relation ภายใน schema เดียวกัน ไม่มีปัญหา)
>
> **ผลกระทบต่อฝั่งอ่าน:** `BillingCycleEventPrismaRepository.listByCycle()` จึง resolve `actorName` ผ่าน query
> แยก (`this.client.profile.findMany({where: {id: {in: actorIds}}}`) แทนการ `include: {actor: true}` — เหมือนกับ
> pattern ที่ repository อื่นในไฟล์นี้อ่าน `Room` ตรงๆ ผ่าน Prisma model (ไม่ผ่าน domain import ข้าม domain) ใน
> "Generation/Aggregation Repository" อยู่แล้ว (เช่น `fetchGenerationDataForRoom`)

**ทำไมไม่มีคอลัมน์ `status`:** ตัดสินใจแล้วว่า V1 บันทึกเฉพาะ `SUCCESS` (ดูหัวข้อด้านบน) — ทุกแถวที่มีอยู่คือ
สำเร็จเสมอ จึงไม่ต้องมีคอลัมน์นี้เลย ต่างจาก `AuditLog.metadata.status` ที่ต้อง derive เพราะเก็บทั้ง
success/fail ปนกัน

---

## Write Side — orchestrator/repository ที่ต้องแก้ (เพิ่ม insert `BillingCycleEvent`)

หลักการ: insert แถว `BillingCycleEvent` **ภายใน `$transaction` เดียวกับ** business write เดิมเสมอ (ไม่ใช่
เรียกแยกหลัง commit) — repository เดิมของแต่ละ use-case เป็นคนเพิ่ม insert นี้เข้าไป ไม่ใช่ orchestrator/usecase
(รักษาหลักการ "orchestrator ไม่รู้เรื่อง persistence detail")

| # | Action | ไฟล์ที่ต้องแก้ | จุดที่เพิ่ม insert |
|---|---|---|---|
| 1 | `GENERATE` | `billingCycle.prisma.repository.ts` → `persistGeneration` | ภายใน `$transaction` เดิมที่สร้าง `BillingCycle`+`Invoice`+`InvoiceItem` |
| 2 | `PUBLISH` | `billingCycle.prisma.repository.ts` → `publish` | ภายใน `$transaction` (หรือเพิ่ม `$transaction` ถ้าปัจจุบันเป็น single `update()`) |
| 3 | `MARK_PAID` (cycle) | `billingCycle.prisma.repository.ts` → `markPaid` | เช่นเดียวกับข้อ 2 |
| 4 | `DELETE` | `billingCycle.prisma.repository.ts` → `softDelete`/`delete` | เช่นเดียวกับข้อ 2 |
| 5 | `INVOICE_BATCH_CREATE` | `billingCycle.prisma.repository.ts` → `appendInvoicesToCycle` | ภายใน `$transaction` เดิม, `metadata: {roomIds}` |
| 6 | `INVOICE_MARK_PAID` | `invoice.prisma.repository.ts` → `markPaid` | ปัจจุบันเป็น single `update()` — ต้องห่อเป็น `$transaction([update, create])` |
| 7 | `INVOICE_CANCEL` | `invoice.prisma.repository.ts` → `cancel` | เช่นเดียวกับข้อ 6 |
| 8 | `INVOICE_REGENERATE` | `invoice.prisma.repository.ts` (หรือไฟล์ orchestrator ที่ทำ regenerate จริง) | ตรวจ flow จริงตอน implement — ต้องหา repository method ที่ commit การ regenerate |
| 9 | `INVOICE_ITEM_REVISE` | `invoice.prisma.repository.ts` → `reviseItems` | thin pointer เท่านั้น (ไม่มี diff) — อยู่ใน `$transaction`/`tx` ที่ `InvoiceItemReviseUseCase`'s Unit of Work เปิดอยู่แล้ว |

> ทุกจุดต้องมี `actorId` และ `workSpaceId` ส่งเข้ามาถึง repository method นั้นๆ อยู่แล้ว (ตรวจสอบตอน
> implement จริงว่า signature ปัจจุบันมีครบหรือต้องเพิ่ม parameter — จาก `invoiceMarkPaid.usecase.ts`/
> `invoiceCancel.usecase.ts` ที่อ่านมาก่อนหน้านี้ พบว่า repository method รับแค่ `(id, workSpaceId)` ไม่มี
> `actorId` ส่งเข้ามาเลย ต้องเพิ่ม parameter `actorId` ให้ `markPaid`/`cancel` ของ `IInvoiceRepository` ด้วย —
> ดึงจาก `usecase.handle(command, workSpaceId, traceId, audit)` → `audit?.actorId` ส่งต่อเข้า orchestrator →
> repository)

### ตัวอย่าง — `InvoicePrismaRepository.markPaid()` หลังแก้

```ts
public async markPaid(id: string, workSpaceId: string, actorId: string): Promise<InvoiceEntity | null> {
    const existing = await this.client.invoice.findFirst({
        where: {id, status: 'PUBLISHED', deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
    });
    if (!existing) return null;

    const updated = await this.client.$transaction(async (tx) => {
        const invoice = await tx.invoice.update({
            where: {id},
            data: {status: 'PAID'},
            include: {items: true},
        });
        await tx.billingCycleEvent.create({
            data: {
                workSpaceId,
                billingCycleId: invoice.billingCycleId,
                invoiceId: invoice.id,
                action: 'INVOICE_MARK_PAID',
                actorId,
            },
        });
        return invoice;
    });
    return this.toDomain(updated);
}
```

> **`IInvoiceRepository.markPaid`/`cancel` interface signature เปลี่ยน** (เพิ่ม `actorId: string`) — กระทบทุกที่
> ที่เรียก 2 method นี้ (orchestrator + spec ที่ mock interface) ต้องอัปเดตพร้อมกัน

---

## Read Side — เรียบง่ายลงมากเทียบกับ Rev 2 (ไม่ต้องมี Key Decision #1/#2 อีกต่อไป)

เพราะตารางใหม่มี `workSpaceId` + FK จริงอยู่แล้ว **ไม่ต้อง resolve id set เอง ไม่ต้องมี action allowlist** — filter
ตรงๆ ได้เลย

```
server/billing/
├── domain/
│   ├── entities/
│   │   └── billingCycleEvent.entity.ts             # ใหม่ — BillingCycleEventEntity
│   └── repositories/
│       └── billingCycleEvent.repository.ts         # ใหม่ — IBillingCycleEventRepository
├── applications/
│   ├── dto/
│   │   └── billingCycleAuditReport.dto.ts          # ใหม่
│   └── billing-cycle-audit-report/                  # ใหม่
│       ├── billingCycleAuditReport.orchestrator.ts
│       ├── billingCycleAuditReport.orchestrator.spec.ts
│       └── billingCycleAuditReport.usecase.ts
├── infrastructure/
│   ├── prisma/
│   │   └── billingCycleEvent.prisma.repository.ts  # ใหม่ (read: list) — เขียนจริงกระจายอยู่ใน repository เดิม (ตาราง Write Side ด้านบน)
│   └── actions/
│       └── billingCycleAuditReport.action.ts        # ใหม่
└── di/
    └── billingCycleAuditReport.container.ts          # ใหม่
```

### `domain/entities/billingCycleEvent.entity.ts`

```ts
export interface BillingCycleEventProps {
    id: string;
    action: string;              // BillingCycleEventAction enum value
    billingCycleId: string;
    invoiceId: string | null;
    roomNumber: string | null;   // join ผ่าน invoice.room — null ถ้าเป็น event ระดับ cycle
    actorId: string | null;
    actorName: string | null;    // resolve ผ่าน query แยกไป Profile (ไม่มี @relation ระดับ schema — ดู "แก้ไขระหว่าง implement" ด้านบน)
    createdAt: Date;
}

export class BillingCycleEventEntity {
    constructor(private props: BillingCycleEventProps) {}
    get action() { return this.props.action; }
    get createdAt() { return this.props.createdAt; }
    // ...getter อื่นตาม pattern เดิม

    public static create(props: BillingCycleEventProps): BillingCycleEventEntity {
        return new BillingCycleEventEntity({...props});
    }

    public toJSON(): BillingCycleEventProps {
        return {...this.props};
    }
}
```

### `infrastructure/prisma/billingCycleEvent.prisma.repository.ts`

```ts
import {PrismaClient} from "@/server/share/libs/prisma";
import {BillingCycleEventEntity, BillingCycleEventProps} from "@/server/billing/domain/entities/billingCycleEvent.entity";
import {IBillingCycleEventRepository} from "@/server/billing/domain/repositories/billingCycleEvent.repository";

export class BillingCycleEventPrismaRepository implements IBillingCycleEventRepository {
    constructor(private readonly client: PrismaClient) {}

    public async listByCycle(billingCycleId: string): Promise<BillingCycleEventProps[]> {
        const rows = await this.client.billingCycleEvent.findMany({
            where: {billingCycleId}, // ← filter ตรงๆ ด้วย FK จริง ไม่ต้อง OR/allowlist เหมือน Rev 2 อีกต่อไป
            orderBy: {createdAt: 'desc'},
            include: {invoice: {include: {room: {select: {name: true}}}}}, // Room.name คือหมายเลขห้อง ไม่มี field roomNumber แยก
        });

        // actorId เป็น scalar เท่านั้น (ไม่มี @relation ไป Profile ที่ระดับ schema) — resolve ชื่อผู้ดำเนินการ
        // ผ่าน query แยกแทน include
        const actorIds = [...new Set(rows.map((r) => r.actorId).filter((id): id is string => !!id))];
        const profiles = actorIds.length
            ? await this.client.profile.findMany({where: {id: {in: actorIds}}, select: {id: true, firstName: true, lastName: true}})
            : [];
        const actorNameById = new Map(profiles.map((p) => [p.id, `${p.firstName} ${p.lastName}`]));

        return rows.map((row) => this.toDomain(row, actorNameById).toJSON());
    }

    private toDomain(row: /* Prisma.BillingCycleEventGetPayload<...> */ any, actorNameById: Map<string, string>): BillingCycleEventEntity {
        return BillingCycleEventEntity.create({
            id: row.id,
            action: row.action,
            billingCycleId: row.billingCycleId,
            invoiceId: row.invoiceId,
            roomNumber: row.invoice?.room.roomNumber ?? null,
            actorId: row.actorId,
            actorName: row.actorId ? actorNameById.get(row.actorId) ?? null : null,
            createdAt: row.createdAt,
        });
    }
}
```

> เทียบกับ Rev 2: ไม่มี `INVOICE_AUDIT_ACTIONS` allowlist (ตารางนี้มีแต่ action ที่เราตั้งใจ insert เอง ไม่มี noise
> ของ read-only action ปนมาเลยตั้งแต่ต้น), ไม่มี `id.toString()` (BigInt) เพราะ `BillingCycleEvent.id` เป็น
> `cuid()` (string) ไม่ใช่ `BigInt` เหมือน `AuditLog.id` — ยังมี `profile.findMany` แยกหนึ่ง query (เหมือน Rev 2)
> เพราะ `actorId` ไม่มี `@relation` ให้ `include` ได้โดยตรง (ดู "แก้ไขระหว่าง implement" ด้านบน)

### Orchestrator — ยังคง reuse `IBillingCycleRepository.findByMonth()` เพื่อ resolve cycle ก่อน

```ts
export class BillingCycleAuditReportOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,      // ของเดิม
        private readonly billingCycleEventRepository: IBillingCycleEventRepository,
    ) {}

    public async execute(command: BillingCycleAuditReportCommand): Promise<IResponseBillingCycleAuditReport> {
        const cycle = await this.billingCycleRepository.findByMonth(command.workSpaceId, command.month, command.year);
        if (!cycle) {
            return {cycle: null, events: []};
        }
        const cycleJson = cycle.toJSON();
        const events = await this.billingCycleEventRepository.listByCycle(cycleJson.id!);
        return {cycle: cycleJson, events};
    }
}
```

(ส่วน `applications/dto/billingCycleAuditReport.dto.ts`, `usecase.ts`, `action.ts`, `di container` เหมือน
Rev 2 ทุกประการ แค่เปลี่ยน dependency จาก `IBillingCycleAuditReportRepository`/`AuditEventProps` เป็น
`IBillingCycleEventRepository`/`BillingCycleEventProps`)

---

## Frontend Plan (`app/billing/audit-log`) — เหมือน Rev 2 ทุกประการ

```
app/billing/audit-log/
├── page.tsx
└── components/
    ├── auditReport.types.ts          # ACTION_LABEL_MAP อ้างอิง BillingCycleEventAction enum values แทน string เดิม
    ├── AuditReportMonthFilterCard.tsx # Calendar-based month picker (Key Decision — ใช้ Calendar component จริง)
    ├── CycleSummaryHeaderCard.tsx    # การ์ดสรุป — derive จาก events (ตัวเดียวกับ timeline)
    ├── AuditTimeline.tsx             # timeline เหตุการณ์เรียงตามเวลา
    └── NoCycleEmptyState.tsx         # ยังไม่ได้สร้างรอบบิลเดือนนี้
```

`ACTION_LABEL_MAP` อัปเดต key ให้ตรงกับ enum ใหม่:

```ts
export const ACTION_LABEL_MAP: Record<string, string> = {
    GENERATE: "สร้างรอบบิล",
    PUBLISH: "เผยแพร่ใบแจ้งหนี้",
    MARK_PAID: "ปิดรอบบิล (ชำระครบ)",
    DELETE: "ลบรอบบิล",
    INVOICE_BATCH_CREATE: "สร้างใบแจ้งหนี้ (batch)",
    INVOICE_MARK_PAID: "ทำเครื่องหมายว่าชำระแล้ว",
    INVOICE_CANCEL: "ยกเลิกใบแจ้งหนี้",
    INVOICE_REGENERATE: "สร้างใบแจ้งหนี้ใหม่",
    INVOICE_ITEM_REVISE: "แก้ไขรายการในใบแจ้งหนี้",
};
```

`CycleSummaryHeaderCard`/`AuditReportMonthFilterCard` design เหมือน Rev 2 ทุกประการ — ต่างแค่ไม่มี
`status`/`FAIL` badge อีกต่อไป (V1 มีแต่ SUCCESS) และไม่มี `AuditEventDetailDialog` (before/after JSON viewer)
แล้ว เพราะ `BillingCycleEvent` **ไม่เก็บ** before/after snapshot (ตั้งใจให้เป็นแค่ thin event log ไม่ใช่ JSON
blob เหมือน `AuditLog`) — ถ้าต้องการดู "ค่าเดิม/ค่าใหม่" ของ `InvoiceItemRevise` ให้ลิงก์ไปหน้า invoice

### `AuditTimeline` — แก้เพิ่มระหว่าง implement: จัดกลุ่มตามห้อง (ไม่ใช่ flat list เดียวอีกต่อไป)

รอบบิลที่มีหลายห้อง (batch create/revise/mark paid ทีละห้อง) ทำให้ flat chronological list ยาวเกินสแกน — แบ่งเป็น
2 ส่วน:

1. **Event ระดับรอบบิล** (`invoiceId === null`: `GENERATE`/`PUBLISH`/`MARK_PAID`/`DELETE`) — แสดงเป็น list เล็กๆ
   เรียงเวลาตามเดิม อยู่บนสุดเสมอ (ปกติมีแค่ 3-4 แถว)
2. **Event ระดับห้อง** (`invoiceId !== null`) — จัดกลุ่มด้วย `roomNumber` ผ่าน `Accordion`
   (`components/ui/accordion.tsx`, `type="multiple"`) **ปิดไว้เป็นค่าเริ่มต้นทุกกลุ่ม**
   - **เรียงกลุ่มตามหมายเลขห้องแบบคงที่** (`roomLabel.localeCompare(..., {numeric: true})`) **ไม่ใช่ตามความ
     ล่าสุด** — กันไม่ให้ลำดับห้องสลับไปมาทุกครั้งที่มีการอัปเดต (คุยกันแล้วว่าคนดูอยากเจอห้องเดิมตำแหน่งเดิมเสมอ)
   - แต่ละหัวข้อกลุ่ม (แม้ปิดอยู่) แสดง **recap ของ event ล่าสุดของห้องนั้น** (action + เวลาแบบ absolute
     `formatEventDateTime` + ผู้ดำเนินการ) เพื่อให้เห็น "เกิดอะไรล่าสุด" โดยไม่ต้องกดขยาย — ตัดสินใจใช้เวลาแบบ
     absolute เดียวกับส่วนอื่นของ timeline (ไม่ใช้ relative time แบบ "2 ชม.ที่แล้ว") เพื่อความเรียบง่าย ไม่ต้องมี
     helper function เพิ่ม
   - กดขยายแล้วเห็น event ทั้งหมดของห้องนั้นเรียงเวลาใหม่สุดก่อนเหมือน list ปกติ
นั้นโดยตรงเพื่อดู `InvoiceItem` chain แทน (out of scope ของหน้ารายงานนี้)

---

## Testing Plan

| ระดับ | ไฟล์ | Test case |
|---|---|---|
| Integration (repository — write side) | `billingCycle.prisma.repository.spec.ts` / `invoice.prisma.repository.spec.ts` | ทุก method ที่แก้ (ตาราง Write Side): insert `BillingCycleEvent` ถูก action/workSpaceId/actorId; **rollback ทั้งคู่พร้อมกัน** ถ้า business write ล้มเหลว (mock ให้ step หลัง throw แล้วยืนยันว่า event ไม่ถูก insert ค้างไว้) |
| Integration (repository — read side) | `billingCycleEvent.prisma.repository.spec.ts` | `listByCycle()` คืนเฉพาะ event ของ cycle ที่ระบุ (cycle อื่น/workspace อื่นไม่หลุดเข้ามา — ยืนยันด้วย FK filter ตรงๆ ไม่ต้อง join-resolve แบบ Rev 2 อีกแล้ว); `roomNumber`/`actorName` join ถูกต้อง; เรียง `createdAt desc` |
| Unit (orchestrator) | `billingCycleAuditReport.orchestrator.spec.ts` | `findByMonth` คืน `null` → `{cycle: null, events: []}` ไม่เรียก `listByCycle`; คืน cycle → เรียก `listByCycle(cycle.id)` |
| Unit (usecase) | `billingCycleAuditReport.usecase.spec.ts` | mock orchestrator, ตรวจ error propagate + audit log (`logAuditSuccess`) ยังเรียกตามปกติ (คนละเรื่องกับ `BillingCycleEvent` — usecase ยังคง log เข้า `AuditLog` เดิมสำหรับ ops/debugging เหมือน use-case อื่นทุกตัวในระบบ) |
| Component | `AuditReportMonthFilterCard.spec.tsx` | เลือกวันใน Calendar แล้ว `onChange` ถูกเรียกด้วย month/year ที่ derive ถูกต้อง |

---

## Export CSV / PDF

- **CSV** — client-side ล้วนๆ (`exportEventsToCsv` ใน `auditReport.types.ts`) สร้างจาก `report.events` ที่อยู่ใน
  state อยู่แล้ว ไม่มี server action แยก ดาวน์โหลดผ่าน `Blob` + anchor click, เติม UTF-8 BOM กันภาษาไทยเพี้ยนตอน
  เปิดด้วย Excel
- **PDF** — ใช้ browser print dialog (`window.print()`) แทนการเพิ่ม dependency ใหม่ (jsPDF/puppeteer ฯลฯ) —
  `page.tsx` ใส่ class `print:hidden` บน Sidebar/TopBar/filter/ปุ่ม export ทั้งหมด เหลือแค่
  `CycleSummaryHeaderCard`/`AuditTimeline` ตอน print ผู้ใช้เลือก "Save as PDF" จาก print dialog ของเบราว์เซอร์เอง
  (ทางเลือกที่พิจารณาแล้วไม่ทำ: เพิ่ม library สร้าง PDF ตรงๆ — เกินความจำเป็นสำหรับ report หน้าเดียว)

## Out of Scope (รอบนี้)

- **บันทึก `FAIL` events** — ตัดสินใจแล้วว่า V1 ทำแค่ `SUCCESS` (ดูหัวข้อด้านบน)
- **Backfill ประวัติเก่าจาก `AuditLog`** — dev DB ไม่มีข้อมูลจริงที่ต้องรักษาไว้ (disposable dev Supabase project)
  จึงไม่ทำ migration script ย้อนหลัง รอบบิลใหม่ตั้งแต่ deploy ฟีเจอร์นี้จะมีประวัติสมบูรณ์
- **Before/after diff viewer** — `BillingCycleEvent` ไม่เก็บ snapshot ข้อมูล (ตั้งใจให้เบา); ดู diff จริงต้องไปที่
  `InvoiceItem` chain หรือ `AuditLog` เดิมโดยตรง
- **Real-time update (polling/websocket)** — ใช้ fetch-on-flag ปกติเหมือนหน้าอื่นทั้งหมดของแอป

---

## Implementation Order ที่แนะนำ

1. **Schema:** เพิ่ม `BillingCycleEventAction` enum + `BillingCycleEvent` model ใน `prisma/schema/billing.prisma`
   + back-relation ใน `BillingCycle`/`Invoice` (`billing.prisma`) และ `Profile` (`users.prisma`) →
   `make migrate-dev name=add-billing-cycle-event`
2. **Write side ทีละ action** (แนะนำเรียงตาม risk จากต่ำไปสูง — เริ่มจาก action ที่มี `$transaction` อยู่แล้ว):
   - `GENERATE` + `INVOICE_BATCH_CREATE` (`persistGeneration`/`appendInvoicesToCycle` — มี `$transaction` อยู่แล้ว แค่เพิ่ม insert)
   - `INVOICE_ITEM_REVISE` (มี `tx` จาก Unit of Work อยู่แล้ว — thin pointer, ไม่ต้องคิด diff)
   - `PUBLISH` / `MARK_PAID` (cycle) / `DELETE` — ต้องเช็คว่าแต่ละ method เปิด `$transaction` อยู่แล้วหรือไม่ ถ้ายัง
     ต้องเพิ่ม
   - `INVOICE_MARK_PAID` / `INVOICE_CANCEL` — ต้องเพิ่ม `actorId` parameter เข้า interface + เปลี่ยนจาก single
     `update()` เป็น `$transaction`
   - `INVOICE_REGENERATE` — ต้องหา flow จริงก่อน (ยังไม่ได้ตรวจ repository method ที่ commit จริง)
3. **Repository test ของแต่ละ action ที่แก้** — ยืนยัน atomicity (event + business write rollback พร้อมกัน) ก่อน
   ไปข้อถัดไป
4. **Read side:** `domain/entities/billingCycleEvent.entity.ts` → `domain/repositories/billingCycleEvent.repository.ts`
   → `infrastructure/prisma/billingCycleEvent.prisma.repository.ts` + spec
5. `applications/dto/billingCycleAuditReport.dto.ts` → `applications/billing-cycle-audit-report/*` (orchestrator
   + usecase + specs)
6. `infrastructure/actions/billingCycleAuditReport.action.ts` + `di/billingCycleAuditReport.container.ts`
7. Frontend: `auditReport.types.ts` → `AuditReportMonthFilterCard.tsx` → `CycleSummaryHeaderCard.tsx` →
   `AuditTimeline.tsx` → `NoCycleEmptyState.tsx` → `page.tsx`
8. เปิด browser จริงทดสอบ golden path (generate → publish → mark paid รอบบิลทดสอบ 1 รอบ แล้วดูว่า timeline
   ขึ้นครบตามลำดับจริง, เดือนที่ยังไม่มีรอบบิล (empty state), responsive บน mobile)
9. `pnpm lint` + `pnpm build` + `pnpm test` ให้ผ่านทั้งหมดก่อนส่งงาน
