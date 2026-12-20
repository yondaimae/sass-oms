# B4 · แท็บ 1 กรอกออเดอร์ — RESULT (ส่งให้ Crumb)

> branch `feature/bakery-b4` (แตกจาก develop `b91b4f3`) · ยังไม่ commit (เจ้าของ commit เอง) · แผน: `docs/feature/bakery/B4-order-entry.md` (✅ Implemented)
> Claude Code ไม่ได้รันคำสั่งที่แตะ DB ใดๆ — migration สร้างด้วย `prisma migrate diff` (ไม่ต่อ DB) · migrate/seed/test:int/test:e2e เป็นงานของเจ้าของ (ท้ายไฟล์)

## สรุปสั้น
- **หน้า `/` = กรอกออเดอร์** (แทน redirect ไปหน้าตั้งค่าของ S2a): ฟอร์มด้านบน + รายการค้างเรียง **วันส่งใกล้สุดก่อน** · ตัวกรอง "ยกเลิกแล้ว" (`/?status=CANCELLED`) · ใช้บนมือถือได้
- ฟอร์ม: ชื่อลูกค้า · ช่องทาง (LINE · Facebook · โทรศัพท์ · หน้าร้าน · อื่นๆ) · วันสั่ง (ค่าเริ่มต้น = วันนี้ตามเวลาไทย) · วันส่ง (บังคับ ≥ วันสั่ง)
  · **เติมจากสูตร × จำนวนแพ็ก** (กดได้หลายสูตร — เติมแถวขนม + จำนวนแพ็ก แล้วแก้ต่อได้) · แถว แป้ง → ไส้ → จำนวนลูก · จำนวนแพ็กแต่ละชนิด
  · "รวม x ลูก · แพ็กใส่ได้ y ลูก" (ข้อมูลเฉยๆ ไม่บล็อก) · ค่าขนม + ค่าส่ง → รวม · หมายเหตุ
- แก้ได้เฉพาะออเดอร์ค้าง (แทนแถวขนม/แพ็กทั้งชุดในธุรกรรมเดียว — แป้ง/ไส้/แพ็กที่ถูกปิดแล้วแต่อยู่ในออเดอร์เดิมคงไว้ได้) · ยกเลิก (ค้าง → ยกเลิกแล้ว · `change_order`)
  · **ลบถาวรเฉพาะที่ยกเลิกแล้ว** (ออเดอร์ + แถวขนม + แพ็ก · `delete_order`) · ยืนยันก่อนทุกครั้ง
- domain ใหม่ `server/order` (Postgres schema `orders`): 3 ตาราง `Order` · `OrderItem` · `OrderPack` · 5 action · 5 use case · ชื่อลูกค้าเข้ารหัส (`writePII`/`readPII`) ไม่ลง log
- ออเดอร์**คัดลอกชื่อ ณ ตอนสั่ง** (แป้ง · ไส้ · แพ็ก + ขนาดแพ็ก) — แก้/ลบสูตร แป้ง ไส้ แพ็ก ทีหลัง ออเดอร์เดิมไม่เปลี่ยน
- เมนู "กรอกออเดอร์" ระดับบนสุดลำดับแรก (`/` · `number 0`) — feature `order_management` ทุกแผน · OWNER ได้ 4 สิทธิ์ · OPERATOR ไม่ได้ (ไม่มี `view_order` → เปิด `/` ถูกพาไปหน้าตั้งค่าที่ role เปิดได้)

## ช่องว่างเล็กที่แก้ภายในเจตนาแผน (architect: ไม่มีข้อขัด CLAUDE.md/กติกาธุรกิจที่ต้องหยุดถาม)
รายละเอียดอยู่ท้ายแผน หัวข้อ "ปรับตามโค้ดจริง" ข้อ 1–9 — ย่อ:
1. อ่าน catalog **ครั้งเดียวต่อหน้า** ผ่าน `PresetPublicService.listOrderOptions` (use case ใหม่ `catalog-order-options-read`: แป้ง+ไส้ · แพ็ก · สูตรที่ใช้ได้ คำนวณสด) · ไม่ cache
2. architect ชี้ว่า int test "ล้มกลางทาง → ข้อมูลเดิมครบ" ขัดกับกติกา rollback ถ้า repository เปิดธุรกรรมเอง → แก้ภายในเจตนา: Prisma 7 ทำ `$transaction` บน tx ของ test เป็น **SAVEPOINT** (ตรวจใน runtime แล้ว) จึงย้อนเฉพาะงานของ repository และ tx ของ test ยัง rollback ทั้งหมดตามกติกา
3. CHECK constraint 4 ตัว (SQL เขียนมือ ลง `LATER_SQL`): ยอดเงิน ≥ 0 · วันส่ง ≥ วันสั่ง · ลูก ≥ 1 · แพ็ก ≥ 1
4. `prisma/seedCatalog.spec.ts` เดิมห้ามเมนูชี้ `/` (S2a) → เปลี่ยนเป็น "`/` เป็นของ `order_management` เท่านั้น" (เปลี่ยนตามแผนที่ approve)
5. แถว/แพ็กที่คงไว้ตอนแก้ใช้ชื่อเดิม + `presetId` เดิม (ไม่เชื่อ client) · 6. คู่ซ้ำรวมแถว (`presetId` ต่างกัน → ว่าง) · เพดานตรวจหลังรวม
7. **guard การล้างออเดอร์ของ e2e เข้มกว่าแผน** (review H1): ต้องชื่อ workspace `E2E Shop` (allowlist) + ไม่ใช่ "ขนมบ้านใจฟู" + tenant ไม่มีสมาชิกอื่น + หา `E2E_EMAIL` เจอ
8. งานเล็กที่ architect ชี้: `ErrorDomain.ORDER` · template ของ `gen:usecase` · `WIPE_TABLES` ของ staging reset (+3 ตาราง) · e2e 2 ไฟล์ที่คาดว่า `/` → `/settings`
   (`e2e/bakery/dormPagesRemoved` · `e2e/workspace/multiTabGuard`) · `SHOP_DAILY_FILES` · `customername` ใน log redaction
9. ข้อความหน้าใช้ `content.orderEntryPage.*` (`content.order.*` เป็นของใบสั่งซื้อแผนอยู่แล้ว)

## สิ่งที่เปลี่ยน
**Schema/migration**
- `prisma/schema/order.prisma` (ใหม่) — enum `OrderChannel` · `OrderStatus` · `Order` (index `workSpaceId, status, dueOn`) · `OrderItem`/`OrderPack` (FK ไปออเดอร์ Cascade) · ไม่มี relation ข้าม domain
- `prisma/schema/base.prisma` — schemas + `"orders"`
- `prisma/migrations/20261220180000_bakery_b4_orders/migration.sql` — DDL จาก `migrate diff` (ไม่มี DROP) + CHECK 4 ตัว (`architecture/baselineMigration.ts` `LATER_SQL`)

**Backend `server/order`**
- `domain/` — `OrderEntity` · errors 7 ตัว · `IOrderRepository` · contract `ICatalogOrderOptionsRepository` · services `orderDate` (วันนี้ Asia/Bangkok · DATE ↔ "YYYY-MM-DD") · `orderComposition` (รวมคู่ซ้ำ · แพ็ก > 0 · ปัญหาแถว/แพ็ก · เติมจากสูตร · ยอดเงิน)
- `applications/` — dto (`OrderCreate/Update/Target/Page/FormSchema`) · `orderLog` (สิ่งที่ log ได้ — ไม่มีชื่อ/หมายเหตุ) · `orderComposition` (ใช้ร่วมสร้าง/แก้) · 5 use case: page-read · create · update · cancel · delete
- `infrastructure/prisma/order.prisma.repository.ts` — scope `workSpaceId` ทุก query · สถานะอยู่ใน WHERE ของคำสั่งเขียน · `$transaction` ตอนแก้
- `infrastructure/actions/` — `orderPage` (`view_order`) · `orderCreate` (`add_order`) · `orderUpdate`/`orderCancel` (`change_order`) · `orderDelete` (`delete_order`) · `revalidatePath("/")`
- `di/order.container.ts` — catalog ผ่าน `presetPublicService()` เท่านั้น

**Catalog** — `applications/catalog-order-options-read/` · `infrastructure/services/presetPublic.service.ts` · `di/presetPublic.container.ts`

**เมนู/สิทธิ์/seed** — `prisma/planCatalog.ts` (`order_management`) · `prisma/seedCatalog.ts` (`SHOP_FEATURE_KEYS` · `crud('order')` · `ORDER_MENU` แถวแรกของ `MENUS`)
· phase seed `prisma/bakeryB4OrdersMenuSeed.ts` + `prisma/seed-bakery-b4-orders-menu.ts` (ใช้ตัววางแผนของ B2 · ไม่ต้องมีเมนูตั้งค่าร้าน) · `scripts/data-ops/registry.ts` · `Makefile`
· `prisma/seed-e2e-workspace.ts` + สูตร "E2E สูตร" (E2E แป้ง × 10 ใน E2E ถุง) · `prisma/e2eWorkspace.constants.ts` (`E2E_PRESET_NAME` · `REAL_SHOP_WORKSPACE_NAME`)

**Frontend** — `app/(dashboard)/(protected)/page.tsx` (SSR · ไม่มี `view_order` → `settingsHomeFor`) · `order-page-client.tsx` · `components/order/` (`order-form` · `order-card` · `order-confirm-dialog` · `orderFormValues`)
· ข้อความ `messages/**/content/orderEntryPage.ts` · `messages/**/error/order.ts` · validate keys ใหม่

**อื่นๆ** — `server/logger/errorDomain.ts` · `logRedaction.ts` · `scripts/generateUseCase.template.ts` · `scripts/staging/resetStagingPlan.ts` · architecture specs (`zodContract` ลบ `PATTERN` แล้วชี้ schema วันที่ของออเดอร์ · `readUseCaseLogging` · `billingWorkspaceSource` · `shopWording`)

### Tests
- **red ก่อน:** spec ใหม่/แก้ 26 ไฟล์ fail ก่อนเขียนโค้ด (ยืนยันแล้ว) · หลัง review เพิ่ม 4 ข้อ (red ก่อน 4 · ข้อทศนิยมผ่านตั้งแต่แรก = ข้อ 10 ของ review ไม่ใช่ bug)
- Business rule (unit): Rule A วันที่/วันนี้ไทย · B คู่ซ้ำรวม · C คัดลอกชื่อ ณ ตอนสั่ง/แก้สูตรทีหลังไม่กระทบ · D สูตร × จำนวน · E แพ็ก > 0 ≥ 1 แพ็ก · F แก้/ยกเลิกเฉพาะค้าง ลบเฉพาะยกเลิกแล้ว
  · G เมนู/สิทธิ์ (OWNER 4 · OPERATOR 0 · เมนูแรก) · H ชื่อลูกค้าเข้ารหัส/ไม่ลง log · guard การล้างของ e2e (6 กรณี)
- int (`order.prisma.repository.int-spec.ts` — rollback ทุกข้อ · ยังไม่รัน): แก้ล้มกลางทาง → ข้อมูลเดิมครบ · รายการค้างเรียงวันส่ง/กรองสถานะ · ลบที่ยกเลิกแล้วพร้อมแถวลูก
- e2e (`e2e/order/orderEntry.e2e-spec.ts` · ยังไม่รัน): สูตร × 2 → แก้จำนวน → บันทึก → ยอดถูก → ออเดอร์ที่ 2 → ลำดับวันส่ง → แก้วันส่ง → ลำดับเปลี่ยน → ยกเลิก → ตัวกรอง → ลบถาวร

## Gate
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ 0 error 0 warning |
| `pnpm exec tsc --noEmit` | ✅ |
| `pnpm test` | ✅ 480 ไฟล์ · 2811 test |
| `pnpm build` | ✅ (`/` เป็นหน้า dynamic) · คืน `next-env.d.ts` แล้ว |
| `pnpm exec prisma validate` | ✅ |
| `pnpm test:int` · `pnpm test:e2e` | **ไม่รัน** — ฐาน cloud ต้อง migrate ก่อน (งานเจ้าของข้อ 6–7) |

## Review (code-reviewer agent — 1 High · ไม่มี Critical)
| # | เรื่อง | ผล |
|---|---|---|
| H1 | guard ล้างออเดอร์ของ e2e บล็อกแค่ชื่อร้าน — ถ้า `E2E_EMAIL` ตั้งผิดเป็นอีเมลเจ้าของ + ร้านเปลี่ยนชื่อ + ยังไม่มีเจ้าหน้าที่ = ลบออเดอร์จริง (ฐานฟรีไม่มี backup) | ✅ แก้ — allowlist ชื่อ `E2E Shop` + test 2 กรณี |
| M2 | ช่องจำนวนแพ็กผูกด้วยลำดับ — มีแพ็กเพิ่มระหว่างกรอก (router.refresh) จำนวนไปลงแพ็กผิดชนิด | ✅ แก้ — ผูกด้วย `packTypeId` (field array) · ชนิดใหม่ต่อท้าย |
| M3 | error บางช่อง (จำนวนแพ็กติดลบ/ทศนิยม) ไม่แสดง กดบันทึกแล้วเงียบ | ✅ แก้ — แสดงใต้ช่องแพ็ก · path อื่นขึ้น toast |
| M4 | error ของแถวขนมขึ้นผิดแถวเมื่อมีแถวว่างคั่น | ✅ แก้ — map index กลับแถวในฟอร์ม |
| M5 | **หมายเหตุเก็บเป็นข้อความธรรมดา** — อาจมีเบอร์/ที่อยู่ (CLAUDE.md ให้เข้ารหัส) · แผนระบุแค่ชื่อลูกค้า | ⏸ **รอเจ้าของตัดสิน** (ดู Backlog) · ตอนนี้ไม่ลง log แล้ว |
| L6 | ทาง SAVEPOINT ที่เขียนเองไม่เคยถูกใช้ (Prisma 7 tx client มี `$transaction` = savepoint อยู่แล้ว) | ✅ แก้ — ลบทิ้ง ใช้ของ Prisma |
| L7 | แก้พร้อมกัน 2 เครื่อง: แถวที่ "คงไว้" อ่านก่อนเปิดธุรกรรม | ⏸ Backlog (ร้านเดียว ยอมรับได้) |
| L8 | `presetId` ของแถวที่คงไว้เชื่อค่าจาก client | ✅ แก้ — ใช้ค่าเดิมของออเดอร์ + test |
| L9 | รวมคู่ซ้ำแล้วเกินเพดานต่อแถว | ✅ แก้ — ตรวจหลังรวม + test 2 ข้อ |
| L10 | ทศนิยม 2 ตำแหน่งใกล้เพดานอาจถูกปฏิเสธ | ✅ ตรวจแล้วไม่เป็น (test ผ่าน `99999999.99`/`.97`) |
| L11 | สลับตัวกรองแล้วฟอร์มแก้ค้างกลับมา | ✅ แก้ — กดตัวกรองล้างโหมดแก้ |
| L12 | banner แผนยังเป็นดราฟต์ | ✅ แก้ |

## งานของเจ้าของ (ตามลำดับ)
> **ห้ามเปิดแอปหลัง migrate ก่อนรันข้อ 3** — ไม่งั้น OWNER ยังไม่มี `view_order`: เปิด `/` ถูกพาไปหน้าตั้งค่า และไม่มีเมนู "กรอกออเดอร์"

1. `make migrate` (migration `20261220180000_bakery_b4_orders`: schema `orders` · 2 enum · 3 ตาราง · CHECK 4 ตัว)
2. `make prisma-generate` (Claude Code รันในเครื่องแล้ว รันซ้ำได้)
3. Phase seed (ฐานที่ seed ไปแล้ว — ฐานใหม่ที่รัน `pnpm seed` ไม่ต้อง):
   - `make seed-bakery-b4-orders-menu ENV=dev` (dry-run — คาดว่า: feature `order_management` · PlanFeature ทุกแผน · 4 permission · RolePermission ของ OWNER/SUPER_ADMIN · เมนู `/`)
   - `make seed-bakery-b4-orders-menu ENV=dev APPLY=1` (เขียนจริง แล้วอ่านกลับยืนยัน)
   - `pnpm exec tsx prisma/seed-bakery-b4-orders-menu.ts --dry-run --expect-none` → exit 0 = ครบ
4. ตรวจด้วยมือ (`pnpm dev` · ร้านจริง — ถ้ากรอกทดสอบให้ยกเลิก → ลบถาวรหลังตรวจ):
   - ล็อกอิน OWNER → ลงหน้า `/` "กรอกออเดอร์" · sidebar มี "กรอกออเดอร์" บนสุด · วันสั่ง = วันนี้
   - เลือกสูตร × 2 → "เติมจากสูตร" → แถว/แพ็กถูกเติม (กดสูตรอื่นต่อ = รวมแถวคู่ซ้ำ) · แก้จำนวน 1 แถว → "รวม x ลูก · แพ็กใส่ได้ y ลูก" เปลี่ยนสด · ไม่เท่ากันก็บันทึกได้
   - วันส่งว่าง / ก่อนวันสั่ง · ไม่มีแถว · ไม่มีแพ็ก · ค่าส่ง 1.555 · แป้งที่มีไส้ไม่เลือกไส้ → ไม่ผ่าน มีข้อความ
   - บันทึก → การ์ดขึ้นในรายการ (ยอดรวม = ค่าขนม + ค่าส่ง) · ออเดอร์วันส่งใกล้กว่าอยู่บน
   - แก้ → ฟอร์มเติมค่าเดิม → เปลี่ยนวันส่ง → ลำดับเปลี่ยน · ปิดแป้งที่ออเดอร์ใช้ใน `/settings/products` → แก้ออเดอร์นั้นได้ (ขึ้น "(ปิดแล้ว)") แต่เพิ่มแป้งนั้นในออเดอร์ใหม่ไม่ได้
   - ยกเลิก → หายจากรายการค้าง · "ยกเลิกแล้ว" → เห็น · ลบ → "ลบถาวร" → หาย · reload ไม่กลับมา
   - ใช้บนมือถือ (ปุ่ม/ช่องไม่ล้นจอ · ช่องวันที่/ตัวเลือกเปิดของเครื่อง)
   - (ถ้ามีบัญชี OPERATOR) ไม่เห็นเมนู · เปิด `/` → ถูกพาไปหน้าตั้งค่า/โปรไฟล์ (ไม่ใช่ access-denied)
5. สร้างบัญชี E2E (ครั้งเดียว — signup ปิดอยู่ตั้งแต่ B1):
   1. **ร้านจริงต้อง activate แล้ว** (B1 — `make activate-bakery-shop`) · หลังมีบัญชี E2E **ห้ามรัน activate อีก** (มี 2 tenant แล้วสคริปต์หยุดเองอยู่แล้ว แต่ห้ามพยายาม)
   2. ในเครื่อง: แก้ `server/share/config/product.ts` `signupEnabled: true` **ชั่วคราว (ห้าม commit)** → `pnpm dev` → `/signup` ด้วยอีเมลทดสอบที่ไม่ใช่อีเมลเจ้าของ
      → ได้ tenant + workspace "Default" ของตัวเอง (ทดลองใช้ · ไม่แตะร้านจริง) → ยืนยันอีเมล (ลิงก์ในเมล หรือ Supabase dashboard › Authentication › confirm)
      → คืนค่า `signupEnabled: false` (`git checkout -- server/share/config/product.ts`)
   3. `.env`: `E2E_EMAIL` / `E2E_PASSWORD` = บัญชีนี้ · `.env.dev`: `DATA_OPS_PROJECT_REF` = project ref ของ Supabase ตัวเดียวกับ `.env` (guard ของ e2e ตรวจ)
   4. `pnpm exec tsx prisma/seed-e2e-workspace.ts` → workspace "Default" เปลี่ยนชื่อเป็น **`E2E Shop`** (guard การล้างออเดอร์ต้องเห็นชื่อนี้) · ข้อมูลร้าน · E2E แป้ง · E2E ถุง · **E2E สูตร** · ร้านทดสอบที่ 2/Replicas
   5. ตรวจ: บัญชี E2E ต้อง**ไม่ใช่สมาชิก**ของร้าน "ขนมบ้านใจฟู" และร้านจริงต้องไม่ถูกเชิญบัญชี E2E (guard หยุดถ้า tenant มีสมาชิกอื่น)
6. `pnpm test:int` (ไม่เหลือข้อมูล — rollback ทุกข้อ · ต้องผ่านข้อ 1 ก่อน)
7. warm `pnpm dev` แล้ว `pnpm test:e2e` (หรือเฉพาะ `pnpm test:e2e e2e/order`) — ล้างออเดอร์ของ `E2E Shop` ก่อน/หลังเอง · ถ้ามีค้าง: ล็อกอินบัญชี E2E → ยกเลิก → ลบในแอป
8. Review แล้ว commit เอง (รวม `docs/crumb/B4-RESULT.md`)

---

## ส่งต่อ B5 (แท็บ "ทำ")
- **อ่านออเดอร์ชุดเดียวกัน ห้ามจดแยก:** query `Order` ที่ `status = 'PENDING'` (ตอนนี้ index `(workSpaceId, status, dueOn)` รองรับ) + `OrderItem` ของออเดอร์เหล่านั้น
  — แก้วันส่ง/จำนวนในหน้า `/` แล้วแท็บ "ทำ" เปลี่ยนตามทันที เพราะอ่านจากแถวเดียวกัน (ไม่ cache ตามกติกา incident 2026-11-19)
- **ยอดต่อแป้ง/ไส้ แบ่งตามวันส่ง** = aggregation repository ใน domain `order` (หรือ use case ใหม่ใน `order`) ทำ `groupBy` บน `OrderItem`
  ด้วย `productId, productAttributeId` + `dueOn` ของออเดอร์ (ต้อง join/กรองผ่าน `orderId` ในโดเมนเดียวกันได้ — `Order` กับ `OrderItem` อยู่ `order.prisma` เดียวกัน)
  · ใช้ `aggregate/groupBy` ไม่ `findMany` มาวนรวมใน JS (CLAUDE.md "Batch Writes") · **ชื่อแสดงใช้ `productName`/`attributeName` ใน `OrderItem`** (ชื่อ ณ ตอนสั่ง) — ไม่ต้องเรียก catalog
  · ระวัง: แป้งเดียวกันที่ถูกเปลี่ยนชื่อใน catalog → แถวเก่า/ใหม่ชื่อต่างกันแต่ `productId` เดียวกัน — group ด้วย id แล้วเลือกชื่อล่าสุด (เช่น ของออเดอร์ที่ `createdAt` ใหม่สุด)
- **วันที่:** `dueOn` เป็น `@db.Date` — แปลงด้วย `dbDateToIsoDate`/`isoDateToDbDate` (`server/order/domain/services/orderDate.service.ts`) · "วันนี้"/"เลยกำหนด" ใช้ `todayInShopTimeZone()` (Asia/Bangkok) เทียบเป็นข้อความ `YYYY-MM-DD`
- int ของ B5 (บังคับตามกติกาใช้ภายใน): ยอดรวมต่อแป้ง/ไส้ แบ่งวันส่ง · ไม่นับ `CANCELLED`/`DONE` · ออเดอร์ร้านอื่นไม่ปน — ใช้ pattern rollback + `ws-int-<uuid>` + ปี 2099 ของ `order.prisma.repository.int-spec.ts`
- B6 "เสร็จแล้ว": `PENDING → DONE` + `doneAt` (คอลัมน์มีแล้ว) · `updateMany` ที่ WHERE `status: 'PENDING'` แบบเดียวกับ `cancelPending` · แพ็กต่อออเดอร์อ่าน `OrderPack` (`packTypeName` · `packBallCount` · `quantity`)
- สิทธิ์: เมนูใหม่ของแท็บ 2/3 ต้องทำชุด "Dynamic Menu" 1–8 เอง (feature ใหม่ หรือใช้ `order_management` + permission ใหม่ — ตัดสินในแผน B5)

## Backlog / ส่งต่อ
- **⏸ เจ้าของตัดสิน (review M5):** เข้ารหัส `Order.note` ด้วยไหม (อาจมีเบอร์/ที่อยู่) — ถ้าใช่: `writePII`/`readPII` ใน repository + `note` ใน log redaction + backfill ไม่ต้อง (ยังไม่มีข้อมูลจริง ถ้าทำก่อนใช้)
- แก้ออเดอร์พร้อมกัน 2 เครื่อง (review L7) — ถ้าต้องกัน: ใส่ `updatedAt` ใน WHERE ของ `replacePending`
- **⛔ ก่อนขึ้นเว็บ:** release gate R1 ข้าม replica (`e2e/support/replicasWorkspace.ts`) ยังไม่มีขั้นแป้ง/แพ็ก (ค้างจาก B2/B3) และไม่มีหน้า `/` แบบออเดอร์ — prodlike ยังพัก
- เตือนลูกไม่ตรงแพ็ก · ก๊อปข้อความสรุป · CSV · ราคาจากแพ็ก — นอกขอบเขต (P05 "ยังไม่ทำ")
- ค้นหาออเดอร์ด้วยชื่อลูกค้าไม่ได้ (เข้ารหัส) — ถ้าต้องการภายหลังต้องมี blind index แยก
- phase seed ไม่ซ่อมแถวที่มีอยู่แต่ค่าผิด (เหมือน B2/B3)
