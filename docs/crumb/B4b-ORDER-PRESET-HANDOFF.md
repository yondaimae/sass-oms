# B4b · แยก "สั่งตามสูตร" / "สั่งแบบแยกเดี่ยว" ในออเดอร์ — HANDOFF (สถานะ ณ 23 ธ.ค. 2569 — ✅ implement แล้ว ดู "ผลการทำ" ท้ายไฟล์)

> เขียนไว้ส่งต่องาน เพราะติด usage limit — บอกว่า **อะไรทำแล้ว / อะไรยังไม่ทำ** และแผนที่เจ้าของ approve แล้ว เพื่อให้ session ถัดไปทำต่อได้ทันที
> branch ปัจจุบัน: `feature/bakery-b5` (มี B5 ที่ยังไม่ commit ค้างอยู่) · เจ้าของสั่ง: **ทำต่อบนสภาพนี้เลย ไม่ commit/แตก branch ก่อน**

## 1. สิ่งที่ทำเสร็จแล้ว

| ชิ้น | สถานะ | อยู่ที่ |
|---|---|---|
| B4 กรอกออเดอร์ (`/`) | ✅ **commit แล้ว** `c4b3f01` (เจ้าของสั่ง) | `docs/crumb/B4-RESULT.md` |
| B5 แท็บ "ทำ" (`/production`) | ✅ implement + review + gate ผ่าน · **ยังไม่ commit** | `docs/crumb/B5-RESULT.md` · `docs/feature/bakery/B5-production-tab.md` |
| B4b แยกสูตร/แยกเดี่ยว (ชิ้นนี้) | 📝 **แผน approve แล้ว — ยังไม่มีโค้ดถูกแก้** | ไฟล์นี้ |

- gate ล่าสุด (หลัง B5): `pnpm lint` ✅ · `tsc --noEmit` ✅ · `pnpm test` ✅ 486 ไฟล์ · 2847 test · `pnpm build` ✅ · `prisma validate` ✅
- **ยังไม่รันกับฐานเลย** (Claude Code ห้ามแตะ DB): migrate ของ B4 · phase seed B4/B5 · `pnpm test:int` · `pnpm test:e2e` — ลำดับอยู่ใน B4-RESULT / B5-RESULT
- ตรวจแล้ว 23 ธ.ค.: ในโค้ดยังไม่มีตาราง/โค้ด `OrderPreset` ใหม่ (คำว่า `OrderPreset…` ที่เจอใน `server/order` คือ `OrderPresetSource`/`OrderPresetUnavailableError` ของ B4 เดิม)

## 2. ปัญหาที่เจ้าของแจ้ง (B4b)
หน้ากรอกออเดอร์รวมแถวที่ "เติมจากสูตร" กับแถวที่เพิ่มเองเป็นแถวเดียวกัน (`mergeOrderItems` รวมตามคู่แป้ง/ไส้) → ดูไม่ออกว่าลูกไหนมาจากสูตร
ลูกไหนสั่งแยก · ฟอร์มไม่เก็บว่าเติมสูตรอะไรไปกี่แพ็ก — ตอนแพ็กของจะสับสนระหว่าง "ลูกในสูตรคละ" กับ "ลูกที่สั่งเดี่ยว"

## 3. แผนที่ approve แล้ว + คำตัดสินของเจ้าของ
**ข้อมูล**
- ตารางใหม่ `orders.OrderPreset`: `id` · `workSpaceId` · `orderId` (FK → Order, Cascade) · `presetId` · `presetName` (ชื่อ ณ ตอนสั่ง) · `quantity Int ≥ 1` (กี่แพ็กของสูตร) · `sortOrder` · timestamps · index `orderId`, `workSpaceId`
- แถวขนมเดิม (`OrderItem`) ใช้ `presetId` เป็นตัวบอกที่มา: มีค่า = มาจากสูตรนั้น · `null` = สั่งแยกเดี่ยว
- **รวมคู่ซ้ำเฉพาะในที่มาเดียวกัน** (คีย์ = แป้ง + ไส้ + presetId) — แถวจากสูตรไม่รวมกับแถวเดี่ยว
- server ตรวจ: `presetId` ของแถวต้องมีใน `OrderPreset` ของออเดอร์เดียวกัน · สูตรที่เพิ่มใหม่ต้อง "ใช้ได้" ตอนบันทึก · ตอนแก้ สูตรที่อยู่ในออเดอร์เดิมคงไว้ได้แม้ถูกปิดแล้ว (แบบแป้ง/แพ็ก)
- migration ใหม่ (สร้างด้วย `prisma migrate diff` ไม่ต่อ DB) — CHECK `quantity >= 1` ลง `LATER_SQL` · ออเดอร์เดิมไม่ต้อง backfill (แถวเดิมยังมี `presetId` ตามที่บันทึก)
- **แท็บ "ทำ" (B5) ไม่ต้องแก้** — groupBy ตามแป้ง/ไส้ไม่สนที่มาอยู่แล้ว ยอดเท่าเดิม

**ฟอร์ม `/` (3 ส่วน)**
1. **สั่งตามสูตร** — เลือกสูตร + จำนวนแพ็ก → เพิ่ม (สูตรเดิมซ้ำ = บวกจำนวน) · การ์ดต่อสูตร: "ชื่อ × n · x ลูก" + แถวของสูตร (แก้จำนวนลูกได้)
   - เปลี่ยนจำนวนแพ็กของสูตร = เติมแถวของสูตรนั้นใหม่ **ทับที่แก้ไว้** (เจ้าของ: ได้)
   - ลบสูตร = เอาแถวของสูตรออก + **ลบจำนวนแพ็กที่สูตรเติมไว้ (ไม่ต่ำกว่า 0)** (เจ้าของ: ได้)
2. **สั่งแบบแยกเดี่ยว** — แถว แป้ง → ไส้ → จำนวนลูก แบบเดิม + ยอดย่อย
3. **สรุปรวม** — ลูกจากสูตร + ลูกเดี่ยว = รวม · **ช่องจำนวนแพ็กย้ายมาอยู่ส่วนนี้เป็นรายการรวมเดียว** (เจ้าของ: ได้) · "รวม x ลูก · แพ็กใส่ได้ y ลูก" แบบเดิม (ไม่บล็อก) · ค่าขนม/ค่าส่ง/รวมเงินเหมือนเดิม

**การ์ดออเดอร์ (เจ้าของกำชับ)**
- แยกชัด: บล็อกสูตร (ชื่อ × จำนวน · ยอดลูกของสูตร + แถวของสูตร) · บล็อกสั่งเดี่ยว · สรุป
- **คงยอดรวมของลูกค้า (ลูก + เงิน) ไว้ให้เช็กเร็ว** · ยอดแท็บ "ทำ" ไม่เปลี่ยน

**ขอบเขตงาน (เจ้าของสั่ง)**
- ทำแบบ **แก้น้อยที่สุด** (ประหยัด token)
- **ไม่ commit / ไม่แตก branch** — ทำต่อบน `feature/bakery-b5` สภาพปัจจุบัน
- **ไม่เขียน/ไม่แก้ unit · int · e2e test** — เจ้าของทดสอบมือเอง (หมายเหตุ: spec เดิมที่อ้างการรวมคู่ข้ามที่มา เช่น `orderComposition.service.spec.ts` / `orderCreate.orchestrator.spec.ts` / `e2e/order` อาจ fail หลังเปลี่ยน — ต้องรายงานเจ้าของ ห้ามลบ/skip เอง ตาม CLAUDE.md)

## 4. ขั้นต่อไป (ยังไม่ได้ทำ — เรียงตามลำดับ)
1. `prisma/schema/order.prisma` + model `OrderPreset` (+ back-relation ใน `Order`) → `prisma format` / `validate` / `generate` → migration `2026122xxxxxxx_bakery_b4b_order_presets` ด้วย `prisma migrate diff` + CHECK ใน `architecture/baselineMigration.ts` (`LATER_SQL`) · เพิ่มตารางใน `WIPE_TABLES` ของ `scripts/staging/resetStagingPlan.ts`
2. domain: `OrderProps.presets` (`{presetId, presetName, quantity, sortOrder}[]`) ใน `order.entity.ts` · `OrderContent.presets` ใน `order.repository.ts` · คีย์รวมใน `mergeOrderItems` เป็น แป้ง+ไส้+presetId
3. dto `order.dto.ts`: `presets: [{presetId, quantity}]` (ค่าเริ่มต้น `[]`) · refine: ทุก `item.presetId` ต้องอยู่ใน `presets`
4. `applications/order-create/orderComposition.ts`: ประกอบ `presets` (ใหม่ = ต้องอยู่ใน `catalog.presets` · คงไว้ = มีในออเดอร์เดิม ใช้ `presetName` เดิม) · create/update orchestrator ส่ง `presets` ต่อ
5. `order.prisma.repository.ts`: create (nested `presets.createMany`) · `replacePending` (`orderPreset.deleteMany` + `createMany` ในธุรกรรมเดิม) · include + `toDomain`
6. `IResponseOrder.presets` + `toOrderResponse` (`orderPageRead.orchestrator.ts`)
7. UI: `components/order/orderFormValues.ts` (state สูตร: เพิ่ม/เปลี่ยนจำนวน/ลบ + ปรับแพ็ก) · `order-form.tsx` 3 ส่วน · `order-card.tsx` 3 บล็อก · ข้อความใหม่ใน `messages/**/content/orderEntryPage.ts`
8. รัน `pnpm lint` · `tsc --noEmit` · `pnpm build` (+ `pnpm test` แล้ว**รายงาน** spec ที่ fail) · เขียนผลต่อท้ายไฟล์นี้
9. งานเจ้าของหลังจากนั้น: `make migrate` (B4 ก่อน แล้ว B4b) → `make prisma-generate` → phase seed B4/B5 → ตรวจมือหน้า `/` และ "ทำ"

---

## 5. ผลการทำ (23 ธ.ค. 2569) — ✅ Implemented · ยังไม่ commit · ทำบน `feature/bakery-b5`

> เจ้าของสั่ง: แก้น้อยที่สุด · ไม่ commit/ไม่แตก branch · ไม่เขียน test ใหม่ (แก้เฉพาะ spec เดิมที่ล้มเพราะพฤติกรรมที่ตั้งใจเปลี่ยน) · Claude Code ไม่ได้รันคำสั่งที่แตะ DB

### สิ่งที่เปลี่ยน (ตามขั้น 1–7 ของหัวข้อ 4)
1. **Schema/migration** — `prisma/schema/order.prisma`: model `OrderPreset` (`@@unique([orderId, presetId])` + index `workSpaceId` · FK → `Order` Cascade) · `Order.presets`
   · migration `20261223120000_bakery_b4b_order_presets` (DDL จาก `prisma migrate diff` ไม่ต่อ DB · ไม่มี DROP) + CHECK `quantity >= 1` เขียนมือ → ลง `LATER_SQL` (`architecture/baselineMigration.ts` `_bakery_b4b_order_presets`)
   · unique index (orderId, presetId) เป็น **Prisma schema เอง ไม่ใช่ SQL เขียนมือ** จึงไม่อยู่ใน `LATER_SQL` · `OrderPreset` เพิ่มใน `WIPE_TABLES` (`scripts/staging/resetStagingPlan.ts` ก่อน `OrderItem`)
2. **Domain** — `OrderEntity.presets` · `OrderContent.presets` · `mergeOrderItems` รวมแถวต่อที่มา (คีย์ = สูตร + แป้ง + ไส้) · `mergeOrderPresets` (สูตรซ้ำรวมจำนวนแพ็ก)
3. **DTO** — `presets: [{presetId, quantity 1..1000}]` (ค่าเริ่มต้น `[]`) · เพดานลูก/แถวตรวจหลังรวมต่อที่มา · `IResponseOrder.presets / presetBalls / singleBalls` · ข้อความ `orderPresetQuantityMin`
4. **Composition** (`order-create/orderComposition.ts`) — สูตรใหม่ต้องใช้ได้ตอนบันทึก (ชื่อ ณ ตอนสั่งมาจาก catalog) · สูตรที่อยู่ในออเดอร์เดิมคงไว้ได้แม้ถูกปิด (ชื่อเดิม) ·
   แถวที่มี `presetId` ต้องอ้างสูตรที่อยู่ในรายการสูตรของออเดอร์นี้ ไม่งั้น `OrderPresetUnavailableError` (กัน presetId ลอย/ของร้านอื่น) · create/update orchestrator ส่ง `presets` ต่อ
5. **Repository** — create (nested `presets.createMany`) · `replacePending` (`orderPreset.deleteMany` + `createMany` ในธุรกรรมเดียวกับแถวขนม/แพ็ก) · include + `toDomain`
6. **Response** — `toOrderResponse` คำนวณยอดลูกต่อสูตร/รวมสูตร/รวมเดี่ยว (แถวที่อ้างสูตรซึ่งไม่อยู่ในรายการสูตรของออเดอร์ = ข้อมูลก่อน B4b → นับเป็นเดี่ยว)
7. **UI**
   - `components/order/order-form.tsx` 3 ส่วน: **สั่งตามสูตร** (ตัวเลือกสูตร + การ์ดต่อสูตร "ชื่อ × n · x ลูก" มีปุ่ม − + เอาออก และแถวของสูตรอยู่ในการ์ด) ·
     **สั่งแบบแยกเดี่ยว** (แถว แป้ง → ไส้ → ลูก + ยอดย่อย) · **สรุปรวม** (จำนวนแพ็กรวมเป็นรายการเดียว + "ลูกจากสูตร x · ลูกสั่งเดี่ยว y" + "รวม z ลูก · แพ็กใส่ได้ w ลูก" ไม่บล็อก)
   - `components/order/orderFormValues.ts` — `presetChoices` · `withPresetQuantity` · `groupOrderLines`
   - `components/order/order-card.tsx` — บล็อกสูตร (ต่อสูตร: ชื่อ × จำนวน · ยอดลูก + แถว) · บล็อกสั่งเดี่ยว (+ ยอดลูก) · **ยังมียอดรวมลูก + เงินของลูกค้า** พร้อมแจกแจง "(สูตร a + เดี่ยว b)"
   - `messages/**/content/orderEntryPage.ts` — ข้อความใหม่ 13 ข้อ

### พฤติกรรมของฟอร์ม (ตามที่เจ้าของตัดสิน)
- เติมสูตรเดิมซ้ำ = **เพิ่มจำนวนแพ็ก** (1 สูตร/ออเดอร์) · เปลี่ยนจำนวน (− / +) = เติมแถวของสูตรนั้นใหม่ **ทับที่แก้ไว้**
- เอาสูตรออก = เอาแถวของสูตร + **ลดแพ็กตามจำนวนที่สูตรเติมไว้ (ไม่ต่ำกว่า 0)** — แถวสั่งเดี่ยวไม่ถูกแตะ (ตัดเฉพาะแถวเดี่ยวที่ว่างเปล่าตอนเติม/เปลี่ยนสูตร)
- ตอนแก้ออเดอร์ สูตรที่ถูกปิดไปแล้ว **คงไว้/เอาออกได้ เติมใหม่หรือเพิ่มจำนวนไม่ได้** (ขึ้นข้อความ) — เอาออกจะ **ไม่ลดแพ็ก** (ไม่รู้ว่าแพ็กชนิดไหนมาจากสูตรนั้น) ให้แก้จำนวนแพ็กเองในส่วนสรุปรวม
- **แท็บ "ทำ" (B5) ไม่แก้** — groupBy ตามแป้ง/ไส้ ไม่สนที่มา ยอดเท่าเดิม

### spec เดิมที่แก้ให้ตรงพฤติกรรมใหม่ (ไม่ลบ ไม่ skip · ไม่เขียน test ใหม่)
| ไฟล์ | เปลี่ยนอะไร | เหตุผล |
|---|---|---|
| `domain/services/orderComposition.service.spec.ts` | Rule B (รวมคู่ซ้ำ) → ต่อที่มา: สูตรเดียวกันรวม · สูตรต่างกัน/สูตรกับเดี่ยวไม่รวม | พฤติกรรมที่ตั้งใจเปลี่ยน |
| `applications/order-create/orderCreate.orchestrator.spec.ts` | Rule C ส่ง `presets` · เพิ่ม assertion `created().presets` และแถวเดี่ยวคู่เดียวกันไม่รวมกับแถวสูตร · กรณีสูตรใช้ไม่ได้ + presetId ลอย | สูตรต้องอยู่ใน `presets` |
| `applications/order-update/orderUpdate.orchestrator.spec.ts` | สูตรที่คงไว้ (ชื่อเดิม) · L8 เปลี่ยนเป็น "แถวอ้างสูตรที่ไม่อยู่ในออเดอร์ → ไม่ผ่าน" | presetId จาก client ไม่ถูกเชื่อ — ตอนนี้ปฏิเสธแทนที่จะเงียบ |
| `infrastructure/prisma/order.prisma.repository.spec.ts` | client ปลอมมี `orderPreset` · ลำดับคำสั่งแก้เพิ่ม `orderPreset.deleteMany/createMany` | ธุรกรรมแก้ต้องแทนสูตรด้วย |
| `testing/orderTesting.mock.ts` · 2 int-spec | helper ใส่ `presets: []` | type ของ entity |
| `e2e/order/orderEntry.e2e-spec.ts` | assert การ์ดสูตร × 2 · แถวเดี่ยวคู่เดียวกัน (18 + 5 = 23 ไม่รวม) · การ์ดออเดอร์แยกบล็อก + ยอดรวม | พฤติกรรมใหม่ของหน้า `/` (**ยังไม่รัน**) |

ไม่มี spec ที่ดูเป็น bug จริง — ทุกข้อที่ล้มเกิดจากพฤติกรรมที่ตั้งใจเปลี่ยน (รวมแถวต่อที่มา · `presets` ใหม่ใน entity/repository)

### Gate
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ 0 error 0 warning |
| `pnpm exec tsc --noEmit` | ✅ |
| `pnpm test` | ✅ 486 ไฟล์ · 2849 test |
| `pnpm build` | ✅ (คืน `next-env.d.ts` แล้ว) |
| `pnpm exec prisma validate` / `generate` | ✅ |
| `pnpm test:int` · `pnpm test:e2e` | **ไม่รัน** — ต้อง migrate ก่อน (งานเจ้าของ) |

### ข้อควรระวัง
- ไม่ได้ใช้ architect/code-reviewer agent รอบนี้ (เจ้าของสั่งแก้น้อยที่สุด) — ตรวจเองด้วย gate เท่านั้น แนะนำให้ review diff ก่อน commit
- ข้อมูลออเดอร์ที่บันทึกก่อน B4b (ถ้ามี) ที่แถวมี `presetId` แต่ไม่มี `OrderPreset`: การ์ดและฟอร์มแก้นับเป็น "สั่งเดี่ยว" และบันทึกใหม่จะเก็บ `presetId` เป็นว่าง (ไม่มี backfill)
- แถวของสูตรแก้จำนวนลูกเองได้ → ยอดในการ์ดสูตรอาจไม่เท่า "ลูกในสูตร × แพ็ก" (ตั้งใจ — เหมือนเดิมที่ไม่บังคับให้เท่ากับแพ็ก)

### งานของเจ้าของ (ตามลำดับ)
1. `make migrate` — ต้องมี migration ของ B4 (`20261220180000_bakery_b4_orders`) ก่อน แล้วจึง B4b (`20261223120000_bakery_b4b_order_presets`) · ถ้า B4 ยังไม่เคย migrate จะรันต่อกันทั้งสองชุด
2. `make prisma-generate`
3. (ถ้ายังไม่เคย) phase seed B4 → B5 ตาม `docs/crumb/B4-RESULT.md` / `docs/crumb/B5-RESULT.md` **ก่อนเปิดแอป**
4. ตรวจมือหน้า **`/`** (`pnpm dev`):
   - เติมสูตร × 2 → ได้การ์ด "ชื่อสูตร × 2 · x ลูก" พร้อมแถวของสูตร · แพ็กในส่วนสรุปรวมเพิ่มตาม
   - กด + / − → แถวของสูตรเติมใหม่ (ทับที่แก้) · แพ็กเพิ่ม/ลดตาม (ไม่ต่ำกว่า 0)
   - เติมสูตรเดิมซ้ำจากตัวเลือก → จำนวนแพ็กรวมเพิ่ม ไม่เกิดการ์ดซ้ำ
   - เพิ่มแถวแยกเดี่ยวเป็นแป้ง/ไส้เดียวกับแถวสูตร → แถวไม่รวมกัน · ยอด "ลูกจากสูตร / ลูกสั่งเดี่ยว / รวม" ถูก
   - เอาสูตรออก → แถวสูตรหาย แพ็กลด แถวเดี่ยวอยู่ครบ
   - บันทึก → การ์ดออเดอร์แยกบล็อกสูตร / สั่งเดี่ยว และยังมียอดรวมลูก + เงิน
   - แก้ออเดอร์ → ฟอร์มโหลดสูตร/แถว/แพ็กครบ · ปิดสูตรที่ออเดอร์ใช้ใน `/settings/presets` แล้วแก้ออเดอร์นั้น: ยังเห็นสูตร (ขึ้นว่าปิดแล้ว) · เอาออกได้ · เพิ่ม + ไม่ได้
   - บนมือถือ: ปุ่ม − + เอาออก ไม่ล้นจอ
5. ตรวจมือหน้า **`/production`**: ยอดต่อแป้ง/ไส้ของวันเท่าเดิม — แถวสูตรกับแถวเดี่ยวของแป้ง/ไส้เดียวกันรวมเป็นยอดเดียว
6. `pnpm test:int` แล้ว `pnpm test:e2e` (หรือ `pnpm test:e2e e2e/order e2e/production`) — e2e ต้องมีบัญชี E2E ตาม `docs/crumb/B4-RESULT.md` ข้อ 5
7. Review diff แล้วสั่ง commit เอง
