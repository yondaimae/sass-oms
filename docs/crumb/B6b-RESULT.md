# B6b — ผลงาน: ดูออเดอร์ที่เสร็จแล้ว + ย้อนเป็นค้าง

branch `feature/bakery-b6b-done-orders` (จาก `develop` `410c88e`) · **ยังไม่ commit/push** · ไม่แตะ DB / `.env*` · ไม่มี schema/menu/permission ใหม่ · แผน: `docs/feature/bakery/B6b-done-orders.md`

## สิ่งที่เปลี่ยน
- **`/?status=DONE`** ชิป "เสร็จแล้ว" ข้าง "ยกเลิกแล้ว" — 50 ใบล่าสุด เรียง `doneAt` ใหม่สุดก่อน ใช้ `OrderCard` เดิม (บล็อกสูตร/เดี่ยว) + แสดง "เสร็จเมื่อ …" (วันตามเวลาไทย)
- **อ่านอย่างเดียว:** การ์ด DONE ไม่มีแก้/ยกเลิก/ลบ (และฝั่ง server เดิมก็ปฏิเสธอยู่แล้ว — guard สถานะของ update/cancel/delete)
- **"ย้อนเป็นค้าง"** (ต้องมี `change_packing`) + dialog ยืนยัน → `orderReopenAction` → `OrderReopenUseCase/Orchestrator` → `reopenDone` = `updateMany where {id, workSpaceId, status:'DONE'}` set `PENDING` + `doneAt=null` · ไม่พบ = `OrderNotFoundError` · ไม่ใช่ DONE / 0 แถว = `OrderNotReopenableError` · revalidate `/` `/production` `/packing` · แถวขนม/สูตร/แพ็กไม่ถูกแตะ
- เพิ่ม `doneAt` ใน entity/response · `OrderListStatus` + `OrderPageSchema` รับ `DONE` · `DONE_LIST_LIMIT = 50`
- ข้อความ dialog "เสร็จแล้ว" (`packingDoneMessage`) แก้เป็นย้อนกลับได้ที่หน้ากรอกออเดอร์ · เพิ่มข้อความ/error key ใหม่ (th)

## Tests
- unit ใหม่/แก้: `orderReopen.orchestrator.spec` (Rule A/B) · `orderReopen.usecase.spec` · `orderPageRead.orchestrator.spec` (DONE + doneAt) · `actionPermissions.spec` · `page.spec` (`?status=DONE`) · `components/order/order-card.spec.tsx`
- **int (เขียน ไม่รัน):** `order.prisma.repository.int-spec` (ย้อนสำเร็จ items/presets/packs เท่าเดิม · ร้านอื่น/ค้าง/ยกเลิก = false · list DONE เรียง+จำกัด 50) · `orderProduction.prisma.repository.int-spec` (done → ย้อน → ยอด "ทำ" กลับมา)
- **e2e (เขียน ไม่รัน):** ต่อท้ายเทสต์แรกใน `e2e/packing/packing.e2e-spec.ts` (done → `/?status=DONE` → ไม่มีปุ่มแก้ → ย้อน → กลับ `/` `/production` `/packing`) + แก้ assertion ข้อความ dialog

## Gate
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ ผ่าน (0 warning) |
| `pnpm exec tsc --noEmit` | ✅ ผ่าน |
| `pnpm test` | ✅ 497 files / 2912 tests |
| `pnpm build` | ✅ ผ่าน (คืน `next-env.d.ts` แล้ว) |
| `pnpm test:int` · `pnpm test:e2e` | ไม่รัน (ตามสั่ง) |

## เจ้าของตรวจมือ / รันเอง
1. `pnpm test:int` (3 ข้อใหม่ใน order repo + 1 ใน production) · warm `pnpm dev` → `pnpm test:e2e e2e/packing`
2. กด "เสร็จแล้ว" ที่ `/packing` → dialog บอกว่าย้อนได้ที่ `/` → ไป `/?status=DONE` เห็นการ์ด + วันที่เสร็จ ไม่มีปุ่มแก้/ยกเลิก/ลบ
3. กด "ย้อนเป็นค้าง" → ยืนยัน → ออเดอร์กลับที่ `/` `/production` `/packing` พร้อมขนม/สูตร/แพ็กเดิม ยอด "ทำ" กลับมา
4. OPERATOR ที่ไม่มี `change_packing` ไม่เห็นปุ่มย้อน (แต่ถ้ามี `view_order` ยังเห็นรายการ DONE)
5. (ถ้ามี 2 แท็บ) ย้อนซ้ำจากแท็บที่ค้าง → ขึ้น error "ไม่ใช่ออเดอร์ที่เสร็จแล้ว" ไม่เงียบ
