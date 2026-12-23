# B6 · แท็บ "แพ็ก" + กด "เสร็จแล้ว" — RESULT (ส่งให้ Crumb)

> branch `feature/bakery-b6` (แตกจาก `develop` `5615a45`) · ยังไม่ commit/push (เจ้าของสั่ง commit เอง) · แผน: `docs/feature/bakery/B6-packing-tab.md` (✅ Implemented)
> Claude Code ไม่ได้รันคำสั่งที่แตะ DB ใดๆ · **ไม่มี migration / ไม่มี schema เปลี่ยน** (ใช้ `Order.status/doneAt` ของ B4) · seed/test:int/test:e2e เป็นงานของเจ้าของ (ท้ายไฟล์)

## สรุปสั้น
- เมนูใหม่ **"แพ็ก"** (`/packing`) ระดับบนสุด ถัดจาก "ทำ" (`number 0.6` · icon `package`) — การ์ดต่อออเดอร์ค้าง เรียงวันส่งใกล้สุดก่อน
- การ์ดแยก **บล็อกสูตร** (ชื่อ × จำนวน · ยอดลูก · แถวของสูตร) / **บล็อกสั่งเดี่ยว** (+ ยอดลูก) / **สรุป** (แพ็ก · ลูกรวม · ยอดเงิน · หมายเหตุ) — ใช้ `toOrderResponse` + `groupOrderLines` ตัวเดิม ไม่มีกฎจัดกลุ่มที่สอง (แยก `components/order/order-lines.tsx` ให้หน้า `/` และแท็บแพ็กใช้ร่วมกัน)
- **เลยกำหนด** (`dueOn < วันนี้เวลาไทย` — `isOverdue`) = การ์ดขอบแดง + ป้าย "เลยกำหนด"
- **"เสร็จแล้ว"** (เฉพาะมี `change_packing`): dialog ยืนยัน (ชื่อลูกค้า · "หายจากทั้ง 3 หน้า" · "ยกเลิกในแอปไม่ได้") → `updateMany where {id, workSpaceId, status:'PENDING'}` ตั้ง `DONE` + `doneAt` · 0 แถว = `OrderNotCompletableError` (ไม่เงียบ) → หายจาก `/` `/production` `/packing` (ทั้งสามอ่านเฉพาะ `PENDING` — ไม่มีโค้ดซ่อน)
- **หลักห้ามหลุด:** อ่านแถว `Order` ชุดเดียวกับ `/` และ `/production` สดทุก request (ไม่ cache ไม่มีตารางแยก)
- สิทธิ์: feature `packing_management` ทุกแผน · `view_packing` + `change_packing` · OWNER (+SUPER_ADMIN ตามกติกาเดิม) ได้ · OPERATOR ไม่ได้
- **แก้ฟอร์ม `/` (ข้อ 8):** ลบแถวสุดท้ายของการ์ดสูตร → เอาสูตรออกผ่าน `withPresetQuantity(..., 0)` (แพ็กลดตามส่วนต่าง) · **และที่ server (เจ้าของเพิ่มตอน approve):** `withOrderRules` — ทุกสูตรใน `presets` ต้องมีแถวขนมที่ `presetId` ตรงกันอย่างน้อย 1 แถว ไม่งั้น issue ที่ `presets` ข้อความไทย "สูตรนี้ไม่มีขนมเหลืออยู่ กรุณาเพิ่มขนมของสูตร หรือเอาสูตรออก" (create / update / ฟอร์ม ใช้ schema เดียวกัน · ฟอร์มแสดงใต้การ์ดสูตร)

## สิ่งที่เปลี่ยน
**Backend `server/order`** — `IOrderRepository.markDonePending` + impl · `OrderNotCompletableError` · `isOverdue` (`orderDate.service.ts`) · `applications/order-done/` (orchestrator + mutation use case → AuditLog) · `applications/packing-list-read/` (orchestrator + read use case → debug ไม่ลง AuditLog · ไม่ log ชื่อ/หมายเหตุ) · `packingList.action.ts` (`view_packing`) · `orderDone.action.ts` (`change_packing` · revalidate `/` `/production` `/packing`) · `di/order.container.ts` · กฎสูตร-ต้องมีแถวใน `order.dto.ts`
**เมนู/สิทธิ์/seed** — `prisma/planCatalog.ts` · `prisma/seedCatalog.ts` (`PACKING_MENU`) · phase seed `prisma/bakeryB6PackingMenuSeed.ts` + `prisma/seed-bakery-b6-packing-menu.ts` · `scripts/data-ops/registry.ts` · `Makefile` (`seed-bakery-b6-packing-menu`) · (icon `package` มีใน `menuIcons.ts` แล้ว)
**Frontend** — `app/(dashboard)/(protected)/packing/` (`page.tsx` SSR · `packing-page-client.tsx`) · `components/packing/packing-card.tsx` · `components/order/order-lines.tsx` (แยกจาก `OrderCard`) · `order-form.tsx` (`removeRow`) · `orderFormValues.ts` (`isLastPresetRow`) · ข้อความ `messages/**/packingPage.ts` · `error.order.orderNotCompletable` · `validate.orderPresetNeedsItems` · `architecture/shopWording.spec.ts`

### Tests
- **red ก่อน:** 13 ไฟล์ spec fail ก่อนเขียนโค้ด (ยืนยันแล้ว) → green หลัง implement
- Business rule (unit): schema สูตรต้องมีแถว (create / update / ฟอร์ม · สูตรหนึ่งไม่มีแถวแม้อีกสูตรมี · ไม่มีสูตร = ผ่าน) · `isOverdue` · เสร็จแล้ว (ค้าง→DONE · ไม่พบ · ยกเลิก/เสร็จแล้ว · แข่งกัน 0 แถว · ร้านอื่น) · รายการแพ็ก (ค้างเท่านั้น · today ไทย · ยอดสูตร/เดี่ยว) · `isLastPresetRow` + ลบแถวสุดท้ายแล้วไม่เหลือสูตร · `groupOrderLines` ไม่ปนที่มา · เมนู/สิทธิ์/phase seed · use case log (read ไม่ลง AuditLog)
- Wiring: `actionPermissions.spec.ts` · `readUseCaseLogging.spec.ts` · repository `markDonePending` (recording client) · page spec (redirect / `canChange`)
- int (**เขียนแล้ว ยังไม่รัน** — rollback ทุกข้อ): รายการแพ็กต่อออเดอร์ (ค้างเท่านั้น เรียงวันส่ง สูตร/แถว/แพ็กครบ ไม่ปนร้านอื่น) · เสร็จแล้ว (DONE + doneAt · ซ้ำ false ไม่เขียนทับ · ร้านอื่น/ยกเลิกแล้ว false) · เสร็จแล้ว → ยอดแท็บ "ทำ" ลด · `seededMenu.int-spec.ts` เพิ่ม `/packing`
- e2e (**เขียนแล้ว ยังไม่รัน** — `e2e/packing/packing.e2e-spec.ts`): สร้างออเดอร์ → "ทำ" ยอดถูก → แก้จำนวน/วันส่ง → "ทำ" "แพ็ก" ตาม → เสร็จแล้ว (dialog) → หายจากทั้ง 3 หน้า · วันส่งเมื่อวาน → แดง · ลบแถวสุดท้ายของสูตร → การ์ดสูตรหาย
- spec เดิมที่แก้เพราะพฤติกรรมเปลี่ยนตามแผน (ไม่ลบ/ไม่ skip): `seedCatalog.spec.ts` · `seededMenu.int-spec.ts` · `orderTesting.mock.ts`

## Gate
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ 0 error 0 warning |
| `pnpm exec tsc --noEmit` | ✅ |
| `pnpm test` | ✅ 494 ไฟล์ · 2898 test |
| `pnpm build` | ✅ (มี `/packing`) · คืน `next-env.d.ts` แล้ว |
| `pnpm exec prisma validate` | ไม่รัน — ไม่มี schema เปลี่ยน |
| `pnpm test:int` · `pnpm test:e2e` | **ไม่รัน** — รอ phase seed (งานเจ้าของ) |

## Review
ไม่ได้เรียก code-reviewer agent (ไม่ได้สั่ง) — ตรวจเองจาก diff:
| # | เรื่อง | ผล |
|---|---|---|
| R1 | ออเดอร์เก่า (ก่อนกฎนี้) ที่มีสูตรแต่ไม่มีแถว: เปิดแก้แล้วบันทึกไม่ผ่านจนกว่าจะเพิ่มขนมหรือเอาสูตรออก | ยอมรับ — ตั้งใจ (ข้อความไทยบอกทางแก้) · การอ่าน/แพ็ก/เสร็จแล้วไม่กระทบ |
| R2 | `isOverdue` ใหม่ซ้ำกับการเทียบวันของ `ProductionSummaryReadOrchestrator` (B5) | ยอมรับ — ไม่ refactor ของ B5 ที่ใช้งานได้ (ตามแผน) |
| R3 | ชื่อลูกค้าอยู่ใน dialog ยืนยันเท่านั้น ไม่ลง log (`orderDone.usecase` log แค่ id) | ตรวจแล้ว ✅ |
| R4 | ปุ่ม "เสร็จแล้ว" ซ่อนเมื่อไม่มี `change_packing` แต่ server ตรวจซ้ำที่ action | ตรวจแล้ว ✅ |
| R5 | กดเสร็จแล้วค้างสองหน้าต่างพร้อมกัน: อันหลังได้ `orderNotCompletable` (ไม่เขียน `doneAt` ทับ) | ตรวจแล้ว ✅ (int test ครอบ) |

## งานของเจ้าของ (ตามลำดับ)
> ทำงานของ B4/B5 ให้ครบก่อน (`docs/crumb/B4-RESULT.md` ข้อ 1–3 · `B5-RESULT.md` phase seed) — ไม่มี migration ใหม่ใน B6
1. Phase seed B6 (**ก่อนเปิดแอป** — ไม่งั้นไม่มีเมนู "แพ็ก" และเปิด `/packing` ถูกพาไปหน้าตั้งค่า):
   - `make seed-bakery-b6-packing-menu ENV=dev` (dry-run — คาดว่า: feature `packing_management` · PlanFeature ทุกแผน · `view_packing` + `change_packing` · RolePermission OWNER/SUPER_ADMIN · เมนู `/packing`)
   - `make seed-bakery-b6-packing-menu ENV=dev APPLY=1`
   - `pnpm exec tsx prisma/seed-bakery-b6-packing-menu.ts --dry-run --expect-none` → exit 0 = ครบ
2. ตรวจด้วยมือ (`pnpm dev`):
   - sidebar: กรอกออเดอร์ → ทำ → **แพ็ก** → ตั้งค่าร้าน → เจ้าหน้าที่
   - กรอกออเดอร์ (สูตร + แถวเดี่ยวแป้ง/ไส้เดียวกัน) → "แพ็ก" แยกบล็อกสูตร/เดี่ยวชัด · สรุปแพ็ก/ลูกรวม/ยอดเงิน/หมายเหตุถูก
   - ออเดอร์วันส่งเมื่อวานที่ยังค้าง → การ์ดแดง "เลยกำหนด"
   - แก้จำนวน/วันส่งที่ `/` → "ทำ" และ "แพ็ก" เปลี่ยนตาม
   - กด "เสร็จแล้ว" → dialog มีชื่อลูกค้า + ข้อความหายจาก 3 หน้า/ยกเลิกในแอปไม่ได้ → ยืนยัน → หายจาก `/` `/production` `/packing`
   - ฟอร์ม `/`: เติมสูตร → ลบแถวสุดท้ายของการ์ดสูตร → การ์ดสูตรหาย (แพ็กลดตาม) · ลองบันทึกสูตรที่ไม่มีแถว (ผ่านทางอื่น) → ขึ้นข้อความไทยใต้การ์ดสูตร
   - (ถ้ามีบัญชี OPERATOR) ไม่เห็นเมนู "แพ็ก" · เปิด `/packing` → ถูกพาไปหน้าตั้งค่า/โปรไฟล์ · (ถ้าเปิดแค่ `view_packing`) เห็นการ์ดแต่ไม่มีปุ่ม "เสร็จแล้ว"
3. `pnpm test:int` (รวม B4/B5/B6 — rollback ทุกข้อ)
4. warm `pnpm dev` → `pnpm test:e2e` (หรือ `pnpm test:e2e e2e/order e2e/production e2e/packing`) — ต้องตั้งบัญชี E2E ตาม B4-RESULT ข้อ 5 ก่อน
5. Review แล้วสั่ง commit

## Backlog
- ย้อน DONE → PENDING · หน้าประวัติออเดอร์ที่เสร็จแล้ว · ติ๊กแพ็กรายชิ้น · พิมพ์ใบแพ็ก — นอกขอบเขต
- release gate R1 (prodlike) ยังพัก (ค้างจาก B2–B5)
