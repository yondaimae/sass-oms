# ลบบิลร่าง (ทั้งรอบ / รายห้อง) แล้วสร้างใหม่จากค่าตั้งที่แก้แล้ว

> **สถานะ:** ✅ Implemented (2026-10-28) — รอ user review โค้ดก่อน commit
>
> **ระดับ:** ขวางการเปิดขาย ตามเส้นตัดข้อ (1) เงินผิด — ค่าตั้งผิดแล้วออกบิลร่างไปแล้ว เจ้าของแก้ยอดในบิลร่างไม่ได้เลย
> ถ้ากดเผยแพร่ไป ผู้เช่าได้บิลยอดผิด

## บริบท/ปัญหา

### อาการ

เจ้าของตั้งค่าส่วนกลางผิด (หรือค่าเช่าห้องผิด) แล้วสร้างรอบบิลไปแล้ว บิลอยู่ในสถานะ DRAFT แต่แก้อะไรไม่ได้

### Root cause (trace จากโค้ดจริง)

1. **หน้าตั้งค่าไม่ได้ล็อกค่าส่วนกลาง** — `CommonExpenseUpdateOrchestrator`
   (`server/billing/applications/common-expense-update/`) เช็คแค่ชื่อซ้ำ แก้ได้ตลอด แต่**บิลเก็บยอดเป็น snapshot ตอนสร้าง**
   แก้ค่าตั้งแล้วบิลที่สร้างไปแล้วไม่เปลี่ยนตาม
2. **Edit Invoice แก้ COMMON_EXPENSE / BASE_RENT ไม่ได้** — `server/billing/di/invoice.container.ts` ผูก strategy แค่
   UTILITY / ADJUSTMENT / SPECIAL_CHARGE / SUBSCRIPTION → `invoiceItemRevise.orchestrator.ts:56` throw
   `InvoiceItemReviseUnsupportedCategoryError` (หน้า `EditInvoiceDialog.tsx` ก็ไม่แสดงสองหมวดนี้ให้แก้)
3. **ไม่มีทางลบบิลร่างแล้วสร้างใหม่จากหน้าเว็บ** — backend มี `billingCycleDeleteAction` (DRAFT เท่านั้น) และ
   `invoiceCancelAction` อยู่แล้ว แต่**ไม่มี UI ไหนเรียก**
4. **ค่าใช้จ่ายอื่นในหน้าตั้งค่าถูกล็อกเร็วเกินไป** — `AdjustmentEditableGuardService`, `RoomSubscriptionEditableGuardService`,
   `SpecialChargeEditableGuardService` ถือว่าล็อกเมื่อเดือนนั้น "มีรอบบิล" ไม่ว่าสถานะไหน เพราะ
   `findLatestCycleMonthInPeriod` (`billingCycle.prisma.repository.ts:325`) และ `findCycleContainingDate` (`:337`)
   ไม่กรอง status — รอบ DRAFT ก็ล็อกแล้ว

### สิ่งที่เจอเพิ่มระหว่าง trace (ต้องแก้ไปพร้อมกัน ไม่งั้นการลบจะพัง)

- **รอบ DRAFT มีบิล PUBLISHED อยู่ข้างในได้** — `InvoicePublishOrchestrator` → `publishSingle`
  (`invoice.prisma.repository.ts:101`) เผยแพร่ทีละห้องโดยไม่เปลี่ยนสถานะรอบ ดังนั้น "รอบเป็น DRAFT" **ไม่ได้แปลว่าทุกบิลยังเป็นร่าง**
  — `BillingCycleDeleteOrchestrator` เช็คแค่ `existing.status !== 'DRAFT'` จึงลบรอบที่มีบิลที่ผู้เช่าเห็นไปแล้วได้
- **`invoiceCancel` ลบบิล PUBLISHED ได้** — `InvoicePrismaRepository.cancel` (`:131`) กันแค่ `PAID`
- **ลบบิลแล้วยอดรวมรอบไม่คำนวณใหม่** — `cancel` ไม่แตะ `BillingCycle.totalAmount` (ต่างจาก `appendInvoicesToCycle` ที่ aggregate ใหม่ `:166-171`)
- **บิลที่ลบแล้วยังโผล่** — เพราะยังไม่เคยมีบิลถูกลบจริง query บางจุดจึงไม่กรอง `Invoice.deletedAt`:
    - `findByMonth` (`billingCycle.prisma.repository.ts:31`) — ใช้ทั้งหน้า Billing, หน้า Meter และ `invoice-batch-create`
    - `detail` (`:204`)
    - `publish` (`:255`) — `updateMany` ไม่กรอง `deletedAt` (เผยแพร่บิลที่ลบไปแล้วด้วย)
- **มิเตอร์ล็อกทั้งเดือน** — `MeterEditableGuardService.assertEditable` (`server/meter/domain/services/meterEditableGuard.service.ts:13`)
  และหน้า `meter-record/page.tsx:120` ล็อกเมื่อ "มีรอบของเดือนนั้น" — ลบบิลห้อง 101 ออกแล้วห้อง 101 ก็ยังจดมิเตอร์ใหม่ไม่ได้

### สิ่งที่ใช้ได้อยู่แล้ว (ไม่ต้องสร้างใหม่)

- `invoice-batch-create` เพิ่มบิลให้ห้องที่ยังไม่มีบิลในรอบ (รอบสถานะไหนก็ได้) — เช็คด้วย `findByRoomAndCycle` ที่กรอง `deletedAt` แล้ว
  ลบบิลห้อง 101 → ห้อง 101 กลายเป็น "ห้องที่ยังไม่มีบิล" สร้างกลับด้วยปุ่มเดิมได้ทันที
- การแก้ผ่าน Edit Invoice ทุก strategy **เขียนกลับไปที่แหล่งข้อมูล** (`reviseCorrection` / `createForInvoice` / `deactivateSource`
  ของ meter, adjustment, special charge, subscription) → ลบบิลแล้วสร้างใหม่ ได้รายการที่เคยแก้กลับมาครบ ไม่หาย
  > **แก้ไข (30 ต.ค. 2569):** ไม่จริงสำหรับ special charge ที่เพิ่มผ่าน Edit Invoice และที่ยกมาจากงวดก่อน — ลงวันที่วันเริ่มรอบ ซึ่ง generation (เดือนปฏิทิน)
  > อ่านไม่เจอ ลบบิลร่างแล้วสร้างใหม่ค่าเหล่านี้หาย; และการ "ลบรายการออกจากบิลนี้" เป็นของบิลเดียว ไม่เขียนกลับแหล่งข้อมูล — ดู
  > `docs/fix/billing/special-charge-cycle-date.md`
- BR-60 unique index เป็น partial (`WHERE "deletedAt" IS NULL`) และ index เก่า `startDate/endDate/dueDate` ถูก drop แล้ว
  (`20261027120000_billing_cycle_month_unique`) → ลบรอบแล้วสร้างรอบเดือนเดิมใหม่ได้ ไม่ชน
- ไม่ต้องแก้ Prisma schema / migration

## นโยบายที่ตกลงแล้ว

| ผิดแค่ไหน | ทำอะไร | หลังจากนั้น |
|---|---|---|
| ค่าตั้งผิดทั้งหอ เช่น ค่าส่วนกลางผิด | **ลบรอบบิลร่าง** ทั้งรอบ | แก้ค่าตั้ง แล้วกด "สร้างรอบบิล" ใหม่ |
| ผิดห้องเดียว เช่น ค่าเช่าห้อง 101 ผิด | **ลบบิลร่างของห้องนั้น** | แก้ค่าเช่าห้อง 101 แล้วกด "เพิ่มบิลห้องที่ยังไม่มีบิล" |
| อัตราค่าน้ำ/ไฟผิด (เช่น 8 แทน 7) | **ลบบิลร่าง** (ทั้งรอบหรือรายห้อง) | แก้อัตรา → กด "บันทึก Meter" อีกครั้ง (คิดยอดใหม่ด้วยอัตราปัจจุบัน) → สร้างบิลใหม่ |

- ลบได้เฉพาะ**บิลร่าง** บิลที่เผยแพร่แล้วลบไม่ได้ (ผู้เช่าอาจเห็นไปแล้ว) — ผิดหลังเผยแพร่ใช้รายการส่วนลด/ส่วนเพิ่มแทน
- ไม่มีปุ่ม "สร้างใหม่ทั้งรอบ" รวมในปุ่มเดียว — ลบแล้วใช้ปุ่มสร้างเดิม
- ค่าตั้งแก้ได้จนกว่าจะเผยแพร่ — adjustment / room subscription / special charge ล็อกเมื่อมีบิลที่เผยแพร่แล้วเท่านั้น
- ค่าเช่าห้อง (BASE_RENT) ไม่มีงานแยก ใช้ลบ + สร้างใหม่
- ยกเลิกบิลที่เผยแพร่แล้วแล้วออกใบใหม่ / แก้ COMMON_EXPENSE, BASE_RENT และอัตราค่าน้ำ/ไฟ หลังเผยแพร่ → **AL-06** (หลังเปิดขาย)

## แนวทางแก้ไข

### Backend — billing

**1. ลบรอบบิลร่าง** (`billing-cycle-delete`)

- `BillingCycleDeleteOrchestrator` — นอกจาก `status !== 'DRAFT'` แล้ว ต้องไม่มีบิล live ที่ไม่ใช่ DRAFT ในรอบ → throw error ใหม่
  `BillingCycleHasPublishedInvoiceError` (`error.billing.cycleHasPublishedInvoice`, 409)
- เช็คซ้ำ**ภายใน transaction** ของ repository (กัน race กับ `publishSingle`): `softDelete` เดิมเปลี่ยนเป็น
  `updateMany({where: {id, workSpaceId, status: 'DRAFT', deletedAt: null, invoices: {none: {deletedAt: null, status: {not: 'DRAFT'}}}}})`
  count 0 → `null` → orchestrator throw `BillingCycleHasPublishedInvoiceError`
- บิลในรอบไม่ต้อง soft-delete ทีละใบ — ทุก query กรอง `cycle.deletedAt: null` อยู่แล้ว (เหมือนพฤติกรรมเดิม)
- `billingCycleDeleteAction`: `revalidatePath` ผิด path (`/billing/billing-cycle` ไม่มีอยู่) → เปลี่ยนเป็น `/billing` และ `/meter-record`

**2. ลบบิลร่างรายห้อง** (`invoice-cancel` → เปลี่ยนชื่อเป็น `invoice-delete`)

- เปลี่ยนชื่อ use-case/action เป็น `InvoiceDelete*` / `invoiceDeleteAction` — เก็บคำว่า "cancel" ไว้ให้ AL-06 (ยกเลิกบิลที่เผยแพร่แล้ว)
  ซึ่งความหมายต่างกัน (ไม่มี UI caller เดิม เปลี่ยนชื่อได้โดยไม่กระทบ)
- กติกา: ลบได้เฉพาะ `Invoice.status === 'DRAFT'` → อื่นๆ throw `InvoiceNotDraftError` (มีอยู่แล้ว) แทน `InvoiceNotCancellableError`
- repository `deleteDraft(id, workSpaceId, actorId)` ใน `$transaction` เดียว:
    1. `invoice.updateMany({where: {id, status: 'DRAFT', deletedAt: null, cycle: {workSpaceId, deletedAt: null}}, data: {deletedAt}})` — count 0 → คืน `null`
    2. aggregate `grandTotal` ของบิล live ที่เหลือ → อัปเดต `BillingCycle.totalAmount` (แบบเดียวกับ `appendInvoicesToCycle`)
    3. ถ้าไม่เหลือบิล live และรอบเป็น DRAFT → soft-delete รอบด้วย (ดู Rule E — **รอ confirm**)
    4. `billingCycleEvent` `INVOICE_CANCEL` (ใช้ค่า enum เดิม ไม่ต้อง migrate) และ `DELETE` ถ้ารอบถูกลบตามข้อ 3
- คืน `{cycleDeleted: boolean}` ให้ UI รู้ว่าต้องกลับไปหน้า "ยังไม่มีรอบ"
- permission คงเดิม `delete_billing`, `revalidatePath('/billing')` + `/meter-record`

**3. กรองบิลที่ลบแล้วออกจาก query ที่ยังขาด**

- `findByMonth` และ `detail`: `include: {invoices: {where: {deletedAt: null}, ...}}`
- `publish`: `updateMany({where: {billingCycleId: id, deletedAt: null}})`

**4. ล็อกค่าตั้ง (Q3) เมื่อมีบิลที่เผยแพร่แล้วเท่านั้น**

- `findLatestCycleMonthInPeriod` และ `findCycleContainingDate` (คงชื่อเดิม — ดู "ปรับดีไซน์ระหว่าง implement") นับเฉพาะรอบที่**ล็อกแล้ว** = รอบ live ที่
  `status !== 'DRAFT'` **หรือ** มีบิล live ที่ `status !== 'DRAFT'` อย่างน้อย 1 ใบ (เพราะเผยแพร่ทีละห้องได้ — ถ้าดูแค่สถานะรอบ จะแก้ค่าตั้งที่กระทบบิลที่ผู้เช่าเห็นแล้วได้)
- ผู้เรียกมีแค่ editable guard 3 ตัว (เช็คแล้ว) — ไม่กระทบที่อื่น; เงื่อนไขรวมอยู่ที่ `lockedCycleWhere` ใน `BillingCyclePrismaRepository`
- ค่าส่วนกลางคงเดิม (ไม่มีล็อก) — ค่าส่วนกลาง/ค่าเช่าเปลี่ยนแล้วไม่กระทบบิลที่เผยแพร่แล้ว เพราะเป็น snapshot

**5. Public Service ใหม่สำหรับ meter** — `findRoomIdsWithLiveInvoice(workSpaceId, cycleMonth, cycleYear): Promise<string[]>`

- use-case read ใหม่ `billing-cycle-find-invoiced-rooms` (สร้างด้วย `pnpm gen:usecase --kind read`) อ่านผ่าน `findByMonth` เดิม แทนที่
  `billing-cycle-find-status` ที่ไม่มีคนใช้แล้ว (ลบทิ้ง) และเพิ่มเข้ารายการใน `architecture/readUseCaseLogging.spec.ts`
- ไม่ cache (ใช้เป็น guard — `publicServiceCache.spec.ts`)

### Backend — meter

- contract `server/meter/domain/contracts/billingCycleUpdate.repository.ts`: เพิ่ม `findRoomIdsWithLiveInvoice`
- `MeterEditableGuardService.assertEditable(workSpaceId, cycleMonth, cycleYear, roomIds)` (ผ่าน `BillingConfigPublicService.findRoomIdsWithLiveInvoice` → use-case `billing-cycle-find-invoiced-rooms` → `findByMonth`) — throw
  `MeterRecordBillingCycleLockedError` เมื่อห้องใดใน request มีบิล live ในรอบเดือนนั้น (ห้องที่ไม่มีบิล / บิลถูกลบ / รอบถูกลบ → จดได้)
- `MeterRecordCreateOrchestrator:44` ส่ง `requestedRoomIds` เข้า guard
- `findCycleStatus` ใน contract ของ meter ไม่มีคนใช้แล้ว → ลบออกจาก contract (`dashboardAttention` ใช้ repository ของ billing เอง ไม่กระทบ)
- **ค่ามิเตอร์ไม่ถูกลบ** ทั้งตอนลบรอบและลบบิล (อยู่ใน meter domain, billing ไม่แตะ) — สร้างบิลใหม่อ่านค่า active เดิมผ่าน `findByCycle`
  รวม correction ที่เคยแก้ผ่าน Edit Invoice

### Frontend

- **`CycleSummaryCard.tsx`** — ปุ่ม "ลบรอบบิลร่าง" แสดงเมื่อ `existingCycle.status === 'DRAFT'` และทุกบิลเป็น DRAFT และ
  `hasPermission('delete_billing')` → `DeleteDialog` ยืนยัน (ข้อความ: บิลร่างทุกห้องในรอบนี้จะถูกลบ ค่ามิเตอร์ยังอยู่ แก้ค่าตั้งแล้วกดสร้างรอบบิลใหม่)
- **`RoomActionsMenu.tsx`** — เมนู "ลบบิลร่าง" เมื่อ `invoiceStatus === 'DRAFT'` และ `hasPermission('delete_billing')` → ยืนยัน
  (ข้อความ: แก้ข้อมูลห้องแล้วกด "เพิ่มบิลห้องที่ยังไม่มีบิล") — ถ้าผลคืน `cycleDeleted: true` แสดงข้อความว่ารอบถูกลบด้วย
- `BillingPageClient.tsx` refresh ข้อมูลหลังลบตาม pattern ที่หน้านี้ใช้อยู่
- **`meter-record/page.tsx`** — `isInputDisabled(roomId)` ล็อกเฉพาะห้องที่มีบิล live ใน `billingCycle.invoices`
  (ตอนนี้ `findByMonth` กรองบิลที่ลบแล้วตามข้อ 3) แทน `billingCycle != null` — ไม่ migrate หน้าเป็น SSR (แก้เล็ก)
- ข้อความทั้งหมดผ่าน `MessageKeyMap` + i18n key ของ error ใหม่

### Backlog

- เพิ่ม **AL-06** ใน `docs/backlog/backlog.md` (ทำแล้วพร้อมแผนนี้)

## การตัดสินใจ (user approve แผน 2026-10-28)

1. **รอบว่าง** — ลบบิลใบสุดท้ายของรอบ DRAFT → ลบรอบอัตโนมัติใน transaction เดียวกัน (Rule E)
2. **มิเตอร์** — ห้องที่ไม่มีบิล live จดมิเตอร์ได้ แม้รอบจะ PUBLISHED แล้ว (Rule G)
3. **เตือนบิลร่างค้างค่าเก่า** — ทำในงานนี้ (ไม่ใช่ AL-07) เพราะเงินผิด: หลังบันทึก/ลบค่าตั้งที่มีผลกับบิล (ค่าส่วนกลาง, ค่าเช่าห้อง,
   adjustment, room subscription, special charge) ถ้ามีบิลร่างอยู่ แสดง toast เตือน
   "มีบิลร่างของเดือนนี้อยู่ ค่าที่แก้ยังไม่อยู่ในบิลร่าง กรุณาลบบิลร่างแล้วสร้างใหม่" (Rule I)
    - backend: read use-case `invoice-draft-exists` (`IInvoiceRepository.countDraft` ที่มีอยู่แล้ว) + `invoiceDraftExistsAction`
      ไม่ใส่ `requiredPermission` เพราะเรียกจากหลายหน้าที่ permission ต่างกัน (settings / rooms)
    - frontend: helper `warnIfDraftBill()` เรียกหลัง mutation สำเร็จในฟอร์ม/หน้าตั้งค่าเหล่านั้น
    - อัตราค่าน้ำ/ไฟใช้ข้อความของตัวเอง — ดู "อัตราค่าน้ำ/ไฟผิด" ด้านล่าง (Rule L)

**ปรับดีไซน์ระหว่าง implement:** ไม่เปลี่ยนชื่อ `findLatestCycleMonthInPeriod` / `findCycleContainingDate` / `softDelete` ของ
`IBillingCycleRepository` (มี mock แบบ typed ทั้ง interface 15 ไฟล์) — เปลี่ยนเฉพาะความหมายและ comment; `IInvoiceRepository.cancel` เปลี่ยนเป็น
`deleteDraft`; Public Service ให้ meter ใช้ `findByMonth` เดิม (กรองบิลที่ลบแล้ว) แทนการเพิ่ม method ใหม่ใน repository และแทนที่
use-case `billing-cycle-find-status` (ไม่มีคนใช้แล้ว) ด้วย `billing-cycle-find-invoiced-rooms`

## อัตราค่าน้ำ/ไฟผิด (user approve 2026-10-28)

### Root cause (trace จากโค้ดจริง)

แถวมิเตอร์เก็บอัตรา ณ วันที่จด (`MeterReading.unitPrice`, `prisma/schema/meter.prisma:11`) และบิลใช้ `totalAmount` ของแถวมิเตอร์
ที่ active (`billingCalculation.service.ts:96`) — แก้อัตราทีหลังไม่ทำให้เลขที่จดไว้หรือบิลเปลี่ยน

| สถานะบิลของห้อง | แก้ยอดให้ถูกได้ไหม |
|---|---|
| ยังไม่มีบิล | ได้ — กด "บันทึก Meter" ซ้ำ หน้าเว็บส่งทุกห้องที่กรอกแล้ว server ไม่ใช้ราคาจากหน้าเว็บ ใช้อัตราปัจจุบัน (`meterRecordCreate.orchestrator.ts:58`) แล้วปิดแถวเดิม |
| บิลร่าง | ได้ — ลบบิลร่าง → บันทึก Meter ซ้ำ → สร้างบิลใหม่ (ลบบิลอย่างเดียวไม่พอ บิลใหม่ยังอ่านเลขเดิม) |
| บิลเผยแพร่แล้ว (ยังไม่ชำระ) | ไม่ได้ — หน้า Meter ล็อกห้องนั้น; Edit Invoice → แก้เลขใช้อัตราเดิม (`reviseCorrection` คัดลอก `existing.unitPrice`); ลบรายการค่าน้ำแล้วเพิ่มใหม่ติด `MeterRecordAlreadyExistError` เพราะ `findExistByCycle` นับแถวที่ถูกแทนที่ด้วย |

ปัญหาจริงของกรณีบิลร่างคือ**ไม่มีอะไรบอกเจ้าของ**ว่าต้องบันทึก Meter ซ้ำ

### แนวทางแก้ไข (ไม่มี backend ใหม่)

1. **Rule J** — pin กติกาด้วย test: บันทึกเลขซ้ำหลังแก้อัตรา คิดด้วยอัตราปัจจุบัน (โค้ดทำอยู่แล้ว แต่ไม่มี test ที่อัตราเปลี่ยนระหว่าง 2 ครั้ง)
2. **Rule K** — หน้า Meter เตือนเมื่อเลขของรอบที่เลือกในห้องที่บิลยังไม่เผยแพร่ ใช้อัตราไม่ตรงกับอัตราปัจจุบัน:
   "อัตราค่าน้ำ/ค่าไฟเปลี่ยนแล้ว เลขมิเตอร์ที่จดไว้ยังใช้อัตราเดิม กดบันทึก Meter อีกครั้งเพื่อคำนวณใหม่ (ถ้ามีบิลร่าง ให้ลบบิลร่างก่อน)"
    - helper `hasStaleRateReading()` ใน `meter-record/components/meterRecord.types.ts` — ห้องที่มีบิลร่างยังนับ (ลบบิลร่างแล้วบันทึกซ้ำได้)
      ห้องที่บิลเผยแพร่แล้วไม่นับ (AL-06)
    - อัตราปัจจุบันอ่านด้วย `utilitySettingListAction({filter: {isActive: true}})` เดิม (ต้องมี `view_setting`) — อ่านไม่ได้ก็ไม่เตือน
3. **Rule L** — หลังบันทึกอัตราใน `components/utility-setting/form.tsx` เรียก `warnIfDraftBill(utilityRateDraftBillWarning)`:
   "มีบิลร่างของเดือนนี้อยู่ อัตราใหม่ยังไม่อยู่ในบิลร่าง กรุณาลบบิลร่าง → บันทึก Meter อีกครั้ง → สร้างบิลใหม่"
   (`warnIfDraftBill` รับ message key ได้ ค่าเริ่มต้นคือข้อความเดิมของ Rule I)
4. **บิลเผยแพร่แล้ว → AL-06** — สอดคล้องกับ Q4: บิลที่ส่งผู้เช่าแล้วแก้ด้วยการยกเลิกแล้วออกใหม่ ไม่ทำให้ Edit Invoice → แก้เลข ใช้อัตราปัจจุบัน
   เพราะการแก้เลขพิมพ์ผิดของเดือนเก่าจะถูกคิดราคาใหม่เงียบๆ

## Tests

### Business rule tests

**Rule A — ลบรอบได้เฉพาะเมื่อทุกบิลยังเป็นร่าง**
- `billingCycleDelete.orchestrator.spec.ts`
    - `it('refuses to delete a PUBLISHED or PAID cycle')`
    - `it('refuses to delete a DRAFT cycle that contains an individually published invoice')`
    - `it('deletes a DRAFT cycle whose invoices are all DRAFT')`
- `billingCycle.prisma.repository.int-spec.ts`
    - `it('softDeleteDraft does nothing when an invoice was published inside the same transaction window')`

**Rule B — ลบบิลรายห้องได้เฉพาะบิลร่าง**
- `invoiceDelete.orchestrator.spec.ts`
    - `it('refuses to delete a PUBLISHED invoice')`
    - `it('refuses to delete a PAID invoice')`
    - `it('deletes a DRAFT invoice even when its cycle is already PUBLISHED')` (บิลห้องตกหล่นที่เพิ่มทีหลัง)

**Rule C — ยอดรวมรอบถูกต้องหลังลบ**
- int-spec: `it('recalculates cycle totalAmount from the remaining live invoices after deleting one')`

**Rule D — ลบแล้วสร้างใหม่ได้ด้วยค่าตั้งใหม่**
- int-spec: `it('excludes deleted invoices from findByMonth and detail')`
- int-spec: `it('publish does not touch deleted invoices')`
- `invoiceBatchCreate.orchestrator.spec.ts`: `it('treats a room whose draft invoice was deleted as missing and bills it with the current rent')`
- `invoiceBatchCreate.orchestrator.spec.ts`: `it('creates a new cycle for the month after the draft cycle was deleted')`

**Rule E — รอบที่ไม่เหลือบิล** (ตามคำตอบข้อ 1)
- int-spec: `it('soft-deletes a DRAFT cycle when its last invoice is deleted')`
- int-spec: `it('keeps a PUBLISHED cycle when its only DRAFT invoice is deleted')`

**Rule F — ค่ามิเตอร์ไม่หาย**
- ไม่มี test แยก: billing แตะตาราง meter ไม่ได้อยู่แล้ว (บังคับโดย `architecture/schemaOwnership.spec.ts`) — การลบรอบ/บิลจึงไม่มีทางลบ MeterReading;
  E2E "Draft delete" ยืนยันว่าสร้างใหม่ได้ยอดเดิมจากเลขมิเตอร์เดิม

**Rule G — มิเตอร์ล็อกต่อห้องตามบิลที่ยังอยู่**
- `meterEditableGuard.service.spec.ts`
    - `it('locks a room that has a live invoice in the month')`
    - `it('unlocks a room whose draft invoice was deleted while other rooms stay locked')`
    - `it('unlocks every room when the cycle was deleted')`
- `meterRecordCreate.orchestrator.spec.ts`: `it('rejects the whole batch when any requested room is still invoiced')`

**Rule I — เตือนเมื่อแก้ค่าตั้งตอนมีบิลร่าง**
- `invoiceDraftExists.orchestrator.spec.ts`: `it('reports a draft exists when the dorm has a live DRAFT invoice')`, `it('reports no draft when every invoice is published or deleted')`
- `draftBillWarning.spec.ts`: `it('shows the stale-draft warning only when a draft bill exists')`

**Rule H — ค่าตั้งล็อกเมื่อมีบิลที่เผยแพร่แล้วเท่านั้น**
- `adjustmentEditableGuard.service.spec.ts` / `roomSubscriptionEditableGuard.service.spec.ts` / `specialChargeEditableGuard.service.spec.ts`
    - `it('allows editing when the month only has a DRAFT cycle')`
    - `it('locks when the month has a PUBLISHED cycle')`
- int-spec: `it('findLatestLockedCycleMonthInPeriod ignores draft-only cycles but counts a DRAFT cycle with a published invoice')`

**Rule J — บันทึกเลขมิเตอร์ซ้ำใช้อัตราปัจจุบัน**
- `meterRecordCreate.orchestrator.spec.ts`: `it('Rule J: re-saving a reading after the rate was fixed reprices it at the current rate, not the old reading\'s rate')`
  (ผ่านตั้งแต่แรก — pin พฤติกรรมเดิม)

**Rule K — หน้า Meter เตือนเลขที่ใช้อัตราเดิม**
- `meterRecord.types.spec.ts` (`hasStaleRateReading`): เตือนเมื่ออัตราต่าง / ไม่เตือนเมื่อตรง / ไม่นับห้องที่บิลเผยแพร่แล้ว / ไม่นับรอบอื่น /
  ดูเฉพาะเลขล่าสุดของรอบ / อ่านอัตราไม่ได้ไม่เตือน
- meter-record `page.spec.tsx`: เตือน / ห้องมีบิลร่างยังเตือน / ห้องบิลเผยแพร่แล้วไม่เตือน / อ่านอัตราไม่ได้ไม่เตือน

**Rule L — แก้อัตราตอนมีบิลร่าง บอกให้บันทึก Meter ซ้ำ**
- `components/utility-setting/form.spec.tsx`: เรียก `warnIfDraftBill(utilityRateDraftBillWarning)` หลังบันทึกสำเร็จ / ไม่เรียกเมื่อบันทึกไม่ผ่าน
- `draftBillWarning.spec.ts`: แสดงข้อความที่ผู้เรียกส่งมา

### Wiring/plumbing tests

- `invoiceDelete.usecase.spec.ts` / `billingCycleDelete.usecase.spec.ts` — audit success/fail และ re-throw
- `billingCycleFindInvoicedRooms.usecase.spec.ts` — read → `logReadSuccess` (ไม่ลง AuditLog) + เพิ่มใน `readUseCaseLogging.spec.ts`
- `RoomActionsMenu.spec.tsx` — เมนู "ลบบิลร่าง" แสดงเฉพาะ DRAFT + มี `delete_billing`
- `CycleSummaryCard` spec — ปุ่มลบรอบแสดงเฉพาะรอบ DRAFT ที่ทุกบิลเป็น DRAFT
- meter-record page — input ของห้องที่ไม่มีบิลไม่ disabled
- E2E `e2e/billing/billing.e2e-spec.ts` — "Draft delete" 2 ข้อ (ระหว่าง Rule B กับ C): ลบบิลร่างห้อง E2E-B1 → ห้องเลือกได้อีก → สร้างใหม่ยอดเดิม;
  ลบรอบร่าง → "ยังไม่มีรอบบิล" → สร้างใหม่ทั้งรอบยอดเดิม (ไม่แก้ค่าเช่าใน E2E เพื่อไม่ให้ยอดของ Rule C-F เปลี่ยน)
- `draftBillDelete.int-spec.ts` (DB) — Rule A, B, C, D, E, H
- meter-record `page.spec.tsx` — ล็อกต่อห้อง / ล็อกทั้งหน้าเมื่อทุกห้องมีบิล / รอบถูกลบจดได้ทุกห้อง
- `special-charge/page.spec.tsx` — ลบค่าใช้จ่ายพิเศษแล้ว server ปฏิเสธ → toast error ของ server (ไม่ใช่ "ลบสำเร็จ") และไม่เช็คบิลร่าง (แก้ bug เดิมที่เจอระหว่างงานนี้)

## Verification

- `pnpm lint`
- `pnpm exec tsc --noEmit`
- `pnpm test`
- `pnpm test:int`
- `pnpm build` (แล้ว `git checkout -- next-env.d.ts`)
- `pnpm test:e2e` (warm `pnpm dev` ก่อน)
- Manual:
    1. ตั้งค่าส่วนกลางผิด → สร้างรอบ → ลบรอบร่าง → แก้ค่าส่วนกลาง → สร้างรอบใหม่ → ยอดถูก และหน้า Meter จดได้ระหว่างไม่มีรอบ
    2. ค่าเช่าห้อง 101 ผิด → ลบบิลร่างห้อง 101 → หน้า Meter จดห้อง 101 ได้ ห้องอื่นยังล็อก → แก้ค่าเช่า → เพิ่มบิลห้องที่ยังไม่มีบิล → ยอดถูก ยอดรวมรอบถูก
    3. เผยแพร่บิลห้อง 102 ทีละห้อง → ปุ่มลบรอบหาย, เรียก action ตรงๆ ได้ error; เมนูลบบิลของห้อง 102 หาย
    4. รอบ DRAFT → แก้ adjustment ในหน้าตั้งค่าได้; เผยแพร่ → แก้ไม่ได้
    5. จดมิเตอร์ด้วยอัตรา 8 → สร้างบิลร่าง → แก้อัตราเป็น 7 (เห็น toast ให้ลบบิลร่าง → บันทึก Meter → สร้างใหม่) → ลบบิลร่าง → หน้า Meter
       เห็นแถบเตือน → กดบันทึก Meter → แถบหาย → สร้างบิลใหม่ → ยอดคิดด้วย 7
