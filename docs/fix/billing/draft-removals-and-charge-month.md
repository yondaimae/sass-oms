# บิลร่าง = คำนวณใหม่จากข้อมูลต้นทางเสมอ + ค่าใช้จ่ายพิเศษใช้เดือนปฏิทินทั้งล็อกและการอ่าน

> **สถานะ:** ✅ Implemented (29 ต.ค. 2569, branch `fix/billing-rate-change-flow`) — รอผลตรวจ production ก่อนตัดสินเรื่องสคริปต์ (ดู "ข้อมูลเดิม")
> ทั้งสองข้อเข้าเกณฑ์ข้อ 1 (เงินผิด) — เจอระหว่างงาน `docs/fix/billing/special-charge-cycle-date.md`
> หลัง branch นี้ merge โมดูล billing **freeze จนถึง launch** — finding ใหม่ลง After Launch ยกเว้นเงินผิดที่เจอระหว่างเล่นตาม play-test guide

## กติกา (ผู้ใช้กำหนด 29 ต.ค. 2569)

**ก่อนเผยแพร่ แก้ที่ต้นทางแล้วสร้างบิลใหม่ — หลังเผยแพร่ แก้ที่บิลพร้อมเหตุผล**

- Edit Invoice ใช้กับบิล DRAFT ไม่ได้ (ซ่อนใน UI + server ปฏิเสธ) — เจ้าของแก้ต้นทาง (ค่าเช่าห้อง, เลขมิเตอร์, ค่าตั้ง, ส่วนลด/ค่าปรับ,
  ค่าใช้จ่ายพิเศษ) แล้วลบบิลร่างของห้องนั้นและสร้างใหม่ (มีอยู่แล้ว)
- ไม่เก็บค่าส่วนกลางห้องเดียว → เพิ่มส่วนลด (adjustment) ให้ห้องนั้น — เป็นข้อมูลต้นทาง สร้างใหม่ก็ยังอยู่
- Edit Invoice บนบิล PUBLISHED คงเดิม
- **บิลร่างต้องเท่ากับการคำนวณใหม่จากต้นทางเสมอ** — ถอดกลไกยกแถว `isActive=false` ไปบิลใหม่ และการตัดรายการ "ลบออกจากบิลนี้" ในตัวตรวจบิลเก่า
- แผนแรก (ตาราง `InvoiceLineRemoval` เก็บ "ลบออกจากบิลของห้องนี้เดือนนี้" ด้วย key ที่คงที่ข้ามเวอร์ชันของต้นทาง) **ไม่อนุมัติ** — ซับซ้อนเกินกว่าปัญหา

## บริบท/ปัญหา

### A1. "ลบรายการออกจากบิลนี้" กลับมาเมื่อลบบิลร่างแล้วสร้างใหม่ (ผู้เช่าถูกเก็บเกิน)

- Edit Invoice op `delete` (`invoiceItemRevise.orchestrator.ts:72-81`) ปิดต้นทางเฉพาะ category ที่ strategy มี `deactivateSource` แล้ว `reviseItems`
  แค่ตั้ง `isActive=false` ให้แถวบนบิล (`invoice.prisma.repository.ts` ~237-242)
  - BASE_RENT / COMMON_EXPENSE ไม่มี strategy (`invoice.container.ts:158-161`), UTILITY ไม่มี `deactivateSource`,
    SUBSCRIPTION `removeFromBill` return ทันที (`roomSubscription.prisma.repository.ts:318-321`)
  - ต้นทางยัง active → ลบบิลร่าง → สร้างใหม่ → รายการกลับมา
- "สร้างบิลร่างใหม่" กันไว้ด้วยการยกแถว inactive ไปบิลใหม่ (`billingCycle.prisma.repository.ts:210-229`) + `InvoiceStaleDraftFinder.expectedFor`
  ตัดตาม `sourceId` (`invoiceStaleDraft.service.ts:22-33`) — พังเมื่อต้นทางมีเวอร์ชันใหม่ (reprice ค่าน้ำ/ไฟ, แก้ค่าส่วนกลาง/ค่าบริการในหน้าตั้งค่า = id ใหม่)
- **ต้นเหตุจริง:** บิลร่างรับการแก้ที่ไม่มีต้นทางรองรับ ทั้งที่บิลร่างถูกลบ/สร้างใหม่จากต้นทางได้ตลอด → แก้ด้วยการไม่รับการแก้บนบิลร่าง

### A2. เลื่อนค่าใช้จ่ายพิเศษไปงวดหน้า แล้วสร้างบิลเดือนเดิมใหม่ ยกกลับเข้าเดือนเดิม

- `fetchDeferredSpecialCharges` (`billingCycle.prisma.repository.ts:626-650`, where บรรทัด 638) หยิบแถว defer ที่ยังไม่ถูกยก **โดยไม่ดูเดือน**
- หลัง A1 การเลื่อนเกิดได้เฉพาะบนบิลที่เผยแพร่แล้ว (สร้างใหม่ไม่ได้) จึงเกิดยากขึ้นมาก แต่กติกา "ยกได้เฉพาะเดือนหลังวันที่ของตัวเอง" ยังกันไว้ตรงๆ

### B. ค่าใช้จ่ายพิเศษที่ลงวันที่หลังวันตัดรอบ หลังบิลเดือนนั้นเผยแพร่แล้ว ไม่ถูกเก็บเลย (ผู้เช่าถูกเก็บขาด)

- **ล็อก:** `SpecialChargeEditableGuardService.isLocked` (`specialChargeEditableGuard.service.ts:12-15`) → `findCycleContainingDate`
  (`billingCycle.prisma.repository.ts:428-434`) = รอบที่ล็อกแล้วซึ่ง `startDate ≤ วันที่ < endDate` (ช่วงรอบ)
- **อ่าน:** preview / batch create / regenerate / ตรวจบิลเก่า ใช้ `calendarMonthPeriod` (เดือนปฏิทิน — `billingCycle.repository.ts:81-83`)
- ตัดรอบวันที่ 25: บิล ก.ย. เผยแพร่แล้ว → เพิ่มค่าซ่อมวันที่ 28 ก.ย. → ล็อกดูรอบ ต.ค. (26 ก.ย.–25 ต.ค. ยังไม่ล็อก) → รับ → generation ของ ต.ค. ไม่อ่าน
  28 ก.ย. → ไม่ถูกเก็บ และหน้าตั้งค่าแสดงว่ายังแก้ได้

## แนวทางแก้ไข

### Backend — billing

**A1 — ปิด Edit Invoice บนบิลร่าง**
- `InvoiceItemReviseOrchestrator.execute`: `invoice.status === 'DRAFT'` → throw `InvoiceDraftRevisionNotAllowedError`
  (`error.billing.invoiceDraftRevisionNotAllowed`, 400) ก่อนแตะต้นทางใดๆ — PAID ยังเป็น `InvoiceRevisionLockedError` เหมือนเดิม
- ข้อความ: "บิลร่างแก้ไขที่บิลไม่ได้ — แก้ข้อมูลต้นทาง (ค่าเช่า มิเตอร์ ค่าตั้ง ส่วนลด ค่าใช้จ่ายพิเศษ) แล้วลบบิลร่างของห้องนี้และสร้างใหม่"
- `InvoiceStaleDraftFinder`: ลบ `expectedFor` — `isStale(draft, computed)` เทียบกับการคำนวณใหม่ตรงๆ; `InvoiceStaleDraftCheck` ส่ง `computed` เป็น `expected`
- `replaceDraftInvoices`: ลบการยกแถว `isActive=false` (`removedRows`) ไปบิลใหม่

**A2 — ยกได้เฉพาะเดือนหลังวันที่ของตัวเอง**
- `fetchDeferredSpecialCharges(workSpaceId, roomId, period.from)` เพิ่ม `occurredAt: {lt: period.from}`

**B — ล็อกด้วยเดือนปฏิทินเดียวกับ generation (D1 ข้อ ก)**
- `calendarMonthOf(date)` ข้าง `calendarMonthPeriod` ใน `billingCycle.repository.ts` (เวลาของ server — คู่กับ `new Date(year, month - 1, 1)`)
- `IBillingCycleRepository.isMonthLocked(workSpaceId, month, year)` (ใช้ `lockedCycleWhere` เดิม) แทน `findCycleContainingDate` (ลบ — ไม่มีผู้ใช้อื่น)
- `SpecialChargeEditableGuardService.isLocked` → `isMonthLocked(ws, ...calendarMonthOf(occurredAt))`
- ข้อความ `specialChargeBillingCycleLocked` → "บิลของเดือนนี้เผยแพร่แล้ว — เลือกวันที่ในเดือนที่ยังไม่ออกบิล หรือแก้ไขผ่านหน้าบิล (แก้ไขบิล)"

### Frontend

- `RoomActionsMenu`: "แก้ไขบิล" แสดงเฉพาะ `PUBLISHED` (เดิม `PUBLISHED || DRAFT`)
- **เพิ่มระหว่าง implement:** แถบเตือนหน้าจดมิเตอร์ (`MeterRecordAlerts.tsx`) เดิมบอกให้แก้ผ่าน "แก้ไขบิล" ซึ่งบิลร่างไม่มีแล้ว → "บิลร่าง: ลบบิลร่างของห้องนั้น
  ที่หน้า Billing แล้วจดใหม่ · บิลที่เผยแพร่แล้ว: แก้ผ่าน แก้ไขบิล" (ห้องที่ลบบิลร่างแล้วจดใหม่ได้อยู่แล้ว — draft-bill-delete-and-recreate.md Rule G)

### ข้อมูลเดิม (production) — ตรวจก่อน ไม่เขียนสคริปต์ล่วงหน้า

- `prisma/check-billing-draft-edits-and-charge-month.sql` (read-only) นับแถวที่โดน A1 / A2 / B และแถวที่ `fix-special-charge-cycle-date.ts` จะย้าย
- ทุกค่าเป็น 0 → ไม่มีสคริปต์ backfill/ย้าย (ลบ `prisma/fix-special-charge-cycle-date.ts` + `specialChargeCycleDate.ts` ด้วย) เหลือ migration อย่างเดียว
- มีค่าไม่เป็น 0 → เขียนสคริปต์เฉพาะกลุ่มนั้น (dry run / `--apply`)
- dev (29 ต.ค. 2569): ทุกค่า 0

### Migration

- ไม่มี migration ใหม่ — branch นี้มีแค่ `20261030090000_utility_setting_effective_cycle` (rate-change-flow)

## Tests

### Business rule tests

**A1 — ก่อนเผยแพร่แก้ที่ต้นทาง หลังเผยแพร่แก้ที่บิล**
- `invoiceItemRevise.orchestrator.spec.ts`
  - `it('Rule A1-1: refuses Edit Invoice on a draft bill and touches no source')` — ทุก op (update/delete/create) ไม่เรียก strategy/`reviseItems`
  - `it('Rule A1-2: still allows Edit Invoice on a published bill')`
- `invoiceStaleDraft.service.spec.ts`
  - `it('Rule A1-3: a draft with a line removed on the bill is stale — a draft must equal a fresh calculation')`
- int-spec `draftFreshFromSource.int-spec.ts` (แทน `draftRecreateKeepsEdits.int-spec.ts` — ต้นทางจริง, ลบบิลร่าง + สร้างใหม่ + ตรวจบิลเก่า)
  - `it('Rule A1-4: Edit Invoice on a draft is refused and the bill is unchanged')`
  - `it('Rule A1-5: a special charge added in settings for a month with only drafts makes that room's draft stale; the recreated bill has it and is not stale')`
  - `it('Rule A1-6: a discount equal to the common expense waives it for one room — survives recreate, other rooms still pay')`
  - `it('Rule A1-7: a charge carried over from last month is on the recreated bill exactly once')`
  - `it('Rule A1-8: "สร้างบิลร่างใหม่" leaves no inactive rows on the new bill')`

**A2**
- int-spec `it('Rule A2-1: a charge deferred from the October bill is not carried into October, and is carried into November')`

**B — ล็อกกับการอ่านใช้เดือนเดียวกัน**
- `specialChargeEditableGuard.service.spec.ts`
  - `it('Rule B-1: a charge dated after the cut-off day is locked when its calendar month is billed')` — ถามด้วยเดือน/ปีของวันที่
  - `it('Rule B-2: a charge in a month with only drafts is not locked')`
- int-spec
  - `it('Rule B-3: September published → a charge dated 28 Sep is refused; 1 Oct is accepted and picked by the October generation')`

### Wiring/plumbing tests

- `RoomActionsMenu.spec.tsx` — "แก้ไขบิล" แสดงเฉพาะ PUBLISHED, ไม่แสดงบน DRAFT/PAID/null
- `invoiceStaleDraftCheck.service.spec.ts` — ส่ง `computed` เป็น `expected` ของการสร้างใหม่
- `isMonthLocked` (int-spec: รอบ PUBLISHED / รอบร่างที่มีบิลเผยแพร่ / รอบร่างล้วน / รอบที่ลบแล้ว)
- mock ของ `IBillingCycleRepository` ทุก spec: `findCycleContainingDate` → `isMonthLocked`

## After Launch

- เพิ่มรายการที่ลบออกจากบิล (เผยแพร่แล้ว) กลับเข้าไป
- Edit Invoice บนบิลร่าง — ถ้าต้องการจริง ทุกการแก้ต้องมีต้นทางรองรับ (เช่น แผน `InvoiceLineRemoval` ที่ไม่อนุมัติ) ไม่งั้นสร้างใหม่แล้วหาย/กลับมา

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build` (แล้ว `git checkout -- next-env.d.ts`),
  E2E `billing` / `rateChange` / `meter-record` ทีละไฟล์
- production (ผู้ใช้รัน): `psql "$DIRECT_URL" -f prisma/check-billing-draft-edits-and-charge-month.sql` ก่อน deploy
- Manual: เมนูบิลร่างไม่มี "แก้ไขบิล"; เผยแพร่บิล ก.ย. → เพิ่มค่าใช้จ่ายพิเศษ 28 ก.ย. → ถูกปฏิเสธพร้อมข้อความใหม่; 1 ต.ค. → อยู่บนบิล ต.ค.

**ผล (29 ต.ค. 2569):** red ก่อนแก้ — A1-1, B-1/B-2 (unit), A1-4 / A2-1 / B-3 (int-spec), เมนู DRAFT (component); A1-3/A1-5/A1-6/A1-7 ผ่านตั้งแต่ก่อนแก้
(บันทึกเส้นทาง "แก้ต้นทางแล้วสร้างใหม่" ที่กติกาพึ่ง) · `pnpm lint` ✅ · `tsc --noEmit` ✅ · `pnpm test` ✅ 537 files / 3040 tests ·
`pnpm test:int` ✅ 29 files / 123 tests · `pnpm build` ✅ · E2E `billing` ✅ 9/9, `rateChange` ✅ 6/6, `meter-record` ✅ 10 passed / 1 skipped (เงื่อนไขเดิม)
