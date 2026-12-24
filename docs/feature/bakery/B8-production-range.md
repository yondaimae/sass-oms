# B8 — คำนวณยอดตามช่วงวันส่ง (หน้า /production)

> **สถานะ:** ✅ Implemented (branch `feature/bakery-b8-production-range`) — เจ้าของ approve ดีไซน์บนหน้าจริงแล้ว · ผลงานดู `docs/crumb/B8-RESULT.md`

## บริบท/ปัญหา

ตารางสัปดาห์ของแท็บ "ทำ" (B7) ดูได้ทีละจันทร์–อาทิตย์ — เจ้าของอยากเลือกช่วงวันส่งเอง (เช่น 3 วัน หรือข้ามสัปดาห์) แล้วกด "คำนวณ"
เพื่อดูว่าต้องทำกี่ลูก แยกต่อแป้ง/ไส้ และรวมต่อไส้ข้ามแป้ง

- `IOrderProductionRepository.readPendingWindow(workSpaceId, from, to)` รับช่วงใดก็ได้อยู่แล้ว (ค้างเท่านั้น · รวมสองวัน) → ไม่มี query/schema/migration/seed/เมนู/สิทธิ์ใหม่
- ไส้ (`ProductAttribute`) เป็นของแป้งแต่ละตัว ไส้ชื่อเดียวกันในแป้งต่างกันจึงมี id ต่างกัน → "รวมต่อไส้" ต้องรวมด้วยชื่อ

## แนวทางแก้ไข

### Backend (domain `order`)

- `productionSummary.service.ts` — เพิ่ม `mergeFillingsByName(groups)` (pure) รวมไส้ข้ามแป้งด้วยชื่อที่ trim แล้ว หลัง `summarizeProduction`
  เลือกชื่อล่าสุดต่อ id แล้ว · ไม่มีไส้ = ไม่อยู่ในรายการ · เรียงชื่อไทย
- `applications/production-range-read/` — orchestrator + usecase (แบบ `production-summary-read`) · orchestrator ตรวจช่วงซ้ำ (กันเรียกตรงโดยไม่ผ่าน zod)
  แล้ว throw `ProductionRangeInvalidError` · usecase log แค่คำสั่ง
- คำตอบ: `{from, to, orderCount, totalBalls, groups, fillings: {name, ballCount}[]}`
- `ProductionRangeSchema` / `ProductionRangeFormSchema` ใน `order.dto.ts` (กติกาเดียวกันทั้ง client/server)
- `productionRange.action.ts` — `getAuthorizedActionContext(traceId, 'view_production')` · อ่านอย่างเดียว ไม่ revalidate ไม่ cache

### Frontend

- `components/production/production-range-calculator.tsx` — การ์ด `max-w-[560px]` วางระหว่างหัวหน้ากับปุ่มเลื่อนสัปดาห์ · react-hook-form + zodResolver
  (ไม่ใช้ `useFormAction` เพราะต้องใช้ผลลัพธ์ของ action ไม่ใช่แค่ toast) · คำนวณเมื่อกดปุ่ม/Enter เท่านั้น
- ป้ายช่วงในผลลัพธ์มาจากคำตอบ (`from`/`to`) ผ่าน `periodLabel` (วันเดียว = วันที่เดียว)
- แยก `Breakdown`/`Balls` ไป `components/production/production-breakdown.tsx` ใช้ร่วมกับตารางสัปดาห์ (หน้าตาเดิม)

## Tests

### Business rule tests

- **R1** นับเฉพาะค้างที่วันส่งอยู่ใน from..to (รวมสองวัน) — repository ส่ง `readPendingWindow(ws, from, to)` ตรงตามที่ขอ · DONE/CANCELLED ไม่อ่าน
- **R2** from/to ต้องเป็นวันที่จริงในช่วง 2000–2099 และ to ≥ from (วันเดียวได้) · ผิด = error ไม่ fallback วันนี้ (zod + orchestrator + ฟอร์ม)
- **R3** ยอดต่อแป้ง/ไส้ใช้ `summarizeProduction`/`buildProductionDoughs`/`alignGroupsToDoughs` · ช่วงจันทร์–อาทิตย์ = `week` ของสัปดาห์นั้น
- **R4** รวมต่อไส้ด้วยชื่อ trim (แป้งกะทิ ดาร์กช็อค 100 + แป้งชาไทย ดาร์กช็อค 218 → ดาร์กช็อค 318 นับครั้งเดียว) · ไม่มีไส้ไม่อยู่ในรายการแต่ยังอยู่ในยอดแป้ง/รวม · เรียงไทย
- **R5** แป้ง = กลุ่มที่มีลูก · ไส้ = จำนวนชื่อใน R4 · ออเดอร์ = ค้างในช่วง
- **R6** scope workspace · `view_production` · log ไม่มีผลลัพธ์

### Wiring/plumbing tests

- `actionPermissions.spec.ts` · `readUseCaseLogging.spec.ts` · `shopWording.spec.ts` ลงทะเบียนชิ้นใหม่
- component: ค่าเริ่มต้น (วันนี้ / +6) · ไม่เรียก action ตอน mount · ช่วงผิด · loading · ผลลัพธ์ · ว่าง · ล้มเหลว · ผลลัพธ์คงอยู่หลังแก้ช่อง
- int (owner รัน): ช่วง > 7 วันข้ามเดือน รวมวันขอบ ไม่นับ DONE
- e2e (owner รัน): 2 ออเดอร์ต่างวัน → คำนวณ → ยอดถูก → แคบช่วง → นับใบเดียว

## Verification

`pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm build` — owner รัน `pnpm test:int` และ `pnpm test:e2e` ·
manual: เปิด /production ที่ 360px (ช่องวันที่ไม่ล้น) · ธีมสว่าง/มืด · เลื่อนสัปดาห์แล้วผลคำนวณยังอยู่
