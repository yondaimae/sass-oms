# Fix: ความถูกต้องของการเขียนค่ามิเตอร์ — update ทับแถวเดิม/เชื่อค่าจาก client, create ข้าม lock ได้ (T5)

> **สถานะ:** ✅ Implemented (2026-09-30, ทางเลือก A + ลบ delete action ด้วย, branch `fix/billing/adjustment-previous-id`
> ต่อจาก T2) — ยังไม่ commit, รอ code review + manual verification — ดู "ส่วนที่ implement ต่างจากแผนเดิม" ท้ายไฟล์
>
> ที่มา: finding T5 ที่เจอระหว่างทำ `docs/fix/billing/adjustment-previous-id-unvalidated.md` (จะบันทึกลง
> `docs/fix/security/tenant-and-cross-domain-leak-audit.md` หลัง branch storage merge)

## บริบท/ปัญหา

ค่ามิเตอร์ถูกเขียนได้ 4 ทาง แต่มีแค่บางทางที่รักษากติกา "lineage + ล็อกหลังออกบิล + ยอดเงินคำนวณฝั่ง server":

| ทาง | ใช้จาก UI ไหน | แถวใหม่ / ทับแถวเดิม | ยอดเงิน | ตรวจ billing lock |
|---|---|---|---|---|
| **Create (bulk)** — `meterRecordCreate.orchestrator.ts` | หน้า `/meter-record` (ทางหลักทางเดียว) | แถวใหม่ + ปิดแถวเดิม ✅ | server คำนวณ ✅ | **เฉพาะ cycle ของ `commands[0]`** ❌ |
| Revise จากหน้าบิล — `reviseCorrection` | Edit Invoice | แถวใหม่ + ปิดแถวเดิม ✅ | server คำนวณ ✅ | guard ที่ invoice (PAID) ✅ |
| Create for invoice — `createForInvoice` | Edit Invoice | แถวใหม่ ✅ | ราคาจาก UtilitySetting ✅ | guard ที่ invoice ✅ |
| **Update** — `meterRecordUpdate.orchestrator.ts` | **ไม่มี** (ดูด้านล่าง) | **ทับแถวเดิม** ❌ | **เชื่อ client** ❌ | **ใช้ cycle ที่ client ส่งมา** ❌ |

### ปัญหาที่ 1 — Update path (server action ยังเปิดอยู่ แต่ไม่มี UI ใช้)

`meterRecordUpdateAction` (`server/meter/infrastructure/actions/meterRecordUpdate.action.ts`, gate ด้วย `change_meter`)
ถูกเรียกจาก `components/meter-record/form.tsx:68` ที่เดียว และ **`MeterRecordForm` ไม่ถูก import ที่ไหนเลย** — หน้า
`/meter-record` (`app/(dashboard)/(protected)/meter-record/page.tsx`) ใช้ตาราง bulk ที่บันทึกผ่าน
`meterRecordCreateAction` อย่างเดียว (การ "แก้" ค่ามิเตอร์บนหน้านั้นคือการส่ง create ซ้ำ ซึ่งสร้างแถวใหม่แล้วปิดแถวเดิม)

แต่ action ยังเรียกตรงได้ (เช่นผ่าน devtools) และมีปัญหาดังนี้:

- **a. ข้าม billing lock ได้** — `meterRecordUpdate.orchestrator.ts:16` เรียก
  `assertEditable(workSpaceId, command.cycleMonth, command.cycleYear)` ด้วย cycle **ที่ client ส่งมา** ไม่ใช่ cycle ของแถว
  ที่กำลังแก้ → ส่ง cycle ที่ยังไม่ออกบิลมา ก็แก้ค่ามิเตอร์ของเดือนที่ออกบิลไปแล้วได้ (และย้ายแถวไปอีก cycle ได้ด้วย)
  — ขัดกับกติกาใน `meterEditableGuard.service.ts` ("แก้ไขมิเตอร์หลัง generate ต้องผ่าน Edit Invoice เท่านั้น")
- **b. ยอดเงินเชื่อ client** — `MeterRecordEntity` ใช้ `props.totalAmount ?? calculateTotalAmount()`
  (`server/meter/domain/entities/meterRecord.entity.ts:29`) และ update ส่ง `totalAmount` ที่ client คำนวณมาเข้าไปตรงๆ
  → ยอดไม่ตรงกับ `(curr - prev) × unitPrice` ได้; `unitPrice` ก็ไม่ถูกแทนด้วย `UtilitySetting` เหมือนทาง create
- **c. ทับแถวเดิม ไม่มีประวัติ** — `MeterRecordPrismaRepository.update()` (`meterRecord.prisma.repository.ts:102`)
  แก้ in-place และ audit log บันทึก `before: null`, `after: command` (ค่าที่ client ส่ง ไม่ใช่ค่าที่บันทึกจริง)
  (`meterRecordUpdate.usecase.ts:26-27`) → ค่าเดิมหายถาวร
- **d. แก้แถวประวัติได้** — `update()` หาแถวด้วย `id`/workspace/`deletedAt` เท่านั้น ไม่เช็ค `isActive` → แก้แถวที่ถูก
  แทนที่ไปแล้วได้ (เขียนทับประวัติ) และ `isActive` มาจาก client (`toPersistence`: `isActive: data.isActive ?? false`)
  → เปิดแถวเก่าให้ active ซ้อนกับแถวปัจจุบัน หรือปิดแถวปัจจุบันได้

### ปัญหาที่ 2 — Create (bulk) ตรวจ lock แค่ cycle แรกของ batch

`meterRecordCreate.orchestrator.ts:31-32` อ่าน `{cycleMonth, cycleYear}` จาก `commands[0]` แล้วใช้กับ:
- `meterEditableGuard.assertEditable(...)` — command ตัวอื่นใน batch ที่เป็น cycle อื่น**ไม่ถูกตรวจ lock**
- `findActiveByCycle(...)` (บรรทัด 50) — หาแถว active เดิมเฉพาะ cycle แรก → command ของ cycle อื่นที่เป็นการแก้ไข
  **จะไม่ปิดแถวเดิม** ทำให้มีแถว `isActive: true` 2 แถวสำหรับห้อง/ประเภท/เดือนเดียวกัน และ
  `findByCycle` (ที่ billing ใช้ generate) ดึงแถว active ทั้งหมดของห้อง → เสี่ยงคิดค่ามิเตอร์ซ้ำ

UI ส่ง cycle เดียวเสมอ (`buildMeterRecordCommands` ใช้ `config.cycleMonth/cycleYear` ทุก command) แต่ action รับ array
ที่ cycle ปนกันได้ — test `each command may have independent cycleMonth and cycleYear`
(`meterRecordCreate.orchestrator.spec.ts:265`) มาจาก `1aa8fc2` (2026-06-25) ก่อนมี billing lock (2026-07-12)
จึงล็อกแค่การ map ค่า ไม่ได้เป็นกติกาธุรกิจที่ตั้งใจให้ batch ข้าม cycle

## แนวทางแก้ไข

### การตัดสินใจ 1: Update path — ลบทิ้ง (แนะนำ) หรือเขียนใหม่เป็น soft-replace

| ทางเลือก | ข้อดี | ข้อเสีย |
|---|---|---|
| **A. ลบ update path ทั้งชุด (แนะนำ)** — action, usecase, orchestrator, `MeterRecordUpdateSchema`, `IMeterRecordRepository.update()` + impl, และ `components/meter-record/form.tsx` ที่ไม่มีใครใช้ | ปิดปัญหา a–d ทั้งหมดในครั้งเดียว, เหลือทางเขียนค่ามิเตอร์ปกติทางเดียว (create) ที่ถูกต้องอยู่แล้ว, ไม่มี UI ได้รับผลกระทบ | ถ้าวันหนึ่งอยากมีปุ่ม "แก้ไขแถวเดียว" ต้องสร้างใหม่ (แต่ทำได้ด้วยการเรียก create 1 command ซึ่งให้ผลแบบ soft-replace อยู่แล้ว) |
| B. เขียน update ใหม่เป็น soft-replace | เก็บ API ไว้ | ซ้ำกับ create ทุกอย่าง (หาแถว active → ปิด → สร้างใหม่ด้วยราคา/ยอดจาก server), ต้องดูแลสองทางให้ตรงกันตลอด, ยังไม่มี UI ใช้ |

ถ้าเลือก **B** รายละเอียดคือ: หาแถวที่จะแก้ด้วย `id` + workspace + `isActive: true` + ยังไม่ถูกแทนที่ → `assertEditable` ด้วย
cycle **ของแถวเดิม** → ห้ามเปลี่ยน `roomId`/`type`/`cycleMonth`/`cycleYear` → ใน `$transaction` เดียว: ปิดแถวเดิม + สร้างแถว
ใหม่ `referenceId = เดิม.id`, `reason = แก้ไขข้อมูล`, `unitPrice` จาก `UtilitySetting` (fallback ราคาเดิมของแถว),
`totalAmount` คำนวณฝั่ง server → audit log `before`/`after` จากแถวจริงใน DB

**ถ้าเลือก A:**
- ลบ `server/meter/infrastructure/actions/meterRecordUpdate.action.ts`,
  `server/meter/applications/meter-record-update/` (orchestrator + usecase + spec),
  `MeterRecordUpdateSchema` ใน `server/meter/applications/dto/meterRecord.dto.ts`,
  `update()` ใน `IMeterRecordRepository` และ `MeterRecordPrismaRepository`,
  wiring ใน `server/meter/di/meterRecord.container.ts`, และ `components/meter-record/form.tsx`
- ลบ test ที่ผูกกับ update path: `meterRecordUpdate.orchestrator.spec.ts`,
  `meterRecord.dto.spec.ts` (`MeterRecordUpdateSchema strips a client-supplied referenceId`) และ
  `meterRecord.prisma.repository.spec.ts` (`keeps the existing referenceId...`) ที่เพิ่งเพิ่มใน T2 — ส่วน T2 ของมิเตอร์
  (Rule C) จะหมดความหมายไปพร้อม path นี้ **ถ้า T2 ยังไม่ merge ตอนเริ่ม T5 ให้ rebase T5 บน T2** เพื่อลบให้ครบในที่เดียว
- mock `update: vi.fn()` ใน spec อื่นที่ mock `IMeterRecordRepository` ต้องลบออกด้วย (tsc จะชี้ให้ครบ)
- เอกสารเก่าที่อ้างถึง update path (`docs/feature/billing-cycle-update.md` ข้อ 6) — เพิ่มหมายเหตุว่าถูกลบแล้ว

### การตัดสินใจ 2: Create (bulk) — ปฏิเสธ batch ที่ปน cycle

ทางที่เลือก: **1 request = 1 cycle** — ตรงกับที่ UI ส่งจริง และทำให้ `assertEditable`/`findActiveByCycle` ที่มีอยู่ถูกต้องทันที
(ทางอื่นคือวน guard/หา active ทีละ cycle ในการเรียกเดียว — ซับซ้อนกว่าโดยไม่มี use case รองรับ)

```ts
// meterRecordCreate.orchestrator.ts
if (commands.length === 0) throw new MeterRecordEmptyCommandError();
const {cycleMonth, cycleYear} = commands[0];
if (commands.some(c => c.cycleMonth !== cycleMonth || c.cycleYear !== cycleYear)) {
    throw new MeterRecordMixedCycleError();
}
await this.meterEditableGuard.assertEditable(workSpaceId, cycleMonth, cycleYear);
```

- error ใหม่ `MeterRecordMixedCycleError` (`error.meter.mixedCycle`, 400) ใน `server/meter/domain/errors/meter.error.ts`
  + i18n `messages/key/error/meter.ts` / `messages/locales/th/error/meter.ts`
- แทน test `each command may have independent cycleMonth and cycleYear` ด้วย Rule ใหม่ (ด้านล่าง)

### นอกขอบเขต

- **Create fallback ไปใช้ `unitPrice` จาก client เมื่อ workspace ยังไม่มี `UtilitySetting`**
  (`meterRecordCreate.orchestrator.ts:61`) — เป็นพฤติกรรมที่ตั้งใจ: หน้า `/meter-record` ให้ผู้ใช้กรอกราคาต่อหน่วยเอง
  (`waterUnitPrice`/`electricUnitPrice`) และ `totalAmount` ถูกคำนวณใหม่ฝั่ง server อยู่แล้ว ถ้าต้องการบังคับตั้ง
  `UtilitySetting` ก่อนบันทึกมิเตอร์ เป็นคำถามเชิง product แยกต่างหาก
- **`getCurrentRecord` ฝั่ง UI ไม่กรอง `isActive`** (`meter-record/components/meterRecord.types.ts:69`) — อาศัยลำดับ
  `createdAt desc` จาก `list()` เลือกแถวล่าสุด ทำงานถูกอยู่ตอนนี้ แต่เปราะ; ถ้าแก้ Rule E ด้านล่างแล้ว active มีได้แค่ 1 แถว
  ต่อห้อง/ประเภท/เดือน จะพิจารณากรอง `isActive` ทีหลัง

## Tests

(ตามทางเลือก A — ถ้าเลือก B จะเพิ่ม Rule สำหรับ update ก่อน implement)

### Business rule tests

**Rule E — batch บันทึกมิเตอร์ต้องเป็น cycle เดียว** (`meterRecordCreate.orchestrator.spec.ts`)
- `it('rejects a batch that mixes billing cycles')` — throw `MeterRecordMixedCycleError`, ไม่เรียก guard/repository
- `it('does not let a later command in the batch bypass the billing lock of its own cycle')` — command[0] อยู่ cycle ที่ไม่
  lock, command[1] อยู่ cycle ที่ lock → ถูกปฏิเสธ ไม่มีอะไรถูกบันทึก

**Rule F — ไม่มีทางแก้ค่ามิเตอร์แบบทับแถวเดิม** (ทางเลือก A)
- `server/meter/di/meterRecord.container.spec.ts` (ใหม่): `it('does not expose an in-place meter record update use case')`
  — container ไม่มี `meterRecordUpdateUseCase`
- ไม่มีไฟล์ `meterRecordUpdate.action.ts` — ตรวจด้วย `tsc`/build (ไม่ต้องเขียน test แยก)

**Rule G — การแก้ค่ามิเตอร์ผ่านหน้า meter ยังเป็น soft-replace + ยอดจาก server** (มี test อยู่แล้ว ต้องยังผ่าน)
- `sets referenceId=previous.id and reason=แก้ไขข้อมูล when active record exists for same roomId+type`
- `calculates totalAmount as (currReading - prevReading) * unitPrice`
- `overrides command unitPrice with UtilitySetting unitPrice for WATER`

### Wiring/plumbing tests

- `calls meterEditableGuard.assertEditable with workSpaceId and cycle from commands[0]` — คงไว้ (ยังถูกต้องเมื่อทุก
  command เป็น cycle เดียว)
- `pnpm exec tsc --noEmit` ต้องผ่านหลังลบ `update()` ออกจาก interface (จับ mock/caller ที่ค้างทั้งหมด)

## Verification

- `pnpm lint` — ไม่มี error ใหม่
- `pnpm exec tsc --noEmit` — ผ่าน
- `pnpm test` — ผ่านทั้งหมด
- ไม่มี migration / `prisma generate`

**Manual (dev):**
1. หน้า `/meter-record`: บันทึกค่ามิเตอร์เดือนใหม่ → ได้แถวใหม่; แก้ค่าเดิมแล้วบันทึกซ้ำ → แถวเดิม `isActive: false`,
   แถวใหม่ `referenceId` ชี้แถวเดิม, `totalAmount` = `(curr - prev) × unitPrice`
2. เดือนที่ออกบิลแล้ว: ช่องกรอกถูก disable และเรียก `meterRecordCreateAction` ตรงก็ได้ `MeterRecordBillingCycleLockedError`
3. เรียก `meterRecordCreateAction` ผ่าน devtools ด้วย 2 command คนละเดือน → ได้ `error.meter.mixedCycle` ไม่มีอะไรถูกบันทึก
4. หน้า Billing → Edit Invoice: แก้/เพิ่มค่ามิเตอร์ยังทำงานปกติ (ไม่เกี่ยวกับ path ที่ลบ)

## ส่วนที่ implement ต่างจากแผนเดิม

1. **ลบ `meterRecordDeleteAction` ด้วย (user ขอเพิ่ม)** — ไม่มี UI เรียกเช่นกัน (บันทึกไว้แล้วใน
   `docs/feature/meter/dynamic-menu-and-permission.md:20`) ลบ `server/meter/infrastructure/actions/meterRecordDelete.action.ts`
   และ `server/meter/applications/meter-record-delete/` — delete path เดิม**เคารพ billing lock ถูกต้อง** (ใช้ cycle ของแถว
   เดิม) ไม่ได้มีช่องโหว่ ลบเพราะไม่มีผู้ใช้และลด surface เท่านั้น
2. **ลบ `softDelete()` และ `findById()` ออกจาก `IMeterRecordRepository` + impl ด้วย** — ผู้เรียกเดียวคือ delete path
3. **Rule F ครอบคลุม delete** — `server/meter/di/meterRecord.container.spec.ts` ตรวจทั้ง
   `meterRecordUpdateUseCase` และ `meterRecordDeleteUseCase` ไม่ถูก expose (+ ยังมี create/list)
4. **แทน test mixed-cycle เดิม 2 ที่** — unit spec (`each command may have independent cycleMonth and cycleYear`) และ
   int-spec (`each command may carry an independent cycle period` ใน `meterRecordCreate.int-spec.ts`) ทั้งคู่ล็อกพฤติกรรมที่
   Rule E ปิด จึงเปลี่ยนเป็น test ที่คาดว่าถูกปฏิเสธ
5. **ลบ method ที่ไม่มีแล้วออกจาก fake/mock** — mock `update`/`softDelete`/`findById` ใน spec มิเตอร์ 4 ไฟล์ และ
   `InMemoryMeterRecordRepository` ใน `meterRecordCreate.int-spec.ts`
6. **Permission `change_meter`/`delete_meter` ยังอยู่ใน seed/DB** — ไม่มี action ไหนตรวจแล้ว การลบออกจาก DB เป็นขั้นตอน
   ที่ user ต้องรันเอง จึงไม่ทำในรอบนี้ (ไม่มีผลต่อความปลอดภัย — permission ที่ไม่มีใครตรวจไม่เปิดสิทธิ์อะไรเพิ่ม)
7. **ส่วนมิเตอร์ของ T2 ถูกแทนที่** — ดูหมายเหตุท้าย `docs/fix/billing/adjustment-previous-id-unvalidated.md`
8. **i18n เพิ่มเฉพาะภาษาไทย** (`error.meter.mixedCycle`) — โปรเจกต์มีแค่ locale `th`

## ผล Verification (2026-09-30)

- `pnpm exec tsc --noEmit` — ผ่าน
- `pnpm lint` — 0 errors (34 warnings เดิม)
- `pnpm test` — 305 files / 1681 tests ผ่านทั้งหมด (Rule E ×2 และ Rule F ×2 ยืนยัน red ก่อน implement)
- `vitest --config vitest.int.config.ts server/meter` — 18 tests ผ่าน
- Manual verification ข้อ 1-4 — **ยังไม่ได้ทำ**
