# เปลี่ยนอัตราค่าน้ำ/ไฟระหว่างเดือน + กันเผยแพร่บิลร่างที่ใช้ข้อมูลเก่า + แชร์/พิมพ์ได้เฉพาะบิลที่เผยแพร่แล้ว

> **สถานะ:** ✅ Implemented (29 ต.ค. 2569, branch `fix/billing-rate-change-flow`) — migration รันบน dev แล้ว, quality gates ผ่านครบ — ดู "ส่วนที่ต่างจากแผนตอน implement"
>
> การตัดสินใจของผู้ใช้: D1 "เดือนนี้" = เดือนล่าสุดที่มีเลขมิเตอร์ · D2 อัตรามีเดือนที่เริ่มมีผล (dialog ถามคำถามเดียว
> "อัตราใหม่นี้เริ่มใช้เดือนไหน?") · D3 ลบคำเตือนบนหน้าจดมิเตอร์ (Rule K), use case อ่านอัตราของ Task 1 และ toast หลังบันทึกอัตรา (Rule L)
> · D4 แชร์/export/พิมพ์ได้เฉพาะบิลที่เผยแพร่แล้ว (ร่างดูตัวอย่างได้อย่างเดียว) · `actorId` บนอัตรา · event ของบิลร่างที่สร้างใหม่

## บริบท/ปัญหา

### อาการ

เจ้าของแก้อัตราค่าน้ำ/ไฟหลังจดมิเตอร์ของเดือนไปแล้ว เลขที่จดไว้ยังเก็บราคาเดิม บิลร่างที่สร้างจากเลขนั้นก็ยังเป็นยอดเดิม ระบบแค่เตือน
(Rule K / Rule L ของ `docs/fix/billing/draft-bill-delete-and-recreate.md`) ให้เจ้าของลบบิลร่าง → บันทึก Meter ซ้ำ → สร้างบิลใหม่เอง ลืมขั้นใด
ขั้นหนึ่งแล้วกดเผยแพร่หรือแชร์ ผู้เช่าได้ยอดผิด

### Root cause (trace จากโค้ดจริง)

1. **อัตราไม่มีเดือนที่เริ่มมีผล** — `UtilitySetting` เป็น chain แบบ soft-replace (`utilitySetting.prisma.repository.ts:66-105`: ปิดแถวเดิม
   `isActive=false` + สร้างแถวใหม่ `referenceId` → แถวเดิม, `reason` คงที่) มี active ได้แถวเดียวต่อประเภท (partial unique index
   `UtilitySetting_workSpaceId_type_active_key`) — `isActive` ถูกใช้ปนกันสองความหมาย: "แถวนี้ยังเป็นหัว chain" กับ "เปิดใช้งาน" (สวิตช์บนฟอร์ม)
2. **เลขมิเตอร์ใช้อัตราปัจจุบันเสมอ** — `MeterRecordCreateOrchestrator` (`meterRecordCreate.orchestrator.ts:57-63`) อ่าน `findByType` (active)
   ไม่สนเดือนของเลข ทั้งตอนจดครั้งแรกและตอนแก้
3. **บิลร่างเป็น snapshot** — `BillingCalculationService.calculate()` (`billingCalculation.service.ts:93-101`) ใช้ `reading.totalAmount`
   ณ ตอนสร้างบิล
4. **เผยแพร่ไม่มี guard** — `BillingCyclePublishOrchestrator` / `InvoicePublishOrchestrator` เช็คแค่ `status === 'DRAFT'`
5. **บิลร่างกลายเป็น PAID ได้โดยไม่ผ่านการเผยแพร่** — `BillingCycleMarkPaidOrchestrator` เช็คแค่ว่ารอบ `PUBLISHED` แล้วเรียก
   `markAllWithStatus` ซึ่ง `updateMany` **ทุกบิลในรอบ** เป็น `PAID` (`billingCycle.prisma.repository.ts:283-286`) — รอบที่เผยแพร่แล้วมีบิลร่าง
   ได้ (บิลห้องตกหล่นที่เพิ่มทีหลังสร้างเป็น `DRAFT` — `persistInvoicesBatch` `billingCycle.prisma.repository.ts:473`) → บิลร่าง (เก่าหรือไม่ก็ตาม)
   ข้ามการเผยแพร่ไปเป็น "ชำระแล้ว" และแชร์ได้
6. **ใบแจ้งหนี้แสดงราคาต่อหน่วยของอัตราปัจจุบัน ไม่ใช่ราคาที่คิดจริง** — `InvoicePreviewDialog.tsx:74-111`, `InvoiceCapture.tsx:94-113`,
   `InvoicePrintSheet.tsx:77-104` ใช้ `utilitySettings.find(u => u.type === type && u.isActive).unitPrice` — แก้อัตราแล้ว บิลที่เผยแพร่ไปแล้วที่
   แชร์/พิมพ์ใหม่แสดง "ราคา/หน่วย" ใหม่ คู่กับยอดเดิม (เงินที่ผู้เช่าเห็นไม่ตรงกัน)
7. **ผู้แก้อัตราไม่ถูกบันทึก** — `UtilitySetting` ไม่มี `actorId`, `utilitySettingUpdateAction` ไม่ส่ง `actorId` (มีแค่ `AuditLog` แบบ best-effort)

### audit trail

- **ราคาเลขมิเตอร์ (meter domain) — ครอบคลุมแล้วด้วยกลไกของ meter เอง:** `MeterReading` เป็น append-only (T5) แก้ = แถวใหม่ `referenceId` →
  แถวเดิม (ราคาเดิมอยู่แถวเดิม), `unitPrice` ใหม่, `actorId`, `createdAt`, `reason` → แค่ใส่ `reason` เป็นตัวเลือกของเจ้าของ ไม่ต้องมีตารางใหม่
- **อัตรา (billing):** chain ของ `UtilitySetting` + คอลัมน์ใหม่ `actorId` + `reason` = ตัวเลือก + `effectiveFromCycle`
- **บิล (billing):** สร้างบิลร่างใหม่แทนบิลเก่าเขียน `BillingCycleEvent` ในทรานแซกชันเดียวกัน (`INVOICE_CANCEL` + `INVOICE_REGENERATE`,
  `metadata.reason = 'STALE_DRAFT'`) → ขึ้นใน `/billing/audit-log`
- `/billing/audit-log` แสดงแค่ `BillingCycleEvent` — ประวัติราคาเลขมิเตอร์/อัตราไม่ขึ้นหน้านั้น (ข้อมูลครบใน DB) → After Launch

### ทุกที่ที่บิลถูกแชร์ / export / พิมพ์ได้ตอนนี้ (D4)

| # | ที่ | ทำอะไร | ตอนนี้ร่างทำได้? | หลังแก้ |
|---|---|---|---|---|
| 1 | หน้า billing → เมนูห้อง "Share" (`RoomActionsMenu.tsx:62`) | เปิด dialog ดูบิล | ได้ | ร่าง: เมนูชื่อ "ดูตัวอย่างบิล" (เปิด dialog ได้ แชร์ไม่ได้) |
| 2 | dialog ดูบิล → "แชร์ใบแจ้งหนี้" (`InvoicePreviewDialog.tsx:125`, `BillingPageClient.handleShareInvoice`) | รูปภาพ → `navigator.share` | ได้ | เฉพาะ `PUBLISHED`/`PAID` |
| 3 | หน้า billing → เมนูห้อง "พิมพ์ใบแจ้งหนี้" (`RoomActionsMenu.tsx:65`, `InvoicePrintSheet`) | `window.print()` | ได้ | เฉพาะ `PUBLISHED`/`PAID` |
| 4 | `/billing/report` → พิมพ์รายห้อง (`BillingReportRoomCard`) | `window.print()` ใบเดียว | ได้ | เฉพาะ `PUBLISHED`/`PAID` |
| 5 | `/billing/report` → Export CSV ทั้งรอบ (`exportInvoiceItemsToCsv`) | ไฟล์ CSV ทุกบิลในรอบ | ได้ (มีคอลัมน์สถานะ) | ปุ่มปิดเมื่อรอบยังมีบิลร่าง + บอกจำนวน ("มีบิลร่าง N ห้อง — export CSV/PDF ได้หลังเผยแพร่หรือลบบิลร่าง") |
| 6 | `/billing/report` → Export PDF ทั้งรอบ (`exportReportToPdf`) | `window.print()` ทั้งรายงาน | ได้ | ปิดเหมือน #5 |
| — | `/billing/audit-log` CSV/PDF | ประวัติการดำเนินการ ไม่ใช่ใบแจ้งหนี้ | — | ไม่เปลี่ยน |
| — | `/settings/plan/orders/[id]` พิมพ์ | ใบสั่งซื้อแพ็กเกจของเรา ไม่ใช่บิลค่าเช่า | — | ไม่เปลี่ยน |

"เผยแพร่แล้ว" = `PUBLISHED` หรือ `PAID` (บิลที่ชำระแล้วผ่านการเผยแพร่มาก่อนเสมอหลังแก้ข้อ 5) — ไม่มีหน้าฝั่งผู้เช่าหรือลิงก์สาธารณะในระบบ ทางเดียวที่บิล
ไปถึงผู้เช่าคือ 1–6

**ปิดช่องโหว่ครบไหม:** บิลไปถึงผู้เช่าได้ทาง 1–6 เท่านั้น ซึ่งหลังแก้ทำได้เฉพาะบิล `PUBLISHED`/`PAID`; บิลเป็น `PUBLISHED` ได้ 2 ทาง
(`billingCycle.publish`, `invoice.publishSingle`) — ทั้งคู่ผ่าน guard บิลเก่าที่ server; บิลเป็น `PAID` ได้จาก `invoice.markPaid` (ต้อง `PUBLISHED`
ก่อน) และ `markAllWithStatus` (หลังแก้ข้อ 5 เปลี่ยนเฉพาะบิล `PUBLISHED` และรอบที่ยังมีบิลร่างทำเครื่องหมายชำระทั้งรอบไม่ได้) → บิลร่างเก่าไปถึง
ผู้เช่าไม่ได้ ส่วนการกันแชร์/พิมพ์ทำฝั่ง browser ก็พอ เพราะเนื้อหาที่ถูกกันคือบิลร่าง ซึ่งเจ้าของเห็นได้อยู่แล้ว ไม่ใช่ข้อมูลที่ต้องปิดจากเจ้าของ

## แนวทางแก้ไข

### โมเดลอัตราแบบมีเดือนที่เริ่มมีผล (D2)

- `UtilitySetting` เพิ่ม `effectiveFromCycle Int?` (`ปี*100+เดือน` เช่น `202611` — key เดียวกับ `getCycleKey`, `null` = ใช้ได้ตั้งแต่ต้น) และ
  `actorId String?`
- `isActive` เหลือความหมายเดียว = **เปิดใช้งาน** (สวิตช์บนฟอร์ม) — การถูกแทนที่ดูจาก `referenceId` อย่างเดียว (หน้า list ทำแบบนี้อยู่แล้ว
  `utilitySetting.prisma.repository.ts:37-49`) → `update()` ไม่ปิด `isActive` ของแถวเดิมอีก และเหลือ insert แถวเดียว (atomic เอง ไม่ต้องเปิด
  `$transaction` ของตัวเอง → constructor รับ `PrismaClient | ITransactionClient` ได้ ใช้ใน unit of work ของผู้เรียก)
- **อัตราของเดือน M** = แถวที่ยังไม่ลบของประเภทนั้นที่ `effectiveFromCycle` เป็น `null` หรือ ≤ M ที่**สร้างล่าสุด** — ถ้าแถวนั้นปิดใช้งาน = ยังไม่ตั้งอัตรา
  (BR-51 เดิม) — การตัดสินใจครั้งหลังชนะเสมอ เช่น ตั้ง B เริ่ม พ.ย. แล้ววันที่ 3 พ.ย. ตั้ง C เริ่ม ต.ค. → ต.ค. และ พ.ย. ใช้ C
- **หัว chain** (ที่หน้าตั้งค่าแสดง/แก้) = แถวที่ไม่มีแถวอื่นอ้าง `referenceId` — ถ้าเริ่มเดือนในอนาคต หน้าตั้งค่าแสดง "เริ่มใช้ พ.ย. 2569"
- **ลบ** (`softDelete`) ลบทั้ง chain ของประเภทนั้น (ไม่งั้นแถวก่อนหน้ากลับมาเป็นอัตราของเดือนเก่า)
- กัน race / chain แตก ด้วย unique index ใหม่ 2 ตัวแทนตัวเดิม: แต่ละแถวมีผู้มาแทนได้แถวเดียว + chain เดียวต่อประเภท (ดู Migration) — แก้พร้อมกันสองคน
  คนที่สองชน unique → `UtilitySettingChangedError` ("มีคนแก้อัตรานี้ไปแล้ว กรุณาโหลดใหม่", 409)

### Backend — meter

- contract `IUtilitySettingRepository.findByType(workSpaceId, type)` → `findByTypeForCycle(workSpaceId, type, cycleMonth, cycleYear)` (billing
  implement ใน `BillingConfigPublicService` ผ่าน use case `UtilitySettingFindForCycle`) — `MeterRecordCreateOrchestrator` ใช้เดือนของ command
  ทั้งจดครั้งแรกและแก้ (Rule J เดิมกลายเป็น "แก้เลขใช้อัตราของเดือนนั้น")
- `MeterReadingPublicService` (implements contract ใหม่ของ billing `domain/contracts/meterRateChange.repository.ts`, แต่ละ method มี use case ของ
  ตัวเองผ่าน `pnpm gen:usecase`):
    - `findLatestReadingCycle(workSpaceId, type)` (read) → `{cycleMonth, cycleYear} | null` เดือนล่าสุดที่มีเลข active ของประเภทนั้น (D1)
    - `countRepriceable(workSpaceId, type, cycle, newPrice, excludeRoomIds)` (read) → จำนวนเลข/ห้อง ที่ราคา ≠ `newPrice` (แสดงใน dialog)
    - `repriceReadings(...)` (mutation, composition root รับ `tx` ของผู้เรียก) — เลขชุดเดียวกัน สร้างแถวใหม่ทั้งชุดด้วย `createManyMeterRecord`
      (`unitPrice` ใหม่, `totalAmount = roundMoney((curr - prev) * newPrice, 2)`, `referenceId` → แถวเดิม, `reason`, `actorId`) แล้ว
      `deactivateByIds` แถวเดิมครั้งเดียว (batch ไม่วนทีละแถว)
- **D3:** ลบ `meter-current-rate-read/` (use case/orchestrator/spec), `meterCurrentRateRead.action.ts`, รายการใน `readUseCaseLogging.spec.ts`,
  การผูกใน `meterRecord.container.ts`

### Backend — billing

- **`UtilityRateChangePreviewRead`** (read, `change_setting`): `findLatestReadingCycle` → ไม่มีเลข = `null` (ไม่ต้องถาม บันทึกแบบ
  `effectiveFromCycle = null`); มี → ห้องที่บิล `PUBLISHED`/`PAID` ของเดือนนั้น (ข้อมูลของ billing เอง) เป็น `excludeRoomIds` → `countRepriceable`
  → `{cycleMonth, cycleYear, repriceCount, roomCount}`
- **`UtilitySettingUpdate` / `UtilitySettingCreate`** รับ `effectiveFrom: 'LATEST_READING_MONTH' | 'NEXT_MONTH' | undefined` (`undefined` ได้เฉพาะเมื่อ
  ไม่มีเลข) — use case เปิด unit of work เดียว (pattern `InvoiceItemReviseUseCase`) แล้ว orchestrator:
    1. หาเดือนล่าสุดที่มีเลขใหม่ใน tx (ไม่เชื่อค่าจาก dialog) — มีเลขแต่ไม่ส่ง `effectiveFrom` → `UtilityRateEffectiveMonthRequiredError`
    2. เขียนแถวอัตราใหม่ (`effectiveFromCycle` = M หรือ M+1 หรือ `null`, `actorId`, `reason` = ข้อความตัวเลือก)
    3. ถ้าเลือก M: `meterReadingPublicService(tx).repriceReadings(...)` เฉพาะห้องที่ไม่มีบิล `PUBLISHED`/`PAID` (คำนวณใน tx เดียวกัน) — อัตรากับเลข
       เปลี่ยนพร้อมกันหรือไม่เปลี่ยนเลย
    - `reason` ของเลขมิเตอร์: `เปลี่ยนอัตราค่าน้ำ 8.00 → 7.00 เริ่มใช้ ต.ค. 2569`
- **`InvoiceStaleDraftFinder`** (domain service): บิลร่างของรอบ → คำนวณใหม่ครั้งเดียวทั้งรอบ (`fetchGenerationData` + `findByCycle` +
  `BillingCalculationService.calculate()`) แล้วเทียบ multiset `(category, sourceId, amount)` ของรายการ active และ `grandTotal` → `invoiceId[]` ที่เก่า
    - ครอบคลุมค่าตั้งอื่นที่ Rule I เตือนด้วย (ค่าเช่า ค่าส่วนกลาง subscription special charge adjustment)
    - Edit Invoice บนบิลร่างเขียนต้นทางเวอร์ชันใหม่เสมอ (ทุก strategy เรียก `reviseCorrection`/`createForInvoice`) → คำนวณใหม่ได้ยอดเดิม ไม่นับว่าเก่า
      และสร้างใหม่ไม่ทำให้สิ่งที่แก้หาย — **จริงเฉพาะการแก้ยอด/เพิ่มรายการ; การลบรายการออกจากบิลและ special charge ที่ลงวันที่วันเริ่มรอบต้องจัดการเพิ่ม**
      ดู "ส่วนที่ต่างจากแผนตอน implement"
- **Guard เผยแพร่:** `BillingCyclePublishOrchestrator` และ `InvoicePublishOrchestrator` เรียก finder ก่อน publish → `InvoiceDraftStaleError`
  (`error.billing.draftStale` = "บิลร่างนี้ใช้ข้อมูลเก่า", 409)
- **Guard ชำระทั้งรอบ (root cause 5):** `BillingCycleMarkPaidOrchestrator` ปฏิเสธเมื่อรอบยังมีบิลร่าง (`BillingCycleHasDraftError`) และ
  `markAllWithStatus` เปลี่ยนเฉพาะบิล `PUBLISHED` (กันชั้นที่สองในทรานแซกชัน)
- **`InvoiceStaleDraftRecreate`** (mutation, `change_billing`): หาบิลเก่าใหม่ใน server (ไม่รับรายการจาก browser) → คำนวณเฉพาะห้องนั้น →
  repository `replaceDraftInvoices(cycleId, staleInvoiceIds, computed, actorId)` ใน `$transaction` เดียว: soft-delete บิลเดิม (`updateMany` เฉพาะที่
  ยัง `DRAFT` — จำนวนไม่ครบ = มีคนเผยแพร่แทรก → throw ไม่เปลี่ยนอะไร) + สร้างบิลใหม่แบบ batch + event ทั้งสองฝั่ง — บิลที่ไม่เก่าไม่ถูกแตะ
- **`BillingCycleStaleDraftRead`** (read, ไม่กำหนด permission แบบ action กลางของหน้า billing) → `staleInvoiceIds` ของรอบ

### Frontend

- **`UtilitySettingForm`** (เพิ่ม/แก้): submit → `utilityRateChangePreviewAction` → `null` บันทึกเลย; มี → `RateEffectiveMonthDialog`
  "อัตราใหม่นี้เริ่มใช้เดือนไหน?" สองตัวเลือก: **ต.ค. 2569** (เดือนล่าสุดที่มีเลข — "เลขมิเตอร์ N ห้องจะเปลี่ยนเป็นราคาใหม่ บิลที่เผยแพร่แล้วไม่เปลี่ยน")
  / **พ.ย. 2569** (เดือนถัดไป — "เลขของ ต.ค. คงราคาเดิม") + ยกเลิก — ลบ `warnIfDraftBill(utilityRateDraftBillWarning)` (D3)
- **หน้าตั้งค่าอัตรา:** แสดง "เริ่มใช้ <เดือน>" เมื่อหัว chain เริ่มเดือนในอนาคต
- **หน้า billing:** มีบิลเก่า → แถบ "บิลร่างนี้ใช้ข้อมูลเก่า" + ปุ่ม **สร้างบิลร่างใหม่**; ปุ่มเผยแพร่ (รอบ/รายห้อง) ปิดสำหรับบิลเก่า; ตาราง D4 ข้อ 1–3
- **`/billing/report`:** ตาราง D4 ข้อ 4–6
- **ใบแจ้งหนี้ทุกแบบ (root cause 6):** "ราคา/หน่วย" ใช้ `meterRecord.unitPrice` ของเลขที่บิลอ้าง (`sourceId`) — อัตราปัจจุบันเป็นแค่ค่าสำรองของบิลตัวอย่างที่
  ยังไม่มีเลข
- **D3:** ลบ `hasStaleRateReading`, `MeterRecordAlerts.hasStaleRate`, prop `currentRates` และการอ่านอัตราใน `meter-record/page.tsx` (กลับเป็น 4 อย่าง)

### Migration + backfill (ผู้ใช้รันเอง)

ไฟล์เดียว `prisma/migrations/20261030090000_utility_setting_effective_cycle/migration.sql` (เขียนมือ เหมือน `20261027120000_billing_cycle_month_unique`)
ทำทั้งหมดใน `BEGIN … COMMIT` เดียว ลำดับ: เพิ่มคอลัมน์ → ตรวจ chain → backfill → เปลี่ยน index — backfill ต้องอยู่ก่อน index ใหม่ (index chain เดียวต่อประเภท
จะชนถ้ายังมี chain เก่าที่หัวถูกลบ) และต้องอยู่ใน migration เดียวกันเพราะ `migrate deploy` รันทุก migration ที่ค้างรวดเดียว แทรก script ระหว่างกลางไม่ได้

1. `ALTER TABLE` เพิ่ม `effectiveFromCycle INTEGER NULL`, `actorId TEXT NULL`
2. **ตรวจก่อน** (`DO $$ … RAISE EXCEPTION`) — แถวที่มีผู้มาแทนมากกว่า 1 แถว → ยกเลิกทั้ง migration ไม่เปลี่ยนอะไร (ข้อมูลผิดรูป ต้องดูด้วยตา)
3. **backfill**
    - chain ที่หัวถูกลบแล้ว (เจ้าของลบอัตรา) → ลบแถวที่เหลือของ chain ด้วย (`deletedAt = now()`) — recursive CTE ตาม `referenceId`
    - แถวที่ถูกแทนที่ (มีผู้มาแทน) → `isActive = true` (เดิมถูกปิดเพราะถูกแทนที่ ไม่ใช่เพราะสวิตช์ — แถวที่เคยปิดสวิตช์แล้วค่อยถูกแก้แยกไม่ได้ ยอมรับ:
      มีผลแค่ตอนแก้เลขของเดือนเก่าที่ยังไม่ออกบิล)
    - แถวที่ไม่ใช่ต้น chain → `effectiveFromCycle` = เดือนของ `createdAt` เวลาไทย (`to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Bangkok', 'YYYYMM')::int`)
      = พฤติกรรมเดิม (เลขที่จดหลังวันแก้ได้ราคาใหม่); ต้น chain → `null`
4. `DROP INDEX "UtilitySetting_workSpaceId_type_active_key"`;
   `CREATE UNIQUE INDEX "UtilitySetting_one_successor_key" ON "billing"."UtilitySetting" ("referenceId") WHERE "referenceId" IS NOT NULL AND "deletedAt" IS NULL`;
   `CREATE UNIQUE INDEX "UtilitySetting_one_chain_key" ON "billing"."UtilitySetting" ("workSpaceId", "type") WHERE "referenceId" IS NULL AND "deletedAt" IS NULL`

ไฟล์ตรวจผลแบบอ่านอย่างเดียว `prisma/check-utility-setting-effective-cycle.sql` (นับ chain ต่อประเภท, แถวที่ `effectiveFromCycle` ยังว่างแต่ไม่ใช่ต้น chain = ต้องเป็น 0)

**ลำดับคำสั่งที่ผู้ใช้รัน (dev ก่อน แล้ว staging, production ตาม runbook):**

1. `make migrate` — apply migration (`prisma migrate deploy`)
2. `make prisma-generate`
3. `psql "$DATABASE_URL" -f prisma/check-utility-setting-effective-cycle.sql` — ทุกแถวต้องเป็น 0 ตามที่ไฟล์บอก
4. staging: workflow `Migrate Staging Database`; production: ตาม `docs/deploy/production-runbook.md` (backup ก่อน)

ไม่มี script backfill แยก (`tsx`) — backfill อยู่ใน migration เพื่อให้ atomic กับการเปลี่ยน index; seed (`prisma/seed.ts`, `seed-e2e-workspace.ts`) สร้างต้น chain
(`effectiveFromCycle = null`) ใช้ได้ไม่ต้องแก้

### ส่วนที่ต่างจากแผนตอน implement

- **export รายงาน (D4 #5–6):** ปิดปุ่มทั้งรอบเมื่อยังมีบิลร่าง แทนการ export โดยตัดบิลร่างออก — รายงานที่ตัดบางห้องออกเงียบๆ ทำให้ยอดรวมของรอบไม่ตรงกับหน้าจอ
- **เพิ่มอัตราแรกไม่มี dialog** — ประเภทที่ยังไม่มีอัตราใช้ได้ตั้งแต่ต้น (`effectiveFromCycle = null`); dialog ถามเฉพาะตอนแก้
- **ข้อความ:** `reason` ของอัตรา = `เริ่มใช้ 10/2026 (เดือนล่าสุดที่จดมิเตอร์)` / `(เดือนถัดไป)`; ของเลขมิเตอร์ = `เปลี่ยนอัตราค่าน้ำ 8.00 → 7.00 เริ่มใช้ 10/2026`;
  ปุ่มใน dialog ใช้ปี ค.ศ. แบบหน้าอื่นของแอป (`ต.ค. 2026`) — หน้าตั้งค่าอัตราแสดง "เริ่มใช้ <เดือน>" ใต้ราคาทุกครั้งที่หัว chain มีเดือนเริ่ม (ไม่ใช่เฉพาะเดือนในอนาคต
  — ไม่ต้องพึ่งนาฬิกา)
- **เทียบบิลร่าง (`InvoiceStaleDraftFinder`) — แผนเขียนว่า "Edit Invoice เขียน source เวอร์ชันใหม่เสมอ" ไม่จริงสำหรับการลบ:** Edit Invoice ลบรายการออกจาก
  บิลนี้บิลเดียวได้โดย source ยังอยู่ (`removeFromBill` ของค่าบริการ, ค่าส่วนกลางที่ไม่มี strategy) → คำนวณใหม่จะนับว่าเก่า และสร้างใหม่จะเอาค่าที่เจ้าของลบกลับมา
  แก้ใน finder: รายการ `isActive=false` ที่ source ไม่มีรายการ active บนบิลเดียวกัน = "เจ้าของลบออกจากบิลนี้" → ตัดออกจากยอดที่คาด และ
  `replaceDraftInvoices` ยกแถวนั้นไปบิลใหม่แบบ `isActive=false` (`referenceId` → แถวเดิม) ให้การตรวจครั้งถัดไปยังเห็น
  — **ถอดออกแล้ว (29 ต.ค. 2569):** Edit Invoice ใช้กับบิลร่างไม่ได้ บิลร่างต้องเท่ากับการคำนวณใหม่จากต้นทางเสมอ (key `sourceId` พังเมื่อต้นทางมีเวอร์ชันใหม่)
  ดู `docs/fix/billing/draft-removals-and-charge-month.md`
- **special charge ที่ยกมา (defer) และที่เพิ่มผ่าน Edit Invoice** — ตอน implement รอบแรกลงวันที่ `cycle.startDate` (นอกเดือนปฏิทินที่ generation อ่าน) จึงใส่
  ข้อยกเว้นใน finder ไว้ (`findLiveIds`); **แก้ที่ต้นเหตุแล้วใน branch เดียวกัน** — ลงวันที่ในเดือนของรอบ (`specialChargeDateOfCycle`) + backfill และถอดข้อยกเว้นออก
  finder จึงเทียบกับสิ่งที่สร้างใหม่จะได้เป๊ะๆ ดู `docs/fix/billing/special-charge-cycle-date.md`
- **guard เผยแพร่รายห้อง** หาเดือนของบิลด้วย `findCycleInfoByInvoiceId` (ไม่เจอ = `InvoiceNotDraftError` เหมือนเดิม) แล้วตรวจเฉพาะบิลนั้น; guard ทั้งรอบตรวจทุกบิลร่าง
- คำนวณใหม่ทั้งรอบอยู่ใน `InvoiceStaleDraftCheck` (application service ใช้ร่วม 4 จุด: เผยแพร่ทั้งรอบ, เผยแพร่รายห้อง, อ่านบิลเก่า, สร้างใหม่) ประกอบที่
  `di/invoiceStaleDraftCheck.container.ts`
- int-spec ฝั่ง meter อยู่ที่ `server/meter/infrastructure/prisma/meterRateChange.int-spec.ts` (spec ข้าม domain ไม่ได้ตาม lint) — test "พร้อมกันหรือไม่เปลี่ยนเลย"
  ฝั่ง billing ใช้ meter contract ที่ throw แล้วตรวจว่าไม่มีแถวอัตรา commit

### สิ่งที่ไม่เปลี่ยน

- บิลที่เผยแพร่แล้ว/ชำระแล้วไม่เปลี่ยนในทุกกรณี (แก้หลังเผยแพร่ยังเป็น AL-06)
- toast Rule I หลังแก้ค่าตั้งอื่นยังอยู่ (ตอนนี้มี guard จริงรองรับแล้ว)

## Tests

### Business rule tests

**Rule A — เริ่มใช้เดือนล่าสุดที่มีเลข: เปลี่ยนเลขของเดือนนั้นเฉพาะห้องที่ยังไม่เผยแพร่ พร้อมกันกับอัตรา**
- `utilitySettingUpdate.orchestrator.spec.ts`
    - `it('reprices the latest reading month in rooms without a published or paid bill')`
    - `it('never reprices a room whose bill is published or paid')`
    - `it('finds the latest reading month itself instead of trusting the dialog')`
- `meterRateChange` (meter) `it('writes new reading versions with the new price and total, pointing at the old ones')`
- int-spec: `it('saves the rate and the repriced readings together or not at all')`

**Rule B — เริ่มใช้เดือนถัดไป: เดือนล่าสุดคงราคาเดิมทั้งเดือน**
- `it('leaves every reading of the latest month unchanged')`
- `meterRecordCreate.orchestrator.spec.ts`: `it('prices a reading recorded later in the month with the rate of that month')`,
  `it('prices next month\'s reading with the new rate')`, `it('keeps the month\'s rate when correcting a reading')`
- `utilitySetting.prisma.repository.int-spec.ts`: `it('returns the rate of a month: the latest decision that starts on or before it')`,
  `it('treats a disabled rate as not configured')`, `it('deleting a rate removes the whole chain')`, `it('rejects a second change of the same version')`

**Rule C — ถามเดือนเฉพาะเมื่อมีเลขมิเตอร์**
- `it('needs no month when the type has no readings yet')`, `it('uses the latest month that has readings, not the calendar month')`
- `it('refuses to save without a start month when readings exist')`
- `form.spec.tsx`: ไม่มีเลข → บันทึกเลย; มีเลข → dialog สองเดือน ส่งตัวเลือกถูก

**Rule D — audit trail ครบ (ราคาเดิม ราคาใหม่ ใคร เมื่อไร ตัวเลือก)**
- `it('records the actor, start month and choice on the new rate version, linked to the old one')`
- `it('records the choice as the reason on each repriced reading, with the old reading as reference')`
- `it('writes INVOICE_CANCEL and INVOICE_REGENERATE events with reason STALE_DRAFT when recreating')`

**Rule E — บิลร่างที่ใช้ข้อมูลเก่าเผยแพร่ไม่ได้**
- `invoiceStaleDraftFinder.spec.ts`: `it('flags a draft whose reading price changed')`, `it('flags a draft whose rent or common expense changed')`,
  `it('does not flag an untouched draft')`, `it('does not flag a draft edited through Edit Invoice')`
- publish orchestrators: `it('refuses to publish when a draft is stale')`

**Rule F — บิลร่างไปถึงผู้เช่าไม่ได้ (D4 + root cause 5)**
- `billingCycleMarkPaid.orchestrator.spec.ts`: `it('refuses to mark a cycle paid while it still has a draft bill')`
- int-spec `markAllWithStatus`: `it('marks only published bills paid')`
- `RoomActionsMenu.spec.tsx` / `InvoicePreviewDialog.spec.tsx` / report specs: `it('offers share and print only for published or paid bills')`,
  `it('still lets the owner preview a draft')`, `it('leaves draft bills out of the report export')`

**Rule G — ใบแจ้งหนี้แสดงราคาที่คิดจริง** — `InvoicePreviewDialog` / `InvoiceCapture` / `InvoicePrintSheet`:
`it('shows the unit price of the reading on the bill, not today\'s rate')`

**Rule H — "สร้างบิลร่างใหม่" แทนเฉพาะบิลที่เก่า**
- `it('recreates only stale drafts and leaves fresh drafts untouched')`, `it('fails without changes when a stale draft was published in between')`
- int-spec: `it('replaces stale drafts in one transaction')`

### Wiring/plumbing tests

- use case spec ของทุก use case ใหม่ (read → `logReadSuccess` + `readUseCaseLogging.spec.ts`, mutation → `logAuditSuccess`)
- `meterReadingPublic.service.spec.ts` / `billingConfigPublic.service.spec.ts` — ส่ง `getAuditContext()` ต่อ, ผูก `tx`
- action: permission (`change_setting` / `change_billing`), `revalidatePath`, ส่ง `actorId`
- **E2E full path** `e2e/billing/rateChange.e2e-spec.ts` (workspace แยกแบบ `billingWorkspace.ts`): จดมิเตอร์ → สร้างบิลร่าง → แก้อัตรา เลือกเดือนล่าสุด →
  หน้าบิลขึ้นว่าเก่า เผยแพร่ถูกปิด แชร์/พิมพ์ไม่มีสำหรับร่าง → สร้างบิลร่างใหม่ → ยอดใช้ราคาใหม่ → เผยแพร่ → แชร์/พิมพ์ได้; อีกรอบเลือกเดือนถัดไป → บิลไม่เก่า ยอดเดิม

## เจอระหว่าง trace / implement

ไม่เข้าเกณฑ์ (เงินผิด / ข้อมูลหาย-ซ้ำ / ผู้เช่าจ่ายไม่ได้) → After Launch (`docs/backlog/backlog.md`):

- `BillingCyclePrismaRepository.updateBillingCycle` ไม่มีที่เรียกแล้ว (meter เลิก publish `MeterRecordSavedEvent`) — เก็บกวาด
- หน้าแสดงประวัติราคาเลขมิเตอร์/อัตรา (ข้อมูลมีใน DB แล้ว)
- `InvoiceRegenerateOrchestrator` เอาเดือนจาก `cycle.startDate` (รอบ ต.ค. ที่ตัดรอบวันที่ 25 เริ่ม 26 ก.ย. → อ่านเลขมิเตอร์/ค่าตั้งของ ก.ย.) — ไม่มี UI เรียก
  `invoiceRegenerateAction` (dead code) จึงยังไม่กระทบเงิน; ลบหรือแก้ให้ใช้ `cycleMonth/cycleYear` ก่อนมีใครเอากลับมาใช้
- race แคบ: เผยแพร่บิลที่ commit ระหว่างที่การเปลี่ยนอัตราอ่าน "ห้องที่เผยแพร่แล้ว" กับ commit → เลขของห้องนั้นถูกคิดราคาใหม่ แต่ยอดบิลที่เผยแพร่ไม่เปลี่ยน
  (บิลเก็บยอดเอง) — แค่เลขในหน้ามิเตอร์ไม่ตรงบิล

**เข้าเกณฑ์เงินผิด — แก้แล้วใน branch นี้ (ผู้ใช้สั่งให้แก้ก่อน commit):** special charge ที่ยกมา (defer) และที่เพิ่มผ่าน Edit Invoice ลงวันที่ `cycle.startDate`
→ ลบบิลร่างแล้วสร้างใหม่ ค่าเหล่านี้หายเงียบๆ — ดู `docs/fix/billing/special-charge-cycle-date.md`

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build` (แล้ว `git checkout -- next-env.d.ts`)
- ผู้ใช้รัน migration ตาม "ลำดับคำสั่ง" ก่อน `tsc`/`test:int` ที่แตะคอลัมน์ใหม่
- `pnpm test:e2e` เฉพาะ `e2e/billing`, `e2e/meter-record` — ทีละ task
- Manual: ทั้งสองตัวเลือก, แถวใหม่ของ `MeterReading`/`UtilitySetting` (reason/actorId/effectiveFromCycle), `/billing/audit-log`, แชร์/พิมพ์ของบิลร่างหายไป

**ผลตอน implement (29 ต.ค. 2569, หลัง `make migrate` + `make prisma-generate` + check SQL):** `pnpm lint` ✅ · `tsc --noEmit` ✅ ·
`pnpm test` ✅ 535 files / 3023 tests · `pnpm test:int` ✅ 28 files / 116 tests · `pnpm build` ✅ · E2E: `rateChange.e2e-spec.ts` ✅ 6/6,
`billing.e2e-spec.ts` ✅ 9/9, `e2e/meter-record` ✅ 10 passed / 1 skipped (skip ตามเงื่อนไขเดิมเมื่อรอบมีเลขอยู่แล้ว)
— รันครบอีกรอบหลังแก้ `docs/fix/billing/special-charge-cycle-date.md` (30 ต.ค. 2569): ผ่านทุกตัว (`pnpm test` 3034, `pnpm test:int` 126)
