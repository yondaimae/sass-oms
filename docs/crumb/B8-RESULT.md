# B8 · คำนวณยอดตามช่วงวันส่ง (หน้า /production) — ผลลัพธ์

branch `feature/bakery-b8-production-range` (แตกจาก `develop` `74cf164`) · แผน `docs/feature/bakery/B8-production-range.md` · ยังไม่ commit
ไฟล์ค้างของเจ้าของ 2 ไฟล์ติดมาด้วย ไม่แตะ: `productionPage.ts` (`productionTitle`) · `product.ts` (`signupEnabled: true`)

## สิ่งที่เปลี่ยน (ตามไฟล์)
- `productionSummary.service.ts` — `mergeFillingsByName(groups)` (R4: รวมชื่อ trim หลัง `summarizeProduction` · ไม่มีไส้ตัดออก · เรียงไทย)
- `applications/production-range-read/` — orchestrator (ตรวจช่วงซ้ำ → `ProductionRangeInvalidError` · `readPendingWindow` + catalog · `alignGroupsToDoughs` แล้วกรองกลุ่มที่มีลูก) + usecase (log แค่คำสั่ง)
- `order.error.ts` — `ProductionRangeInvalidError` (400) · `order.dto.ts` — `ProductionRangeSchema`/`ProductionRangeFormSchema` (วันที่จริง 2000–2099, to ≥ from ที่ช่อง `to`)
- `productionRange.action.ts` — `view_production` · ไม่ revalidate/cache · `order.container.ts` — `productionRangeReadUseCase` (ใช้ `OrderProductionPrismaRepository` ตัวเดียวกับตารางสัปดาห์)
- `production-breakdown.tsx` (ใหม่) — ย้าย `Breakdown`/`Balls` ออกจาก `production-week-table.tsx` (โค้ดเดิมทุกตัวอักษร + `export`)
- `production-range-calculator.tsx` (ใหม่) + วางใน `production-page-client.tsx` ระหว่างหัวหน้ากับปุ่มเลื่อนสัปดาห์
- `production-date.ts` — `periodLabel(from, to)` (วันเดียว = "24 ธ.ค. 2569")
- messages: content 10 key · validate `productionRangeEndBeforeStart` · error `productionRangeInvalid` (key + th)

## การตัดสินใจ / ส่วนที่ต่าง
- ไม่ใช้ `useFormAction` — เป็น read ที่ต้องใช้ผลลัพธ์ (hook นี้คืนแค่ toast/onSuccess) · จัดการ loading/ผิดพลาดเองใน component · ฟอร์มยังเป็น react-hook-form + zodResolver (`mode: onBlur`)
- action ล้มเหลว = ข้อความ inline `role="alert"` ("คำนวณไม่สำเร็จ…") ไม่ใช้ toast
- ช่องวันที่ใช้ grid `auto-fit minmax(150px,1fr)` — วางคู่เมื่อพอ ซ้อนเองเมื่อแคบ
- zod 4 รัน refine ต่อแม้ check ก่อนหน้า fail → `required` ใส่ `abort: true` และกติกา to ≥ from เทียบเฉพาะเมื่อทั้งสองช่องถูกต้อง (กัน error ซ้อน)
- ช่วง "ไม่มีออเดอร์" แสดงในบล็อกเดียวกัน พร้อมป้ายช่วง
- ไม่จำกัดความยาวช่วง (โจทย์ไม่ได้ระบุ) — ดูความเสี่ยง

## เทสต์
- ใหม่: `productionRange.dto.spec.ts` · `productionRangeRead.orchestrator.spec.ts` (R1–R5 + เทียบกับ `week` ของสัปดาห์เดียวกัน) · `productionRangeRead.usecase.spec.ts` · `production-range-calculator.spec.tsx` (10 เคส) · เพิ่มใน `productionSummary.service.spec.ts` (R4 6 เคส) · `production-date.spec.ts` (`periodLabel`)
- เขียน spec ก่อน เห็น red (22 เคส + 3 ไฟล์ import ไม่ได้) แล้วจึงเขียนโค้ด
- เทสต์เดิมที่แก้: แค่ลงทะเบียน — `actionPermissions.spec.ts`, `readUseCaseLogging.spec.ts`, `shopWording.spec.ts` (+2 ไฟล์) · ไม่มีลบ/skip/ลดเงื่อนไข
- int: เพิ่ม 1 เคส (15 วันข้าม มี.ค.→เม.ย. 2099 · วันขอบรวม · นอกขอบ/DONE ไม่นับ) — ไม่มีเคสเดิมครอบ · e2e: เพิ่ม 1 เคสใน `production.e2e-spec.ts`

## Gates
- `pnpm lint` ✅ · `pnpm exec tsc --noEmit` ✅ · `pnpm build` ✅ (คืน `next-env.d.ts` แล้ว)
- `pnpm test` ❌ 1 fail / 3058 ผ่าน — `server/share/config/product.spec.ts` Rule B คาด `signupEnabled === false` แต่ไฟล์ค้างของเจ้าของเป็น `true` · **ไม่ใช่จาก B8** ไม่ได้แก้ทั้งสองไฟล์

## ยังไม่ได้ตรวจ
- `pnpm test:int` / `pnpm test:e2e` (เจ้าของรัน) · ยังไม่ได้เปิดเบราว์เซอร์: 360px · ธีมมืด · เลื่อนสัปดาห์แล้วผลยังอยู่ (ทาง unit ตรวจได้แค่ "แก้ช่องแล้วผลยังอยู่")

## ความเสี่ยงให้ Crumb ดู
- ช่วงยาวมาก (เช่น 2000–2099) อ่านค้างทั้งหมดของร้านในครั้งเดียว — ตอนนี้ร้านเดียวข้อมูลน้อย ถ้าต้องการเพดานวันต้องเพิ่มกติกา
- การรวมไส้ด้วยชื่อ: ชื่อสะกดต่างกันเล็กน้อย ("ดาร์กช็อก" vs "ดาร์กช็อค") จะแยกเป็นสองแถว (ตั้งใจ — รวมแค่ trim)
- เลื่อนสัปดาห์ด้วย `<Link>` คง state ได้เพราะ route เดิม — ถ้าหน้าโหลดยอดสัปดาห์พัง (`summary=null`) การ์ดจะหายพร้อมผล

## ขั้นตอนของเจ้าของ (ตามลำดับ)
1. ตัดสินเรื่อง `signupEnabled` (คืน `false` หรือแก้ `product.spec.ts`) ให้ `pnpm test` ผ่าน
2. `pnpm test:int` (เคส B8 ใน `orderProduction.prisma.repository.int-spec.ts`)
3. warm `pnpm dev` แล้ว `pnpm test:e2e e2e/production`
4. เปิด /production ตรวจมือ: 360px · ธีมสว่าง/มืด · ‹ › แล้วผลยังอยู่ · วันเดียว · ช่วงผิด
5. review แล้ว commit
