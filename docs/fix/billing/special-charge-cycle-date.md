# ค่าใช้จ่ายพิเศษที่ยกมา/เพิ่มผ่าน Edit Invoice หายเมื่อลบบิลร่างแล้วสร้างใหม่

> **สถานะ:** ✅ Implemented (30 ต.ค. 2569, branch `fix/billing-rate-change-flow` — แก้ก่อน commit ตามที่ผู้ใช้สั่ง เพราะปุ่ม "สร้างบิลร่างใหม่"
> ของ `docs/fix/billing/rate-change-flow.md` ทำให้ลบ+สร้างใหม่บ่อยขึ้น) — เกณฑ์ข้อ 1 (ผู้เช่าถูกเก็บเงินขาด) → launch blocker
> ต้องรัน backfill `prisma/fix-special-charge-cycle-date.ts` กับ DB ที่มีข้อมูลแล้ว (ดู "Backfill")

## บริบท/ปัญหา

### ทำไม "Edit Invoice เขียนกลับแหล่งข้อมูล → ลบแล้วสร้างใหม่ได้กลับมาครบ" ไม่จริงสำหรับ special charge

แผน `docs/fix/billing/draft-bill-delete-and-recreate.md` (บรรทัด 47–48) อ้างว่าทุก strategy ของ Edit Invoice เขียนกลับแหล่งข้อมูล จึงสร้างใหม่ได้ค่าที่แก้กลับมา —
การ **เขียนกลับ** จริง แต่ special charge ต้อง **ถูกอ่านกลับ** ด้วย และสองฝั่งใช้นิยาม "เดือนของค่าใช้จ่าย" คนละแบบ:

- **ฝั่งอ่าน (generation):** `InvoiceBatchCreateOrchestrator` (`invoiceBatchCreate.orchestrator.ts:57-61`) เรียก `fetchGenerationData` ด้วย
  `calendarMonthPeriod(cycleMonth, cycleYear)` = เดือนปฏิทิน → special charge ถูกเลือกด้วย `occurredAt ∈ [วันที่ 1, วันที่ 1 เดือนถัดไป)`
  (`billingCycle.prisma.repository.ts:67-69`) — preview, การตรวจบิลเก่า และ regenerate ใช้ช่วงเดียวกัน
- **ฝั่งเขียน — แถวที่เพิ่มผ่าน Edit Invoice:** `SpecialChargeInvoiceReviseStrategy.create` ส่ง `ctx.cycleStartDate` → `createForInvoice` เขียน
  `occurredAt = cycle.startDate` (`specialCharge.prisma.repository.ts` เดิม)
- **ฝั่งเขียน — แถวที่ยกมา (defer จากงวดก่อน):** `persistDeferredCarryOvers` เขียน `occurredAt = cycleStartDate` (`billingCycle.prisma.repository.ts` เดิม)
  และ `fetchDeferredSpecialCharges` ไม่หยิบแถว defer เดิมซ้ำอีกเมื่อมีแถวยกมาอ้างถึงแล้ว
- **`cycle.startDate`** = วันถัดจากวันตัดรอบของเดือนก่อน (`BillingPeriodCalculationService.compute`) — ตัดรอบได้ 25–31 (`billingConfig.dto.ts:15-16`)
  รอบ ต.ค. ที่ตัดรอบวันที่ 25 เริ่ม **26 ก.ย.** → อยู่นอกเดือนปฏิทิน ต.ค.

ผล: ลบบิลร่าง → สร้างใหม่ → generation ของ ต.ค. ไม่เจอแถวที่ลงวันที่ 26 ก.ย. และแถว defer เดิมก็ถือว่ายกไปแล้ว → **ค่าหายจากบิลเงียบๆ** (ผู้เช่าถูกเก็บขาด)
ส่วนการ **แก้ยอด** special charge ที่ลงวันที่ในเดือนอยู่แล้ว (`reviseCorrection` คัดลอก `occurredAt` เดิม) ไม่หาย — แต่ถ้าแก้แถวที่ยกมา/เพิ่มผ่านบิล วันที่ผิดก็ถูกคัดลอกต่อ

### ตรวจทุกประเภทรายการ (Edit Invoice: เพิ่ม/แก้ → ลบบิลร่าง → สร้างใหม่)

| ประเภท | เพิ่มผ่าน Edit Invoice | แก้ยอดผ่าน Edit Invoice | ผล (ก่อนแก้) |
|---|---|---|---|
| SPECIAL_CHARGE | `occurredAt = cycle.startDate` | คัดลอก `occurredAt` เดิม | **หาย** เมื่อเพิ่มผ่านบิล / ยกมา / แก้แถวที่ยกมา — แก้ใน doc นี้ |
| ADJUSTMENT | `startMonth = endMonth = cycleMonth` ของบิล (`adjustment.prisma.repository.ts` `createForInvoice`) | คัดลอกช่วงเดือนเดิม | ไม่หาย — generation เลือกด้วย `"YYYY-MM"` ของรอบตรงๆ |
| SUBSCRIPTION | แถวใหม่ไม่มีวันที่ (recurring) | เวอร์ชันใหม่ไม่มีวันที่ | ไม่หาย — generation เลือกทุกแถว active |
| UTILITY | meter `createForInvoice` ด้วย `cycleMonth/cycleYear` ของบิล | `reviseCorrection` คัดลอก `cycleMonth/cycleYear` เดิม | ไม่หาย — `findByCycle` ตามเดือนรอบ |
| BASE_RENT | แก้/เพิ่มผ่าน Edit Invoice ไม่ได้ (ไม่มี strategy → `InvoiceItemReviseUnsupportedCategoryError`) | — | ไม่มีช่องให้หาย — มาจาก `Room.baseRent` ทุกครั้ง |
| COMMON_EXPENSE | แก้/เพิ่มผ่าน Edit Invoice ไม่ได้ (เหมือนกัน) | — | ไม่มีช่องให้หาย — มาจากค่าส่วนกลางในหน้าตั้งค่า |

ยืนยันด้วย int-spec ที่ยิง orchestrator จริง (ด้านล่าง): ก่อนแก้ SC-1, SC-3, SC-4 fail ส่วนอีก 7 ข้อผ่าน

### การตรวจบิลเก่า (rate-change-flow Rule E)

ตอน implement รอบแรกของ rate-change-flow ใส่ข้อยกเว้นใน `InvoiceStaleDraftFinder.expectedFor`: คง special charge ที่อยู่บนบิลร่างไว้ถ้า source ยัง active
(`findLiveIds`) เพื่อไม่ให้บิลถูกนับว่าเก่าแค่เพราะคำนวณใหม่ไม่เจอ — ปิดได้แค่เส้นทาง "สร้างบิลร่างใหม่" และทำให้การตรวจไม่ตรงกับสิ่งที่ "ลบแล้วสร้างใหม่" จะได้
หลังแก้ต้นเหตุ คำนวณใหม่เจอแถวเหล่านี้เอง → **ถอดข้อยกเว้นออก** การตรวจ = ผลของ generation เป๊ะๆ (เหลือแค่การตัดรายการที่เจ้าของลบออกจากบิลนี้)

## แนวทางแก้ไข

### Backend — billing

- **`domain/services/specialChargeDate.policy.ts`** (ใหม่): `specialChargeDateOfCycle(cycleMonth, cycleYear)` = **เที่ยงวัน UTC ของวันที่ 1** ของเดือนรอบ
  - เป็นวันที่ 1 ทั้งบน server (production เป็น UTC — `deploy/cron/crontab`) และเวลาไทย → อยู่ใน `calendarMonthPeriod` ไม่ว่า server ตั้ง TZ ไหน
  - อยู่ในช่วง `[startDate, endDate)` ของรอบเดียวกัน → lock check ของหน้าตั้งค่า (`findCycleContainingDate`) ให้ผลเหมือนเดิม
- **`SpecialChargeInvoiceReviseStrategy.create`**: `occurredAt: specialChargeDateOfCycle(...ctx.cycleMonth)`; `ISpecialChargeRepository.createForInvoice` รับ `occurredAt`
  แทน `cycleStartDate`
- **`BillingCyclePrismaRepository.persistInvoicesBatch`**: รับ `chargeDate` แทน `cycleStartDate` — `persistGeneration`, `appendInvoicesToCycle`,
  `replaceDraftInvoices` ส่ง `specialChargeDateOfCycle(cycleMonth, cycleYear)` ของรอบ (select `cycleMonth/cycleYear` แทน `startDate`)
- **`cycleStartDate` ไม่มีใครใช้แล้ว** → ลบออกจาก `CreateContext`, `findCycleInfoByInvoiceId` และ `InvoiceItemReviseOrchestrator`
- **`InvoiceStaleDraftFinder.expectedFor`** ถอดพารามิเตอร์ `liveSpecialChargeIds`; `InvoiceStaleDraftCheck` ไม่รับ special charge repository แล้ว;
  ลบ `ISpecialChargeRepository.findLiveIds` (ไม่มีผู้ใช้อื่น)

### Backfill — `prisma/fix-special-charge-cycle-date.ts`

- แถว special charge ที่ active และอยู่บนบิล (รวมบิลร่างที่ลบแล้ว — ค่าที่หายไปแล้วต้องกลับมาตอนสร้างใหม่) แต่ `occurredAt` อยู่นอกเดือนของบิลนั้น
  (ตรวจทั้ง UTC และเวลาไทย) → ย้ายไป `specialChargeDateOfCycle` ของเดือนบิล
- ไม่แตะแถวที่วันที่อยู่ในเดือนแล้ว (วันที่ที่เจ้าของเลือกเอง), แถวที่ไม่อยู่บนบิลไหน, และ **ไม่เดา** แถวที่อยู่บนบิลหลายเดือน (พิมพ์ id ให้ดูเอง)
- ตรรกะแยกเป็น pure function `prisma/specialChargeCycleDate.ts` (มี spec); dry run เป็นค่าเริ่มต้น, `--apply` แก้จริง; รันซ้ำได้
- รันได้ทั้งก่อน/หลัง deploy (โค้ดเดิมก็อ่านวันที่ใหม่ถูก) — **แนะนำรันก่อน deploy** เพราะโค้ดใหม่ถอดข้อยกเว้นของการตรวจบิลเก่าแล้ว: ถ้า deploy ก่อน backfill
  บิลร่างที่มีแถววันที่เก่าจะถูกนับว่าเก่า และ "สร้างบิลร่างใหม่" จะตัดค่านั้นทิ้ง
- dev DB (30 ต.ค. 2569): dry run = 0 แถว (ไม่มีแถวที่ยกมา/เพิ่มผ่านบิล)

## Tests

### Business rule tests

- **Rule SC-A — วันที่ของแถวที่ระบบสร้างให้รอบอยู่ในเดือนที่ generation อ่าน** (`specialChargeDate.policy.spec.ts`)
  - `it('Rule SC-A: falls inside the calendar month that generation reads for the cycle')`
  - `it('Rule SC-A: is day 1 of the cycle month both on the server (UTC) and in Thai time')`
  - `it('Rule SC-A: stays inside the cycle window that locks the charge once the bill is published (cut-off day 25)')`
- **Rule SC-B — เพิ่มผ่าน Edit Invoice ลงวันที่ในเดือนรอบ** (`specialChargeRevise.strategy.spec.ts`)
- **Rule SC-C — แถวที่ยกมาลงวันที่ในเดือนรอบ** (`billingCycle.deferredCarryOver.spec.ts` — `persistGeneration` และ `appendInvoicesToCycle`)
- **Rule SC-D — บิลเก่า = ต่างจากที่สร้างใหม่จะได้เป๊ะๆ** (`invoiceStaleDraft.service.spec.ts`)
  - ไม่นับว่าเก่าเมื่อคำนวณใหม่เจอ special charge; นับว่าเก่าเมื่อสร้างใหม่จะทำให้ special charge หาย (ไม่มีข้อยกเว้นซ่อนไว้)
- **ต่อประเภท: เพิ่ม/แก้บนบิลร่าง → ลบบิลร่าง → สร้างใหม่ → ยอดยังอยู่ และไม่ถูกนับว่าเก่า (ทั้งก่อนลบและหลังสร้างใหม่)**
  — **แทนที่แล้ว (29 ต.ค. 2569):** Edit Invoice ใช้กับบิลร่างไม่ได้ → spec นี้กลายเป็น `draftFreshFromSource.int-spec.ts` (แก้ต้นทางแล้วสร้างใหม่) ดู
  `docs/fix/billing/draft-removals-and-charge-month.md` — การลงวันที่ในเดือนรอบยังจำเป็นสำหรับแถวที่ยกมา และที่เพิ่มผ่าน Edit Invoice บนบิลที่เผยแพร่แล้ว
  (`server/billing/infrastructure/prisma/draftRecreateKeepsEdits.int-spec.ts` — DB dev, rollback ทุกข้อ, orchestrator จริงทั้ง Edit Invoice / ลบบิลร่าง /
  สร้างบิล / ตรวจบิลเก่า, รอบ ต.ค. 2032 เริ่ม 26 ก.ย.; meter และห้องเป็นของ domain อื่นจึงจำลองในหน่วยความจำ)
  - SC-1 เพิ่ม special charge · SC-2 แก้ยอด special charge · SC-3 special charge ที่ยกมา (อยู่บนบิลครั้งเดียว) · SC-4 แก้ยอดแถวที่ยกมา
  - ADJ-1 เพิ่มส่วนลด · ADJ-2 แก้ยอดค่าปรับ · SUB-1 เพิ่มค่าบริการ · SUB-2 แก้ยอดค่าบริการ · UTIL-1 แก้เลขมิเตอร์ · UTIL-2 เพิ่มเลขมิเตอร์
  - BASE_RENT / COMMON_EXPENSE: เพิ่ม/แก้ผ่าน Edit Invoice ไม่ได้ (ไม่มีกรณีให้ test)
- **Rule SC-E — backfill** (`prisma/specialChargeCycleDate.spec.ts`): ย้ายแถวที่ลงวันที่เริ่มรอบไปเดือนบิล, รวมแถวที่อยู่บนบิลร่างที่ลบแล้ว, ไม่แตะแถวที่อยู่ในเดือนแล้ว,
  ย้ายแถวที่อยู่ในเดือนแค่เขตเวลาเดียว, ไม่เดาแถวที่อยู่บนบิลหลายเดือน, รันซ้ำไม่เจออะไร

### Wiring/plumbing tests

- `invoiceItemRevise.orchestrator.spec.ts` — ส่ง `cycleMonth` ต่อให้ strategy (ไม่มี `cycleStartDate` แล้ว)
- `invoiceStaleDraftCheck.service.spec.ts` — ประกอบโดยไม่มี special charge repository
- `specialCharge.prisma.repository.spec.ts` — `createForInvoice` เขียน `occurredAt` ที่ส่งมา

## เจอระหว่าง trace — ต้องให้ผู้ใช้ตัดสินใจ

> แก้ทั้งสองข้อแล้วใน `docs/fix/billing/draft-removals-and-charge-month.md` (29 ต.ค. 2569)

1. **"ลบรายการออกจากบิลนี้" กลับมาเมื่อลบบิลร่างแล้วสร้างใหม่ (ผู้เช่าถูกเก็บเกิน — เกณฑ์ข้อ 1):** การลบรายการผ่าน Edit Invoice ของ BASE_RENT, COMMON_EXPENSE,
   UTILITY และ SUBSCRIPTION (`removeFromBill` ค่าเริ่มต้น) เป็นของบิลนี้บิลเดียว ไม่เขียนกลับแหล่งข้อมูล (`invoiceItemRevise.orchestrator.ts` delete op —
   ไม่มี `deactivateSource` หรือ `roomSubscription.prisma.repository.ts` `deactivateSource` ที่ return ทันทีเมื่อไม่ใช่ `cancelSubscription`) และ special charge ที่
   **เลื่อนไปงวดถัดไป** (`defer`) แล้วลบบิลร่างของเดือนเดียวกันทิ้ง → สร้างใหม่ยกกลับเข้าเดือนเดิม (`fetchDeferredSpecialCharges` ไม่ดูเดือน) — "สร้างบิลร่างใหม่"
   ของ rate-change-flow คงการลบไว้แล้ว (ยกแถว `isActive=false` ไปบิลใหม่) เหลือเส้นทาง "ลบบิลร่าง → สร้าง Invoice"
2. **ค่าใช้จ่ายพิเศษที่ลงวันที่หลังวันตัดรอบ (เช่น 28 ก.ย.) หลังบิล ก.ย. เผยแพร่แล้ว ไม่ถูกเก็บเลย (ผู้เช่าถูกเก็บขาด — เกณฑ์ข้อ 1):** หน้าตั้งค่าล็อกตามช่วงรอบ
   (`specialChargeEditableGuard` → `findCycleContainingDate`: 28 ก.ย. อยู่ในรอบ ต.ค. 26 ก.ย.–25 ต.ค. ซึ่งยังไม่ล็อก → สร้างได้) แต่ generation อ่านตามเดือนปฏิทิน
   (28 ก.ย. = บิล ก.ย. ซึ่งออกไปแล้ว; บิล ต.ค. ไม่อ่าน) — สองฝั่งต้องใช้นิยามเดียวกัน (เลือก: ล็อก/อ่านตามเดือนปฏิทินทั้งคู่ หรือตามช่วงรอบทั้งคู่)

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build` (แล้ว `git checkout -- next-env.d.ts`), E2E billing / rateChange / meter-record
- Manual: เลื่อน special charge เดือนก่อน (defer) → สร้างบิลเดือนนี้ → ลบบิลร่าง → สร้างใหม่ → ค่ายังอยู่และไม่มีแถบ "บิลร่างนี้ใช้ข้อมูลเก่า";
  เพิ่ม special charge ผ่าน Edit Invoice แล้วทำแบบเดียวกัน
- Production: `pnpm exec tsx prisma/fix-special-charge-cycle-date.ts` (dry run) → ตรวจรายการ → `--apply` ก่อน deploy

**ผล (30 ต.ค. 2569):** `pnpm lint` ✅ · `tsc --noEmit` ✅ · `pnpm test` ✅ 537 files / 3034 tests · `pnpm test:int` ✅ 29 files / 126 tests
(`draftRecreateKeepsEdits.int-spec.ts` 10/10 — ก่อนแก้ SC-1/SC-3/SC-4 fail) · `pnpm build` ✅ · E2E `rateChange` ✅ 6/6, `billing` ✅ 9/9,
`meter-record` ✅ 10 passed / 1 skipped (skip ตามเงื่อนไขเดิม)
