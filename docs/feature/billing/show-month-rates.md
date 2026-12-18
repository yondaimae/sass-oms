# แสดงอัตราค่าน้ำ/ไฟที่ใช้ของเดือน บนหน้า billing และหน้ารายงาน (release v0.10.0 ข้อ 6)

> **สถานะ:** ✅ Implemented 2026-12-01 — branch `feat/billing/show-month-rates` (แตกจาก `develop`)

## บริบท/ปัญหา

เจ้าของไม่มีที่ดูว่าเดือนหนึ่งคิดค่าน้ำ/ไฟหน่วยละเท่าไร — หน้าตั้งค่าอัตรา (`/settings/utility-rates`) แสดงแค่อัตราปัจจุบัน
(`utilitySetting.prisma.repository.ts` `list()` ตัดแถวที่ถูกแทนแล้วออก) และอัตราของแต่ละบิลดูได้ทีละห้อง

### อัตราที่ "ใช้จริง" อยู่ที่ไหน

อัตราถูก snapshot บน**เลขมิเตอร์** (`MeterReading.unitPrice`) ไม่ใช่บนบิล และไม่อ่านจากการตั้งค่าตอนแสดง
(`docs/fix/billing/rate-snapshot-partial-payment-report.md` ข้อ (ก)) — หน้า billing และหน้ารายงานโหลดเลขมิเตอร์ของเดือนนั้นอยู่แล้วผ่าน
`billingCycleAction` → `BillingCycleOrchestrator` (`meter[].unitPrice` ต่อห้อง จาก `findByCycle` ที่คืนเฉพาะเลขปัจจุบัน `isActive: true`)
→ **ไม่ต้องแก้ backend**

### เดือนเดียวมีหลายอัตราได้ไหม — **ได้**

1. เปลี่ยนอัตราแบบ "เริ่มเดือนล่าสุดที่จดมิเตอร์" คิดราคาเลขของเดือนนั้นใหม่ **ยกเว้นห้องที่บิลเผยแพร่/ชำระแล้ว**
   (`utilitySettingUpdate.orchestrator.ts:61-74`, `findPublishedRoomIds`) → ห้องเหล่านั้นคงอัตราเดิม ห้องอื่นได้อัตราใหม่
2. แก้เลขจาก Edit Invoice ใช้ราคาเดิมของเลขนั้น (`meterRecord.prisma.repository.ts:149-174`) — คงอัตราเดิมของห้องนั้น
3. ข้อมูลก่อน 29 ต.ค. 2569 (ก่อน `docs/fix/billing/rate-change-flow.md`) เลขมิเตอร์ใช้อัตราปัจจุบันตอนจด — เปลี่ยนอัตรากลางเดือน = ห้องที่จดก่อน/หลังได้คนละอัตรา

(กรณี "จดบางห้อง → เปลี่ยนอัตราเริ่มเดือนถัดไป → จดที่เหลือ" ไม่ทำให้ปน — ห้องที่จดทีหลังใช้ `findForCycle` ของเดือนนั้น = อัตราเดิม)

## แนวทางแก้ไข

### Frontend เท่านั้น

- `billing/components/monthRates.ts` (pure): `summarizeMonthRates(rows)` → `{WATER: MonthRate[], ELECTRIC: MonthRate[]}`
  - `MonthRate = {unitPrice, roomCount}` — นับห้องไม่ซ้ำต่อประเภท, จัดกลุ่มราคาที่ความละเอียด 4 ตำแหน่ง (ตรงกับ `Decimal` ของราคาต่อหน่วย)
  - เรียงห้องมากก่อน แล้วราคาน้อยก่อน; ประเภทที่ไม่มีเลขมิเตอร์ = `[]`
- `billing/components/MonthRatesSummary.tsx`: "อัตราค่าหน่วยที่ใช้เดือนนี้ (จากเลขมิเตอร์)"
  - อัตราเดียว → `ค่าน้ำประปา ฿18.00/หน่วย` ไม่มีคำเตือน
  - หลายอัตรา → ทุกอัตราพร้อมจำนวนห้อง + คำเตือนสีเหลือง "เดือนนี้มี{ประเภท}มากกว่า 1 อัตรา — มักเกิดจากการเปลี่ยนอัตราหลังบิลบางห้องเผยแพร่หรือชำระแล้ว
    (บิลเหล่านั้นคงอัตราเดิม) ดูอัตราของแต่ละห้องได้ในบิลของห้องนั้น"
  - ยังไม่มีเลขมิเตอร์ของประเภทนั้น → ไม่แสดงประเภทนั้น; ไม่มีเลยทั้งเดือน → ไม่แสดงอะไร (**ไม่ใช้อัตราจากการตั้งค่าแทน** — component ไม่รับอัตราจากการตั้งค่าเลย)
- หน้า billing (`BillingPageClient`) ใต้ `StaleDraftBanner` — แสดงได้ก่อนสร้างรอบบิล (มีเลขมิเตอร์ก่อน generate ได้)
- หน้ารายงาน (`BillingReportSummaryCard`) ในการ์ดสรุป — พิมพ์ PDF ทั้งฉบับติดไปด้วย

ข้อจำกัดที่รับไว้: ทั้งสองหน้าแสดงเฉพาะห้องที่มีผู้เช่าตอนนี้ (`findOccupiedByIds` เดิม) — ห้องที่ย้ายออกหลังเดือนนั้นไม่ถูกนับ เหมือนตารางห้องของหน้าเดียวกัน
ไม่มี cache ใหม่ (อ่านจาก action เดิม)

## Tests

### Business rule tests

- **Rule A — อัตราเดียวแสดงอัตราเดียว:** `it('Rule A: a month priced at one rate gives one rate per type with its room count')`,
  `it('Rule A: shows the single rate without a mixed-rate warning')`
- **Rule B — หลายอัตราแสดงทุกอัตรา + จำนวนห้อง + คำเตือน:** `it('Rule B: rooms priced at different rates give each rate with its room count, most rooms first')`,
  `it('Rule B: shows every rate with its room count and a Thai mixed-rate warning naming the utility')`
- **Rule C — อ่านจากเลขมิเตอร์ของเดือนเท่านั้น:** `it('Rule C: the billing page shows the rate from the month\'s meter readings')`,
  `it('Rule C: the report summary shows the rate from the month\'s meter readings')`
- **Rule D — ไม่มีเลขมิเตอร์ = ไม่แสดง ไม่ใช้อัตราจากการตั้งค่า:** `it('Rule D: a month without readings has no rates')`,
  `it('Rule D: renders nothing when the month has no readings')`, `it('Rule D: leaves out a utility with no readings')`
- **Rule E — ราคาเท่ากันที่ 4 ตำแหน่งคืออัตราเดียว:** `it('Rule E: prices equal to 4 decimals are one rate, a 0.0001 difference is two')`

## Verification

`pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm test:int` · `pnpm build` · `pnpm test:e2e` · `caffeinate -i make e2e-prodlike`
Manual: เดือนที่จดมิเตอร์แล้ว → หน้า billing/รายงานแสดงอัตรา; เปลี่ยนอัตรา (เริ่มเดือนล่าสุด) หลังเผยแพร่บิลบางห้อง → เห็น 2 อัตรา + คำเตือน
