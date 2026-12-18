# วันตัดรอบ 29–31 ในเดือนที่สั้นกว่า = วันสุดท้ายของเดือน (AL-16, release v0.10.0 ข้อ 4)

> **สถานะ:** ✅ Implemented 2026-11-30 (ยังไม่ commit) — branch `fix/billing/confirm-payment-full-amount` (ตามที่ user สั่งให้รวมไว้ branch เดียว)
> **กำหนด:** ต้องอยู่บน prod **ก่อน 25 ม.ค. 2570** (รอบ ก.พ. 2570 รอบแรกที่ทุกหอตัดรอบ 29–31 ได้วันผิด)

## บริบท/ปัญหา

- `server/billing/domain/services/billingPeriod.service.ts` (เดิม):
  - `endDate = Date.UTC(ปี, เดือน-1, cutOffDay)` — `Date.UTC` ล้นไปเดือนถัดไปเมื่อเดือนสั้นกว่าวันตัดรอบ
    เช่น ตัดรอบ 31 รอบ ก.พ. 2570 → **3 มี.ค.**, รอบ พ.ย. → **1 ธ.ค.**, ตัดรอบ 30 รอบ ก.พ. → 2 มี.ค.
  - ไม่มีรอบก่อนหน้า: `startDate = Date.UTC(ปี, เดือน-2, cutOffDay + 1)` ล้นแบบเดียวกัน (ตัดรอบ 30 รอบ มี.ค. → เริ่ม 3 มี.ค. ข้าม 1–2 มี.ค.)
  - มีรอบก่อนหน้า: `startDate = endDate เดิม + 1` → รอบถัดจากรอบที่ล้นเริ่มช้าตามไปด้วย
  - ใช้ `getFullYear/getMonth/getDate` (เวลาเครื่อง) กับวันที่ UTC
- `isCycleOpen` (`server/share/libs/billingMonth.ts`) clamp ถูกแล้ว (`docs/fix/billing/record-and-bill-after-cutoff.md` R1) — แต่สองที่ใช้สูตรต่างกัน
- **ผลกระทบ:** วันที่ช่วงรอบบิล (แสดงบนบิล/หน้าบิล/preview) ผิด — **ยอดเงินไม่ผิด** เพราะการคำนวณบิลใช้เดือนปฏิทิน (`calendarMonthPeriod`)
  ไม่ใช่ `startDate/endDate` ของรอบ
- ตั้งวันตัดรอบได้ 25–31 (`billingConfig.dto.ts`) — 25–28 ไม่เคยล้น

## แนวทางแก้ไข

### Shared (`server/share/libs/billingMonth.ts`)

- `cutOffDateOfMonth(cutOffDay, month, year) = min(cutOffDay, วันสุดท้ายของเดือน)` — `isCycleOpen` และ `BillingPeriodCalculationService` ใช้ตัวเดียวกัน
- export `daysInMonth`

### Backend (billing) — `BillingPeriodCalculationService.compute`

- `endDate` = วันตัดรอบที่ clamp ของเดือนรอบ
- `startDate` = วันถัดจาก `lastBillingCycleEndDate` ถ้ามี ไม่งั้นวันถัดจากวันตัดรอบที่ clamp ของเดือนก่อน — ผลเท่ากันเสมอเมื่อรอบก่อนคำนวณถูก
- ใช้ getter แบบ UTC

ตัวอย่าง ตัดรอบ 30: ก.พ. 2570 = 31 ม.ค.–28 ก.พ. → มี.ค. = 1–30 มี.ค. → เม.ย. = 31 มี.ค.–30 เม.ย.

### ข้อมูลเดิม (user ตรวจเอง — read-only)

รอบที่สร้างไปแล้วด้วยตัดรอบ 31 ในเดือน 30 วัน (ก.ย./พ.ย. 2569) จะมี `endDate` เป็นวันที่ 1 ของเดือนถัดไป — ไม่กระทบยอดเงิน
รอบถัดไปต่อจาก `endDate` เดิมจึงไม่มีวันหาย/ซ้ำ ไม่ต้องแก้ข้อมูลถ้าไม่พบ — ตรวจบน prod:

```sql
select "workSpaceId", "cycleMonth", "cycleYear", "startDate", "endDate"
from billing."BillingCycle"
where extract(day from "endDate") < 25 or extract(month from "endDate") <> "cycleMonth";
```

พบแถว → แจ้งก่อน จะเตรียมสคริปต์แก้ `endDate`/`startDate` ตามสัญญา data script (dry-run เป็นค่าเริ่มต้น)

## Tests

### Business rule tests (`billingPeriod.service.spec.ts`)

- **Rule A — เดือนสั้นจบวันสุดท้ายของเดือน:** `it('Rule A: cutoff 31 ends every month of 2027 on the right day')`,
  `it('Rule A: February ends on the 29th in a leap year (2028) and the 28th otherwise')`
- **Rule B — เดือนถัดไปกลับเป็นวันที่ตั้งไว้ และต่อกันพอดี:** `it('Rule B: after a short February the March cycle starts on 1 March and ends on the configured day')`,
  `it('Rule B: without a previous cycle, the first cycle starts the day after the previous month\'s clamped cutoff')`
- **Rule C — ทุกวันตัดรอบ 25–31 × ทุกเดือน 2569–2571 (มีปีอธิกสุรทิน 2028):** จบ `min(ตัดรอบ, วันสุดท้าย)`, เริ่มวันถัดจากรอบก่อน (ไม่มีวันหาย/ซ้ำ),
  เริ่มเท่ากันไม่ว่ามีรอบก่อนหน้าหรือไม่

### Wiring/plumbing tests

- spec เดิมของ `billingMonth`, `invoiceBatchCreate.orchestrator`, `billingCyclePeriodPreview.orchestrator` ผ่านโดยไม่แก้ (ตัดรอบ 25)

## Verification

`pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm test:int` · `pnpm build` · `pnpm test:e2e` · `caffeinate -i make e2e-prodlike`

## นอกขอบเขต (backlog)

- `invoiceRegenerate.orchestrator.ts:58-59` หาเดือนจาก `cycle.startDate` (วันที่ 26 ของเดือนก่อนเมื่อตัดรอบ 25) แทน `cycle.cycleMonth` → อ่านมิเตอร์ผิดเดือน —
  ไม่มี UI เรียก `invoiceRegenerateAction` แล้ว → backlog AL-32
