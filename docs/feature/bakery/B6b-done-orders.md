# B6b · ดูออเดอร์ที่เสร็จแล้ว + ย้อนเป็นค้าง

> **สถานะ: ✅ Implemented (23 ธ.ค. 2569 — ยังไม่ commit · int/e2e เขียนแล้วยังไม่รัน ดู `docs/crumb/B6b-RESULT.md`)** · branch `feature/bakery-b6b-done-orders` (แตกจาก `develop` `410c88e`) · ต่อจาก B6 (`docs/feature/bakery/B6-packing-tab.md`)

## บริบท/ปัญหา
กด "เสร็จแล้ว" พลาด → ออเดอร์หายจากทุกหน้า ย้อนไม่ได้ · `OrderStatus.DONE`/`doneAt` มีแล้ว ไม่ต้องแก้ schema/เมนู/permission (ใช้ `view_order` ดู, `change_packing` ย้อน)
Trace: `list()` รองรับแค่ PENDING/CANCELLED (`order.prisma.repository.ts` `ORDER_BY`) · entity ไม่มี getter `doneAt` · `toOrderResponse` ไม่ส่ง `doneAt` · แก้/ยกเลิก/ลบ มี guard สถานะอยู่แล้ว (`orderUpdate/cancel` = PENDING, `deleteCancelled` = CANCELLED) → DONE แก้ไม่ได้ทางเซิร์ฟเวอร์อยู่แล้ว

## แนวทางแก้ไข
- **Domain:** `OrderListStatus` เพิ่ม `'DONE'` · `IOrderRepository.reopenDone(id, workSpaceId): Promise<boolean>` · entity เพิ่ม `get doneAt` + `get isDone` · error ใหม่ `OrderNotReopenableError` (400, `error.order.orderNotReopenable`)
- **Repository:** `list(..., 'DONE')` = `orderBy doneAt desc, id desc` + `take 50` (เฉพาะ DONE) · `reopenDone` = `updateMany where {id, workSpaceId, status:'DONE'}` data `{status:'PENDING', doneAt:null}` → `count>0`
- **Application:** `order-reopen/orderReopen.{orchestrator,usecase}` (gen:usecase, mutation → AuditLog, log แค่ id): findById ไม่พบ → `OrderNotFoundError` · ไม่ใช่ DONE → `OrderNotReopenableError` · `reopenDone` ได้ false → `OrderNotReopenableError` · DI ใน `order.container.ts`
- **DTO/Page:** `OrderPageSchema.status` เพิ่ม `DONE` · `IResponseOrder.doneAt: string|null` ใน `toOrderResponse`
- **Action:** `orderReopen.action.ts` สิทธิ์ `change_packing` · workSpaceId จาก context หลัง spread · `revalidatePath` `/` `/production` `/packing`
- **Frontend:** `page.tsx` รับ `?status=DONE` · `order-page-client.tsx` เพิ่มชิป "เสร็จแล้ว" ข้าง "ยกเลิกแล้ว" + empty state · `order-card.tsx` DONE: badge "เสร็จแล้ว", วันที่เสร็จ (`formatShopDate(doneAt)`), ไม่มีปุ่มแก้/ยกเลิก/ลบ, ปุ่ม "ย้อนเป็นค้าง" เมื่อ `canReopen` (= `change_packing`) → `OrderConfirmDialog` ใหม่ → action → `router.refresh()` + toast
- **ข้อความ:** แก้ `packingDoneMessage` เป็น "…จะหายจากทั้ง 3 หน้า ถ้ากดพลาดย้อนกลับได้ที่หน้ากรอกออเดอร์ (เสร็จแล้ว)" · เพิ่ม key content/error ใหม่ใน `messages/key` + `messages/locales/th`
- ไม่มี cache (อ่านสดตาม CLAUDE.md) · ไม่มี schema/menu/permission ใหม่

## Tests
**Business rule (unit):** A ย้อนได้เฉพาะ DONE ที่เป็นของร้านนี้ (ไม่พบ/ร้านอื่น = NotFound, PENDING/CANCELLED = NotReopenable) · B `reopenDone` ได้ 0 แถว (แข่งกัน) = throw ไม่เงียบ · C ไม่เรียก `reopenDone` เมื่อ guard ไม่ผ่าน · D `toOrderResponse` ส่ง `doneAt` · E usecase propagate error + log เฉพาะ id
**Wiring (unit):** `actionPermissions.spec` เพิ่ม `orderReopen.action.ts: change_packing` · `orderPageRead` ส่ง `DONE` ผ่าน · component spec ของการ์ด (`components/order/order-card.spec.tsx`): DONE ไม่มีปุ่มแก้/ยกเลิก/ลบ มีปุ่มย้อนเฉพาะ `canReopen`
**Int (เขียน ไม่รัน):** `reopenDone` ร้านอื่น/PENDING/CANCELLED → false ไม่แตะแถว · DONE → PENDING + `doneAt` null · `list('DONE')` เรียง `doneAt` ล่าสุดก่อน จำกัด 50 · done → ย้อน → ยอดแท็บ "ทำ" (`OrderProductionPrismaRepository`) กลับมารวมออเดอร์นั้นอีก + items/presets/packs เท่าเดิม
**E2E (เขียน ไม่รัน):** ต่อ `e2e/packing/packing.e2e-spec.ts`: เสร็จแล้ว → `/?status=DONE` เห็นการ์ด+วันที่เสร็จ ไม่มีปุ่มแก้ → ย้อนเป็นค้าง (dialog) → กลับที่ `/` `/packing` และยอด "ทำ" กลับมา

## Verification
`pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm build` ต้องผ่าน (int/e2e เขียนแต่ไม่รัน) · ตรวจมือ: กดเสร็จ → ดูที่ชิป "เสร็จแล้ว" → ย้อน → เห็นที่ `/` `/production` `/packing` · OPERATOR ที่ไม่มี `change_packing` ไม่เห็นปุ่มย้อน
