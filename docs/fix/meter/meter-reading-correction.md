# แก้เลขมิเตอร์ที่กรอกผิด (เลขครั้งก่อน / เลขเดือนนี้) ให้ยอดบิลถูก

> **สถานะ: Phase 1 ✅ Implemented (branch `fix/meter/meter-reading-correction`, ยังไม่ commit) — lint/tsc/test/test:int/build ผ่าน, prod-like E2E ดูผลใน "Verification" — Phase 2 บันทึกไว้เท่านั้น** (2026-11-20, launch blocker — ยอดเงินผิด)
> ที่มา: smoke test บน prod — เจ้าของกรอกเลขครั้งก่อนหรือเลขเดือนนี้ผิดแล้วไม่มีทางแก้เลขครั้งก่อน เลขผิด = บิลผิด

## การตัดสินใจ (user, 2026-11-20)

1. แก้เลขเดือนนี้แล้ว **เลื่อนเลขครั้งก่อนของเดือนถัดไปที่ยังไม่ออกบิลให้อัตโนมัติ**
2. บิลที่จ่ายแล้ว: **ไม่สร้าง use case ใหม่** — เจ้าของจัดการเองด้วยรายการส่วนลด/ส่วนเพิ่มในบิลถัดไป (ขั้นตอนในหัวข้อ "บิลที่จ่ายแล้ว")
3. เลขครั้งก่อนจาก browser ไม่ตรงกับ server → **ปฏิเสธ** พร้อมข้อความภาษาไทยให้โหลดหน้าใหม่

## บริบท/ปัญหา

### 1. โมเดลข้อมูลและ flow ปัจจุบัน

**`MeterReading`** (`prisma/schema/meter.prisma`) — 1 แถวต่อ (ห้อง, ประเภท, เดือน) ที่ `isActive = true`; แก้แบบ append-only
(สร้างแถวใหม่ `referenceId` = แถวเดิม, ปิดแถวเดิม `isActive = false`) ประวัติจึงไม่หาย — ตรงกับ BR-56

**ไม่มี "เลขตั้งต้นของห้อง"** — `Room` ไม่มีฟิลด์เลขมิเตอร์ตอนตั้งห้อง เลขตั้งต้นคือ `prevReading` ของแถวแรกของห้อง/ประเภทนั้น

**เลขครั้งก่อนมาจาก browser ไม่ใช่ server:**

| จุด | สิ่งที่เกิด |
|---|---|
| `meter-record-page-client.tsx:108` | `prev = (แถวเดือนนี้).prevReading ?? (แถวเดือนก่อนล่าสุด).currReading ?? 0` |
| `meter-record-page-client.tsx:102,110-111` | ช่องเลขครั้งก่อนแก้ได้เมื่อ `isFirstRecord \|\| prev === 0` — **`isFirstRecord` = ทั้ง workspace ยังไม่มีแถวเลย** (ไม่ใช่ต่อห้อง) |
| `meterRecord.types.ts:124` | ช่องล็อก → ส่ง `room.prevWater` (ค่าที่คำนวณใน browser) |
| `meterRecordCreate.orchestrator.ts:76` | server เชื่อ `cmd.prevReading` ตรงๆ — ไม่ตรวจกับ `currReading` ของเดือนก่อน |

**ผล: เมื่อบันทึกเดือนแรกไปแล้ว (prev ≠ 0) ช่องเลขครั้งก่อนล็อกถาวร** แม้ยังไม่ออกบิล — บันทึกซ้ำได้แต่เลขเดือนนี้ (correction ตาม
`referenceId`, `:77`) — นี่คือ bug ที่เจอบน prod

### 2. แก้อะไรได้ ณ สถานะไหน (ก่อนแก้)

| สถานะของบิลห้องนั้นในเดือนนั้น | เลขเดือนนี้ | เลขครั้งก่อน | ที่ไหน / guard |
|---|---|---|---|
| ยังไม่มีบิล | ✅ บันทึกทับ | ❌ ล็อก (ยกเว้น workspace ว่าง หรือ prev = 0) | หน้า Meter |
| บิลร่าง (DRAFT) | ❌ | ❌ | `MeterEditableGuardService` ล็อกต่อห้อง; Edit Invoice ปฏิเสธบิลร่าง (`invoiceItemRevise.orchestrator.ts:41`) → ทางเดียวคือลบบิลร่าง/รอบ แล้วจดใหม่ (`draft-bill-delete-and-recreate.md` Rule G) — แต่จดใหม่ก็ยังแก้เลขครั้งก่อนไม่ได้ |
| เผยแพร่แล้ว ยังไม่จ่าย | ✅ | ✅ **อิสระ ไม่มี guard** | Edit Invoice (`EditInvoiceDialog.tsx`, `MeterInvoiceReviseStrategy` → `MeterReadingPublicService.reviseCorrection`) ต้องใส่เหตุผล |
| จ่ายแล้ว (PAID) | ❌ | ❌ | `InvoiceRevisionLockedError` (`:38`) |

### 3. Business Rules ที่เกี่ยว

- **BR-55** เดือนแรกกรอกเลขครั้งก่อนเอง เดือนถัดไประบบใช้เลขเดือนก่อนให้อัตโนมัติ — โค้ดตีความ "เดือนแรก" เป็นของทั้งหอ ไม่ใช่ของห้อง
- **BR-56** แก้ย้อนหลังได้ บันทึกว่าใคร เมื่อไร จากเลขอะไรเป็นเลขอะไร — **ไม่ครบ**: `AuditLog` ของ `MeterRecordCreate`
  (`meterRecordCreate.usecase.ts:26`) และ `InvoiceItemRevise` (`invoiceItemRevise.usecase.ts:47`) มี `before: null`,
  `MeterRecordReviseCorrection` เก็บแค่ `before: {sourceId}`
- **BR-57** แก้มิเตอร์หลังออกบิล บิลเดิมไม่เปลี่ยนเอง เจ้าของแก้บิลเอง (BR-62)
- **BR-62** หลังเผยแพร่แก้บิลได้พร้อมเหตุผล บิลที่จ่ายแล้วแก้ไม่ได้
- ไม่มีกติกาสำหรับเลขผิดในบิลที่จ่ายแล้ว
- `docs/business-rules.md` M8 อ้าง `MeterRecordSavedEvent` ซึ่งไม่มีในโค้ดแล้ว

### 4. สถานการณ์ที่เลขผิดแล้วติด

ห่วงโซ่: `prev(N)` ควรเท่ากับ `curr` ของเลขก่อนหน้า เสมอ (ยกเว้นเลขแรกของห้อง/ประเภท) — ถ้าห่วงขาด จะคิดหน่วยซ้ำหรือหายระหว่างสองเดือน

| # | สถานการณ์ | ก่อนแก้ | หลัง Phase 1 |
|---|---|---|---|
| S1 | เลขตั้งต้น (เดือนแรกของห้อง) ผิด, ยังไม่มีบิล | ❌ ล็อกหลังบันทึกครั้งแรก | ✅ แก้ที่หน้า Meter |
| S2 | ห้องที่เพิ่มทีหลัง (หอมีเลขแล้ว) | แก้ได้จนบันทึก แล้วล็อก | ✅ เหมือน S1 (นับต่อห้อง) |
| S3 | เลขเดือนนี้ผิด, ยังไม่มีบิล | ✅ แต่ `prev(N+1)` ที่จดแล้วไม่ตาม | ✅ + เลื่อน `prev` ของเลขถัดไปให้ |
| S4 | เลขผิด, มีบิลร่าง | ไม่มีคำบอกทาง | ✅ ข้อความในหน้า Meter: ลบบิลร่าง → แก้ → สร้างบิลใหม่ |
| S5 | เลขผิด, เผยแพร่ยังไม่จ่าย | แก้ได้ทั้งสองเลขอิสระ (ห่วงขาดได้) | ✅ Edit Invoice + guard ห่วงโซ่ + เลื่อน `prev` ถัดไป |
| S6 | เลขผิด, จ่ายแล้ว | ❌ | เจ้าของจัดการเอง (ดู "บิลที่จ่ายแล้ว") |
| S7 | server เชื่อ `prevReading` จาก client | ช่องโหว่ | ✅ server เป็นเจ้าของห่วงโซ่ |

## แนวทางแก้ไข — Phase 1 (build now)

หลัก: **ห่วงโซ่เป็นของ server** — `prev(N)` = `currReading` ของแถว active ล่าสุด**ก่อน** N ของห้อง/ประเภทนั้น ("เลขก่อนหน้า");
ไม่มีเลขก่อนหน้า = **เลขแรก** ของห้อง/ประเภท → ใช้เลขที่เจ้าของกรอก (เลขตั้งต้น)

### Backend — meter

**`MeterChainService`** (ใหม่ `server/meter/domain/services/meterChain.service.ts`, pure ไม่มี dependency)
- `resolvePrevReading(clientPrev, previous | null)` — ไม่มีเลขก่อนหน้า → คืน `clientPrev`; มี → ต้องเท่ากับ `previous.currReading`
  (เทียบที่ 2 ตำแหน่ง) ไม่งั้น `MeterPrevReadingMismatchError`; คืนค่าของ server
- `assertPrevChange(existingPrev, newPrev, previous | null)` (ทาง Edit Invoice) — เลขแรกแก้ได้อิสระ; ไม่ใช่เลขแรก → `newPrev` ต้องเท่า
  `existingPrev` (ไม่แก้) หรือ `previous.currReading` (ซ่อมห่วงที่ขาดอยู่แล้ว) ไม่งั้น `MeterPrevReadingLockedError`
- `cascade(newCurr, next | null, actorId)` — ไม่มีเลขถัดไป หรือ `next.prevReading` เท่ากับ `newCurr` อยู่แล้ว → `null`;
  `next.currReading < newCurr` → `MeterNextReadingBelowError`; นอกนั้นคืน props ของแถว correction ของเลขถัดไป
  (`prev = newCurr`, `curr`/`unitPrice`/เดือนเดิม, ยอดคำนวณใหม่ที่อัตราของเดือนนั้น, `reason = 'ปรับเลขครั้งก่อนตามเลขเดือนก่อน'`,
  `referenceId = next.id`)

**ตัวช่วยร่วม** (`server/meter/applications/meter-chain/`) — `planMeterCascades` (ตรวจ+สร้างแถวที่เลื่อน ยังไม่เขียน), `writeMeterCascades`
(`createManyMeterRecord` + `deactivateByIds` ครั้งเดียว จับคู่ด้วย `referenceId`), `meterCorrectionAudit` (รูป before/after ใน AuditLog) — ใช้ทั้งหน้า Meter และ Edit Invoice

**Repository** (`IMeterRecordRepository` + Prisma)
- ใหม่ `findChainNeighbours(workSpaceId, roomIds, cycleMonth, cycleYear)` → `Map<"roomId-type", {previous, next}>`
  2 query (`distinct [roomId, type]` เรียงเดือนลง/ขึ้น) ไม่ใช่ต่อห้อง — "เลขถัดไป" = แถว active แรก**หลัง** N (ไม่จำเป็นต้องเป็น N+1 พอดี)
- `findActiveByCycle` คืน `prevReading`/`currReading`/`totalAmount` เพิ่ม (ค่าเก่าสำหรับ audit)
- `findLiveById` คืน `prevReading`/`currReading`/`totalAmount` เพิ่ม

**`MeterEditableGuardService`** — เพิ่ม `findLockedRoomIds(workSpaceId, month, year)` (ใช้ query เดิม) สำหรับเช็คเดือนของเลขถัดไป

**`MeterRecordCreateOrchestrator`** (หน้า Meter)
1. guard เดิมทั้งหมด
2. `findChainNeighbours` → `prevReading` ของทุก command ผ่าน `resolvePrevReading` (ไม่ตรง → ปฏิเสธทั้ง batch)
3. (`curr ≥ prev` — zod ของ DTO ตรวจแล้ว และ prev ที่ผ่านข้อ 2 เท่ากับค่าที่ส่งมาเสมอ จึงไม่ต้องมี error ใหม่)
4. cascade (ตรวจก่อนเขียน): เลขถัดไปที่ต้องเลื่อน → ห้องที่มีบิล live ในเดือนของเลขถัดไป → `MeterLaterMonthBilledError` (ทั้ง batch ไม่ถูกเขียน)
5. สร้างแถวใหม่ + ปิดแถวเดิม (เดิม) แล้วเขียน correction ของเลขถัดไป (`createManyMeterRecord` + `deactivateByIds` ครั้งเดียว)
6. คืน `corrections[]` = `{meterReadingId, replacedId, roomId, type, cycleMonth, cycleYear, cascade, before: {prevReading, currReading, totalAmount}, after: {...}}`
   ของทุกแถวที่ถูกแทนที่และทุกแถวที่ถูกเลื่อน

**`MeterRecordCreateUseCase`** — เปิด Unit of Work (`PrismaUnitOfWorkFactory` + orchestrator factory แบบ `InvoiceItemReviseUseCase`)
ให้ข้อ 4-5 เป็น transaction เดียว; audit `before`/`after` = corrections, `result: {count, corrected}`

**`MeterRecordReviseCorrectionOrchestrator`** (ทาง Edit Invoice, อยู่ใน `tx` ของ billing อยู่แล้ว)
- `findChainNeighbours` ของแถวนั้น → `assertPrevChange`
- (`curr ≥ prev` ตรวจโดย zod ของ billing อยู่แล้ว)
- ตรวจ cascade ก่อน → `reviseCorrection` (เดิม) → เขียน cascade (`MeterLaterMonthBilledError` ถ้าเดือนของเลขถัดไปมีบิล live — รวมบิลร่าง) — ใช้ `tx` เดียวกับ billing
- คืน `{sourceId, amount, corrections}`; usecase log `before`/`after` จาก corrections แล้วคืน `{sourceId, amount}` ให้ billing เหมือนเดิม
- inject `MeterEditableGuardService(billingConfigPublicService())` ใน `meterReadingPublic.container.ts` (read นอก tx)

**Errors ใหม่** (`meter.error.ts` + `messages/key|locales/th/error/meter.ts`)

| class | code | ข้อความ (th) |
|---|---|---|
| `MeterPrevReadingMismatchError` (409) | `error.meter.prevReadingMismatch` | เลขครั้งก่อนไม่ตรงกับเลขล่าสุดในระบบ (อาจมีการแก้ไขจากหน้าอื่น) กรุณาโหลดหน้าใหม่แล้วบันทึกอีกครั้ง |
| `MeterPrevReadingLockedError` (400) | `error.meter.prevReadingLocked` | เลขครั้งก่อนมาจากเลขของเดือนก่อน แก้ได้ที่บิลหรือหน้ามิเตอร์ของเดือนก่อน |
| `MeterLaterMonthBilledError` (400) | `error.meter.laterMonthBilled` | เดือนถัดไปของห้องนี้ออกบิลแล้ว (รวมบิลร่าง) แก้เลขนี้ไม่ได้ เพราะเลขครั้งก่อนของเดือนถัดไปจะไม่ตรง ลบบิลร่างของเดือนถัดไปก่อน |
| `MeterNextReadingBelowError` (400) | `error.meter.nextReadingBelow` | เลขนี้มากกว่าเลขที่จดไว้ในเดือนถัดไป กรุณาตรวจเลขของเดือนถัดไป |

### Backend — billing

- `InvoiceItemReviseOrchestrator.execute` รับ callback `onLoaded(invoice)` (พารามิเตอร์ท้าย ไม่เปลี่ยน return เดิม) → usecase log
  `before = {invoiceId, grandTotal, items: รายการ active}` แทน `null`; error ใหม่ของ meter ผ่าน Public Service ขึ้นมาเอง (ไม่แก้ logic ของ billing)

### Frontend

- **หน้า Meter**
  - `getLatestPreviousRecord`/`getCurrentRecord` ดูเฉพาะแถว active
  - `isPrev*Editable` = ห้อง/ประเภทนี้ **ไม่มีเลขก่อนเดือนที่เลือก** (ต่อห้อง) — แทน `isFirstRecord || prev === 0`
  - เลขครั้งก่อนที่ล็อก = `currReading` ของเลขก่อนหน้า (ค่าที่ server จะ derive) ไม่ใช่ `prevReading` ของแถวเดือนนี้
  - `MeterRecordAlerts`: ห้องที่ล็อกด้วย**บิลร่าง** → "ห้อง X มีบิลร่างของเดือนนี้แล้ว ถ้าเลขผิด: ไปหน้าบิล → ลบบิลร่างของห้องนั้น → กลับมาแก้เลข → สร้างบิลใหม่";
    ล็อกด้วยบิลที่เผยแพร่แล้ว → "แก้เลขผ่าน 'แก้ไขบิล' ที่หน้าบิล"
- **Edit Invoice** — ช่องเลขครั้งก่อน `readOnly` (ไม่ใช่ `disabled` — react-hook-form ไม่ส่งค่าช่อง disabled) เมื่อไม่ใช่เลขแรก
  (`isFirstReading` คำนวณใน `BillingPageClient` จาก `meterRecords` ที่มีอยู่แล้ว) พร้อมข้อความ "มาจากเลขของเดือนก่อน"

### Permission / menu / migration / cache

- ไม่มี Feature/Menu/Permission ใหม่ (`add_meter`, `change_billing`, `delete_billing` เดิม)
- ไม่ต้อง migrate
- ไม่มี cache ใหม่ — ทุก read สดจาก DB (*replica อื่นเสิร์ฟค่าเก่า 5 นาที?* ไม่เกี่ยว เพราะไม่มี cache; หน้าเว็บเก่าถูกจับด้วย `MeterPrevReadingMismatchError`)

## บิลที่จ่ายแล้ว — เจ้าของจัดการเอง (ไม่สร้าง use case)

**ตรวจแล้ว: แอปมีรายการส่วนลด/ส่วนเพิ่มที่เจ้าของเพิ่มเองอยู่แล้ว**
- **บิลที่เผยแพร่แล้ว (ยังไม่จ่าย):** หน้าบิล → เมนูของห้อง → "แก้ไขบิล" → "เพิ่มรายการส่วนลด/ส่วนเพิ่ม" (ชื่อ, จำนวนเงิน, ส่วนลด/ส่วนเพิ่ม) + เหตุผล
  (`EditInvoiceDialog.tsx`, `AdjustmentInvoiceReviseStrategy.create`; permission `change_billing`) — มี "ค่าใช้จ่ายพิเศษ" แบบเดียวกันด้วย
- **บิลที่ยังไม่เผยแพร่ / ยังไม่ออก:** ตั้งค่า → "การจัดการส่วนลด/ส่วนเพิ่ม" (`/settings/adjustment`, permission `add_setting`) เลือกห้อง
  เดือนเริ่ม = เดือนสิ้นสุด = เดือนของบิลถัดไป — สร้างได้เมื่อเดือนนั้นยังไม่มีบิลที่เผยแพร่ (`AdjustmentEditableGuardService` ไม่นับรอบร่าง);
  ถ้าบิลร่างของเดือนนั้นมีอยู่แล้ว ต้องลบบิลร่างของห้องแล้วสร้างใหม่ ให้รายการเข้าไปในบิล (บิลร่าง = คำนวณจากต้นทางเสมอ)
- **บิลร่าง:** แก้ไขบิลไม่ได้ (ตั้งใจ — 29 Oct 2026) ใช้ทาง Settings ข้างบน

**สำคัญ — ต้องแยกว่าเลขไหนผิด ไม่งั้นชดเชยซ้ำ:**

| เลขที่ผิดในบิลที่จ่ายแล้ว | เกิดอะไรกับบิลถัดไปเอง | เจ้าของต้องทำ |
|---|---|---|
| **เลขเดือนนี้** (curr) | เลขครั้งก่อนของเดือนถัดไป = เลขที่ผิดนั้น (ห่วงโซ่) → หน่วยที่คิดเกิน/ขาดถูกหักกลับในเดือนถัดไปเองโดยอัตโนมัติ | **ห้ามเพิ่มส่วนลด/ส่วนเพิ่ม** (ไม่งั้นชดเชยสองครั้ง) — แจ้งผู้เช่าว่าหน่วยเดือนหน้าจะถูกปรับ; ถ้าอัตราสองเดือนต่างกัน เพิ่มส่วนต่าง = หน่วยที่ผิด × (อัตราเดือนที่ผิด − อัตราเดือนถัดไป) |
| **เลขตั้งต้น** (prev ของเดือนแรกของห้อง) | ไม่ชดเชยเอง (เลขเดือนนี้ถูก ห่วงโซ่ต่อไปถูก) | เพิ่ม **ส่วนลด** (prev ที่กรอกน้อยไป = คิดเกิน) หรือ **ส่วนเพิ่ม** (prev ที่กรอกมากไป = คิดขาด) = หน่วยที่ผิด × อัตราของเดือนนั้น ในบิลถัดไป ชื่อเช่น "ปรับยอดค่าไฟ ต.ค. 2569 (เลขตั้งต้นผิด)" |
| เลขครั้งก่อนของเดือนอื่น | = เลขเดือนนี้ของเดือนก่อน → เป็นกรณีแถวแรก | ตามแถวแรก |

ตัวอย่าง: ไฟ ต.ค. จดเดือนนี้ 150 (จริง 120) อัตรา 8 → ผู้เช่าจ่ายเกิน 30 หน่วย = 240 บาท; พ.ย. จดได้ 200 → ระบบคิด 200−150 = 50 หน่วย (จริง 80) → คืน 30 หน่วยเอง
ไม่ต้องเพิ่มส่วนลด

## Phase 2 — บันทึกไว้ ไม่ build ในงานนี้

### P2-A "ตั้งเลขตั้งต้นใหม่" (เปลี่ยนมิเตอร์ / มิเตอร์วนรอบ)

- เจ้าของเลือกห้อง+ประเภท → พิมพ์เลขตั้งต้นใหม่ (ไม่จำเป็นต้อง 0) → เลือกเหตุผล `METER_REPLACED` / `METER_ROLLOVER` → มีผลตั้งแต่เดือน E
- **ข้อมูล:** model ใหม่ใน `meter.prisma` `MeterBaseline {id, workSpaceId, roomId, type, cycleMonth, cycleYear (=E), startReading, reason, actorId, createdAt, deletedAt}`
  append-only, audit ผ่าน UseCase (mutation) เก็บค่าเดิม (เลขก่อนหน้าที่ถูกตัด) + ค่าใหม่
- **จุดที่เสียบกับ Phase 1 (จุดเดียว):** `findChainNeighbours` คืน `previous` เป็นค่าที่ "ล่าสุดก่อน N" ระหว่าง (ก) แถวมิเตอร์ active และ
  (ข) `MeterBaseline` ที่ `E ≤ N` — ถ้า baseline ใหม่กว่า (หรือเดือนเดียวกับ N) `previous.currReading = baseline.startReading`;
  `MeterChainService.resolvePrevReading`/`assertPrevChange`/`cascade` ไม่ต้องแก้เพราะรับ `previous`/`next` เป็น input อยู่แล้ว
  และ cascade ต้อง**หยุดที่ baseline**: `next` ที่อยู่เดือน ≥ E ของ baseline ที่ใหม่กว่า N ไม่ถูกเลื่อน (ใส่ใน `findChainNeighbours`: next = แถวแรกหลัง N
  ที่**ก่อน** baseline ถัดไป)
- หน้า Meter: เดือน ≥ E แสดงเลขครั้งก่อน = เลขตั้งต้นใหม่ + ป้าย "เปลี่ยนมิเตอร์"; เดือนที่เปลี่ยนกลางเดือน — เจ้าของจดเลขสุดท้ายของมิเตอร์เก่าเป็นเลขเดือน E−1 (หรือ
  ใส่หน่วยมิเตอร์เก่าที่ค้างเป็นค่าใช้จ่ายพิเศษ) — รายละเอียดออกแบบตอนทำ
- guard: ตั้ง baseline ไม่ได้ถ้าเดือน E ของห้องนั้นมีบิล live (เหมือนกติกาเดิม)
- ใช้แก้กรณีย้ายออก (P2-B) ได้ด้วย: ผู้เช่าใหม่เข้า → ตั้งเลขตั้งต้นใหม่ = เลขจริงวันเข้า

### P2-B ผู้เช่าย้ายออกหลังจ่ายบิลที่เลขผิด (ไม่มีบิลถัดไป)

ส่วนลด/ส่วนเพิ่ม (`Adjustment`) ผูกกับ**ห้อง** ไม่ใช่ผู้เช่า — ถ้าใส่ในบิลถัดไปจะไปตกที่ผู้เช่าคนใหม่ วิธีปัจจุบัน (เจ้าของทำเอง นอกระบบ):
1. คำนวณส่วนต่าง = หน่วยที่ผิด × อัตราของเดือนนั้น
2. คืนเงิน/เรียกเก็บกับผู้เช่าที่ย้ายออกโดยตรง (โอนคืน หรือหักจากเงินประกันที่เจ้าของถือเอง — ระบบไม่เก็บเงินประกัน)
3. **ถ้าเลขเดือนนี้ผิด:** ห่วงโซ่จะ "ชดเชย" ในบิลแรกของผู้เช่าใหม่ (ผิดคน) → เจ้าของต้องเพิ่มส่วนลด/ส่วนเพิ่มกลับทิศในบิลแรกของผู้เช่าใหม่
   ให้หักล้าง (คิดเกิน X บาทกับคนเก่า → บิลแรกของคนใหม่จะถูกลด X → เพิ่ม **ส่วนเพิ่ม** X) — หลัง P2-A ทำได้ตรงกว่า: ตั้งเลขตั้งต้นใหม่ = เลขจริงวันเข้า
4. บันทึกเหตุผลในชื่อรายการ เพื่อให้ตรวจย้อนได้

## Business Rules ที่เปลี่ยน/เพิ่ม (ร่างข้อความสำหรับเอกสาร BR)

| รหัส | สถานะ | ข้อความที่เสนอ |
|---|---|---|
| BR-55 | **แก้** | จดมิเตอร์เดือนละครั้งต่อห้อง เดือนแรกของ**แต่ละห้อง**ต้องกรอกเลขครั้งก่อนเอง (เลขที่จดไว้เดือนก่อน หรือเลขตอนผู้เช่าเข้า) และแก้ได้จนกว่าห้องนั้นจะออกบิล (หลังเผยแพร่แก้ผ่าน "แก้ไขบิล") เดือนถัดไปเลขครั้งก่อน = เลขเดือนก่อนเสมอ ระบบเติมให้และแก้ตรงๆ ไม่ได้ — ถ้าผิดให้แก้เลขของเดือนก่อน |
| BR-56 | **แก้** | แก้เลขมิเตอร์ย้อนหลังได้ ทุกครั้งที่แก้จะถูกบันทึกว่าใครแก้ เมื่อไร จากเลขอะไรเป็นเลขอะไร และยอดเงินก่อน/หลัง รวมถึงเลขของเดือนถัดไปที่ระบบปรับให้ ประวัตินี้ลบไม่ได้ |
| BR-57 | **แก้** | แก้เลขมิเตอร์หลังออกบิลแล้ว บิลเดิมไม่เปลี่ยนเอง เจ้าของต้องแก้บิลเอง (ดู BR-62) เพื่อไม่ให้ยอดที่ผู้เช่าเห็นไปแล้วเปลี่ยนโดยไม่รู้ตัว ห้องที่มีบิลร่าง ให้ลบบิลร่างของห้องนั้น แก้เลข แล้วสร้างบิลใหม่ |
| BR-58 | **ใหม่** | แก้เลขเดือนนี้แล้ว เลขครั้งก่อนของเดือนถัดไปที่ยังไม่ออกบิลจะเปลี่ยนตามให้อัตโนมัติ ถ้าเดือนถัดไปออกบิลแล้ว (รวมบิลร่าง) ระบบไม่ให้แก้ เพื่อไม่ให้คิดหน่วยซ้ำหรือหายระหว่างสองเดือน |
| BR-59 | **ใหม่** | เลขมิเตอร์ผิดในบิลที่จ่ายแล้ว บิลนั้นไม่เปลี่ยน ถ้าผิดที่เลขเดือนนี้ บิลเดือนถัดไปจะชดเชยหน่วยให้เองผ่านเลขครั้งก่อน (ไม่ต้องเพิ่มรายการ) ถ้าผิดที่เลขตั้งต้น เจ้าของเพิ่มส่วนลดหรือส่วนเพิ่มในบิลถัดไปเอง ผู้เช่าที่ย้ายออกแล้ว เจ้าของคืนหรือเก็บส่วนต่างกับผู้เช่าโดยตรง **(เปลี่ยนใน Phase 2: ตั้งเลขตั้งต้นใหม่ต่อห้องได้)** |
| BR-5x (Phase 2) | ร่าง | เปลี่ยนมิเตอร์หรือมิเตอร์วนรอบ เจ้าของตั้งเลขตั้งต้นใหม่ของห้องได้ พร้อมเหตุผล (เปลี่ยนมิเตอร์ / มิเตอร์วนรอบ) มีผลตั้งแต่เดือนที่เลือก และถูกบันทึกประวัติ — ปิดคำถามค้าง "เปลี่ยนมิเตอร์ใหม่หรือเลขวนกลับเป็น 0" |

`docs/business-rules.md` (เอกสารเทคนิค) — M3/M7/M8 อัปเดตตามโค้ดตอนจบงาน (M8 ตัด `MeterRecordSavedEvent` ที่ไม่มีแล้ว)

## Tests

### Business rule tests

**Rule A — เลขครั้งก่อนของเลขที่ไม่ใช่เลขแรก = เลขก่อนหน้า (server เป็นเจ้าของ)**
- `meterChain.service.spec.ts`: `it('returns the previous reading current value as the prevReading')`, `it('rejects a client prevReading that differs from the previous reading')`,
  `it('accepts the owner-entered prevReading when the room and type has no earlier reading')`
- `meterRecordCreate.orchestrator.spec.ts`: `it('Rule A: saves the server-derived prevReading for a room that has an earlier reading')`,
  `it('Rule A: rejects the whole batch when one prevReading does not match the earlier reading')`,
  `it('Rule A: treats a room added later as a first reading even when the workspace has other readings')`

**Rule B — เลขตั้งต้นแก้ได้จนกว่าจะออกบิล**
- `it('Rule B: replaces the first reading prevReading when the room has no live invoice')`
- (เดิม) ห้องที่มีบิล live ปฏิเสธ

**Rule C — แก้เลขเดือนนี้ เลขครั้งก่อนของเลขถัดไปตามมา**
- service: `it('moves the next reading prevReading to the corrected current reading')`, `it('recomputes the next reading amount at its own unit price')`,
  `it('returns nothing when the next prevReading already matches')`, `it('rejects when the next current reading is below the corrected current reading')`
- orchestrator: `it('Rule C: writes a correction for the next reading when its month has no live invoice')`,
  `it('Rule C: rejects with MeterLaterMonthBilledError and writes nothing when the next reading month has a live invoice')`

**Rule D — Edit Invoice ไม่ทำให้ห่วงขาด** (`meterRecordReviseCorrection.orchestrator.spec.ts`)
- `it('Rule D: rejects a prevReading change on a reading that is not the first of its room and type')`
- `it('Rule D: allows a prevReading change on the first reading of a room and type')`
- `it('Rule D: allows setting a non-first prevReading back to the earlier reading current value')`
- `it('Rule D: cascades a current reading change to the next unbilled reading')`
- `it('Rule D: rejects a current reading change when the next reading month has a live invoice')`

**Rule E — ทุกการแก้ log ค่าเก่าและค่าใหม่**
- `meterRecordCreate.usecase.spec.ts`: `it('Rule E: logs before and after readings and amounts for replaced and cascaded readings')`
- `meterRecordReviseCorrection.usecase.spec.ts`: `it('Rule E: logs the old and new readings and amounts, including the cascade')`
- `invoiceItemRevise.usecase.spec.ts`: `it('Rule E: logs the invoice items before the revision')`

### Wiring/plumbing tests

- `meterChainNeighbours.int-spec.ts` (DB dev, rollback): `findChainNeighbours` คืนเลขก่อนหน้า/ถัดไปที่ active ข้ามปี ข้ามแถว inactive/ลบ/ห้องอื่น ไม่รวมเดือน N
- `meterRecord.prisma.repository.spec.ts`: query ของ `findChainNeighbours` (where/orderBy/distinct) และ `findLiveById` คืนค่าเดิม
- `MeterRecordCreateUseCase` รันใน Unit of Work (factory ได้ `tx`) — atomic ของแถวเดือนนี้ + แถวที่เลื่อนมาจาก `$transaction` เดียว
- `MeterRecordReviseCorrectionUseCase` คืน `{sourceId, amount}` ให้ billing เหมือนเดิม
- component `meter-record-page-client.spec.tsx`: ช่องเลขครั้งก่อนเปิดต่อห้อง (ห้องใหม่ในหอที่มีเลขแล้ว), ล็อกเมื่อมีเลขเดือนก่อน; ข้อความบอกทางห้องที่ล็อกด้วยบิลร่าง
- component `EditInvoiceDialog.spec.tsx`: ช่องเลขครั้งก่อน disabled เมื่อ `isFirstReading = false`

### E2E (prod-like) — `e2e/prodlike/meterCorrection.e2e-spec.ts`

ใช้ workspace **"E2E Billing"** เดิม + `resetBillingWorkspace` (cutoff วันที่ 1, น้ำ 20, ไฟ 8, ค่าเช่า 3,000, ส่วนกลาง 100) — project `prodlike` ไม่รัน
`billing.e2e-spec.ts` จึงไม่ชนกัน (E2E รันครั้งละชุดเดียว); ห้อง `E2E-B1`; เดือน N = เดือนก่อน, N+1 = เดือนนี้ (เปิดทั้งคู่); test ต่อกันแบบ serial

1. **เลขตั้งต้นผิด → แก้ก่อนออกบิล → ยอดถูก:** N น้ำ 0→10, ไฟ prev 10 (ผิด) → 50 บันทึก → reload (อาจข้าม replica) ช่องไฟครั้งก่อนยังแก้ได้ → แก้เป็น 0
   → บันทึก → สร้างบิล N ของ E2E-B1 → ยอด 3000 + 200 + 400 + 100 = **3,700**
2. **(case 3) ห่วงโซ่:** N+1 ไฟครั้งก่อนแสดง 50 แก้ไม่ได้ → จด น้ำ 15, ไฟ 90 → บันทึกสำเร็จ
3. **(case 2) เลขเดือนนี้ผิดบนบิลเผยแพร่ → Edit Invoice → ยอดถูก:** เผยแพร่บิล N → แก้ไขบิล ไฟ 50 → 60 + เหตุผล → ยอด **3,780**;
   N+1 หน้า Meter ไฟครั้งก่อนเป็น **60** (เลื่อนตาม)
4. **(case 5) ล็อกเมื่อเดือนถัดไปออกบิลแล้ว:** สร้างบิล N+1 (ร่าง) → แก้ไขบิล N ไฟ 60 → 55 → ข้อความ "เดือนถัดไป…ออกบิลแล้ว" และยอด N ยังเป็น 3,780;
   หน้า Meter N+1 แสดงข้อความบอกทางของบิลร่าง
5. **(case 6) Audit:** `AuditLog` (`MeterRecordCreate` หลังเวลาเริ่ม test) มี `before.prevReading = 10` / `after.prevReading = 0` ของ E2E-B1;
   `MeterRecordReviseCorrection` มี `before.currReading = 50` / `after.currReading = 60` และ cascade ของ N+1 (`prevReading 50 → 60`)

## Verification

1. `pnpm lint`
2. `pnpm exec tsc --noEmit`
3. `pnpm test`
4. `pnpm test:int`
5. `pnpm build` (แล้ว `git checkout -- next-env.d.ts`)
6. `caffeinate -i make e2e-prodlike` — รวม `meterCorrection.e2e-spec.ts`
7. Manual บน staging → prod smoke: ทำซ้ำสถานการณ์ที่เจอ (เลขครั้งก่อนผิดเดือนแรก) → แก้ได้ → ยอดถูก; ดู Audit trail ค่าเก่า/ใหม่

**ข้อมูลบน prod ที่ผิดอยู่แล้ว:** หลัง deploy เจ้าของแก้เองตามสถานะบิล (ตารางด้านบน) — ไม่มีสคริปต์ข้อมูล; ถ้ามีห่วงที่ขาดอยู่แล้ว (prev ≠ เลขก่อนหน้า)
หน้า Meter จะแสดงค่าที่ server derive และ Edit Invoice ยอมให้ตั้งกลับเป็นค่านั้น (Rule D)
