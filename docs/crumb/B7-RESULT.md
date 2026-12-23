# B7 · แท็บ "ทำ" ตารางสัปดาห์ — ผลลัพธ์สุดท้าย (รอบ 7)

branch `feature/bakery-b7-production-week` (แตกจาก `develop` `67e6454`) · แผน `docs/feature/bakery/B7-production-week.md` (หัวข้อรอบ 2–6 · รอบ 7 อยู่ในไฟล์นี้) · ยังไม่ commit
รอบ 1 แถบ 7 วัน → 2 ตาราง + hydration → 3 สี/แพ็ก → 4 ขัดหน้าตา → 5 คอลัมน์แป้งจาก Product → 6 สัปดาห์จันทร์–อาทิตย์ + ออเดอร์เสร็จแล้ว → 7 ข้อความแพ็กบรรทัดที่สอง

## สิ่งที่เปลี่ยน (ตามไฟล์ — รวมทุกรอบ)
- `orderDate.service.ts` — รอบ 6: `weekStartMonday` แทน `productionWindowStart`/`diffInDays` (ลบ)
- `orderProduction.repository.ts` + prisma — `readPendingWindow` (orders + groupBy items/packs) · รอบ 6: `readDoneWindow` (DONE orders + groupBy packs, join orderId, ไม่อ่าน CANCELLED)
- `productionSummary.service.ts` — `buildProductionDoughs`/`alignGroupsToDoughs` (คอลัมน์แป้งจาก Product)
- `productionSummaryRead.orchestrator.ts` — สัปดาห์จันทร์–อาทิตย์ · `overdue` = ค้างก่อน `from` เฉพาะสัปดาห์ที่มีวันนี้ · `days[]`/`week` มี `doneOrderCount`/`donePackCount` (แสดงอย่างเดียว) · catalog ผ่าน contract เดิม
- `components/production/production-week-rows.ts` — `groupWeekRows` (working/overdue · done · today-empty · empty run แยกอดีต/อนาคต) + `initialOpenDay`
- `production-week-table.tsx` — แถวเลยกำหนด (สีแดง + ป้าย) · แถว "✓ เสร็จแล้ว x แพ็ก" · "เหลือ x แพ็ก · เสร็จแล้ว y" · ข้อความเสร็จหมด/ไม่มีออเดอร์ · รอบ 7: ข้อความแพ็กเป็นบรรทัดที่สองในปุ่มเดียวกัน (`col-span-full`, 14px, ชิดซ้าย, testid `production-row-sub`) · ป้าย "เลยกำหนด" ย้ายไปต้นบรรทัดนั้น (มีป้ายหรือข้อความแพ็กจึงแสดง) · "วันนี้" อยู่ข้างชื่อวัน · ชื่อวัน/ชื่อแถวรวมไม่ตัดบรรทัด (testid `production-row-label`) · "รวมสัปดาห์" 16px ต่ำกว่า sm / 17px ตั้งแต่ sm
- `production-page-client.tsx` — ปุ่ม "วันนี้" ซ่อนเมื่อ `from <= today <= to` · `app/globals.css` token `--production-overdue*` 3 ตัว · messages (label สัปดาห์ก่อน/ถัดไป, หัวแถบแดงใหม่, key เสร็จแล้ว · รอบ 7 "รวมทั้งสัปดาห์" → "รวมสัปดาห์")

## การตัดสินใจ / ส่วนที่ต่างจากโจทย์
- "เสร็จแล้ว {{done}}" ใต้ชื่อวัน = **จำนวนแพ็กที่เสร็จ** (ต่อจาก "เหลือ x แพ็ก") · aria-label นับเป็นออเดอร์ ("เสร็จแล้ว n ออเดอร์")
- label ‹ › เปลี่ยนเป็น "สัปดาห์ก่อน/ถัดไป" และ aria ของตาราง "ยอดส่งรายวันทั้งสัปดาห์" (ไม่ได้สั่งตรงๆ แต่ "7 วัน" ไม่ตรงความหมายแล้ว)
- **component ของรอบนี้เขียนโค้ดก่อน spec** (ส่วน server/helper เขียน spec ก่อน) — เทสต์ component ผ่านทันทีเมื่อเขียน จึงไม่เคยเห็น red
- **พบบั๊กที่ค้างจากรอบ 2:** `e2e/packing/packing.e2e-spec.ts` ยังใช้ `production-total`/`production-row` ที่ถูกลบไปแล้ว (จะ fail) → แก้เป็นแถวตาราง + ตรวจแถว "เสร็จแล้ว" หลังกดเสร็จ
- รอบ 7: spec เขียนก่อน (red 5 เคส) แล้วจึงแก้ component · สี/aria/testid เดิม/การกาง/ข้อมูลไม่เปลี่ยน (เพิ่ม testid ใหม่ 2 ตัวไว้ให้เทสต์จับบรรทัด)
- ยังไม่ได้เปิดเบราว์เซอร์ตรวจเอง (ต้อง login + DB จริง)

## เทสต์เดิมที่แก้ (ไม่มีลบ/skip)
- `orderDate.service.spec.ts` — ชุดหน้าต่างยึดวันนี้ → ชุดจันทร์–อาทิตย์ (พฤติกรรมเปลี่ยน) · ตัด assert `diffInDays` (ฟังก์ชันถูกลบ)
- `productionSummaryRead.orchestrator.spec.ts` — mock `readDoneWindow`, `week` มี done fields, ชื่อ describe ตามหน้าต่างใหม่ (NOW = จันทร์ จึงผลเดิมยังถูก) + ชุดรอบ 6 + invariant
- `production-week-rows.spec.ts` — fixture เริ่มจันทร์ + done fields, รูปแถวใหม่ (อดีต/เสร็จแล้ว) · `production-week-table.spec.tsx` — "รวม 7 วัน" → "รวมทั้งสัปดาห์", "ใน 7 วันนี้" → "ในสัปดาห์นี้", fixture done fields + เคสรอบ 6 · รอบ 7: "รวมทั้งสัปดาห์" → "รวมสัปดาห์" (ชื่อเปลี่ยน) + เคสบรรทัดที่สอง 4 เคส · e2e ไม่มีที่ assert ชื่อแถวรวม จึงไม่แก้
- e2e `production.e2e-spec.ts` — วันส่งย้ายไปสัปดาห์อนาคตไกล (จันทร์ของ today+14, อังคาร–พฤหัส) · แถวว่างที่คาดเปลี่ยน · เมื่อวาน: แถวเลยกำหนด หรือแถบแดง (วันจันทร์) · ลิงก์ "สัปดาห์ก่อน/ถัดไป" · e2e `packing.e2e-spec.ts` — บั๊กข้างบน
- int: เพิ่ม 2 เคส (done packs ต่อวัน, ย้อนเป็นค้าง) — เคสเดิมไม่แก้

## Gates
`pnpm lint` ✅ · `pnpm exec tsc --noEmit` ✅ · `pnpm test` ✅ (500 ไฟล์ / 3013 เทสต์) · `pnpm build` ✅ (คืน `next-env.d.ts` แล้ว) · int/e2e ไม่ได้รัน

## จุดเสี่ยงให้ Crumb ดู
1. แถววันนี้ที่ "เสร็จแล้ว": สีวันนี้ + ข้อความสี `--production-number` บนพื้นส้ม — เช็คความชัดทั้งสองธีม · แถวเลยกำหนดบนพื้นแดงอ่อน/แดงเข้ม (dark)
2. e2e เมื่อวาน: กรณีวันจันทร์กับวันอื่นแยกสาขา — รันได้เพียงสาขาเดียวต่อวัน
3. หน้า 360px: ชื่อวัน `whitespace-nowrap` — "พ. 23" + ป้าย "วันนี้" อาจล้นคอลัมน์วัน (ขั้นต่ำ 64px) ไปชิดคอลัมน์แป้งเมื่อมี 3 แป้ง · บรรทัดที่สองยาวมากยังตัดบรรทัดได้ตามปกติ
4. คอลัมน์แป้ง > 3 (รวมแป้งที่ปิดแล้วแต่ค้าง) → คอลัมน์แป้งหายทั้งตาราง

## ขั้นตอนของเจ้าของ (ตามลำดับ)
1. `pnpm dev` เปิด `/production` (360px + desktop, light/dark): เห็นจันทร์/อังคารที่ผ่านมา · ค้างวันที่ผ่านมาเป็นแดง "เลยกำหนด" · วันที่เสร็จหมดเป็น "✓ เสร็จแล้ว" · ไม่มี Hydration error
2. `pnpm test:int` (เฉพาะ `orderProduction`/`order.prisma`)
3. `pnpm test:e2e e2e/production e2e/packing`
4. `git checkout -- next-env.d.ts` (ถ้าเปลี่ยน) → review diff → commit เอง
