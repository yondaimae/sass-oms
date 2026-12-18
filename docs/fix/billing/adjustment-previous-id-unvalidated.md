# Fix: `referenceId` (lineage) ที่ client กำหนดเองได้ + supersede guard ไม่ scope ด้วย workspace (T2)

> **สถานะ:** ✅ Implemented (2026-09-30, branch `fix/billing/adjustment-previous-id`) — ยังไม่ commit,
> รอ code review + manual verification — ดู "ส่วนที่ implement ต่างจากแผนเดิม" ท้ายไฟล์
>
> ที่มา: `docs/fix/security/tenant-and-cross-domain-leak-audit.md` ข้อ T2 (🟡)

## บริบท/ปัญหา

### กลไก "lineage" ของรายการ billing

รายการตั้งค่าของ billing (Adjustment, SpecialCharge, RoomSubscription, CommonExpense, UtilitySetting) แก้ไขแบบ
soft-replace: ปิดแถวเดิม (`isActive: false`) แล้วสร้างแถวใหม่ที่ `referenceId` ชี้กลับไปแถวเดิม แถวที่ "มีแถวอื่นชี้มาหา"
จึงถือว่า**ถูกแทนที่แล้ว** และระบบใช้ข้อเท็จจริงนี้ 2 ที่:

1. **ซ่อนจากรายการ** — `list()`/`findOverlapping()` ตัดแถวที่ถูกอ้างถึงออก (query นี้ scope ด้วย `workSpaceId` ถูกต้องแล้ว
   เช่น `server/billing/infrastructure/prisma/adjustment.prisma.repository.ts:53,79`)
2. **ห้ามแก้แถวที่ถูกแทนที่แล้ว** (supersede guard) — **query นี้ไม่ scope ด้วย workspace**:

| Repository | บรรทัด | query |
|---|---|---|
| `adjustment.prisma.repository.ts` | 125 | `findFirst({where: {referenceId: existing.id, deletedAt: null}})` |
| `specialCharge.prisma.repository.ts` | 102 | เหมือนกัน |
| `roomSubscription.prisma.repository.ts` | 165 | เหมือนกัน (`update()`) |
| `roomSubscription.prisma.repository.ts` | 265 | `findMany({where: {referenceId: {in: itemIds}, deletedAt: null}})` (`replaceMany()`) |
| `commonExpense.prisma.repository.ts` | 91 | เหมือนกัน |
| `utilitySetting.prisma.repository.ts` | 81 | เหมือนกัน |

### Root cause

1. **Adjustment create รับ `previousId` จาก client แล้วใช้เป็น `referenceId` ตรงๆ**
   - `server/billing/applications/dto/adjustment.dto.ts:22` — `previousId: z.string().optional()`
   - `server/billing/applications/adjustment-create/adjustmentCreate.orchestrator.ts:30` — `referenceId: command.previousId ?? null`
   - ไม่มีการตรวจว่า `previousId` เป็น adjustment ของ workspace เดียวกัน / ห้องเดียวกัน / มีอยู่จริง
2. **Supersede guard ไม่ scope ด้วย workspace** (ตารางด้านบน) — แถวของ workspace **อื่น**ที่ `referenceId` ชี้มาก็นับว่า
   "ถูกแทนที่" ได้
3. **Meter update รับ `referenceId` จาก client เช่นกัน** —
   `server/meter/applications/meter-record-update/meterRecordUpdate.orchestrator.ts:22`
   (`referenceId: command.referenceId ?? null`) แล้ว repository เขียนทับลง DB ตรงๆ
   (`server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts:101` ผ่าน `toPersistence`)

### ผลกระทบ

- **ข้าม tenant (ข้อ 1 + 2):** ผู้ใช้ tenant A สร้าง adjustment โดยตั้ง `previousId` = id adjustment ของ tenant B →
  tenant B แก้ไข adjustment นั้นไม่ได้อีกเลย (ได้ `Failed to update adjustment`) — ต้องรู้ id เป้าหมาย
- **ภายใน tenant (ข้อ 1):** ชี้ `previousId` ไปที่ adjustment ที่ยัง active ของห้องอื่น → แถวนั้นหายจากหน้า Settings
  (list ตัดออก) แต่**ยังถูกคิดเงินใน invoice ต่อ** (billing generation ไม่ได้ดู lineage) — ข้อมูลที่เห็นกับเงินที่เรียกเก็บไม่ตรงกัน
- **Meter (ข้อ 3):** ข้อมูล lineage/ประวัติการแก้ไขของค่ามิเตอร์ถูกปลอมได้ (ชี้ไปแถวใดก็ได้ รวมข้าม tenant) — ปัจจุบัน
  ไม่มีโค้ดส่วนไหนใช้ `referenceId` ของมิเตอร์ตัดสินใจเรื่องเงิน จึงกระทบแค่ความถูกต้องของประวัติ

### `previousId` มาจากไหน

เพิ่มเข้ามาใน `9b9d4cf` (2026-07-15) ตาม `docs/feature/billing/edit-invoice-special-charge.md` ข้อ P1.3.2 — สำหรับ
workflow "shrink-then-create" (ย่อ `endMonth` ของ adjustment ที่ lock แล้ว แล้วสร้างแถวใหม่สำหรับเดือนถัดไป โดยผูก
lineage กลับไปแถวเดิม) แต่**ฝั่ง UI ไม่เคยถูก wire**: `components/adjustment/form.tsx:41` เรียก
`adjustmentCreateAction(command)` ด้วยค่าจากฟอร์มเท่านั้น และ grep ทั้ง `app/`/`components/`/`hooks/` ไม่พบ `previousId`

นอกจากนี้ semantics ของ workflow นั้นเองก็ขัดกับกลไก lineage: ถ้าแถวใหม่ (เดือนอนาคต) ชี้ `referenceId` กลับไปแถวที่
เพิ่งถูกย่อ แถวที่ถูกย่อ (ซึ่งยังเป็นข้อมูลจริงของเดือนที่ lock แล้ว) จะถูกนับว่า "ถูกแทนที่" → หายจากรายการและแก้ไม่ได้
ทั้งที่ยังไม่ได้ถูกแทนที่จริง

## แนวทางแก้ไข

### การตัดสินใจ: ตัด `previousId` ทิ้ง (แทนการ validate)

| ทางเลือก | ข้อดี | ข้อเสีย |
|---|---|---|
| **A. ตัด `previousId` ออก (แนะนำ)** | ปิดช่องโหว่ได้เด็ดขาด, ไม่มี UI ใช้อยู่, ไม่ต้องออกแบบกติกา validate | ถ้าวันหนึ่งจะทำ shrink-then-create จริงต้องออกแบบใหม่ |
| B. เก็บไว้แต่ validate (workspace/ห้อง/ชื่อ/ยังไม่ถูกแทนที่/ต้องเป็นแถวที่เพิ่งย่อ) | เก็บ feature ที่วางแผนไว้ | ต้องออกแบบกติกาให้ครบ, feature ไม่มี UI และ semantics ขัดกับ lineage อยู่แล้ว (ดูด้านบน) |

เลือก **A** — ถ้าต้องการ shrink-then-create ในอนาคต ควรออกแบบใหม่เป็น use-case เฉพาะฝั่ง server (เช่น
`adjustment-split`) ที่ย่อ+สร้างในธุรกรรมเดียวและกำหนด lineage เอง ไม่ใช่รับ id จาก client

### Backend — billing (Adjustment)

- `server/billing/applications/dto/adjustment.dto.ts` — ลบ `previousId` (zod strip key ที่ไม่รู้จักทิ้งอยู่แล้ว
  client ที่ยังส่งมาไม่พัง)
- `AdjustmentCreateOrchestrator` — `referenceId: null` เสมอ (การสร้างแถวใหม่ผ่าน Settings ไม่มี lineage)

### Backend — billing (supersede guard ทุก repository)

เพิ่ม `workSpaceId` เข้าไปใน supersede guard ทั้ง 6 จุดในตาราง (defense-in-depth — หลังตัด `previousId` แล้วไม่มีทางให้
client สร้าง `referenceId` ข้าม workspace ได้อีก แต่ guard ต้องไม่พึ่งเงื่อนไขนั้น):

```ts
// adjustment/specialCharge/roomSubscription/commonExpense/utilitySetting — update()
const supersededBy = await this.client.adjustment.findFirst({
    where: {referenceId: existing.id, workSpaceId: data.workSpaceId, deletedAt: null},
});

// roomSubscription — replaceMany()
const superseded = await this.client.roomSubscription.findMany({
    where: {referenceId: {in: itemIds}, workSpaceId, deletedAt: null},
    select: {referenceId: true},
});
```

ทุก model มี `workSpaceId` เป็น column ตรงอยู่แล้ว (`prisma/schema/billing.prisma`) ไม่ต้อง join ผ่าน room

### Backend — meter

- `MeterRecordUpdateOrchestrator` — ไม่ส่ง `command.referenceId` ต่อ
- `MeterRecordPrismaRepository.update()` — คง `referenceId` เดิมของแถว (`existing.referenceId`) ไว้เสมอ แทนการเขียนค่า
  จาก entity ทับ (update ของมิเตอร์เป็นการแก้แถวเดิม in-place ไม่ใช่ soft-replace จึงไม่มีเหตุให้ lineage เปลี่ยน)
- `MeterRecordUpdateSchema` — ลบ `referenceId` ออกจาก input (ฟอร์มส่งค่าเดิมกลับมาอยู่แล้วจาก `defaultValues`
  ของแถว — ตัดทิ้งแล้วพฤติกรรมของผู้ใช้ปกติไม่เปลี่ยน)
- **ไม่แตะ** `MeterRecordSchema` ของ create — `MeterRecordCreateOrchestrator` คำนวณ `referenceId` เองจาก
  `previousActiveMap` ทับค่าจาก client อยู่แล้ว (`meterRecordCreate.orchestrator.ts:63-73`) แต่จะเพิ่ม test ล็อกพฤติกรรมนี้ไว้

### Frontend

ไม่ต้องแก้ — ไม่มีจุดไหนส่ง `previousId`; ฟอร์มมิเตอร์ส่ง `referenceId` จาก `defaultValues` ซึ่งจะถูก zod strip ทิ้ง
(type ของ `MeterRecordCommand` ที่ฟอร์มใช้มาจาก `MeterRecordSchema` ไม่ใช่ `MeterRecordUpdateSchema` จึงไม่มี type error)
— ยืนยันด้วย `tsc --noEmit` ตอน implement

### Docs

- `docs/feature/billing/edit-invoice-special-charge.md` ข้อ P1.3.2 — เพิ่มหมายเหตุว่า `previousId` ถูกตัดออกแล้ว
  พร้อมลิงก์มาเอกสารนี้
- `docs/fix/security/tenant-and-cross-domain-leak-audit.md` — mark T2 ✅ และเพิ่ม finding ใหม่ T5 (ด้านล่าง)

### นอกขอบเขต — finding ใหม่ที่เจอระหว่าง trace (T5)

`MeterRecordUpdateOrchestrator` ใช้ `totalAmount`/`unitPrice` ที่ client ส่งมาตรงๆ
(`components/meter-record/form.tsx:62-64` คำนวณ `totalAmount` ฝั่ง client แล้วส่งมา;
`MeterRecordEntity.create` ใช้ `props.totalAmount ?? calculateTotalAmount()`) — ต่างจาก create ที่ดึง `unitPrice` จาก
`UtilitySetting` และคำนวณ `totalAmount` ใหม่ฝั่ง server เป็นปัญหา integrity ของยอดเงินภายใน tenant (ไม่ใช่ tenant leak)
แยกทำเป็นแผนของตัวเอง — จะบันทึกลง audit doc เป็น T5

## Tests

### Business rule tests

**Rule A — client กำหนด lineage ของ adjustment ใหม่เองไม่ได้**
(`server/billing/applications/adjustment-create/adjustmentCreate.orchestrator.spec.ts`)
- `it('creates a new adjustment with no lineage even if the client sends previousId')` — แทน test เดิม
  `threads previousId through as referenceId (shrink-then-create lineage retrofit)` ที่ล็อกพฤติกรรมที่เป็นช่องโหว่
- test เดิม `defaults referenceId to null when previousId is not provided (normal create)` คงไว้

**Rule B — แถวของ workspace อื่นทำให้แถวของเรา "ถูกแทนที่" ไม่ได้** (repository spec แบบ mock Prisma ตาม pattern เดิม
— ตรวจว่า supersede guard ส่ง `workSpaceId` ไปใน `where`)
- `adjustment.prisma.repository.spec.ts`: `it('scopes the superseded check to the caller workspace')`
- `specialCharge.prisma.repository.spec.ts`: `it('scopes the superseded check to the caller workspace')`
- `roomSubscription.prisma.repository.spec.ts`: `it('scopes the superseded check to the caller workspace')` (update) และ
  `it('scopes the batched superseded check in replaceMany to the caller workspace')`
- `commonExpense.prisma.repository.spec.ts`: `it('scopes the superseded check to the caller workspace')`
- `utilitySetting.prisma.repository.spec.ts`: `it('scopes the superseded check to the caller workspace')`

**Rule C — แก้ค่ามิเตอร์ไม่เปลี่ยน lineage เดิม**
(`server/meter/applications/meter-record-update/meterRecordUpdate.orchestrator.spec.ts`)
- `it('ignores a client-supplied referenceId when updating a meter record')` — entity ที่ส่งเข้า repository ไม่มี
  `referenceId` จาก command

**Rule D — meter create คำนวณ lineage เองเสมอ**
(`server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.spec.ts`)
- `it('ignores a client-supplied referenceId and links only to the active reading it replaces')`

### Wiring/plumbing tests

- `adjustment.dto` / `meterRecord.dto` (`MeterRecordUpdateSchema`): ผล parse ไม่มี `previousId` / `referenceId`
- `MeterRecordPrismaRepository.update()` — spec ใหม่ (ยังไม่มีไฟล์ spec ของ repository นี้):
  `it('keeps the existing referenceId instead of writing the one on the entity')`
- test เดิมของ supersede guard ทุกตัว (`returns null when the row was already superseded by a newer version` ฯลฯ)
  ต้องยังผ่าน

## Verification

- `pnpm lint` — ไม่มี error ใหม่
- `pnpm exec tsc --noEmit` — ผ่าน (ยืนยันว่าฟอร์มมิเตอร์/adjustment ไม่พังจากการตัด field)
- `pnpm test` — ผ่านทั้งหมด
- ไม่มี migration / `prisma generate`

**Manual (dev):**
1. Settings → Adjustment: สร้าง, แก้ไข, ลบ ได้ตามปกติ; แก้ไขแถวเดิมซ้ำ 2 ครั้งติดกันได้ (lineage ต่อกันถูก)
2. เรียก `adjustmentCreateAction` ผ่าน devtools พร้อม `previousId` = id ของ adjustment อื่น → แถวใหม่ `referenceId`
   เป็น `null` และแถวที่ถูกชี้ยังแสดงในรายการ/แก้ไขได้
3. Meter: แก้ค่ามิเตอร์แถวที่เคยถูกแก้มาแล้ว (มี `referenceId`) → `referenceId` ใน DB ไม่เปลี่ยน
4. Settings → SpecialCharge / RoomSubscription (รายห้องและแบบกลุ่ม) / CommonExpense / UtilitySetting: แก้ไขได้ตามปกติ

## ส่วนที่ implement ต่างจากแผนเดิม

1. **`MeterRecordUpdateSchema` ใช้ `.omit({referenceId: true})`** บน base schema — `MeterRecordSchema` (create) ยังมี
   `referenceId` อยู่ตามแผน ฟอร์มมิเตอร์จึงไม่มี type error (ยืนยันด้วย `tsc --noEmit`)
2. **`MeterRecordUpdateOrchestrator` ส่ง `referenceId: null` เข้า entity** และ `MeterRecordPrismaRepository.update()`
   เขียน `referenceId: existing.referenceId` ทับเสมอ — lineage ใน DB จึงมาจากแถวเดิมเท่านั้น
3. **เพิ่ม spec ใหม่ 3 ไฟล์:** `server/billing/applications/dto/adjustment.dto.spec.ts`,
   `server/meter/applications/dto/meterRecord.dto.spec.ts`,
   `server/meter/infrastructure/prisma/meterRecord.prisma.repository.spec.ts`
4. **Test ที่ผ่านตั้งแต่เขียน (ไม่ได้ red ก่อน):** Rule D (meter create คำนวณ lineage เองอยู่แล้ว — เป็น test ล็อก
   พฤติกรรมที่ถูกต้องไว้) และ `AdjustmentSchema strips a client-supplied previousId` (เขียนหลังตัด field ออกจาก DTO ไปแล้ว
   ตอน implement Rule A) — test อื่นทั้งหมดยืนยัน red ก่อน implement
5. **ยังไม่ได้อัปเดต `docs/fix/security/tenant-and-cross-domain-leak-audit.md`** (mark T2 ✅ + เพิ่ม T5) — ไฟล์นั้นอยู่บน
   branch `fix/storage/storage-path-ownership` ที่ยังไม่ merge เข้า develop จะอัปเดตหลัง merge

## ผล Verification (2026-09-30)

- `pnpm exec tsc --noEmit` — ผ่าน
- `pnpm lint` — 0 errors (34 warnings เดิม ไม่มี warning ในไฟล์ที่แก้)
- `pnpm test` — 308 files / 1689 tests ผ่านทั้งหมด
- Manual verification ข้อ 1-4 — **ยังไม่ได้ทำ**

## อัปเดตหลัง T5 (2026-09-30) — ส่วนมิเตอร์ของ T2 ถูกแทนที่

`docs/fix/meter/meter-record-write-integrity.md` (T5, ทางเลือก A) ลบ meter update path ทั้งชุด ส่วนมิเตอร์ของแผนนี้จึงไม่มี
โค้ดให้ทำงานอีกต่อไป:

- **Rule C** และ wiring test ของมิเตอร์ (`meterRecordUpdate.orchestrator.spec.ts`, `meterRecord.dto.spec.ts`,
  `meterRecord.prisma.repository.spec.ts`) — ถูกลบไปพร้อม update path
- การแก้ `MeterRecordUpdateOrchestrator`/`MeterRecordUpdateSchema`/`MeterRecordPrismaRepository.update()` — ไม่มีแล้ว
- **Rule D** (`ignores a client-supplied referenceId and links only to the active reading it replaces`) ใน
  `meterRecordCreate.orchestrator.spec.ts` — **ยังอยู่** (create path ยังเป็นทางเขียนค่ามิเตอร์หลัก)

T2 ที่เหลือจึงเป็นฝั่ง billing ล้วน (Rule A + Rule B) — commit ของ T2 มีเฉพาะไฟล์ billing ส่วนไฟล์มิเตอร์ทั้งหมดอยู่ใน commit ของ T5
