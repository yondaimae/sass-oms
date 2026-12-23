# B5 · แท็บ "ทำ" — สรุปยอดที่ต้องทำของวันนั้น

> **สถานะ: ✅ Implemented (20 ธ.ค. 2569 — ยังไม่ commit · รอเจ้าของรัน phase seed / ตรวจมือ / test:int / test:e2e ตาม `docs/crumb/B5-RESULT.md`)** · เจ้าของสั่ง 20 ธ.ค. 2569 ("ทำเป็นสรุปรวมของวันนั้นๆ จะแยกเป็นอีกเมนูก็ได้") · คนลงมือ: Claude Code · branch `feature/bakery-b5` (แตกจาก `feature/bakery-b4` `c4b3f01`)
> ที่มา: CLAUDE.md "บริบท Bakery" (แท็บ "ทำ" = ยอดต่อแป้ง/ไส้ แบ่งตามวันส่ง) · ต่อจาก B4 — อ่าน "ส่งต่อ B5" ใน `docs/crumb/B4-RESULT.md`
> ลำดับ: … B4 ✅ → **B5 (ชิ้นนี้)** → B6 แท็บ "แพ็ก" + กดเสร็จแล้ว

## บริบท/ปัญหา
- B4 จดออเดอร์ได้แล้ว (`orders.Order` · `OrderItem` · `OrderPack`) แต่ร้านยังไม่เห็นว่า **วันนี้ต้องทำแป้ง/ไส้อะไรรวมกี่ลูก** ต้องไล่บวกเองทีละออเดอร์
- เจ้าของต้องการ "สรุปรวมของวันนั้นๆ" เช่น วันส่ง 24 ธ.ค. — แป้งกะทิ · ดาร์กช็อก รวม 45 ลูก จากออเดอร์ของทุกคน · แยกเป็นเมนูใหม่ได้
- **หลักห้ามหลุด:** คำนวณจากออเดอร์ชุดเดียวกับหน้า `/` ไม่มีการจดแยก — แก้วันส่ง/จำนวนที่ออเดอร์แล้วหน้านี้เปลี่ยนตามทันที (อ่านสดทุกครั้ง · ไม่ cache)
- ข้อมูลที่มีแล้ว (trace จากโค้ด B4):
  - `OrderItem` เก็บ `productId` · `productAttributeId` · `productName` · `attributeName` (ชื่อ ณ ตอนสั่ง) · `ballCount` · `workSpaceId` — `prisma/schema/order.prisma`
  - `Order.dueOn` เป็น `@db.Date` · index `(workSpaceId, status, dueOn)` รองรับการอ่านแบบนี้อยู่แล้ว
  - แปลงวันที่ / "วันนี้" ไทย: `server/order/domain/services/orderDate.service.ts` (`todayInShopTimeZone` · `isoDateToDbDate` · `dbDateToIsoDate`)

## หน้า `/production` = "ทำ" (เมนูใหม่ระดับบนสุด ต่อจาก "กรอกออเดอร์")
- **เลือกวันส่ง** (ค่าเริ่มต้น = วันนี้ตามเวลาไทย) · ปุ่ม ‹ วันก่อน · วันถัดไป › · URL `/production?date=YYYY-MM-DD` (refresh/แชร์ลิงก์ได้)
- **ตารางสรุปของวันนั้น** (มือถือเป็นการ์ด/แถวเรียง):

  | แป้ง | ไส้ | รวม |
  |---|---|---|
  | แป้งกะทิ | ดาร์กช็อก | 45 ลูก |
  | แป้งกะทิ | เผือก | 20 ลูก |
  | แป้งธรรมดา | — | 10 ลูก |

  - จัดกลุ่มตามแป้ง (หัวแป้งพร้อมยอดรวมของแป้งนั้น) แล้วไส้ใต้แป้ง · ท้ายตาราง: **รวมทั้งวัน x ลูก · y ออเดอร์**
- **แถบแดง "เลยกำหนด"** (เฉพาะตอนดูวันนี้): ถ้ามีออเดอร์ค้างที่วันส่ง **ก่อนวันนี้** → แถบแดง "มีออเดอร์เลยกำหนด n ใบ" + ยอดรวมแป้ง/ไส้ของออเดอร์เหล่านั้นแยกอีกตาราง (ยังต้องทำ/ส่งอยู่ — ไม่ให้หลุดสายตา)
- วันที่ไม่มีออเดอร์ → "ไม่มีออเดอร์ส่งวันนี้" (ดูวันอื่น: "ไม่มีออเดอร์ส่งวันที่เลือก") · หน้านี้อ่านอย่างเดียว (แก้ที่หน้า `/`)

## กติกาธุรกิจ
1. นับเฉพาะออเดอร์ **ค้าง (`PENDING`)** — ยกเลิกแล้วไม่นับ · เสร็จแล้ว (`DONE` — B6) ไม่นับ (ทำไปแล้ว)
2. ของวันไหน = `Order.dueOn` เท่ากับวันที่เลือก (วันตามปฏิทิน ไม่แปลงเขตเวลา)
3. รวมตามคู่ **(แป้ง, ไส้) ด้วย id** — คู่เดียวกันจากหลายออเดอร์บวกกันเป็นแถวเดียว · แป้งไม่มีไส้ = แถวของตัวเอง ("—")
4. **ชื่อที่แสดง** = ชื่อ ณ ตอนสั่งใน `OrderItem` (ไม่ต้องเรียก catalog) · ถ้า id เดียวกันมีหลายชื่อ (เปลี่ยนชื่อใน catalog ระหว่างออเดอร์) ใช้ชื่อจากออเดอร์ที่บันทึกล่าสุด
5. แก้วันส่ง/จำนวน/ยกเลิก ที่หน้า `/` → เปิดหน้านี้ใหม่เห็นยอดใหม่ทันที (อ่าน DB สดทุก request · ห้าม cache — CLAUDE.md incident 2026-11-19)
6. "เลยกำหนด" = `PENDING` และ `dueOn < วันนี้ (Asia/Bangkok)` — แสดงเฉพาะตอนวันที่เลือก = วันนี้
7. เรียง: แป้งตามชื่อ (ไทย) → ไส้ตามชื่อ · แป้งไม่มีไส้ขึ้นก่อนไส้ของแป้งเดียวกัน
8. ทุกอย่าง scope `workSpaceId` จาก `getAuthorizedActionContext()` · ออเดอร์ร้านอื่นไม่ปน
9. วันที่ใน URL ผิดรูปแบบ/ไม่มีจริง → ใช้วันนี้ (ไม่ error)

## แนวทางแก้ไข (ทีละ layer)
### Backend — `server/order` (domain เดิม — อ่านตารางของตัวเองเท่านั้น ไม่ข้าม domain)
- `domain/repositories/orderProduction.repository.ts` — `IOrderProductionRepository`:
  ```ts
  type ProductionDueFilter = {on: string} | {before: string}; // วันส่งวันนั้น / ก่อนวันนั้น (เลยกำหนด)
  sumPendingItems(workSpaceId: string, due: ProductionDueFilter): Promise<ProductionItemRow[]>;
  countPendingOrders(workSpaceId: string, due: ProductionDueFilter): Promise<number>;
  // ProductionItemRow = {productId, productAttributeId|null, productName, attributeName|null, ballCount (รวม), latestAt: Date}
  ```
- `infrastructure/prisma/orderProduction.prisma.repository.ts` — **`groupBy`** บน `OrderItem` ด้วย `[productId, productAttributeId, productName, attributeName]`
  `_sum.ballCount` · `_max.createdAt` · where `{workSpaceId, order: {is: {workSpaceId, status: 'PENDING', dueOn}}}` (relation ภายใน domain เดียวกัน) · นับออเดอร์ด้วย `order.count`
  — ไม่ `findMany` มาวนรวมใน JS (CLAUDE.md "Batch Writes")
- `domain/services/productionSummary.service.ts` — pure: รวมแถวที่ id เดียวกันแต่ชื่อต่าง (กติกา 4) · จัดกลุ่มตามแป้ง + ยอดต่อแป้ง + ยอดทั้งวัน · เรียง (กติกา 7)
- `applications/production-summary-read/` — orchestrator: ตรวจ/แก้วันที่ (กติกา 9) → อ่านของวันนั้น (+ เลยกำหนดถ้าเป็นวันนี้) → service → `{date, today, groups, totalBalls, orderCount, overdue: {orderCount, groups, totalBalls} | null}` · use case **read** (`logReadSuccess` · เพิ่มเข้า `architecture/readUseCaseLogging.spec.ts`)
- `infrastructure/actions/productionSummary.action.ts` — `getAuthorizedActionContext(traceId, 'view_production')` · ไม่ใช่ mutation (ไม่ revalidate)
- container: เพิ่มใน `di/order.container.ts`

### เมนู + สิทธิ์ (ครบชุด "Dynamic Menu" 1–8)
- Feature ใหม่ `production_management` ทุกแผน · Permission **`view_production` ตัวเดียว** (หน้าอ่านอย่างเดียว — ไม่สร้าง add/change/delete ที่ไม่มี action ใช้; B6 ตัดสินสิทธิ์ของ "เสร็จแล้ว" เอง)
- RolePermission: OWNER (+ SUPER_ADMIN ตามกติกาเดิมของ `SHOP_FEATURE_KEYS`) · OPERATOR ไม่ได้ (เจ้าของเปิดเองด้วยแถว `RolePermission`)
- Menu ระดับบนสุด "ทำ" · icon `chef-hat` (เพิ่ม mapping ใน `components/dashboard/menuIcons.ts`) · url `/production` · `number 0.5` (ระหว่าง "กรอกออเดอร์" 0 กับ "ตั้งค่าร้าน" 1 — `Menu.number` เป็น Float ไม่ต้องเลื่อนแถวเดิม)
- `prisma/planCatalog.ts` · `prisma/seedCatalog.ts` · phase seed `prisma/seed-bakery-b5-production-menu.ts` (+ planner แบบเดียวกับ B4 — ตัววางแผนของ B2 สำหรับเมนูระดับบนสุด · registry · Makefile)
- route guard `useRequirePermission('view_production')`

### Frontend
- `app/(dashboard)/(protected)/production/page.tsx` (SSR — อ่าน `searchParams.date` แล้วเรียก action) + `production-page-client.tsx` (ปุ่มเลื่อนวัน = `<Link>` เปลี่ยน `?date=` · ช่องเลือกวันที่)
- `components/production/production-summary.tsx` (ตาราง/การ์ดของกลุ่มแป้ง) · ข้อความ `messages/**/content/productionPage.ts` · ลง `SHOP_DAILY_FILES`

## Tests
### Business rule — unit
- Rule A `it('รวมคู่ (แป้ง, ไส้) เดียวกันจากหลายออเดอร์เป็นแถวเดียว')` · `it('แป้งไม่มีไส้เป็นแถวของตัวเอง ไม่ปนกับไส้')`
- Rule B `it('id เดียวกันมีหลายชื่อ → ใช้ชื่อจากออเดอร์ล่าสุด')`
- Rule C `it('ยอดต่อแป้ง = ผลรวมไส้ของแป้งนั้น · ยอดทั้งวัน = ผลรวมทุกแถว')`
- Rule D `it('เรียงแป้งตามชื่อ แป้งไม่มีไส้ก่อนไส้')`
- Rule E `it('ดูวันนี้ → อ่านเลยกำหนดด้วย · ดูวันอื่น → ไม่อ่าน (overdue = null)')` · `it('ไม่มีเลยกำหนด → overdue = null')`
- Rule F `it('วันที่ผิดรูปแบบ/ไม่มีจริง → ใช้วันนี้ตามเวลาไทย')`
- Rule G เมนู/สิทธิ์: `it('production_management ทุกแผน · OWNER ได้ view_production · OPERATOR ไม่ได้')` · `it('เมนู /production ระดับบนสุด อยู่ถัดจากกรอกออเดอร์')` · phase seed planner
- Rule H `it('use case read ไม่ลง AuditLog และไม่ log ชื่อแป้ง/ลูกค้า')`

### int (บังคับ — repository ที่คำนวณยอดจากออเดอร์ · rollback ทุกข้อ)
- `it('รวมลูกต่อแป้ง/ไส้ของวันส่งที่เลือก จากหลายออเดอร์')`
- `it('ไม่นับออเดอร์ยกเลิกแล้ว · เสร็จแล้ว · วันส่งอื่น · ร้านอื่น')`
- `it('เลยกำหนด = ค้างและวันส่งก่อนวันนี้')`
- `it('แก้จำนวน/วันส่งของออเดอร์ (replacePending) → ยอดของวันเปลี่ยนตาม')` (หลักห้ามหลุด)

### e2e (ฐาน cloud · workspace `E2E Shop` · ชื่อลูกค้า `E2E-` · ใช้ cleanup ของ B4)
- กรอกออเดอร์ 2 ใบวันส่งเดียวกัน (แถวคู่เดียวกัน) → แท็บ "ทำ" ของวันนั้นยอดรวมถูก → แก้จำนวน/วันส่งที่หน้า `/` → แท็บ "ทำ" เปลี่ยนตาม → ยกเลิก 1 ใบ → ยอดลด
- ออเดอร์วันส่งเมื่อวาน (ค้าง) → เปิดแท็บ "ทำ" วันนี้ → ขึ้นแถบแดงเลยกำหนด
- ("กดเสร็จแล้ว → หายจากทั้งสองแท็บ" = B6)

### Wiring/plumbing
- action ขอ `view_production` (เพิ่มใน `server/order/infrastructure/actions/actionPermissions.spec.ts`)
- page: มี `view_production` → อ่านวันจาก `?date=` · ไม่มี → redirect หน้าที่ role เปิดได้
- repository: `groupBy` ถูก where/by (unit ด้วย recording client)

## Verification
1. `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm build` · `pnpm exec prisma validate`
2. ไม่มี migration (ใช้ตารางของ B4) · เจ้าของ: phase seed B5 (**ก่อนเปิดแอป** — ไม่งั้นไม่มีเมนู "ทำ")
3. `pnpm test:int` · `pnpm test:e2e` (เจ้าของรัน — หลังทำงานของ B4 ครบ)
4. Manual: กรอกออเดอร์ 2–3 ใบวันส่งเดียวกัน → แท็บ "ทำ" ยอดถูก · แก้วันส่ง → ย้ายไปวันใหม่ · ดูบนมือถือ
5. ผลลง `docs/crumb/B5-RESULT.md` · commit เมื่อเจ้าของสั่ง

## ไม่อยู่ในชิ้นนี้
แท็บ "แพ็ก" + กดเสร็จแล้ว (B6) · พิมพ์/ก๊อปข้อความสรุป · สรุปช่วงหลายวัน · กำลังผลิตต่อวัน · แตกยอดเป็นวัตถุดิบ

## ปรับตามโค้ดจริง (ระหว่าง implement — ภายในเจตนาแผน)
1. repository เหลือ 2 method ที่รับ `ProductionDueFilter` (`{on}` / `{before}`) แทน 3 method ในดราฟต์ — พฤติกรรมเดิม
2. `prisma/seedCatalog.spec.ts` Rule B เดิมบังคับทุก feature ของร้านมี view/add/change/delete → เพิ่มรายการ feature อ่านอย่างเดียว (`production_management` = `view_production` ตัวเดียว ตามแผน) · feature อื่นยังตรวจครบ 4 เหมือนเดิม
3. หน้าจอ: การ์ดต่อแป้ง (`data-testid="production-row"` อยู่ที่การ์ดแป้ง) · ยอดทั้งวัน `production-total` · แถบแดง `production-overdue`
4. review: `?date=` ยาวเกิน 20 ตัว → ใช้วันนี้ (ไม่ขึ้นการ์ด error) · ช่องเลือกวันที่ไปหน้าใหม่เฉพาะวันที่ครบ (กันเด้งระหว่างพิมพ์ปี) · e2e ตรวจข้อความยอดเต็ม (ไม่ใช่ตัวเลขบางส่วน)
