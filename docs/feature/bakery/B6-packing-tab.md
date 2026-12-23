# B6 · แท็บ "แพ็ก" + ปุ่ม "เสร็จแล้ว"

> **สถานะ: ✅ Implemented (23 ธ.ค. 2569 — ยังไม่ commit · รอเจ้าของรัน phase seed / ตรวจมือ / test:int / test:e2e ตาม `docs/crumb/B6-RESULT.md`)** · เจ้าของสั่ง 23 ธ.ค. 2569 · คนลงมือ: Claude Code · branch `feature/bakery-b6` (แตกจาก `develop` `5615a45`)
> ที่มา: CLAUDE.md "บริบท Bakery" (แท็บ "แพ็ก" = ทีละออเดอร์ กด "เสร็จแล้ว") · `docs/crumb/B5-RESULT.md` หัวข้อ "ส่งต่อ B6" **ถูกทับด้วยข้อกำหนดของเจ้าของ** (เขียนก่อน B4b เพิ่ม `OrderPreset`) · `docs/crumb/B4b-ORDER-PRESET-HANDOFF.md` ข้อ 5
> ลำดับ: … B5 ✅ → **B6 (ชิ้นนี้)**

## บริบท/ปัญหา
- ร้านเห็นยอดต่อแป้ง/ไส้ที่แท็บ "ทำ" แล้ว (B5) แต่ยังไม่มีหน้าสำหรับ **แพ็กของทีละออเดอร์** และยังไม่มีทางบอกระบบว่าออเดอร์ "เสร็จแล้ว" (`OrderStatus.DONE` / `doneAt` มีใน schema ตั้งแต่ B4 แต่ยังไม่มีโค้ดตั้งค่า)
- **หลักห้ามหลุด:** "ทำ" / "แพ็ก" / `/` อ่านจากแถว `Order` ชุดเดียวกัน สดทุก request ไม่ cache ไม่มีตารางจดแยก — แก้วันส่ง/จำนวนที่ `/` แล้วสองแท็บเปลี่ยนตามทันที · กด "เสร็จแล้ว" แล้วหายจาก `/` `/production` `/packing`
- สิ่งที่มีแล้ว (trace จากโค้ดจริง):
  - `OrderPrismaRepository.list(workSpaceId, 'PENDING')` — เรียง `dueOn asc, createdAt asc, id asc` + include items/packs/presets (`server/order/infrastructure/prisma/order.prisma.repository.ts` `ORDER_BY`)
  - `toOrderResponse` (`orderPageRead.orchestrator.ts`) แปลงเป็น `IResponseOrder` (มี `presets` พร้อม `ballCount`, `presetBalls`, `singleBalls`, `totalBalls`, `totalAmount`, `packs`, `note`)
  - `groupOrderLines(order)` (`components/order/orderFormValues.ts`) แยกแถวเป็น "ต่อสูตร" / "สั่งเดี่ยว" — แถวที่ `presetId` ไม่อยู่ใน `order.presets` นับเป็นเดี่ยว (ข้อมูลก่อน B4b) · `OrderCard` ใช้อยู่แล้ว
  - `cancelPending` = `updateMany where {id, workSpaceId, status:'PENDING'}` + `count > 0` (แบบที่ "เสร็จแล้ว" ต้องใช้)
  - `todayInShopTimeZone()` · `ProductionSummaryReadOrchestrator` เทียบ `dueOn` กับวันนี้แบบสตริง ISO
  - แท็บ "ทำ" (`groupBy` บน `OrderItem` where `order.is.status = PENDING`) ไม่ต้องแก้ — ออเดอร์ DONE หลุดจากเงื่อนไขอยู่แล้ว
- ไม่มีการเปลี่ยน schema (ใช้ `Order.status/doneAt` เดิม) → ไม่มี migration

## หน้า `/packing` = "แพ็ก" (เมนูระดับบนสุด ถัดจาก "ทำ")
1. การ์ดต่อออเดอร์ค้าง (`PENDING`) เรียง `dueOn` ใกล้สุดก่อน (ลำดับจาก repository เดิม)
2. **เลยกำหนด** = `dueOn < todayInShopTimeZone()` → การ์ดขอบ/แถบแดง + ป้าย "เลยกำหนด" (ตัดสินที่ server ส่ง `today` มา แล้วเทียบด้วย pure function — ไม่ใช้เวลาเครื่องผู้ใช้)
3. ในการ์ดแยกชัด:
   - **บล็อกสูตร** ต่อ `OrderPreset`: `ชื่อสูตร × จำนวน` · ยอดลูก · แถวขนมของสูตรนั้น
   - **บล็อกสั่งเดี่ยว**: แถวที่ไม่อยู่ในสูตรใดของออเดอร์ + ยอดลูก
   - **สรุป**: แพ็ก (`OrderPack`: ชื่อ × จำนวน) · ลูกรวม · ยอดเงินรวม · หมายเหตุ (ถ้ามี)
   - **ห้ามรวมแถวสูตรกับแถวเดี่ยว** แม้แป้ง/ไส้เดียวกัน
4. **ใช้ของเดิม ไม่เขียนกฎจัดกลุ่มที่สอง:** `toOrderResponse` ฝั่ง server + `groupOrderLines` ฝั่ง client — แยกส่วนแสดงรายการสูตร/เดี่ยวของ `OrderCard` ออกเป็น component กลาง `components/order/order-lines.tsx` ให้ทั้ง `OrderCard` (`/`) และการ์ดแพ็กเรียกใช้ (แก้เท่าที่จำเป็น ไม่เปลี่ยนหน้าตาที่ `/`)
5. ปุ่ม **"เสร็จแล้ว"** (เฉพาะมี `change_packing`) → dialog ยืนยัน (ใช้ `order-confirm-dialog.tsx` เดิม) → action → `router.refresh()` + toast
6. ไม่มีออเดอร์ค้าง → "ไม่มีออเดอร์ที่ต้องแพ็ก"

## กติกาธุรกิจ
- **Rule A** — นับเฉพาะ `PENDING` (ยกเลิก/เสร็จแล้วไม่ขึ้น)
- **Rule B** — เรียงวันส่งใกล้สุดก่อน · เลยกำหนด = `dueOn` ก่อนวันนี้ตามเวลาไทย (วันนี้เองไม่นับ)
- **Rule C** — บล็อกสูตรไม่ปนบล็อกเดี่ยว (คู่แป้ง/ไส้เดียวกันแต่ที่มาต่างกัน = แถวคนละบล็อก)
- **Rule D** — อ่านสดทุก request ไม่ cache ไม่มีข้อมูลแยก (CLAUDE.md incident 2026-11-19) · อ่านจาก `list(..., 'PENDING')` ตัวเดียวกับหน้า `/`
- **Rule E** — "เสร็จแล้ว": `updateMany where {id, workSpaceId, status:'PENDING'}` ตั้ง `status = DONE`, `doneAt = now` · `count = 0` → throw domain error (ไม่เงียบ) · ร้านอื่น/ยกเลิกแล้ว/เสร็จไปแล้ว ทั้งหมดไม่แตะแถว
- **Rule F** — หลังเสร็จ ออเดอร์หายจาก `/` (list PENDING) · `/production` (นับเฉพาะ PENDING) · `/packing` — เป็นผลของ Rule A ไม่ต้องมีโค้ดซ่อน
- **Rule G** — ทุกอย่าง scope `workSpaceId` จาก `getAuthorizedActionContext()` (ใส่หลัง spread ทับค่าจาก client)

## แนวทางแก้ไข (ทีละ layer)
### Backend — `server/order` (domain เดิม)
- `domain/repositories/order.repository.ts` เพิ่ม `markDonePending(id, workSpaceId, doneAt: Date): Promise<boolean>` (ตั้งชื่อตาม `cancelPending`) · `order.prisma.repository.ts`:
  ```ts
  const result = await this.client.order.updateMany({where: {id, workSpaceId, status: 'PENDING'}, data: {status: 'DONE', doneAt}});
  return result.count > 0;
  ```
- `domain/errors/order.error.ts` เพิ่ม `OrderNotCompletableError` (`error.order.orderNotCompletable`, 400) — ออเดอร์ไม่ค้างแล้ว · ไม่พบ = `OrderNotFoundError` เดิม · เพิ่มข้อความ i18n ของ error ใหม่ตามที่ error เดิมของ domain นี้ทำไว้
- `domain/services/orderDate.service.ts` เพิ่ม `isOverdue(dueOn, today)` (เทียบสตริง ISO) — ให้หน้าแพ็กใช้ · (ไม่ refactor ของ B5 ที่ทำงานอยู่แล้ว)
- `applications/packing-list-read/` — orchestrator: `repository.list(workSpaceId, 'PENDING')` → `orders.map(toOrderResponse)` + `today` → `{orders, today}` · use case **read** (`logReadSuccess` · ไม่ log ชื่อลูกค้า/หมายเหตุ) · เพิ่มเข้า `architecture/readUseCaseLogging.spec.ts`
- `applications/order-done/` — orchestrator: `findById` → ไม่พบ → `OrderNotFoundError` · ไม่ค้าง → `OrderNotCompletableError` · `markDonePending` = false → `OrderNotCompletableError` (กันแข่งกัน) · use case **mutation** (`logAuditSuccess/Fail` · log เฉพาะ id)
- dto: `OrderTargetSchema` เดิมใช้ได้ · action ใหม่:
  - `infrastructure/actions/packingList.action.ts` — `getAuthorizedActionContext(traceId, 'view_packing')` · ไม่ revalidate
  - `infrastructure/actions/orderDone.action.ts` — `'change_packing'` · `revalidatePath("/")`, `"/production"`, `"/packing"`
  - เพิ่มทั้งสองใน `actionPermissions.spec.ts`
- `di/order.container.ts` เพิ่ม `packingListReadUseCase`, `orderDoneUseCase`

### เมนู + สิทธิ์ (Dynamic Menu 1–8)
1. `Feature` `packing_management` (`prisma/planCatalog.ts` `FEATURES`)
2. `PlanFeature` ทุกแผน (ผ่าน `PLAN_FEATURES` ของ `planCatalog.ts` — ตรวจว่าครบ FreeTrial/Basic/Starter/Reference ตามที่ B5 ทำ)
3. `Permission` `view_packing`, `change_packing` (`featureKey: 'packing_management'`) — ไม่มี add/delete เพราะไม่มี action ใช้
4. `RolePermission`: เพิ่ม `packing_management` เข้า `SHOP_FEATURE_KEYS` → OWNER (+SUPER_ADMIN ตามกติกาเดิม) ได้ทั้งสอง · **OPERATOR ไม่ได้ทั้งสอง** (เจ้าของเพิ่มแถวเอง)
5. `Menu` "แพ็ก" ระดับบนสุด · icon `package` (เพิ่ม mapping ใน `components/dashboard/menuIcons.ts`) · `/packing` · `number 0.6` (ต่อจาก "ทำ" 0.5, ก่อน "ตั้งค่าร้าน" 1) · `PACKING_MENU` ใน `seedCatalog.ts`
6. action ทุกตัวใส่ `requiredPermission` (ข้างบน)
7. route guard: `page.tsx` (SSR) ไม่มี `view_packing` → `settingsHomeFor(permissions)` แบบ B5 + `useRequirePermission('view_packing')` ใน client
8. phase seed idempotent: `prisma/bakeryB6PackingMenuSeed.ts` (ตามแบบ `bakeryB5ProductionMenuSeed.ts` — pure planner + spec) + `prisma/seed-bakery-b6-packing-menu.ts` + `scripts/data-ops/registry.ts` + `Makefile` target `seed-bakery-b6-packing-menu` (+ `.PHONY`) — **เจ้าของรันเอง ก่อนเปิดแอป**
- ปรับ `prisma/seedCatalog.spec.ts` Rule B: `packing_management` = view+change เท่านั้น (เพิ่มในรายการยกเว้นเดียวกับ `production_management` — feature อื่นยังตรวจครบ 4) · ปรับ `architecture/shopWording.spec.ts` ถ้าไฟล์ข้อความใหม่ต้องลงรายการ

### Frontend
- `app/(dashboard)/(protected)/packing/page.tsx` (SSR) + `packing-page-client.tsx` (`router.refresh()` หลังเสร็จ)
- `components/packing/packing-card.tsx` (หัวการ์ด: ชื่อลูกค้า · วันส่ง · ป้ายเลยกำหนด; ใช้ `OrderLines`; สรุป; ปุ่ม) · `components/order/order-lines.tsx` (แยกจาก `OrderCard`)
- `messages/**/content/packingPage.ts` (ข้อความไทย) ลงรายการเหมือน `productionPage.ts`
- **แก้ฟอร์ม `/` (ข้อ 8):** `components/order/order-form.tsx` `renderRow` — ปุ่มลบแถว: ถ้าแถวมี `presetId` ที่อยู่ใน `presetIds` และเป็น **แถวสุดท้ายของสูตรนั้น** → เรียก `changePreset(choice, 0)` (ผ่าน `withPresetQuantity(..., 0)` เดิม ที่ลบสูตร + ลดแพ็กตามส่วนต่าง) แทน `remove(index)` · แถวอื่น = `remove(index)` เหมือนเดิม · ไม่ให้บันทึกเป็น "สูตร × 2 ลูก 0" ได้
  - แยกตรรกะเป็น pure function ใน `orderFormValues.ts` (เช่น `isLastPresetRow(items, presetIds, index)`) ให้ unit test ได้โดยไม่ต้อง render

## Tests
### Business rule — unit
- Rule A `it('แท็บแพ็กอ่านเฉพาะออเดอร์ค้าง (list PENDING)')`
- Rule B `it('เลยกำหนด = dueOn ก่อนวันนี้ตามเวลาไทย · วันนี้ไม่เลยกำหนด')` (`isOverdue`) · `it('orchestrator ส่ง today ตามเวลาไทยพร้อมรายการ')`
- Rule C `it('แถวสูตรกับแถวเดี่ยวคู่แป้ง/ไส้เดียวกันไม่ปนบล็อก')` (ใช้ `groupOrderLines` จริง — สเปกชี้ว่าไม่มีกฎจัดกลุ่มที่สอง) · `it('แถวที่ presetId ไม่อยู่ในสูตรของออเดอร์ = เดี่ยว')`
- Rule E `it('เสร็จแล้ว: ค้าง → DONE ตั้ง doneAt')` · `it('ไม่พบ → OrderNotFoundError')` · `it('ยกเลิกแล้ว/เสร็จไปแล้ว → OrderNotCompletableError ไม่แตะแถว')` · `it('updateMany ได้ 0 แถว (แข่งกัน) → throw ไม่เงียบ')` · use case: error ลง `logAuditFail` แล้ว throw ต่อ
- Rule G เมนู/สิทธิ์: `it('packing_management ทุกแผน · OWNER ได้ view/change_packing · OPERATOR ไม่ได้')` · `it('เมนู /packing ระดับบนสุด ต่อจาก ทำ')` · phase seed planner (idempotent · กู้คืน soft delete)
- ข้อ 8 `it('ลบแถวสุดท้ายของสูตร → เอาสูตรออก (quantity 0) ไม่เหลือสูตรไร้แถว')` · `it('ลบแถวที่ไม่ใช่แถวสุดท้ายของสูตร → ลบแค่แถวนั้น')` · `it('ลบแถวสั่งเดี่ยว → ลบแค่แถวนั้น')`
- read use case ไม่ลง `AuditLog` / ไม่ log ผลสรุป (`readUseCaseLogging.spec.ts`)
### int (เขียนไม่รัน — `server/order/infrastructure/prisma/order.prisma.repository.int-spec.ts` เพิ่มข้อ · rollback ทุกข้อ)
- `it('รายการแพ็กต่อออเดอร์: ค้างเท่านั้น เรียงวันส่ง พร้อมสูตร/แถว/แพ็กครบ ไม่ปนร้านอื่น')`
- `it('markDonePending: ค้าง → DONE + doneAt')` · `it('ร้านอื่น → false ไม่แตะแถว')` · `it('ยกเลิกแล้ว → false')` · `it('เสร็จแล้ว (ซ้ำ) → false ไม่เขียน doneAt ทับ')`
- `it('เสร็จแล้ว → หายจากรายการค้างและยอดแท็บ "ทำ"')` (ใช้ `OrderProductionPrismaRepository` ใน tx เดียวกัน)
### e2e (เขียนไม่รัน — `e2e/packing/packing.e2e-spec.ts` · ใช้ `cleanupE2eOrders` · ชื่อลูกค้า `E2E-`)
- สร้างออเดอร์ (สูตร + แถวเดี่ยว) → `/production` ยอดถูก → แก้จำนวน/วันส่งที่ `/` → ทั้ง "ทำ" และ "แพ็ก" เปลี่ยนตาม → การ์ดแพ็กแยกบล็อกสูตร/เดี่ยว + สรุป → ออเดอร์วันส่งเมื่อวานขึ้นแดง → กด "เสร็จแล้ว" ยืนยัน → หายจาก `/` `/production` `/packing`
- ลบแถวสุดท้ายของสูตรในฟอร์ม `/` → การ์ดสูตรหาย (ข้อ 8)
### Wiring/plumbing
- action ขอ `view_packing` / `change_packing` (`actionPermissions.spec.ts`) · page: ไม่มี `view_packing` → redirect · ไม่มี `change_packing` → ไม่เห็นปุ่ม · repository `markDonePending` ส่ง where/data ถูก (recording client — `order.prisma.repository.spec.ts`) · `OrderCard` ยังแสดงบล็อกเดิมหลังแยก `OrderLines`

## Verification
1. `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm build` (+ `pnpm exec prisma validate` — ไม่มี schema เปลี่ยน) · คืน `next-env.d.ts`
2. ไม่รัน `test:int` / `test:e2e` / seed — เจ้าของรัน (ขั้นตอนใน `docs/crumb/B6-RESULT.md`)
3. Manual (เจ้าของ): sidebar `กรอกออเดอร์ → ทำ → แพ็ก → ตั้งค่าร้าน → เจ้าหน้าที่` · การ์ดแพ็กแยกสูตร/เดี่ยว · เลยกำหนดแดง · กดเสร็จแล้ว → หายสามหน้า · OPERATOR ไม่เห็นเมนู/เข้า `/packing` ไม่ได้ · ลบแถวสุดท้ายของสูตรในฟอร์ม
4. ผลลง `docs/crumb/B6-RESULT.md` · ไม่ commit/push

## แก้ตามที่เจ้าของ approve (23 ธ.ค. 2569)
1. **ข้อ 8 ต้องจริงที่ server ด้วย:** `withOrderRules` ใน `order.dto.ts` เพิ่มกฎ — ทุกสูตรใน `presets` ต้องมีแถวขนมอย่างน้อย 1 แถวที่ `presetId` ตรงกัน ไม่งั้น issue path `['presets']` ข้อความไทย `validate.orderPresetNeedsItems` ("สูตรนี้ไม่มีขนมเหลืออยู่ กรุณาเพิ่มขนมหรือเอาสูตรออก") — ใช้กับ create / update / ฟอร์ม (schema เดียวกัน) · ฟอร์มแสดงข้อความนี้ใต้การ์ดสูตร · UI ลบแถวสุดท้ายของสูตรยังอยู่
   - Tests: unit ของ `OrderCreateSchema` + `OrderUpdateSchema` (สูตร × 2 ไม่มีแถว → ถูกปฏิเสธ + path/ข้อความ · มีแถว → ผ่าน · ไม่มีสูตร → ผ่าน) · แก้ spec เดิมเฉพาะที่ fixture มีสูตรแต่ไม่มีแถว
2. **dialog "เสร็จแล้ว":** ระบุชื่อลูกค้า + บอกเป็นภาษาไทยว่าออเดอร์จะหายจากทั้ง 3 หน้า (กรอกออเดอร์ · ทำ · แพ็ก) และยกเลิกกลับในแอปไม่ได้ · ปุ่มยืนยัน "เสร็จแล้ว" · ชื่อลูกค้าขึ้นเฉพาะใน dialog (ไม่ลง log)

## ไม่อยู่ในชิ้นนี้
ย้อนสถานะ DONE → PENDING · หน้าประวัติออเดอร์ที่เสร็จแล้ว · ติ๊กแพ็กรายชิ้นก่อนกดเสร็จ · พิมพ์ใบแพ็ก · แก้/ยกเลิกออเดอร์จากหน้าแพ็ก (ทำที่ `/`) · release gate R1 (พักไว้)

## คำถามถึงเจ้าของ (ไม่ block — ตั้งค่าเริ่มต้นไว้แล้ว)
- ชื่อเมนู "แพ็ก" / icon `package` / ตำแหน่ง 0.6 — เปลี่ยนได้
- ออเดอร์ที่ไม่ค้างแล้วตอนกด "เสร็จแล้ว" แจ้ง error ใหม่ `orderNotCompletable` (ไม่ใช้ `orderNotEditable` เดิมเพื่อข้อความตรงกับสิ่งที่ผู้ใช้ทำ)

## ปรับตามโค้ดจริง (ระหว่าง implement — ภายในเจตนาแผน)
1. ปุ่มลบแถวของฟอร์มเรียก `removeRow` ที่ใช้ `isLastPresetRow` (pure ใน `orderFormValues.ts`) · ฟอร์มแสดง error ของ `presets` ใต้การ์ดสูตร (เพิ่ม `presets` ใน `isShownErrorPath`)
2. `OrderLines` รับ `testIdPrefix` — หน้า `/` ใช้ `order-card` (testid เดิมไม่เปลี่ยน) · แท็บแพ็กใช้ `packing` (`packing-presets` / `packing-singles` / `packing-summary` / `packing-overdue` / `packing-card`)
3. `packingListAction` รับ `{}` (ไม่มี input จาก client) — `workSpaceId` จาก context เสมอ
4. spec เดิมที่ปรับ: `prisma/seedCatalog.spec.ts` (Rule B ยอมรับ view+change ของ `packing_management` · ลำดับเมนู 4 ตัว) · `server/tenant/.../seededMenu.int-spec.ts` (เพิ่มเมนู `/packing` — ยังไม่รัน) · `orderTesting.mock.ts` (เพิ่ม `markDonePending`) — ไม่มีการลบ/skip
5. กฎ "สูตรต้องมีแถว" ไม่ทำให้ spec เดิมของ orchestrator เปลี่ยน (orchestrator รับคำสั่งที่ผ่าน DTO แล้ว) — ผลกระทบอยู่ที่ schema เท่านั้น
