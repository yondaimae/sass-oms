# Billing Report — Workspace Letterhead (CSV header + PDF header, group-by-room)

> **สถานะ:** ✅ **Implemented** — ตาม TDD ทุกไฟล์ (เขียน spec ก่อน confirm red แล้วค่อยแก้โค้ดให้ผ่าน) ตรงตาม
> แผนทุกจุด
>
> **Revision 2** — user ขอเพิ่ม: ให้ `BillingReportLetterhead` โชว์บนหน้าจอด้วย ไม่ใช่ print-only อย่างเดียว
> (เดิม `hidden print:flex`) — เปลี่ยนเป็น `flex` ธรรมดา (โชว์ตลอด ทั้งจอและตอนพิมพ์) คงสไตล์ letterhead
> เรียบแบบเดิมไว้ (ไม่เปลี่ยนไปใช้พื้นหลัง gradient สีเขียวแบบ `InvoiceCapture.tsx` ที่ใช้ตอน export ใบแจ้งหนี้
> เป็นรูปภาพ — ผู้ใช้เลือก option "โชว์บนหน้าจอด้วย" ไม่ใช่ "เปลี่ยนดีไซน์ให้เหมือน InvoiceCapture" ตอนถูกถาม)

## บริบท/ปัญหา

`/billing/report` export ทั้ง CSV และ PDF ตอนนี้ไม่มี "หัวเอกสาร" แบบเอกสารบิลจริง (ไม่มีชื่อ/ที่อยู่/เบอร์โทร
หอพัก) และ CSV เป็นแถวเรียงตามห้องแบบ flat ไม่มีเส้นแบ่ง/ยอดรวมระหว่างห้อง — user ขอ 2 อย่าง:
1. CSV: เพิ่ม header ข้อมูล workspace (เหมือนเอกสารบิล) + group รายจ่ายตามห้อง
2. PDF (ทั้งฉบับ และรายห้อง): เพิ่ม header ข้อมูล workspace เหมือนกัน

**ข้อมูล workspace ที่มีจริง** (`server/workSpaces/domain/entities/workSpace.entity.ts:1-16`): `name`
(required), `logoUrl`, `address`, `mobile`, `phone` — ไม่มี tax id/email ในสคีมาเลย ดึงผ่าน
`workSpaceProfileReadAction()` (ไม่รับ parameter, resolve workspace จาก auth session เอง) — หน้า
`/billing/page.tsx` เรียกอยู่แล้ว (บรรทัด 111) เก็บแค่ `Pick<WorkSpaceProps, 'name'|'logoUrl'>` ส่งเข้า
`InvoiceCapture` เป็น letterhead ของใบแจ้งหนี้ (โลโก้+ชื่อ, ไม่มี address/phone) — หน้า `/billing/report` ยังไม่
เคย fetch workspace profile เลย เป็นของใหม่ทั้งหมด (แต่จะดึง address/phone มาโชว์ด้วย ต่างจาก `InvoiceCapture`
ที่ไม่โชว์ เพราะโจทย์นี้ต้องการ "เหมือนเอกสารบิล" ที่ควรมีที่อยู่/เบอร์ติดต่อครบ)

## แนวทางแก้ไข — Frontend-only

### 1. CSV — `billingReport.export.ts`

- `buildReportPeriodLabel(cyclePeriod)` — helper ใหม่ (export) คืนข้อความ
  `"รายงานบิลประจำเดือน {monthLabel} {year} (สถานะ: {status})"` จาก `cyclePeriod.cycleMonth/cycleYear/status`
  (reuse `monthOptions` จาก `billing.types.ts`) — ใช้ร่วมกันทั้ง CSV header และ PDF letterhead กันข้อความเพี้ยน
  ไม่ตรงกันระหว่างสองที่
- `buildBillingReportCsvContent(cyclePeriod, workSpace?)` รับ `workSpace: ReportWorkspaceInfo | null` เพิ่ม —
  ประกอบ header rows (ชื่อ/ที่อยู่/โทร/ช่วงบิล — เฉพาะ field ที่มีค่า) ก่อน `CSV_HEADER`
- `buildBillingReportCsvRows` เพิ่มแถว **subtotal ต่อท้ายรายการของแต่ละห้อง** (`ยอดรวมห้องนี้` ในคอลัมน์
  "รายการ") เป็นเส้นแบ่งกลุ่มระหว่างห้อง — ยังคง column shape เดิม (8 คอลัมน์) ไม่ตัด "ห้อง" ออกจากทุกแถว
  (ยังใช้ pivot ใน Excel ได้เหมือนเดิม แค่เพิ่มจุดสรุปให้เห็นชัดว่าห้องนี้จบตรงไหน)

### 2. PDF — component ใหม่ `BillingReportLetterhead.tsx`

โชว์เฉพาะตอนพิมพ์ (`hidden print:flex`) วางบนสุดของ `<main>` ใน `page.tsx` (นอก div ที่ถูก `print:hidden`
ครอบ และนอก logic `printRoomId` ที่ซ่อนการ์ดห้องอื่น — ต้องโชว์ทั้งตอนพิมพ์ทั้งฉบับและพิมพ์รายห้อง) เนื้อหา:
โลโก้ (ถ้ามี) + ชื่อ + ที่อยู่ + เบอร์โทร + `buildReportPeriodLabel()` เดียวกับที่ CSV ใช้

### 3. `page.tsx` — fetch workspace profile ครั้งเดียวตอน mount

`useEffect(() => { workSpaceProfileReadAction().then(...) }, [])` เก็บ
`Pick<WorkSpaceProps, 'name'|'logoUrl'|'address'|'phone'|'mobile'>` ส่งเข้า `BillingReportLetterhead` และเข้า
`exportInvoiceItemsToCsv(cyclePeriod, workSpace)`

## Tests

### Business rule tests

- **Rule A** — `it('includes workspace name/address/phone as header rows before the column header when workspace info is provided')`
- **Rule B** — `it('includes the report period label as a header row even when workspace is null, as long as cyclePeriod has cycleMonth/cycleYear')`
- **Rule C** — `it('omits a header field row when that workspace field is missing (no blank line for it)')`
- **Rule D** — `it('inserts a "ยอดรวมห้องนี้" subtotal row after each room\'s line items')`
- **Rule E** — `it('BillingReportLetterhead renders nothing when there is no workspace and no cyclePeriod')`
- **Rule F** — `it('BillingReportLetterhead is hidden on screen and only visible via print CSS (hidden print:flex)')`

### Wiring

- `billingReport.export.spec.tsx` — ปรับ row-count assertions เดิมให้รวม subtotal rows
- `BillingReportLetterhead.spec.tsx` — ไฟล์ใหม่

## Verification

`pnpm lint` / `tsc --noEmit` / `pnpm test` ผ่านทั้งหมด + manual verify บน `pnpm dev`: ตั้งค่าโลโก้/ที่อยู่/เบอร์
โทรใน Settings > ข้อมูลหอพัก แล้วเปิด `/billing/report` → กด CSV เห็น header 3-4 บรรทัดก่อนตาราง + เส้นแบ่งยอด
รวมห้อง → กด PDF (ทั้งฉบับ) เห็น letterhead บนสุดของกระดาษ → กดพิมพ์รายห้องเดียว เห็น letterhead เดิมด้วย
