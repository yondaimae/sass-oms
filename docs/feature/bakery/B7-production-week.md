# B7 · แท็บ "ทำ" ดู 7 วัน (ตารางแถว = วันส่ง)

> **สถานะ: ✅ Implemented รอบ 6 (23 ธ.ค. 2569 — ยังไม่ commit · int/e2e เขียนแล้วยังไม่รัน ดู `docs/crumb/B7-RESULT.md`)** · branch `feature/bakery-b7-production-week` (แตกจาก `develop` `67e6454`) · ต่อจาก B5 (`docs/feature/bakery/B5-production-tab.md`)

## บริบท/ปัญหา
ร้านรับพรีออเดอร์ ไม่มีวันปิดรับ และต้องใช้เวลาทำ 2–3 วัน → เจ้าของต้องเห็นหลายวันพร้อมกันเพื่อวางแผน แต่ `/production` ตอนนี้ดูได้วันเดียว
Trace: `productionSummaryRead.orchestrator.ts` อ่านวันเดียว (`sumPendingItems {on}` + `countPendingOrders {on}`) · repo `orderProduction.prisma.repository.ts` groupBy บน OrderItem · หน้า `production-page-client.tsx` มีปุ่มวันก่อน/ถัดไป + `?date=`

## แนวทางแก้ไข
- **state เดียว:** `?date=` (วันที่เลือก) เหมือนเดิม — ไม่มี param/ฟิลเตอร์ฝั่ง client เพิ่ม
- **หน้าต่าง 7 วัน** (คำนวณจาก `date` — pure ใน `orderDate.service.ts`, UTC calendar math): `from = today + 7·floor((date − today)/7)`, `to = from + 6` · ค่าเริ่มต้น = วันนี้..+6 · กดวันในหน้าต่างเดิมหน้าต่างไม่ขยับ · ย้อนอดีตได้
- **date ผิด/ว่าง/นอก 2000-01-01..2099-12-31 → วันนี้** (กัน year overflow)
- **Domain:** `orderDate.service.ts` เพิ่ม `addDaysToIso`, `diffInDays`, `productionWindowStart`, `isShopDateInRange` · `ProductionDueFilter` = `{before} | {after}` (ตัด `{on}` ที่ไม่ได้ใช้แล้ว) · `IOrderProductionRepository.readPendingWindow(workSpaceId, from, to)` คืน `{orders:{id,dueOn}[], items:(ProductionItemRow & {dueOn})[]}`
- **Repository:** อ่านออเดอร์ PENDING `{id,dueOn}` ในช่วง (`gte from, lte to`, scope workSpaceId) + `orderItem.groupBy` เพิ่ม `orderId` ใน `by` (Prisma groupBy ตาม relation ไม่ได้) แล้ว join ด้วย `orderId` → ได้ dueOn · ข้ามแถวที่ orderId ไม่อยู่ในออเดอร์ที่อ่านมา · 2 query รวด ไม่วนต่อวัน · อ่านสด ไม่ cache
- **Orchestrator (ขยาย production-summary-read เดิม ไม่มี use case ใหม่):** อ่านหน้าต่างครั้งเดียว → `days` (7 รายการ รวมวันว่าง `{date, orderCount, totalBalls}`) · `week` `{orderCount, totalBalls, groups}` · รายละเอียดวันที่เลือก (`groups/totalBalls/orderCount`) = กรองจากแถวชุดเดียวกัน (ห้าม query วันที่เลือกแยก) · `later` = `sumPendingItems/countPendingOrders {after: to}` → `{orderCount,totalBalls}` หรือ `null` · `overdue` ความหมายเดิม (เฉพาะ `date === today`, `{before: today}`) · ใช้ `summarizeProduction` ซ้ำทั้งวัน/สัปดาห์/เลยกำหนด · `window:{from,to}` ใน response
- **สิทธิ์/log:** `view_production` เดิม · usecase log แค่คำสั่ง ไม่ log ผลลัพธ์ (ไม่แก้)
- **Frontend:** `production-page-client.tsx` เรียง: หัวข้อ → ปุ่ม "‹ 7 วันก่อน" (from−7) / "วันนี้" (ซ่อนเมื่อ date = วันนี้) / "7 วันถัดไป ›" (from+7) + ช่องเลือกวัน (แทนปุ่มวันก่อน/ถัดไป) → **แถบ 7 วัน** (`components/production/production-week-strip.tsx`, grid 7 คอลัมน์เท่ากันทุกความกว้าง พอดี 360px; แต่ละช่อง = `Link ?date=` `scroll={false}`: วันสั้น · เลขวัน · จำนวนลูก (เด่น) · จำนวนออเดอร์; วันว่าง "–" สีจาง กดได้; วันนี้มีป้าย "วันนี้"; วันที่เลือก `aria-current="date"` + กรอบหนา/ตัวหนา ไม่พึ่งสีอย่างเดียว; `aria-label` = วันที่เต็ม + ยอด; ข้ามเดือนแสดงเดือนเหนือแถบ) → บรรทัด "รวม 7 วัน … ลูก · … ออเดอร์" กางดูรายแป้ง/ไส้ได้ (`<details>` ปิดเป็นค่าเริ่มต้น, `ProductionSummaryList`) + "หลังจากนี้ยังมีอีก …" เมื่อ `later` ไม่ null → ส่วนวันที่เลือก (หัววันที่เต็ม · แถบแดงเลยกำหนด · การ์ดแป้ง · รวมทั้งวัน · empty state — test id เดิมทั้งหมด)
- **ข้อความ:** key ใหม่ใน `messages/key/content/productionPage.ts` + `messages/locales/th/content/productionPage.ts` · ลบ `productionPrevDay/NextDay` ที่ไม่ใช้แล้ว · `shopWording.spec` ต้องผ่าน
- ไม่มี migration/schema/เมนู/permission/seed/dependency

## Tests
**Business rule (unit):** A หน้าต่าง: วันนี้→today..+6 · today+6 อยู่หน้าต่างเดิม · today+7→หน้าต่างถัดไป · เมื่อวาน→หน้าต่างก่อน (−7..−1) · ข้ามเดือน/ปี · date ผิด/นอกช่วง 2000–2099 → วันนี้ · B `days` 7 รายการเสมอรวมวันว่าง · C ยอดสัปดาห์ = ผลรวมของ 7 วัน (ลูก+ออเดอร์) · D ยอดวันที่เลือก = ช่องของวันนั้น และ query หน้าต่างครั้งเดียว (ไม่ query วันแยก) · E `later` null เมื่อไม่มี / มีค่าเมื่อมีออเดอร์หลัง `to` · F `overdue` กติกาเดิม (เฉพาะวันนี้) · G ออเดอร์ไม่มี item ในช่วงยังนับ orderCount ได้ตาม orders ที่อ่านมา; แถว item ที่ orderId ไม่อยู่ในที่อ่านมาถูกข้าม (repo)
**Wiring (unit):** repo spec: ออเดอร์ PENDING + groupBy `by` มี `orderId`, scope workSpaceId, ช่วง `gte/lte` เป็น DATE UTC · `{after}` = `gt` · helper วันที่ · `page.spec` ส่ง `date` ต่อให้ action · component spec แถบ 7 วัน (7 ลิงก์, `aria-current`, วันว่าง "–", aria-label)
**Int (เขียน ไม่รัน):** หลายออเดอร์ต่างวันในหน้าต่าง · วันแรก/วันสุดท้ายรวม วันนอกขอบ (from−1, to+1) ไม่รวม · DONE/CANCELLED/ร้านอื่น ไม่รวม · ย้าย dueOn แล้วยอดย้ายตาม · `{after}` นับเฉพาะหลัง `to`
**E2E (เขียน ไม่รัน):** ต่อ `e2e/production/production.e2e-spec.ts` (หน้าต่างอนาคตไกลที่ spec ใช้อยู่): แถบแสดงยอดถูก · กดอีกวัน → รายละเอียดด้านล่างเปลี่ยน หน้าต่างไม่เปลี่ยน · ย้ายวันส่ง → 2 ช่องเปลี่ยนตาม
**เทสต์เดิมที่ต้องแก้ (เพราะพฤติกรรมเปลี่ยน — รายละเอียดใน `docs/crumb/B7-RESULT.md`):** orchestrator spec (ตัด `{on}`), repo spec/int spec (ตัด `{on}` → ใช้หน้าต่างวันเดียว), e2e ขั้น "วันถัดไป" (ปุ่มถูกแทนด้วยการกดวันในแถบ)

## Verification
`pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm build` ต้องผ่าน (int/e2e เขียนแต่ไม่รัน — เจ้าของรัน) · ตรวจมือ (หน้าจอ 360px): แถบไม่เลื่อนแนวนอน · กดวัน → รายละเอียดเปลี่ยนแต่หน้าต่างอยู่ที่เดิม · "7 วันก่อน/ถัดไป" · "วันนี้" ซ่อนเมื่ออยู่วันนี้ · แก้วันส่งที่หน้า "กรอกออเดอร์" แล้วกลับมาดูแถบเปลี่ยนตาม

---

## รอบ 2 — เปลี่ยนแถบ 7 ช่องเป็นตาราง + แก้ hydration error (ทับส่วน UI/response ด้านบน)
เจ้าของไม่รับแถบ 7 ช่อง: ช่องว่างเยอะ และไม่บอกว่า "ต้องทำอะไร" → ใช้ **ตารางเดียว แถว = วันส่ง คอลัมน์ = แป้ง**
- **Hydration (root cause):** `production-date.ts` ใช้ `toLocaleDateString("th-TH")` — Node กับ Chrome ICU ต่างกัน (server "พ." / client "พุธ") → ใช้ array ค่าคงที่ (วัน/เดือนแบบสั้น-ยาว) + getter UTC + ปี พ.ศ. (+543) ไม่ใช้ Intl/toLocale* ในไฟล์นั้น · ไม่ใช้ `suppressHydrationWarning`
- **Response:** `days[]` มี `groups` ของวันนั้น (จากแถวหน้าต่างชุดเดียวกัน) · ตัด `groups/totalBalls/orderCount` ระดับบนทิ้ง · `overdue` คืนเมื่อหน้าต่างมีวันนี้ (`window.from === today`) ไม่ใช่เฉพาะ `date === today` · repository/หน้าต่าง/`?date=` เหมือนเดิม
- **UI (บนลงล่าง):** หัวข้อ+คำอธิบาย → แถวควบคุมเดียว: `‹` ช่วงวันที่ (เช่น "23–29 ธ.ค. 2569") `›` (ลิงก์ from∓7, aria-label "7 วันก่อน/ถัดไป") + "วันนี้" เมื่อหน้าต่างไม่มีวันนี้ (ตัดช่องเลือกวัน) → แถบแดงเลยกำหนด → การ์ดตาราง → บรรทัด `later`
- **ตาราง** (`components/production/production-week-table.tsx`): คอลัมน์ วันส่ง | แป้งแต่ละตัวของ `week.groups` | รวม | ลูกศร (แป้ง > 3 ตัว → ซ่อนคอลัมน์แป้ง เหลือ รวม) · แถววันที่มีออเดอร์ = ปุ่มสลับทั้งแถว (`aria-expanded`/`aria-controls`, สูง ≥ 44px) กางดูไส้ใต้แถวในการ์ดเดียวกัน (state ฝั่ง client ไม่ navigate กางหลายแถวได้) · วันว่าง = แถวจาง "ว่าง" ไม่ใช่ปุ่ม · แถวท้าย "รวม 7 วัน" พื้นหลังต่าง + จำนวนออเดอร์ กางดูไส้รวมสัปดาห์ · หน้าต่างว่างทั้งหมด → แสดง "ไม่มีออเดอร์ส่งใน 7 วันนี้" แทนแถวรวม · เปิดตั้งต้น: วัน `?date=` ถ้ามีออเดอร์ ไม่งั้นวันแรกที่มีออเดอร์ (รีเซ็ตเมื่อหน้าต่าง/วันเปลี่ยน)
- **โครง HTML:** แถว = `<button>` ที่จัด grid ด้วย `span` (ไม่ใช้ `<tr>` เพราะ tr เป็นปุ่มไม่ได้ · ไม่มี interactive ซ้อน/ตารางซ้อนผิด) · พื้นที่กางเป็น `div` ที่ `hidden` เมื่อปิด
- **ลบ:** `production-week-strip.tsx` + spec · ส่วนรายละเอียดวันที่เลือกเดิม · date input · key ข้อความที่ไม่ใช้แล้ว
- **Tests:** unit — `production-date` (7 วัน/12 เดือน/ข้ามปี + ไม่มี Intl/toLocale ในไฟล์) · orchestrator (`days[].groups`, ผลรวมวัน = สัปดาห์ทั้งรวมและต่อแป้ง, overdue ทุกวันในหน้าต่างวันนี้ / null หน้าต่างอื่น) · component ตาราง (2 แป้ง / >3 แป้ง / แถววันว่างไม่ใช่ปุ่ม / กางถูกไส้ / แถวเปิดตั้งต้น มี-ไม่มี date / หน้าต่างว่าง) · e2e เขียนใหม่ตามตาราง + fail เมื่อมี console error "Hydration"

---

## รอบ 3 — ตารางอ่านง่าย: สี · รวมแถวที่เปิดเป็นบล็อกเดียว · จำนวนแพ็กจริง
- **A. จำนวนแพ็กจริง (แทน "N ใบ" ที่เป็นจำนวนออเดอร์):** ระบบแยกถุง/กล่องไม่ได้ (PackType มีแค่ชื่ออิสระ + ballCount) → แสดงรวมเป็น **"{{packs}} แพ็ก"** · `packCount` = SUM(`OrderPack.quantity`) ของออเดอร์ค้างในวันนั้น · **ไม่บวก `OrderPreset.quantity`** (เลือกสูตรแล้วแพ็กของสูตรอยู่ใน OrderPack แล้ว — บวกซ้ำ = นับสองรอบ) · `readPendingWindow` เพิ่ม `orderPack.groupBy({by:['orderId'], _sum:{quantity}})` join ด้วย orderId เหมือนไอเท็ม (ข้ามแถวที่ออเดอร์ไม่อยู่ในชุดที่อ่าน) · response: `packCount` ต่อวันและ `week.packCount` จากแถวชุดเดียวกัน · ยังเก็บ `orderCount` (ใช้ตัดสินวันว่าง + aria-label ซึ่งเพิ่มจำนวนแพ็ก) · แพ็ก = 0 → ไม่แสดง · หัวแถบแดงเลยกำหนด "ใบ" → "ออเดอร์"
- **B. สี:** token ใหม่ `--production-*` ใน `app/globals.css` (:root + .dark) เปิดเป็น `--color-production-*` ใช้ผ่านคลาส Tailwind (ไม่มี hex ใน TSX) — ค่าตามที่เจ้าของกำหนด
- **C. เลย์เอาต์:** วันที่เปิดเป็นบล็อกเดียว — container เดียวถือพื้นหลัง + แถบซ้าย 6px ต่อเนื่อง + ขอบบน/ล่าง 2px สีแถบ · ปุ่มกับพื้นที่กางโปร่งใส ไม่มีเส้นคั่น · การ์ด `max-w-[560px]` · grid `minmax(100px,1.5fr) | แป้ง minmax(0,1fr) | รวม minmax(56px,1fr) | 28px` · หัวตาราง/แถวรวม 7 วันพื้นเข้ม · วันนี้สีส้ม · วันว่างบาง ~32px · เนื้อหากาง: การ์ดแป้งสีขาว 1 คอลัมน์ (มือถือ) / 2 คอลัมน์ตั้งแต่ sm เมื่อมี ≥2 แป้ง
- **Tests:** unit orchestrator (packCount ต่อวัน/สัปดาห์/ว่าง) · repo spec (query + join + ข้ามแถว) · int เขียนไม่รัน (รวมแพ็กต่อวัน, สูตร+แพ็กมือนับครั้งเดียว, DONE/CANCELLED/ร้านอื่น/นอกหน้าต่างไม่นับ) · component ("10 แพ็ก" / 0 ไม่แสดง) · e2e ตรวจ "x แพ็ก" ในหน้าต่างไกล

---

## รอบ 4 — ขัดหน้าตา (Crumb ตรวจหน้าจริงที่ 375px) — UI เท่านั้น ไม่แตะ server/ข้อมูล
- **ตัวเลข:** ตัด `tabular-nums` (ตัวเลข tabular ของ Satoshi บาง/เหลี่ยม) · ตัวเลขทั้งหมด semibold · รวมของแถว 24px · ต่อแป้ง 16px
- **หน่วยในการ์ดตอนกาง:** ตัวเลข semibold + "ลูก" 13px ปกติ สี `--production-sub` แยก span (key `productionBallUnit` ไม่มี HTML ในข้อความ)
- **คอลัมน์แป้ง:** แสดงเมื่อสัปดาห์มี 2–3 แป้ง · 1 แป้ง หรือ > 3 → `วันส่ง | รวม (ลูก) | ลูกศร` (`minmax(0,1fr) 4.5rem 20px`) · คอลัมน์รวมกว้างคงที่ 4.5rem ทุกแถว (หัวกับแถวชิดขวาตรงกัน — ใช้ 4.5rem แทน 5.5rem ตามตัวอย่าง เพื่อให้ 3 แป้งพอดี 360px)
- **วันว่าง:** พื้น `--card` แถบซ้าย 6px โปร่งใส สูง 40px สี `--production-empty-fg` · วันว่างติดกัน ≥ 2 วันรวมเป็นแถวเดียว "ส. 26 – อ. 29" / "ว่าง {{days}} วัน" · วันว่างเดี่ยว "พฤ. 24" / "ว่าง" · วันนี้ไม่ถูกรวมเสมอ (สีวันนี้ + ป้าย) · รวมแถวเป็น display only (`components/production/production-week-rows.ts` → `groupWeekRows`) server ยังคืน 7 วัน · test id: เดี่ยว `production-day-<date>`, รวม `production-empty-<from>_<to>`
- **ข้อความแพ็ก 14px** (แถววันและแถวรวม 7 วัน)
- **หน้าต่างว่างทั้งหมด:** แถววันนี้ (ถ้าอยู่ในหน้าต่าง) + แถวรวมวันว่าง แล้วข้อความ "ไม่มีออเดอร์ส่งใน 7 วันนี้"
- คงไว้: สี · บล็อกวันที่เปิด · การกาง · aria · focus ring · token ทุกตัวยังถูกใช้ (ไม่มีลบ)
- **Tests:** unit `groupWeekRows` (ไม่มีว่าง/เดี่ยว/ต้น/กลาง/ท้าย/วันนี้ตัดช่วง/ว่างทั้งหมด มี-ไม่มีวันนี้) · component (1, 2, > 3 แป้ง · รวมแถว · วันนี้ไม่ถูกรวม · หน่วยแยก span · หน้าต่างว่าง) · e2e ปรับเคสที่นับ 7 แถว/ชี้แถววันว่าง + ล้างออเดอร์ก่อนทุกเคส

---

## รอบ 5 — คอลัมน์แป้งมาจากตาราง Product
เดิมคอลัมน์มาจากแป้งที่มีออเดอร์ในหน้าต่าง → แป้งที่ยังไม่มีออเดอร์ไม่มีคอลัมน์ · เจ้าของต้องการเห็นแป้งทุกตัวของร้าน
- **Backend:** `ProductionSummaryReadOrchestrator` รับ `ICatalogOrderOptionsRepository` (contract เดิม, `order.container.ts` ส่ง `catalog` = `presetPublicService()` ตัวเดิม) · เรียก `listOrderOptions(workSpaceId)` ใน `Promise.all` เดิม ใช้แค่ `products` (เปิดอยู่ ไม่ถูกลบ เรียง sortOrder) · ไม่ query ตาราง catalog จาก order · ไม่มี contract ใหม่ · ไม่ cache
- **Response:** `doughs: {productId, name}[]` จาก pure function `buildProductionDoughs` ใน `productionSummary.service.ts`: (1) แป้งที่เปิดอยู่ทั้งหมดตามลำดับ catalog ด้วยชื่อปัจจุบัน (2) แป้งที่มีแถวในหน้าต่างแต่ไม่อยู่ใน catalog (ปิด/ลบแล้วแต่ค้างในออเดอร์) ด้วยชื่อ ณ ตอนสั่งของแถวล่าสุด เรียงชื่อไทย · **INVARIANT:** ทุกวันและสัปดาห์ ผลรวมตาม `doughs` = ยอดลูกรวม
- `days[].groups` / `week.groups` เรียงตาม `doughs` และใช้ชื่อเดียวกับหัวคอลัมน์ (`alignGroupsToDoughs`) — ไม่เติมแป้งที่ไม่มีลูก · `overdue.groups` ไม่เปลี่ยน
- **UI:** คอลัมน์จาก `doughs` (แสดงเมื่อ 2–3 แป้ง · 1 หรือ > 3 → วันส่ง | รวม (ลูก)) · แป้งที่ไม่มีลูกในวันนั้น "–" รวมถึงแถวรวม 7 วัน · หัวแป้ง `line-clamp-2 break-words` ชิดขวา ชิดล่างร่วมกับหัวอื่น 12px (< sm) / 13px (≥ sm) คง `title` · หน้าต่างว่างก็มีคอลัมน์เดียวกัน · การ์ดที่กางยังแสดงเฉพาะแป้งที่มีลูก · คอลัมน์วันลด min เป็น 64px ให้หัว "แป้งชาไทย" มีที่ 2 บรรทัดที่ 360px
- **Tests:** unit pure function (ไม่มีออเดอร์ = แป้งทุกตัวตามลำดับ catalog · เปลี่ยนชื่อใช้ชื่อปัจจุบัน · ปิดแล้วมีออเดอร์ต่อท้าย · ปิดแล้วไม่มีออเดอร์ไม่มี · invariant) · orchestrator (mock catalog · หน้าต่างว่างยังได้ doughs · groups เรียง/ชื่อตาม doughs) · component (2 แป้งมีออเดอร์แป้งเดียว → หัวครบ + "–" · 1 และ 4 แป้ง → รวมอย่างเดียว · หน้าต่างว่าง · การ์ดเฉพาะแป้งที่มีลูก) · e2e ตรวจหัวแป้งแบบมีเงื่อนไข (seed มีแป้งเดียว — ไม่เพิ่มแป้งในฐานที่ใช้ร่วม)

---

## รอบ 6 — สัปดาห์ปฏิทินจันทร์–อาทิตย์ (เห็นวันที่ผ่านมาแล้ว) + ออเดอร์ที่เสร็จแล้ว (แสดงอย่างเดียว)
- **หน้าต่าง:** `from` = จันทร์ของสัปดาห์ที่มี `date` (`weekStartMonday`, UTC — อาทิตย์เป็นวันสุดท้ายของสัปดาห์ที่เริ่มจันทร์ก่อนหน้า) `to` = อาทิตย์ · แทน `productionWindowStart`/`diffInDays` (ลบแล้ว) · กติกา `?date=` ผิด/ว่าง/นอกช่วงคงเดิม · "หน้าต่างมีวันนี้" = `from <= today <= to` (overdue, ปุ่ม "วันนี้") · ‹ › = from ∓ 7 (label "สัปดาห์ก่อน/ถัดไป")
- **ไม่นับซ้ำ:** `overdue` = ค้างที่วันส่ง < `from` (สัปดาห์ก่อน) เฉพาะสัปดาห์ที่มีวันนี้ · ค้างที่เลยกำหนดในสัปดาห์นี้อยู่ในแถวของตาราง · **INVARIANT (สัปดาห์ปัจจุบัน): overdue + week + later = ออเดอร์ค้างทั้งหมด (ออเดอร์และลูก)** · หัวแถบแดง "มีออเดอร์ค้างจากสัปดาห์ก่อน {{orders}} ออเดอร์" (ข้อความรอง "วันส่งผ่านไปแล้วแต่ยังค้างอยู่ — รวม … ลูก" ยังอ่านถูก)
- **ออเดอร์เสร็จแล้ว:** `readDoneWindow(workSpaceId, from, to)` (order.findMany DONE + orderPack.groupBy ตาม orderId, join · 2 query ไม่วนต่อวัน · ไม่อ่าน CANCELLED) → ต่อวัน/สัปดาห์ `doneOrderCount`, `donePackCount` · **DONE ไม่นับ**ในลูก/คอลัมน์แป้ง/packCount/ยอดสัปดาห์/overdue/later
- **แถว** (`groupWeekRows`): มีค้าง = แถวทำงาน — วันที่ผ่านมาแล้ว = สีเลยกำหนด (`--production-overdue*` ปิด/เปิดพื้นเดียวกัน แถบ/ขอบตามกติกาเดิม) + ป้าย "เลยกำหนด" + aria-label · ไม่มีค้างแต่มีเสร็จแล้ว = แถวบาง 40px พื้น card "✓ เสร็จแล้ว {{packs}} แพ็ก" (สี `--production-number`) ไม่กาง ไม่รวมกับวันว่าง (วันนี้คงสี/ป้าย) · ไม่มีทั้งสอง = "ว่าง" ทุกวัน · วันว่างติดกันรวม "จ. 21 – อ. 22" / "ว่าง 2 วัน" · อดีตกับอนาคตไม่รวมกัน · วันนี้ไม่ถูกรวม
- ใต้ชื่อวัน/รวมทั้งสัปดาห์: มีเสร็จแล้ว → "เหลือ {{packs}} แพ็ก · เสร็จแล้ว {{done}}" (done = แพ็กที่เสร็จ) · ไม่มี → "{{packs}} แพ็ก" · aria-label เพิ่ม "เสร็จแล้ว {{done}} ออเดอร์"
- แถวรวม "รวมทั้งสัปดาห์" (ค้างเท่านั้น) · หน้าต่างไม่มีค้าง: มีเสร็จแล้ว → "ทำเสร็จหมดแล้วในสัปดาห์นี้" / ไม่มีเลย → "ไม่มีออเดอร์ส่งในสัปดาห์นี้"
- **เปิดตั้งต้น** (`initialOpenDay`): วัน `?date=` ถ้ามีค้าง → วันแรกตั้งแต่วันนี้ที่มีค้าง → วันแรกที่มีค้าง
- token ใหม่ `--production-overdue`, `--production-overdue-bar`, `--production-overdue-badge-fg`
- **Tests:** unit จันทร์ครบ 7 วัน/ข้ามเดือน/ข้ามปี · `groupWeekRows` (อดีต/เลยกำหนด/วันนี้/อนาคต/เสร็จแล้ว/อดีตทั้งสัปดาห์) · `initialOpenDay` · orchestrator (overdue < from, ไม่มีในสัปดาห์อื่น, done counts, invariant ด้วย fake repo รวมเสร็จหมด/ย้อนเป็นค้าง/ยกเลิก) · repo spec `readDoneWindow` · component (เลยกำหนด, ว่าง vs เสร็จแล้ว, เหลือ/เสร็จแล้ว, เสร็จหมดทั้งสัปดาห์) · int (เขียน ไม่รัน) done packs ต่อวัน + ย้อนเป็นค้าง · e2e ใช้สัปดาห์อนาคตไกล (อังคาร–พฤหัส) + เมื่อวานรองรับทั้งกรณีวันจันทร์/วันอื่น
