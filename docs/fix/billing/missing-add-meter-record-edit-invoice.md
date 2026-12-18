# Fix: Edit Invoice สร้าง Meter Record ใหม่ไม่ได้ (บิลถูก generate ก่อนมีข้อมูลมิเตอร์)

> **สถานะ:** ✅ **Implemented** — ครบทุก layer (backend meter domain, backend billing domain/strategy/wiring,
> frontend `EditInvoiceDialog`) ตาม TDD (เขียน spec ก่อนโค้ดทุกไฟล์) แก้ตามแผนเดิม ยกเว้น **2 จุดที่ปรับระหว่าง
> ทางหลัง discuss กับผู้ใช้**: (1) UI ของมิเตอร์ใหม่ปรับจาก array+dropdown เป็น 2 slot คงที่ (ดูหัวข้อ
> Frontend), (2) ราคาต่อหน่วย (`unitPrice`) ปรับจาก input ที่ผู้ใช้กรอกเอง เป็น resolve จาก UtilitySetting
> ฝั่ง backend เสมอ พร้อม hard error ถ้ายังไม่ได้ตั้งค่า (ดู "ปรับจากแผนเดิม (รอบสอง) — unitPrice" ท้ายหัวข้อ
> Backend) — สรุปผลทดสอบทั้งหมดอยู่ท้ายเอกสาร (หัวข้อ "สรุปผลการ implement")

## บริบท/ปัญหา

Bug report จากผู้ใช้: ถ้า generate billing cycle/invoice ให้ห้องหนึ่งไปแล้ว **ก่อน**ที่จะมีการบันทึกเลขมิเตอร์
ของห้องนั้นในรอบเดียวกัน ผู้ใช้จะไม่มีทางบันทึกเลขมิเตอร์ย้อนหลังได้เลย — ทั้งจากหน้า Meter Record ปกติ และ
จาก Edit Invoice ผู้ใช้เข้าใจว่าปัญหาอยู่ที่ guard เช็ค `meterItems.length === 0` ที่ขึ้น toast error ใน
`app/billing/page.tsx` แต่หลังตรวจโค้ดจริงแล้ว **นั่นไม่ใช่ root cause** — มันเป็นแค่จุดที่ทำให้ทางตันนี้
"โผล่เป็น error message" เท่านั้น ตัว flow เองมีช่องโหว่จริงอีกจุดหนึ่งที่ลึกกว่านั้น

### จุดที่ 1 — Meter Record page บล็อกด้วย `MeterEditableGuardService`

`server/meter/domain/services/meterEditableGuard.service.ts`:

```ts
public async assertEditable(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<void> {
    // 12 Jul 2026: DRAFT ล็อกด้วย — invoice ถูก generate พร้อม BillingCycle เสมอ ... แก้ไขมิเตอร์หลัง generate
    // ต้องผ่าน Edit Invoice เท่านั้น
    const status = await this.billingCycleRepository.findCycleStatus(workSpaceId, cycleMonth, cycleYear);
    if (status !== null) throw new MeterRecordBillingCycleLockedError();
}
```

เรียกจาก `MeterRecordCreateOrchestrator.execute()` (`server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts:31`)
ทันทีที่มี `BillingCycle` ของเดือนนั้น (รวม `DRAFT`) — โยน `MeterRecordBillingCycleLockedError` พร้อมข้อความ
`error.meter.billingCycleLocked`: "รอบบิลนี้เผยแพร่หรือชำระแล้ว ไม่สามารถบันทึกข้อมูลมิเตอร์ได้ที่นี่ กรุณาแก้ไขผ่านหน้าบิล"
— **บอกผู้ใช้ให้ไปแก้ผ่าน Edit Invoice แทน**

### จุดที่ 2 — Edit Invoice ไม่มีทาง "สร้างใหม่" สำหรับ METER/UTILITY เลย

`server/billing/applications/invoice-item-revise/strategies/invoiceItemRevise.strategy.ts`:

```ts
export interface IInvoiceItemReviseStrategy {
    revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult>;
    // optional — category ที่ยังไม่รองรับ create/delete ผ่าน Edit Invoice (เช่น METER ตอนนี้) ไม่ต้อง implement
    create?(roomId: string, input: unknown, ctx: CreateContext): Promise<InvoiceItemCreateResult>;
    deactivateSource?(...): Promise<void>;
}
```

`MeterInvoiceReviseStrategy` (`.../strategies/meterRevise.strategy.ts`) implement แค่ `revise()` — ใช้แก้ไข
`InvoiceItem`/`MeterReading` ที่**มีอยู่แล้ว**เท่านั้น (ต้องมี `item.sourceId` อยู่ก่อน) ตรงข้ามกับ
`ADJUSTMENT`/`SPECIAL_CHARGE`/`SUBSCRIPTION` ที่มี strategy implement `create()` ครบแล้ว (ดู
`AdjustmentInvoiceReviseStrategy.create()` เป็นตัวอย่าง) ผลคือถ้าห้องนั้นไม่มี `InvoiceItem` category
`UTILITY` เลย (เพราะยังไม่เคยบันทึกมิเตอร์ตอน generate) — ส่วนมิเตอร์ใน Edit Invoice จะว่างเปล่า และต่อให้มี
UI ปุ่ม "เพิ่ม" ก็ตาม `InvoiceItemReviseOrchestrator.execute()` (`invoiceItemRevise.orchestrator.ts:65-67`)
จะโยน `InvoiceItemReviseUnsupportedCategoryError` ทันทีเพราะ `strategy.create` เป็น `undefined`

### สรุปช่องว่าง

ผู้ใช้ติดอยู่ตรงกลางระหว่าง 2 ฟีเจอร์ที่ต่างโยนความรับผิดชอบให้กันเอง — Meter Record บอกให้ไปที่ Edit
Invoice, แต่ Edit Invoice ไม่มีทางรองรับ "สร้างใหม่" สำหรับมิเตอร์จริงๆ Guard `meterItems.length === 0 && ...`
ที่เห็นใน `app/billing/page.tsx` (comment ทิ้งไว้แล้วใน commit ล่าสุด) เป็นแค่ผลลัพธ์ปลายทางของช่องว่างนี้
ไม่ใช่ต้นเหตุ — ต่อให้ลบ guard นั้นออก ปัญหาจริงยังอยู่เหมือนเดิม

## แนวทางแก้ไข

เพิ่ม `create()` ให้ `MeterInvoiceReviseStrategy` จริงๆ ตาม pattern เดียวกับที่ `Adjustment` ใช้อยู่แล้ว
(`createForInvoice`) โดยผูกกับ Unit-of-Work transaction เดียวกับที่ meter correction (`revise`) ใช้อยู่แล้ว
วันนี้ (`server/billing/di/invoice.container.ts` — `meterReadingPublicService(tx)`) เพื่อให้ `MeterReading`
write ใหม่ atomic กับ `InvoiceItem`/`Invoice`/`BillingCycle` write เหมือนเดิม

### Backend — meter domain (`server/meter`) ✅ Implemented ตามแผนนี้ทุกจุด

- `domain/repositories/meterRecord.repository.ts` (`IMeterRecordRepository`): เพิ่ม
  ```ts
  createForInvoice(command: {
      roomId: string; type: MeterRecordUtilityType;
      prevReading: number; currReading: number; unitPrice: number;
      cycleMonth: number; cycleYear: number;
      actorId: string; workSpaceId: string;
  }): Promise<{ sourceId: string; amount: number }>;
  ```
- `infrastructure/prisma/meterRecord.prisma.repository.ts`: implement `createForInvoice()` — สร้าง
  `MeterRecordEntity` (`isActive: true`, `referenceId: null`, reason constant ใหม่
  `REASON_ADDED = 'เพิ่มรายการผ่านหน้าบิล'`), `this.client.meterReading.create(...)`, return
  `{sourceId: created.id, amount: created.totalAmount.toNumber()}` — ไม่เปิด `$transaction` เอง
  (bound กับ `client` ที่ constructor รับมา เหมือน `reviseCorrection`)
- use-case ใหม่ (mirror `applications/meter-record-revise-correction/`):
  `applications/meter-record-create-for-invoice/meterRecordCreateForInvoice.orchestrator.ts` +
  `.usecase.ts` — orchestrator เช็ค `meterRecordRepository.findExistByCycle(roomId, cycleMonth, cycleYear, type)`
  ก่อน (มี method นี้ใน repository interface อยู่แล้ว) ถ้ามี active record อยู่แล้วให้ throw
  `MeterRecordAlreadyExistError` ใหม่ (`error.meter.alreadyExist`, 400, เพิ่มใน `domain/errors/meter.error.ts`)
  — กัน caller เรียก `create` ผิดจังหวะทั้งที่ควรใช้ `revise` แทน ถ้าไม่มีถึงเรียก
  `meterRecordRepository.createForInvoice(command)` UseCase ห่อด้วย `logAuditSuccess`/`logAuditFail`
  ตามปกติ (`ErrorDomain.METER`, entityType `'MeterRecord'`) เหมือน `MeterRecordReviseCorrectionUseCase`
- `infrastructure/services/meterReadingPublic.service.ts` (`MeterReadingPublicService`): เพิ่ม method
  `createForInvoice(command)` เรียก usecase ใหม่ผ่าน `getAuditContext()` แบบเดียวกับ `reviseCorrection()`
- `di/meterReadingPublic.container.ts`: ประกอบ orchestrator/usecase ใหม่เข้า `meterReadingPublicService(client)`

**ปรับจากแผนเดิม (รอบสอง) — `unitPrice` ไม่ใช่ input แต่ resolve จาก UtilitySetting:**

หลัง discuss กับผู้ใช้ (ดูเหตุผลเต็มในหัวข้อ Frontend ด้านล่าง — ทำไมมีแค่ 2 input ไม่ใช่ 3) พบว่าหน้า Meter
Record ปกติไม่เคยมี input ราคาต่อหน่วยต่อห้องเลย — `MeterRecordCreateOrchestrator` (flow ปกติ) resolve
`unitPrice` จาก `IUtilitySettingRepository.findByType(workSpaceId, type)` (ตั้งค่าที่ Settings > Utility
Rates) เสมอ โดยมี `cmd.unitPrice` เป็นแค่ fallback ที่ไม่มี UI ให้กรอกจริงในหน้านั้น — เพื่อความสม่ำเสมอ
`MeterRecordCreateForInvoiceOrchestrator` จึงทำแบบเดียวกัน **แต่เข้มกว่า** (hard error แทน fallback เงียบๆ
เพราะ create-for-invoice เป็นเลขมิเตอร์ชุดแรกของห้องนั้น ไม่มี "ราคาที่เคยบันทึกไว้" ให้ fallback เหมือน flow
ปกติ):

- `domain/errors/meter.error.ts`: เพิ่ม `MeterUtilityRateNotConfiguredError` (`error.meter.utilityRateNotConfigured`, 400)
  + i18n key ใน `messages/key/error/meter.ts` และข้อความไทยใน `messages/locales/th/error/meter.ts`
  ("ยังไม่ได้ตั้งค่าราคาต่อหน่วยสำหรับประเภทนี้ กรุณาตั้งค่าที่หน้าตั้งค่าอัตราค่าน้ำ/ไฟก่อน")
- `MeterRecordCreateForInvoiceOrchestrator` constructor รับ `IUtilitySettingRepository` เพิ่มเป็น dependency
  ที่ 2 — `MeterRecordCreateForInvoiceCommand` (input ของ orchestrator) **ไม่มี field `unitPrice`** อีกต่อไป
  (ตัด, ต่างจาก `IMeterRecordRepository.createForInvoice` ระดับ repository ที่ยังต้องมี `unitPrice` อยู่
  เพราะต้องใช้ persist จริง) `execute()` เรียก `findExistByCycle` ก่อน (เหมือนเดิม) แล้วเรียก
  `utilitySettingRepository.findByType(workSpaceId, type)` ถ้า `null` (ยังไม่ตั้งค่า) → throw
  `MeterUtilityRateNotConfiguredError` ทันที ถ้ามีค่อยเรียก
  `meterRecordRepository.createForInvoice({...command, unitPrice: setting.unitPrice})`
- `di/meterReadingPublic.container.ts`: inject `billingConfigPublicService()` (จาก
  `server/billing/di/billingConfigPublic.container.ts`) เป็น `utilitySettingRepository` — pattern เดียวกับที่
  `meterRecord.container.ts` (flow ปกติ) ใช้อยู่แล้วสำหรับ dependency ตัวเดียวกันนี้
- `server/billing/domain/contracts/meterRecordRevise.repository.ts` (`IMeterRecordReviseRepository`):
  `createForInvoice(...)` signature ตัด `unitPrice` ออกด้วย (ผู้เรียกจาก billing ไม่ต้องรู้/ส่ง unitPrice
  เลย เป็น concern ภายในของ meter domain ล้วนๆ)

### Backend — billing domain (`server/billing`) ✅ Implemented ตามแผนนี้ทุกจุด

- `domain/contracts/meterRecordRevise.repository.ts` (`IMeterRecordReviseRepository` — contract ของ
  billing เอง): เพิ่ม signature `createForInvoice(...)` ให้ตรงกัน (**ไม่มี `unitPrice`** — ดู
  "ปรับจากแผนเดิม (รอบสอง)" ในหัวข้อก่อนหน้า) — `MeterReadingPublicService`
  implement contract นี้อยู่แล้วโดยธรรมชาติ ไม่ต้องแก้ wiring อื่นเพิ่ม (`invoice.container.ts` สร้าง
  `meterReadingPublicService(tx)` แล้วส่งเข้า `MeterInvoiceReviseStrategy` อยู่แล้ว)
- `applications/dto/invoiceItemRevise.dto.ts`: เพิ่ม (ไม่มี `unitPrice` — resolve จาก UtilitySetting
  ฝั่ง meter domain แทน)
  ```ts
  export const MeterCreateInputSchema = z.object({
      type: z.enum(['ELECTRIC', 'WATER']),
      prevReading: DecimalInputSchema,
      currReading: DecimalInputSchema,
  }).refine((data) => data.currReading >= data.prevReading, {
      message: MessageKeyMap.error.currReadingLessThanPrevious,
      path: ['currReading'],
  });
  ```
- `applications/invoice-item-revise/strategies/meterRevise.strategy.ts`: implement
  ```ts
  public async create(roomId: string, input: unknown, ctx: CreateContext): Promise<InvoiceItemCreateResult> {
      const parsed = MeterCreateInputSchema.parse(input);
      const [cycleYear, cycleMonth] = ctx.cycleMonth.split('-').map(Number);
      const result = await this.meterRecordReviseRepository.createForInvoice({
          roomId, type: parsed.type, prevReading: parsed.prevReading,
          currReading: parsed.currReading,
          cycleMonth, cycleYear, actorId: ctx.actorId, workSpaceId: ctx.workSpaceId,
      });
      return {
          name: parsed.type === 'WATER' ? 'ค่าน้ำประปา' : 'ค่าไฟฟ้า',
          amount: result.amount,
          sourceId: result.sourceId,
      };
  }
  ```
  (`ctx.cycleMonth` เป็น string `"YYYY-MM"` ที่ orchestrator derive จาก `BillingCycle` อยู่แล้ว —
  ค่าเดียวกับที่ Adjustment's `create()` ใช้ ต่างกันแค่ต้อง split เพราะ `MeterReading` เก็บ
  month/year แยกเป็น int คนละ field)
- `invoice.container.ts`: **ไม่ต้องแก้** — `MeterInvoiceReviseStrategy` ถูก register ไว้ที่ `UTILITY`
  อยู่แล้ว, `op: 'create'` branch เดิมใน orchestrator (`invoiceItemRevise.orchestrator.ts:65-84`) จะเจอ
  `strategy.create` มีค่าแล้วเลิกโยน `InvoiceItemReviseUnsupportedCategoryError` สำหรับ category นี้เอง

### Frontend (`app/billing/components/EditInvoiceDialog.tsx`, `app/billing/page.tsx`) ✅ Implemented — ปรับจากแผนเดิม

**ปรับจากแผนเดิม:** แผนตอนแรกให้ `newMeterItems` เป็น `z.array(...)` + `useFieldArray` + `Select` เลือก type
ต่อแถว (copy pattern ของ Adjustment/SpecialCharge/Subscription ตรงๆ) — ระหว่าง implement มีการ discuss แล้ว
พบว่า pattern นั้น**ผิดโครงสร้าง**สำหรับมิเตอร์โดยเฉพาะ: Adjustment/SpecialCharge/Subscription เป็น list
จริงๆ (ห้องหนึ่งมีได้หลายรายการ) แต่ UTILITY ต่อห้องต่อรอบบิลมีได้แค่ **2 slot คงที่** (ELECTRIC หนึ่ง, WATER
หนึ่ง) เท่านั้น — การันตีโดย `MeterRecordAlreadyExistError` ฝั่ง backend (ดูหัวข้อก่อนหน้า) — สอดคล้องกับ
convention ที่มีอยู่แล้วใน `app/meter-record/components/MeterCard.tsx` ที่ใช้ `showWater`/`showElectric`
(boolean คงที่ 2 ตัว ไม่ใช่ array) การใช้ array + type `Select` แบบเดิมจะเปิดช่องให้ผู้ใช้กด "เพิ่ม" แล้วเลือก
ELECTRIC ซ้ำ 2 ครั้งในการ submit เดียวกัน ซึ่งจะไปเจอ `MeterRecordAlreadyExistError` ตอน submit แล้ว rollback
ทั้ง transaction — เป็น dead-end ที่งงกว่าการป้องกันไว้ตั้งแต่ชั้น UI

**สิ่งที่ implement จริง:**

- `EditInvoiceDialog.tsx`: เพิ่ม `newMeterSlotSchema` (**แค่ 2 field: prevReading/currReading** + refine
  `currReading >= prevReading` เหมือน `meterItemSchema` เดิม — ไม่มีทั้ง field `type` เพราะผูกกับ slot ตายตัว
  อยู่แล้ว และไม่มี `unitPrice` เพราะ resolve ที่ backend จาก UtilitySetting เสมอ ดูหัวข้อ "ทำไมมีแค่ 2 input
  ไม่ใช่ 3" ด้านล่าง) เข้า `editInvoiceSchema` เป็น **2 field คงที่** (ไม่ใช่ array):
  `newElectricMeter: newMeterSlotSchema.nullable()` และ `newWaterMeter: newMeterSlotSchema.nullable()`
  (`null` = ยังไม่เพิ่ม slot นี้)
- คำนวณ `missingElectric`/`missingWater` จาก `data.meterItems` (มี type นั้นอยู่แล้วหรือยัง) แล้ว
  `form.watch('newElectricMeter')`/`form.watch('newWaterMeter')` เพื่อรู้ว่า slot ถูกเปิดอยู่หรือยัง
- ปุ่ม "+ เพิ่มค่าไฟฟ้า" / "+ เพิ่มค่าน้ำประปา" แสดงแยกกันคนละปุ่ม โดยแต่ละปุ่ม**แสดงเฉพาะเมื่อ type นั้น
  ยังไม่มีใน `data.meterItems` และ slot นั้นยังไม่ถูกเปิด** (`missingElectric && !newElectricMeter`) — กด
  แล้ว `form.setValue('newElectricMeter', {prevReading: 0, currReading: 0})` เปิด slot,
  ปุ่มนั้นหายไป (แต่ปุ่มของอีก type ไม่ถูกกระทบ) เมื่อเปิดแล้วมีปุ่มลบ (`title="ลบรายการมิเตอร์ใหม่นี้"`) ที่
  `setValue(..., null)` กลับ ทำให้ปุ่ม "+ เพิ่ม" กลับมาแสดงใหม่
  — เพราะเป็น slot คงที่ ไม่ใช่ array จึง**ไม่มีทางเปิด ELECTRIC ซ้ำ 2 อันได้เลยในระดับ UI** (ไม่ต้องรอ
  backend guard มาจับ)
- `SectionHeader` (UTILITY) แสดงเมื่อ `data.meterItems.length > 0 || !!newElectricMeter || !!newWaterMeter`
  (ครอบคลุม create-only case ที่ `data.meterItems` ว่างเปล่าแต่มี slot ใดเปิดอยู่)
- ผูกเข้า `onSubmit` เป็น 2 entry แยกกัน (ไม่ใช่ `.map()` บน array):
  `...(formData.newElectricMeter ? [{op: 'create', category: 'UTILITY', input: {type: 'ELECTRIC', ...formData.newElectricMeter}}] : [])`
  และเหมือนกันสำหรับ `WATER`
- `page.tsx`: ลบ dead code guard ที่ comment ไว้ใน `handleOpenEditInvoice` ทิ้งแล้ว

**ทำไมมีแค่ 2 input ไม่ใช่ 3 (ตัดสินใจระหว่าง implement):** ดีไซน์รอบแรกมี input ที่ 3 คือ `unitPrice` ให้
ผู้ใช้กรอกเอง — ผู้ใช้ทักว่าไม่สมเหตุสมผล เพราะหน้า Meter Record ปกติ (`MeterCard.tsx`) ไม่เคยมี input ราคา
ต่อหน่วยต่อห้องเลย ตรวจโค้ดจริงยืนยันว่า `MeterRecordCreateOrchestrator` (flow ปกติ) resolve `unitPrice` จาก
`UtilitySetting` เสมอ ไม่ใช่ค่าที่ผู้ใช้พิมพ์ — จึงตัด `unitPrice` ออกจาก UI ทั้งหมด ให้ backend เป็นคน resolve
เอง (ดูหัวข้อ Backend — meter domain ข้างบน หัวข้อย่อย "ปรับจากแผนเดิม (รอบสอง)") ผลคือ slot ที่เพิ่มใหม่มี
input แค่ 2 ช่อง เหมือนกับแถวรายการที่บันทึกไว้แล้วทุกประการ

## Tests (เขียนก่อน implement — TDD: red ก่อน แล้วค่อยเขียนโค้ดให้ผ่าน)

ลำดับที่แนะนำ: เขียน spec ของแต่ละไฟล์ด้านล่างให้ครบ (รันแล้วต้อง fail เพราะโค้ดจริงยังไม่มี/ไม่ตรง) ก่อน
ค่อยไปแก้ implementation ตามหัวข้อ "แนวทางแก้ไข" ด้านบนทีละไฟล์จนเทสผ่าน (สอดคล้องกับ `docs` ก่อนหน้าที่ระบุ
Testing Strategy แบบ Pragmatic — mock `I<Name>Repository`/orchestrator ทุกที่ ไม่แตะ Prisma/DB จริงใน unit test)

แยกเป็น 2 กลุ่ม: **Business rule tests** (กลุ่มที่ล็อก business logic จริง — ต้องมีก่อนอย่างอื่น เพราะเป็น
"คุณค่า" ตาม Testing Strategy ใน CLAUDE.md: "เน้นสิ่งที่ส่งผลกระทบต่อ Business เช่นการคำนวณเงิน") กับ
**Wiring/plumbing tests** (mock ครบ ตรวจว่าแต่ละ layer ต่อกันถูก path/argument — สำคัญแต่ไม่ใช่ business rule
โดยตรง)

### Business rule tests (ต้องเขียน/ผ่านก่อนกลุ่มอื่น)

กติกาทางธุรกิจที่ feature นี้ต้องคุ้มครองมี 4 ข้อ — ตามด้วยไฟล์/เทสที่ล็อกแต่ละข้อ:

**Rule A — คำนวณ `totalAmount` ต้องถูกต้องเสมอ (การคำนวณเงิน = จุดที่พลาดไม่ได้ที่สุดของทั้งระบบ)**

`server/meter/domain/entities/meterRecord.entity.spec.ts` (ใหม่ — ยังไม่เคยมี spec ให้ entity นี้มาก่อน
ทั้งที่ `createForInvoice()` ที่กำลังจะเพิ่มพึ่งพา `MeterRecordEntity.create()` ตรงๆ ในการคำนวณและ validate
ก่อนเขียนลง DB จึงต้องปิดช่องว่างนี้เป็นส่วนหนึ่งของงานนี้):

- `it('calculates totalAmount as (currReading - prevReading) * unitPrice')`
  — เช่น `prevReading: 100, currReading: 145, unitPrice: 8` → `totalAmount` ต้องเป็น `360`
- `it('rounds totalAmount to 2 decimal places')`
  — เช่น `unitPrice: 7.333` กับ reading ที่ทำให้ผลคูณมีทศนิยมเกิน 2 ตำแหน่ง → ตรวจว่า result ปัดถูกต้อง
  (ล็อกพฤติกรรม `Math.round(x * 100) / 100` ที่มีอยู่แล้วไม่ให้ regress)
- `it('does not recalculate totalAmount when it is explicitly provided in props')`
  — ส่ง `totalAmount: 999` เข้าไปพร้อม reading ที่คำนวณได้ค่าอื่น ต้องได้ `999` กลับมา (path นี้ใช้ตอน
  `toDomain()` แปลงจาก Prisma row ที่มี `totalAmount` อยู่แล้ว — ถ้า entity คำนวณทับจะทำให้ยอดเพี้ยนตอนอ่านข้อมูลเก่า)
- `it('throws when currReading is less than prevReading')`
- `it('throws when unitPrice is negative')`
- `it('throws when cycleMonth is outside 1-12')`
- `it('throws when actorId is missing')`

**Rule B — ห้ามสร้างมิเตอร์ใหม่ซ้ำ ถ้ามี active record ของห้อง/type/รอบบิลนั้นอยู่แล้ว (ต้องไปใช้ revise แทน)**

`server/meter/applications/meter-record-create-for-invoice/meterRecordCreateForInvoice.orchestrator.spec.ts`
(ใหม่) — ดูรายละเอียดเต็มในหัวข้อ "Wiring/plumbing tests" ด้านล่าง แต่ 2 เทสนี้คือตัวล็อก business rule
โดยตรง ไม่ใช่แค่ wiring:

- `it('throws MeterRecordAlreadyExistError when an active record already exists for room+type+cycle')`
- `it('does not call createForInvoice when an active record already exists')` (ยืนยันว่า "กันซ้ำ" จริง ไม่ใช่แค่
  throw แล้วยังเขียนซ้ำไปแล้ว)

**Rule C — ห้ามแก้ไข/เพิ่มรายการใน invoice ที่ `status: PAID` แล้ว ไม่ว่าจะผ่าน op อะไร**

Rule นี้มีเทสของ op `update` อยู่แล้ว (`throws InvoiceRevisionLockedError when the invoice is PAID`) แต่ยัง
ไม่เคยมีเทสยืนยันว่า guard เดียวกันครอบคลุม op `create` ด้วย (ซึ่งเป็น path ใหม่ที่งานนี้เพิ่ม) —
เพิ่มใน `invoiceItemRevise.orchestrator.spec.ts`:

- `it('throws InvoiceRevisionLockedError when op: create is attempted on a PAID invoice (not only op: update)')`
  — `makeCommand({items: [{op: 'create', category: 'UTILITY', input: {...}}]})` กับ invoice mock
  `status: 'PAID'`, ตรวจว่า reject เป็น `InvoiceRevisionLockedError` **และ** `strategy.create`/`invoiceRepo.reviseItems`
  ไม่ถูกเรียกเลย — กันไม่ให้ feature ใหม่นี้กลายเป็นช่องโหว่เลี่ยง lock ที่ path `update` บังคับใช้อยู่แล้ว

**Rule D — ห้ามบันทึก currReading ต่ำกว่า prevReading ตั้งแต่ชั้น input validation (ก่อนแตะ DB/entity ด้วยซ้ำ)**

`server/billing/applications/dto/invoiceItemRevise.dto.spec.ts` (ใหม่ ถ้ายังไม่มี — เช็คก่อนว่ามีไฟล์นี้อยู่
แล้วหรือยัง เพราะ schema อื่นในไฟล์เดียวกันอาจมี spec รวมอยู่แล้ว):

- `it('MeterCreateInputSchema rejects when currReading < prevReading')`
- `it('MeterCreateInputSchema rejects when type is not ELECTRIC or WATER')`
- `it('MeterCreateInputSchema accepts string-numeric input for prevReading/currReading (DecimalInputSchema coercion)')`
  — กัน regression เพราะ frontend form ส่งค่าจาก `<input type="number">` เป็น string ได้เสมอ

**Rule E — ห้าม fallback `unitPrice` เป็น 0 เงียบๆ ถ้ายังไม่ได้ตั้งค่า UtilitySetting (เพิ่มระหว่าง implement
หลัง discuss — ดู "ปรับจากแผนเดิม (รอบสอง)" ในหัวข้อ Backend)**

`server/meter/applications/meter-record-create-for-invoice/meterRecordCreateForInvoice.orchestrator.spec.ts`
(ไฟล์เดียวกับ Rule B):

- `it('throws MeterUtilityRateNotConfiguredError when no utility rate is configured for the type (hard error, no silent 0 fallback)')`
- `it('does not call createForInvoice when no utility rate is configured')`
- `it('calls repository.createForInvoice with the command plus unitPrice resolved from the utility setting (not user input)')`
  — ยืนยันว่า `unitPrice` มาจาก `utilitySettingRepository.findByType()` เท่านั้น ไม่ใช่ค่าที่ผู้เรียกส่งมา
  (command ของ orchestrator ตัด `unitPrice` ออกไปแล้วตั้งแต่ type)

### Wiring / plumbing tests

### 1. `server/meter/applications/meter-record-create-for-invoice/meterRecordCreateForInvoice.orchestrator.spec.ts` (ใหม่)

mock `IMeterRecordRepository` แบบเดียวกับ `meterRecordReviseCorrection.orchestrator.spec.ts` (ทุก method เป็น
`vi.fn()`) **+ mock `IUtilitySettingRepository`** (`findByType: vi.fn().mockResolvedValue({unitPrice: 8})`
เป็น default — ดู Rule E ด้านบนสำหรับเทสของ dependency ตัวนี้โดยเฉพาะ):

- `it('throws MeterRecordAlreadyExistError when an active record already exists for room+type+cycle')`
  — `repo.findExistByCycle` mock resolve `true`, คาดว่า `orchestrator.execute(command)` reject เป็น
  `MeterRecordAlreadyExistError`, และ `repo.createForInvoice` **ต้องไม่ถูกเรียก**
  (`expect(repo.createForInvoice).not.toHaveBeenCalled()`)
- `it('calls findExistByCycle with roomId, cycleMonth, cycleYear, and type from the command')`
  — ตรวจ argument ที่ส่งเข้า `findExistByCycle` ตรงกับ field ใน command
- `it('calls findByType with workSpaceId and type from the command')`
- `it('calls repository.createForInvoice with the command when no active record exists')`
  — `repo.findExistByCycle` mock resolve `false`, ตรวจ `repo.createForInvoice` ถูกเรียกด้วย command + `unitPrice`
  ที่ resolve จาก `utilitySettingRepository.findByType()`
- `it('returns whatever repository.createForInvoice returns')`
  — `repo.createForInvoice` mock resolve `{sourceId: 'reading-1', amount: 450}`, ตรวจ
  `orchestrator.execute(command)` resolve ค่าเดียวกัน (`toBe`)

(Business rule tests ของ Rule E — hard error เมื่อไม่มี UtilitySetting — อยู่ในไฟล์เดียวกันนี้ ระบุไว้แล้ว
ในหัวข้อ Rule E ด้านบน ไม่ซ้ำอีกที่นี่)

### 2. `server/meter/applications/meter-record-create-for-invoice/meterRecordCreateForInvoice.usecase.spec.ts` (ใหม่)

mock orchestrator + `WinstonLogger` แบบเดียวกับ `meterRecordReviseCorrection.usecase.spec.ts`:

- `it('calls orchestrator.execute with the command')`
- `it('returns the orchestrator result')`
- `it('logs audit success (info) when create succeeds')`
- `it('re-throws and logs (error) when the orchestrator fails (e.g. MeterRecordAlreadyExistError)')`
  — ยืนยันว่า error ไม่ถูกกลืน (ตาม UseCase pattern ใน CLAUDE.md — catch แล้วต้อง throw ต่อเสมอ)

### 3. `server/meter/domain/errors/meter.error.spec.ts` (ใหม่ ถ้ายังไม่มีไฟล์นี้ — เช็คก่อนว่ามีหรือยัง)

- `it('MeterRecordAlreadyExistError has code "error.meter.alreadyExist" and statusCode 400')`

### 4. `server/billing/applications/invoice-item-revise/strategies/meterRevise.strategy.spec.ts` (ขยายจากเดิม)

เพิ่ม `describe('create', ...)` ใหม่ต่อจาก test `revise` เดิมที่มีอยู่แล้ว, เพิ่ม `createForInvoice: vi.fn()`
เข้า `makeRepo()`:

- `it('splits ctx.cycleMonth "YYYY-MM" into cycleYear/cycleMonth and calls createForInvoice with roomId')`
  — เรียก `strategy.create('room-1', {type: 'ELECTRIC', prevReading: 10, currReading: 50}, {workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-06', cycleStartDate: new Date('2026-06-01')})`
  แล้วตรวจ `repo.createForInvoice` ถูกเรียกด้วย `{roomId: 'room-1', type: 'ELECTRIC', prevReading: 10, currReading: 50, cycleMonth: 6, cycleYear: 2026, actorId: 'actor-1', workSpaceId: 'ws-1'}`
  (ไม่มี `unitPrice` — ตัดออกจาก contract นี้แล้ว resolve ที่ meter domain แทน)
- `it('returns name "ค่าไฟฟ้า" for type ELECTRIC')`
- `it('returns name "ค่าน้ำประปา" for type WATER')`
- `it('returns the amount and sourceId from createForInvoice')`
  — `repo.createForInvoice` mock resolve `{sourceId: 'reading-new-1', amount: 320}`, ตรวจผลลัพธ์
  `toEqual({name: ..., amount: 320, sourceId: 'reading-new-1'})`
- `it('throws a zod error when currReading is less than prevReading')`
  — ยืนยันว่า `MeterCreateInputSchema` refine ทำงาน (ไม่เรียก `createForInvoice`)

### 5. `server/billing/applications/invoice-item-revise/invoiceItemRevise.orchestrator.spec.ts` (ขยายจากเดิม)

เพิ่ม `create: vi.fn()` เข้า `makeStrategy()` helper (เดิมมีแค่ `revise`) แล้วเพิ่มเทสใหม่:

- `it('throws InvoiceItemReviseUnsupportedCategoryError when op: create for a category whose strategy has no create()')`
  — ใช้ strategy ที่ไม่มี `create` (เหมือนพฤติกรรมปัจจุบันของ METER ก่อนแก้ — เก็บเทสนี้ไว้ยืนยัน
  behavior เดิมสำหรับ category ที่ยังไม่รองรับจริงๆ ไม่ใช่ regression)
- `it('calls strategy.create with roomId, input, and CreateContext derived from the billing cycle when op: create')`
  — ตรวจว่า `ctx.cycleMonth` เป็น `"YYYY-MM"` ที่ derive จาก `billingCycleRepo.detail()` mock (cycleYear/cycleMonth)
  และ `ctx.cycleStartDate` ตรงกับ `cycle.startDate`
- `it('appends a create result from strategy.create into reviseItems changes.creates')`
  — ตรวจ `invoiceRepo.reviseItems` ถูกเรียกด้วย `changes.creates` ที่มี `{name, category: 'UTILITY', amount, sourceId}` จาก mock
- `it('supports op: create together with op: update/delete items in the same batch')`
  — กัน regression ที่ path เดิม (update ADJUSTMENT/SPECIAL_CHARGE) พังตอนเพิ่ม branch ใหม่

### 6. `app/billing/components/EditInvoiceDialog.spec.tsx` (ใหม่ — component test, ดู `CycleSummaryDialog.spec.tsx` เป็น pattern อ้างอิง)

**ปรับจากแผนเดิม** (เดิมวางแผนไว้ 4 เทสสำหรับ pattern array + type `Select` — เปลี่ยนเป็น 6 เทสสำหรับ pattern
2 slot คงที่ ตามที่ปรับดีไซน์ในหัวข้อ Frontend ด้านบน):

- `it('shows add buttons for both ELECTRIC and WATER when there are no meter items at all (create-only case)')`
  — ยืนยัน case ที่ผู้ใช้ระบุว่าต้องรองรับให้ครบ: ห้องที่ยังไม่เคยมี `MeterReading`/`InvoiceItem` เลยสักตัว
  ต้องเห็นปุ่มเพิ่มได้ทั้ง 2 ปุ่มพร้อมกัน
- `it('hides the add-electric button (but keeps add-water) when an ELECTRIC item is already recorded')`
  — ยืนยันว่า "ไม่ใช่ list": type ที่มีอยู่แล้วเพิ่มซ้ำไม่ได้ แต่อีก type ที่ขาดยังเพิ่มได้ปกติ
- `it('reveals the ELECTRIC slot fields and hides only the ELECTRIC add button when clicked, leaving WATER add button untouched')`
- `it('brings back the add button when the opened slot is removed')`
- `it('shows a validation error when currReading is less than prevReading on an opened slot')`
- `it('submits both ELECTRIC and WATER as separate op: create / category: UTILITY entries with the fixed type baked in (create-only case)')`
  — mock `invoiceItemReviseAction`, เปิดทั้ง 2 slot พร้อมกัน, submit, ตรวจว่า payload มี `create` แยก 2 entry
  โดย `type` มาจาก slot (fixed) ไม่ใช่จาก user-selected dropdown, `input` มีแค่ `{type, prevReading, currReading}`
  (ไม่มี `unitPrice` — ตัดออกจาก UI แล้ว ดูหัวข้อ "ทำไมมีแค่ 2 input ไม่ใช่ 3" ในหัวข้อ Frontend)

เพิ่ม `it('MeterCreateInputSchema does not require or accept unitPrice as input (resolved server-side from
UtilitySetting instead)')` เข้า `invoiceItemRevise.dto.spec.ts` (Rule D) ด้วย เพื่อล็อกว่า schema ไม่ได้แอบ
รับ/ต้องใช้ `unitPrice` อีกต่อไป

ไม่ต้องแก้ Prisma schema เลย — ใช้ field เดิมของ `MeterReading` ครบแล้ว ไม่เพิ่ม integration test
(`.prisma.repository.spec.ts`) ใหม่สำหรับ `createForInvoice` — ตาม convention ที่ใช้จริงในโปรเจกต์วันนี้
(ดู `adjustment.prisma.repository.spec.ts` เป็นตัวอย่าง: repository method ที่เป็น straightforward
insert แบบนี้ไม่ได้ถูก unit-test แยก อาศัย orchestrator/usecase spec ด้านบน + manual verification
คลุมแทน)

## Verification

1. `pnpm lint`, `tsc --noEmit` (หรือ `pnpm build`), `pnpm test` — ต้องผ่านทั้งหมด
2. Manual: เลือกห้องหนึ่ง generate billing cycle โดย**ไม่มี**เลขมิเตอร์บันทึกไว้ก่อน เปิด Edit Invoice ของ
   ห้องนั้น — ยืนยันว่ามีปุ่ม "เพิ่มค่าไฟฟ้า"/"เพิ่มค่าน้ำประปา" แม้ `meterItems` จะว่างเปล่า เพิ่มเลขมิเตอร์ไฟฟ้า submit
   แล้วตรวจว่า: มี `MeterReading` แถวใหม่ (`isActive: true`, `referenceId: null`), มี `InvoiceItem`
   แถวใหม่ (`category: UTILITY`, `sourceId` = id ของ reading ใหม่) เพิ่มเข้า invoice, ยอดรวม
   invoice/billing cycle อัปเดตตาม เปิด Edit Invoice ซ้ำอีกครั้งแล้วเช็คว่ารายการใหม่นี้ขึ้นในส่วน
   update/`meterItems` เดิมแล้ว (พิสูจน์ว่า flow update เดิมยัง key ด้วย `sourceId` ถูกต้อง)

## สรุปผลการ implement

ทำครบตาม TDD ทุก layer (เขียน spec ก่อน confirm red แล้วค่อย implement ให้ผ่าน) รวมทั้ง 2 รอบปรับดีไซน์ระหว่าง
ทางหลัง discuss กับผู้ใช้ (array→2-slot คงที่, unitPrice input→resolve จาก UtilitySetting) ผลทดสอบสุดท้าย:

- `pnpm vitest run` → **110 test files / 583 tests ผ่านทั้งหมด**
- `tsc --noEmit` → ไม่มี error ใหม่จากไฟล์ที่แก้ในงานนี้เลย (error ที่เหลือเป็น baseline เดิมของ repo ใน
  ไฟล์ที่ไม่ได้แตะ เช่น `adjustment/commonExpense/roomSubscription/utilitySetting/room.prisma.repository.spec.ts`,
  `billingCycle.deferredCarryOver.spec.ts` — ยืนยันด้วย `git log` ว่ามีอยู่ก่อนแล้วบน branch นี้)
- `pnpm lint` → ไม่มี warning/error ใหม่จากไฟล์ที่แก้ (65 problems เดิมของ baseline เท่าเดิม ก่อน/หลังงานนี้)
- `pnpm build` (`next build`) → compile ผ่าน, TypeScript pass ผ่าน, generate ครบทั้ง 19 routes

**ไฟล์ที่แก้/เพิ่มทั้งหมด:**

Backend (meter domain):
`domain/errors/meter.error.ts` (+ `MeterRecordAlreadyExistError`, `MeterUtilityRateNotConfiguredError`),
`domain/repositories/meterRecord.repository.ts`,
`infrastructure/prisma/meterRecord.prisma.repository.ts`,
`applications/meter-record-create-for-invoice/{orchestrator,usecase}.ts` (+ `.spec.ts` ทั้งคู่ — orchestrator
รับ `IUtilitySettingRepository` เพิ่มเป็น dependency ที่ 2),
`domain/entities/meterRecord.entity.spec.ts` (ใหม่),
`infrastructure/services/meterReadingPublic.service.ts` (+ `.spec.ts`),
`di/meterReadingPublic.container.ts` (inject `billingConfigPublicService()` เป็น utilitySettingRepository),
`messages/key/error/meter.ts`, `messages/locales/th/error/meter.ts`

Backend (billing domain):
`domain/contracts/meterRecordRevise.repository.ts` (`createForInvoice` ไม่มี `unitPrice`),
`applications/dto/invoiceItemRevise.dto.ts` (+ `.spec.ts` ใหม่ — `MeterCreateInputSchema` ไม่มี `unitPrice`),
`applications/invoice-item-revise/strategies/meterRevise.strategy.ts` (+ `.spec.ts`),
`applications/invoice-item-revise/invoiceItemRevise.orchestrator.spec.ts`

Frontend:
`app/billing/components/EditInvoiceDialog.tsx` (+ `.spec.ts` ใหม่ — 2 slot คงที่ `newElectricMeter`/
`newWaterMeter`, 2 input ต่อ slot ไม่มี unitPrice),
`app/billing/page.tsx` (ลบ dead code guard)

Mock-repo collateral (จำเป็นเพราะขยาย `IMeterRecordRepository` เป็น breaking interface change — ไม่มีผลต่อ
behavior แค่เพิ่ม `vi.fn()` stub ให้ตรง interface):
`meterReadingFindByCycle.orchestrator.spec.ts`, `meterRecordCreate.orchestrator.spec.ts`,
`meterRecordCreate.int-spec.ts`, `meterRecordDelete.orchestrator.spec.ts`,
`meterRecordUpdate.orchestrator.spec.ts`, `meterRecordReviseCorrection.orchestrator.spec.ts`

**ปรับดีไซน์ระหว่างทาง (สรุปรวม 2 รอบ — รายละเอียดเต็มอยู่ในหัวข้อ Backend/Frontend ด้านบน):**

1. Frontend meter-create UI: array + `useFieldArray` + type `Select` → 2 slot คงที่ (`newElectricMeter`/
   `newWaterMeter`) เพราะ UTILITY ไม่ใช่ list (มีแค่ ELECTRIC/WATER สูงสุด 2 รายการต่อห้องต่อรอบบิล)
2. `unitPrice`: input ที่ผู้ใช้กรอกเองใน Edit Invoice → resolve จาก `UtilitySetting` ฝั่ง backend เสมอ
   (เหมือนหน้า Meter Record ปกติ) พร้อม hard error `MeterUtilityRateNotConfiguredError` แทนการ fallback
   เป็น 0 เงียบๆ

**ยังไม่ได้ทำ:** manual verification จริงในเบราว์เซอร์ (ข้อ 2 ใน Verification ด้านบน) — ต้อง seed ห้อง/
รอบบิล/login จริง รวมถึงตั้งค่า Utility Rate ไว้ล่วงหน้า (ไม่งั้นจะเจอ `MeterUtilityRateNotConfiguredError`)
ยังไม่ได้รันเพื่อยืนยัน end-to-end
