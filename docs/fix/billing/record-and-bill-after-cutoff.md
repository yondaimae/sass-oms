# จดมิเตอร์และออกบิลเดือนที่ตัดรอบแล้วได้จนกว่าจะออกบิล (เดือน M เปิดตั้งแต่วันตัดรอบของ M)

> **สถานะ:** ✅ Implemented (branch `fix/record-bill-after-cutoff`, 1 พ.ย. 2569) — ยังไม่ commit รอ user review
>
> ขวางการเปิดขายตามเกณฑ์ข้อ 4 ใน `docs/backlog/backlog.md` (flow หลักใช้ไม่ได้: จดมิเตอร์/ออกบิล/รับเงินไม่ได้)

## บริบท/ปัญหา

วันที่ 1 พ.ย. หอที่ตัดรอบวันที่ 25 ยังไม่ได้ออกบิล ต.ค. — จดมิเตอร์และออกบิล ต.ค. ไม่ได้ เจ้าของหอส่วนใหญ่จด/ออกบิลช่วงต้นเดือนถัดไป
จึงออกบิลไม่ได้ทั้งเดือน

**Root cause:** ทุก guard เทียบ "วันที่ของวันนี้" กับ `cutOffDay` เฉยๆ ไม่ดูว่าเดือนที่ขอเป็นเดือนไหน — วันที่ 1–24 ของทุกเดือนจึงปิดทุกเดือน
(รวมเดือนก่อนหน้าที่ตัดรอบไปแล้ว) และวันที่ 25–31 เปิดทุกเดือน (รวมเดือนในอนาคต)

| ที่ | ไฟล์:บรรทัด | เงื่อนไขปัจจุบัน |
|---|---|---|
| Server: จดมิเตอร์ | `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts:47-51` | `cutOffDay > 0 && new Date().getDate() < cutOffDay` → `MeterRecordCutOffDayError` |
| Server: ออกบิล | `server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator.ts:32-35` | `new Date().getDate() < cutOffDay` → `BillingWindowNotOpenError` |
| Server: สร้างบิลห้องเดียวใหม่ | `server/billing/applications/invoice-regenerate/invoiceRegenerate.orchestrator.ts:35-38` | เหมือนกัน (ไม่มี UI เรียก — AL-11) |
| หน้าจดมิเตอร์ | `app/(dashboard)/(protected)/meter-record/meter-record-page-client.tsx:81` | `new Date().getDate() >= cutOffDay` |
| หน้าจดมิเตอร์: เดือนเริ่มต้น | `app/(dashboard)/(protected)/meter-record/components/meterRecord.types.ts:61-63` (`resolveMeterCycle`) | เดือนปฏิทินปัจจุบันเสมอ (1 พ.ย. → พ.ย.) |
| หน้าบิล: ปุ่มออกบิล | `app/(dashboard)/(protected)/billing/components/BillingPageClient.tsx:277-278` | `new Date().getDate() >= cutoffDay` |
| หน้าบิล: เดือนเริ่มต้น | `app/(dashboard)/(protected)/billing/components/BillingPageClient.tsx:95-96` | `new Date().getMonth() + 1` เสมอ |
| Dashboard "ต้องดำเนินการ" | `server/billing/applications/dashboard-attention-read/dashboardAttentionRead.orchestrator.ts:28-29,46` และ `server/billing/domain/services/dashboardAttention.service.ts:27` | ดูเฉพาะเดือนปฏิทินปัจจุบัน + วันที่ของวันนี้ — 1 พ.ย. ไม่เตือนว่า ต.ค. ยังไม่ออกบิล |

ผลบนวันที่ 1 พ.ย.: หน้าเปิดที่ พ.ย. (ถูกบล็อก ถูกต้อง) ถ้าเปลี่ยนเป็น ต.ค. เอง ก็ยังถูกบล็อกเพราะ `1 < 25` ทั้งหน้าเว็บและ server

นอกจากนี้ server ใช้ `new Date().getDate()` ของ container (UTC) ส่วนหน้าเว็บใช้เวลา browser — ช่วงตี 0–7 ตามเวลาไทยได้ผลไม่ตรงกัน (AL-08)

**หอใหม่:** ไม่มี guard อื่นขวาง ต.ค. — อัตราน้ำไฟแรกมี `effectiveFromCycle: null` (ใช้ได้ทุกเดือน,
`utilitySettingCreate.orchestrator.ts:28`), ยังไม่มีรอบก่อนหน้าก็คำนวณช่วงวัน 26 ก.ย.–25 ต.ค. ได้ (`billingPeriod.service.ts:26`),
และรอบแรกให้แก้เลขก่อนหน้าได้ (`meter-record-page-client.tsx` `isFirstRecord`) — ติดแค่ guard เดียวกันข้างบนกับเดือนเริ่มต้นของหน้า

## กติกา (ที่ต้องเป็น)

- **R1** เดือน M (เดือน/ปี) เปิดให้จดมิเตอร์และออกบิลตั้งแต่ **วันตัดรอบของ M** (`ปี M, เดือน M, วันที่ min(cutOffDay, วันสุดท้ายของเดือน M)`)
  เป็นต้นไป ไม่มีวันปิด — "จนกว่าจะออกบิล" ใช้ lock ที่มีอยู่แล้ว (ห้องที่มีบิล live แก้มิเตอร์ไม่ได้ `MeterEditableGuardService`, ห้องที่มีบิลแล้วไม่ถูกออกซ้ำ BR-60)
- **R2** เดือนที่ยังไม่ถึงวันตัดรอบปิด (24 พ.ย. → พ.ย. ปิด, 25 พ.ย. → เปิด) และเดือนในอนาคตปิดเสมอ
- **R3** "วันนี้" คิดตามเวลาไทย (`Asia/Bangkok`) ทั้ง server และหน้าเว็บ
- **R4** เดือนเริ่มต้นของหน้าจดมิเตอร์และหน้าบิล (เมื่อไม่ได้ระบุเดือนใน URL): ถ้าเดือนปัจจุบันยังไม่เปิด **และ** เดือนก่อนหน้ายังไม่มีรอบบิล → เดือนก่อนหน้า
  นอกนั้น → เดือนปัจจุบัน (1 พ.ย. ต.ค. ยังไม่มีรอบ → ต.ค.; ต.ค. มีรอบแล้ว → พ.ย. แสดงว่าเปิดวันที่ 25 เหมือนเดิม)
- **R5** หอใหม่ (ยังไม่มีรอบบิลเลย) สมัครวันที่ 1 พ.ย. → เริ่มที่ ต.ค. ได้ทันทีจาก R1 + R4 ไม่มี logic แยก
- `cutOffDay = 0` (ยังไม่ตั้งค่า) คงพฤติกรรมเดิม: guard ไม่บล็อก (BR-40 กันไว้อีกชั้นแล้ว)

## แนวทางแก้ไข

### Shared — `server/share/libs/billingMonth.ts` (ใหม่, pure function)

**ทำไมอยู่ใน `share`:** กติกาเดียวแทนเงื่อนไขที่ซ้ำกัน 7 จุด (meter, billing, dashboard, หน้าเว็บ 2 หน้า) — สาเหตุของ bug นี้คือแต่ละจุดเขียนเอง
และผิดเหมือนกันหมด เป็นการคำนวณปฏิทินล้วน จึงไม่ผิดกติกา "helper ที่ผูกกับ domain ให้อยู่ใน domain นั้น"
**เงื่อนไข (approve แล้ว):** pure function เท่านั้น — ไม่มี Prisma, ไม่ import จาก domain ใด, เวลาปัจจุบันรับเป็นพารามิเตอร์ `now` เสมอ (ไม่เรียก `new Date()` ข้างใน)

```ts
export const bangkokToday = (now: Date) => ({year, month, day}); // Intl.DateTimeFormat timeZone Asia/Bangkok

// R1/R2/R3
export function isCycleOpen(cutOffDay: number, cycleMonth: number, cycleYear: number, now: Date): boolean {
    if (cutOffDay <= 0) return true;
    const cutOff = Math.min(cutOffDay, daysInMonth(cycleYear, cycleMonth));
    const t = bangkokToday(now);
    return t.year * 10000 + t.month * 100 + t.day >= cycleYear * 10000 + cycleMonth * 100 + cutOff;
}

// R4 — previousHasCycle มาจากผู้เรียก (หน้า page.tsx อ่านรอบบิลของเดือนก่อน)
export function defaultCycle(cutOffDay: number, now: Date, previousHasCycle: boolean): {cycleMonth: number; cycleYear: number};
export function previousMonth(month: number, year: number): {cycleMonth: number; cycleYear: number};
```

### Backend — meter

- `meterRecordCreate.orchestrator.ts:47-51` → `if (!isCycleOpen(cutOffDay, cycleMonth, cycleYear, new Date())) throw new MeterRecordCutOffDayError()`
  (ใช้ `cycleMonth/cycleYear` ของ command ที่มีอยู่แล้วบรรทัด 38) — ไม่เปลี่ยน contract/Public Service

### Backend — billing

- `invoiceBatchCreate.orchestrator.ts:33` → `isCycleOpen(cutOffDay, command.cycleMonth, command.cycleYear, new Date())`
- `invoiceRegenerate.orchestrator.ts:36` → ย้าย guard ไปหลังอ่าน `cycle` แล้วใช้ `cycle.cycleMonth/cycleYear` (เปลี่ยนให้ตรงกติกาเดียวกัน ไม่แตะ AL-11 ส่วนอื่น)
- Dashboard (approve ให้ทำ): `dashboardAttentionRead.orchestrator.ts` อ่าน `cutOffDay` ก่อน แล้วเลือกเดือนเป้าหมาย = เดือนปัจจุบันถ้าเปิดแล้ว ไม่งั้นเดือนก่อนหน้า (อ่าน `findCycleStatus`
  ของเดือนนั้น) — เดือนเป้าหมายเปิดแล้วเสมอ จึงส่ง `isCycleOpen: cutOffDay > 0` + `cycleMonth/cycleYear` เข้า `DashboardAttentionService`
  (เลิกรับ `today`/`cutOffDay`) แทนการคำนวณจาก `today.getDate()` เอง —
  1 พ.ย. ต.ค. ยังไม่ออกบิล → เตือน "จดมิเตอร์ไม่ครบ/ยังไม่ออกบิล" ของ ต.ค.; ถ้า ต.ค. ออกแล้ว → ไม่เตือนจนถึง 25 พ.ย. เหมือนเดิม
  รายการ `METER_MISSING`/`CYCLE_NOT_GENERATED` ส่ง `cycleMonth/cycleYear` ไปด้วย ให้ `components/dashboard/needs-attention.tsx` แสดงชื่อเดือน
  แทน "รอบเดือนนี้" (1 พ.ย. เตือนเรื่อง ต.ค. ไม่ใช่เดือนนี้)

### Frontend

- `app/(dashboard)/(protected)/loadDefaultCycle.ts` (ใหม่, ใช้ร่วม 2 หน้า): เดือนนี้เปิดแล้ว → เดือนนี้ (ไม่อ่านอะไรเพิ่ม); ไม่งั้นอ่าน
  `billingCycleFindByPeriodAction(เดือนก่อน)` แล้วใช้ `defaultCycle()` — อ่านไม่สำเร็จใช้เดือนนี้ (พฤติกรรมเดิม)
- `resolveMeterCycle(searchParams)` คืน `null` เมื่อไม่มี/ผิดรูปแบบ (เลิกรับ `now` และเลิกเดาเดือนปัจจุบันเอง)
- หน้าจดมิเตอร์ `page.tsx`: เริ่มอ่านเลขมิเตอร์/ห้องพร้อมกันก่อน → อ่าน `billingConfigReadAction()` → `selected ?? loadDefaultCycle(cutOffDay, now)`
  → อ่านรอบบิลของเดือนนั้น (config อ่านครั้งเดียว ส่งต่อเป็น `cutOffDay` เหมือนเดิม)
- `meter-record-page-client.tsx` → `isRecordAllowed = isCycleOpen(cutOffDay, cycleMonth, cycleYear, new Date())`
- หน้าบิล `page.tsx`: `loadDefaultCycle(billingConfig?.cutOffDay ?? 0, now)` แล้วส่ง `initialCycleMonth/initialCycleYear` เข้า `BillingPageClient`
  (`useState(initialCycleMonth)` แทน `new Date().getMonth() + 1`)
- `BillingPageClient.tsx` → `isBillingWindowOpen = isCycleOpen(cutoffDay, cycleMonth, cycleYear, new Date())`
- `components/dashboard/needs-attention.tsx`: `CYCLE_NOT_GENERATED` แสดง "ยังไม่ได้ออกบิลรอบ ต.ค. 2026" เมื่อมี `cycleMonth/cycleYear`
- ข้อความ "เปิดออกบิลวันที่ X ของเดือน" คงเดิม — ยังถูกเมื่อดูเดือนที่ยังไม่เปิด

### ไม่อยู่ในขอบเขต

- `BillingPeriodCalculationService` ใช้ `Date.UTC(ปี, เดือน, cutOffDay)` ซึ่งล้นเดือนเมื่อ `cutOffDay` > จำนวนวัน (ก.พ. + ตัดรอบ 29–31 → ต้น มี.ค.) —
  เป็นเรื่องช่วงวันของรอบ ไม่ใช่การเปิด/ปิด — จดเป็น AL-16 ใน backlog **ต้องแก้ก่อน 25 ม.ค. 2570** (ก่อนรอบ ก.พ. ของหอที่ตัดรอบสิ้นเดือน)
- การเลือกเดือนย้อนหลังมากกว่า 1 เดือนในค่าเริ่มต้น (ก.ย. ยังไม่ออกด้วย) — ผู้ใช้เลือกเองได้ R1 เปิดให้อยู่แล้ว

## Tests

### Business rule tests

**Rule A — เดือน M เปิดตั้งแต่วันตัดรอบของ M ไม่มีวันปิด** (`server/share/libs/billingMonth.spec.ts`, cutOffDay 25)
- `it('opens October on 1 Nov — the month after its cut-off')`
- `it('keeps November closed on 24 Nov')`
- `it('opens November on 25 Nov')`
- `it('keeps October open months later while it is not billed')` (เช่น 15 ม.ค. ปีถัดไป)
- `it('keeps a future month closed even after this month cut-off')` (26 ต.ค. → ธ.ค. ปิด — เงื่อนไขเดิมยอมให้จด)
- `it('clamps cut-off 31 to the last day of a 30-day month')` (30 พ.ย. + cutOffDay 31 → พ.ย. เปิด)
- `it('uses Bangkok date — 31 Oct 18:00 UTC is already 1 Nov')` (และ 24 พ.ย. 18:00 UTC = 25 พ.ย. ไทย → พ.ย. เปิด)
- `it('does not block when cut-off is not configured (0)')`

**Rule B — เดือนเริ่มต้นของหน้า** (`billingMonth.spec.ts` `defaultCycle`)
- `it('defaults to October on 1 Nov when October has no cycle')`
- `it('defaults to November on 1 Nov when October is already billed')`
- `it('defaults to November on 25 Nov even if October has no cycle')` (เดือนล่าสุดที่ตัดรอบแล้ว)
- `it('defaults a new dorm signing up on 1 Nov to October')` (ไม่มีรอบเลย = previousHasCycle false)
- `it('rolls back across the year — 1 Jan defaults to December of last year')`

**Rule C — server บังคับตามเดือนที่ขอ ไม่ใช่วันที่ของวันนี้**
- `meterRecordCreate.orchestrator.spec.ts`:
  - `it('records October meters on 1 Nov')`
  - `it('rejects November meters on 24 Nov with MeterRecordCutOffDayError')`
  - `it('records November meters on 25 Nov')`
  - `it('records October meters on 1 Nov for a new dorm with no previous records')`
  - `it('rejects December meters on 26 Oct — a future month is never open')`
- `invoiceBatchCreate.orchestrator.spec.ts`:
  - `it('bills October on 1 Nov')`
  - `it('rejects billing November on 24 Nov with BillingWindowNotOpenError')`
  - `it('bills November on 25 Nov')`
  - `it('bills October on 1 Nov for a new dorm with no previous cycle — period 26 Sep to 25 Oct')`
  - `it('rejects billing December on 26 Oct — a future month is never open')`
- `invoiceRegenerate.orchestrator.spec.ts`: `it('allows regenerating an October draft on 1 Nov')`

**Rule D — dashboard เตือนเดือนที่ค้างออกบิล** (`dashboardAttentionRead.orchestrator.spec.ts`)
- `it('flags October as not generated on 1 Nov when October has no cycle')`
- `it('stays quiet on 1 Nov when October is billed and November is not open')`

### Wiring/plumbing tests

- `meterRecord.types.spec.ts`: `resolveMeterCycle` คืนเดือนจาก URL เมื่อมีพารามิเตอร์ และ `null` เมื่อไม่มี/ผิดรูปแบบ
- `loadDefaultCycle.spec.ts`: ต.ค. เมื่อ ต.ค. ยังไม่มีรอบ, พ.ย. เมื่อ ต.ค. มีรอบแล้ว, 25 พ.ย. ไม่อ่านรอบเดือนก่อน, อ่านไม่สำเร็จใช้เดือนนี้
- `meter-record/page.spec.tsx`: ไม่มี URL บน 1 พ.ย. → ส่ง `cycleMonth` = ต.ค. เข้า client (และ พ.ย. เมื่อ ต.ค. ออกบิลแล้ว), config อ่านครั้งเดียว
- `meter-record-page-client.spec.tsx`: แถบเตือนตัดรอบขึ้นกับเดือนที่เลือก (พ.ย. บน 24 พ.ย. ปิด, ต.ค. บน 1 พ.ย. เปิด)
- `billing/page.spec.tsx`: ส่ง `cutOffDay` ให้ `loadDefaultCycle` และ `initialCycleMonth/Year` เข้า client
- `BillingPageClient.spec.tsx`: โหลดรอบของ `initialCycleMonth/Year`
- `needs-attention.spec.tsx`: แสดงชื่อเดือนของรอบที่ยังไม่ออกบิล
- `dashboardAttention.service.spec.ts`: เปลี่ยน input เป็น `isCycleOpen`/`cycleMonth`/`cycleYear` (กรณี cutOffDay 0 ย้ายไปทดสอบที่ orchestrator)
- spec เดิมที่ตั้ง `vi.setSystemTime` แล้วจดเดือนอื่น ปรับให้ตรงกติกาใหม่ (ไม่ลบ test)
- E2E (`e2e/meter-record`, `e2e/billing`): ตรวจว่ายังผ่าน — ถ้า spec ไหนพึ่งเดือนปัจจุบันเป็นค่าเริ่มต้น ระบุเดือนใน URL แทน

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`
- `pnpm test:e2e` (แตะหน้าจดมิเตอร์/บิล — warm `pnpm dev` ก่อน)
- Manual (dev, ตัดรอบ 25, วันที่ 1 พ.ย.): เปิด `/meter-record` → เป็น ต.ค. จดได้; เปิด `/billing` → ต.ค. ออกบิลได้; เลือก พ.ย. → ปุ่มปิด
  พร้อมข้อความเปิดวันที่ 25; dashboard เตือนเรื่อง ต.ค.; สมัครหอใหม่ → หน้าแรกเป็น ต.ค. จดและออกบิลได้
- หลังเสร็จ: ปิด AL-08 ใน backlog (เวลาไทยทั้งสองฝั่งแล้ว)
