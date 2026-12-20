# B2 · สินค้า (แป้ง) + ตัวเลือก (ไส้) — หน้าตั้งค่า

> **สถานะ: ดราฟต์แผนเท่านั้น — ยังไม่มีโค้ดถูกแก้** · เจ้าของ OK ให้ทำต่อ 20 ธ.ค. 2569 12:24 · เจ้าของแผน: Crumb · คนลงมือ: Claude Code · branch `feature/bakery-b2`
> ที่มา: P05 ข้อ 7 "โครงตาราง (เจ้าของ OK 19 ธ.ค. 11:13)" · ต่อจาก B1 (`dfd1303`) + D1 · อ่าน "📦 ส่งต่อ B2" ใน `S2a-…md` และ "📦 ส่งต่อ B2/B3" ใน `docs/crumb/B1-RESULT.md`
> ลำดับ: … B1 ✅ → D1 → **B2 (ชิ้นนี้)** → B3 แพ็ก/สูตร → B4 กรอกออเดอร์ → B5 ทำ → B6 แพ็ก

## เป้าหมาย
ร้านตั้งค่า "แป้ง" และ "ไส้ของแป้งนั้น" ได้เอง: เพิ่ม · แก้ชื่อ · เปิด/ปิด · เรียงลำดับ · ลบ — เป็นฐานให้สูตร (B3) และออเดอร์ (B4) อ้างถึง
ข้อมูลจริงของร้าน (เจ้าของกรอกเองผ่านหน้าจอ): แป้งกะทิ → ดาร์กช็อก · ไวท์ช็อก · ลูกเกด · สับปะรด · หมูหยอง · แป้งชาไทย → ดาร์กช็อก · ไวท์ช็อก

## ข้อมูล (domain ใหม่ `catalog` — B3 จะเพิ่ม pack_types/presets ใน domain เดียวกัน)
- `prisma/schema/catalog.prisma` · Postgres schema `catalog` (เพิ่มใน `base.prisma` `schemas`) · migration ใหม่ **ต่อจาก baseline** (`make migrate-create name=bakery_b2_catalog` — เจ้าของรัน หรือ agent สร้างไฟล์ด้วย `prisma migrate diff` แบบไม่แตะ DB)
- `Product`: `id` · `workSpaceId` (scope) · `name` · `price Decimal? (ยังไม่ใช้)` · `isActive` (default true) · `sortOrder` · `createdAt/updatedAt/deletedAt`
- `ProductAttribute`: `id` · `workSpaceId` · `productId` (relation ภายใน domain ได้) · `groupName` (default `"ไส้"` — เตรียมต่อเป็น variant ทีหลัง) · `name` · `isActive` · `sortOrder` · `createdAt/updatedAt/deletedAt`
- unique แบบ partial (เฉพาะแถวที่ไม่ถูกลบ): ชื่อแป้งซ้ำในร้านไม่ได้ · ชื่อตัวเลือกซ้ำในกลุ่มเดียวกันของแป้งเดียวกันไม่ได้ (partial index = SQL เขียนมือใน migration + ลงรายการแบบ baseline)
- ไม่ใช้ JSON (P05: ต้องรวมยอดต่อแป้ง/ไส้ได้)

## กติกาธุรกิจ
1. ชื่อแป้ง/ชื่อไส้ ตัดช่องว่างหน้าหลัง · ห้ามว่าง · ห้ามซ้ำ (ตามข้อ unique · ไม่สนตัวพิมพ์เล็กใหญ่สำหรับอักษรอังกฤษ)
2. **ลบ = soft delete** (`deletedAt`) — เพราะออเดอร์ (B4) จะเก็บชื่อแป้ง/ไส้ ณ ตอนสั่งไว้เองอยู่แล้ว และสูตร (B3) ต้องรู้ว่าตัวไหนหายไป · ลบแป้ง → ไส้ของแป้งนั้นถูก soft delete ตาม
3. **ปิด (isActive=false)** = ยังอยู่ แต่จะไม่ให้เลือกตอนกรอกออเดอร์ใหม่ (B4) · ชื่อที่ถูกลบแล้วนำกลับมาใช้ใหม่ได้
4. เรียงลำดับ: ปุ่มขึ้น/ลง (ไม่ใช่ drag) · ลำดับใหม่ต่อท้ายเสมอ · ลำดับต่อร้าน (แป้ง) และต่อแป้ง (ไส้)
5. ทุกอย่าง scope ด้วย `workSpaceId` จาก `getAuthorizedActionContext()` — แก้/ลบของร้านอื่นไม่ได้
6. แป้งต้องมีไส้ได้ 0 ตัวขึ้นไป (แป้งไม่มีไส้ = ขายแบบเปล่า — ไม่บังคับ)

## เมนู + สิทธิ์ (ครบชุดตาม CLAUDE.md "Dynamic Menu" 1–8 · role ตามกติการ้าน)
- Feature ใหม่ `product_management` · PlanFeature ทุกแผน · Permission `view/add/change/delete_product` · RolePermission: **OWNER ทั้ง 4 · OPERATOR ไม่ได้**
- Menu: ใต้ "ตั้งค่าร้าน" → "สินค้าและตัวเลือก" `/settings/products` (ถัดจาก ข้อมูลร้าน) + icon
- action ทุกตัวมี `requiredPermission` · หน้ามี `useRequirePermission('view_product')`
- อัปเดต fresh seed (`prisma/seedCatalog.ts`) **และ** phase seed idempotent `prisma/seed-bakery-b2-products-menu.ts` สำหรับฐานที่ seed แล้ว (เจ้าของรัน)

## onboarding
- เพิ่มขั้นบังคับ **"มีแป้งที่เปิดอยู่อย่างน้อย 1 อย่าง"** (`hasProduct`) — ไม่มีแป้ง = กรอกออเดอร์ไม่ได้
- ทำตาม "ส่งต่อ B2/B3" ใน B1-RESULT: `REQUIRED_PAGE_PRIORITY` + `ForcedSetupChecklist` (field `permission` = `view_product`) + OWNER ไปทาง `/settings` เลือกหน้าแรกที่ยังไม่ครบ
- checklist อ่าน `catalog` ผ่าน **Public Service** ของ catalog (ห้าม import ข้าม domain ตรง — ESLint guard) · อ่านสด ไม่ cache

## หน้า `/settings/products` (SSR-first ตาม CLAUDE.md)
- รายการแป้ง (การ์ด) · แต่ละการ์ด: ชื่อ · สวิตช์เปิด/ปิด · ปุ่มขึ้น/ลง · แก้ชื่อ · ลบ (dialog ยืนยัน) · รายการไส้ข้างใน (ชื่อ · เปิด/ปิด · ขึ้น/ลง · แก้ · ลบ) · ช่อง "เพิ่มไส้"
- ปุ่ม "เพิ่มแป้ง" · ใช้บนมือถือได้ (ร้านจะใช้จากมือถือ)
- คำทั้งหมดผ่าน `MessageKeyMap` · ไฟล์หน้าเข้า `SHOP_DAILY_FILES` ใน `architecture/shopWording.spec.ts`

## งานส่งต่อที่ทำในชิ้นนี้
- 7 case `// B2:` ใน `architecture/zodContract.spec.ts` → ชี้ schema สินค้าจริง แล้วเอา tag ออก
- **ไม่ทำ:** release gate R1 ข้าม replica (M4) — พักตามกติกาใช้ภายใน (`make e2e-prodlike` พัก) · ย้ายไป "ส่งต่อ ก่อนขึ้นเว็บ" ในเอกสารนี้

## Tests (unit/lint/tsc/build บังคับ · ไม่มี int/e2e ใหม่ — ยังไม่ใช่การคำนวณออเดอร์)
- **Rule A — ชื่อ:** `it('เพิ่มแป้งชื่อซ้ำกับแป้งที่ยังไม่ถูกลบในร้านเดียวกันไม่ได้')` · `it('ชื่อที่ถูกลบแล้วใช้ใหม่ได้')` · `it('ไส้ชื่อซ้ำในแป้งเดียวกันไม่ได้ แต่ซ้ำข้ามแป้งได้ (ดาร์กช็อกมีทั้งกะทิและชาไทย)')` · `it('ชื่อว่าง/มีแต่ช่องว่าง ไม่ผ่าน')`
- **Rule B — ลบ:** `it('ลบแป้ง = soft delete และไส้ของแป้งนั้นถูก soft delete ตาม')` · `it('แป้งที่ถูกลบไม่อยู่ในรายการ')`
- **Rule C — ลำดับ:** `it('แป้งใหม่ต่อท้ายลำดับเสมอ')` · `it('เลื่อนขึ้นสลับกับตัวก่อนหน้า ตัวบนสุดเลื่อนขึ้นไม่ได้')`
- **Rule D — scope:** `it('แก้/ลบ แป้งของร้านอื่นไม่ได้ (ไม่พบ)')`
- **Rule E — onboarding:** `it('ร้านที่มีข้อมูลร้านแต่ไม่มีแป้งที่เปิดอยู่ ยังตั้งค่าไม่ครบ')` · `it('แป้งที่ปิดอยู่อย่างเดียว ไม่นับ')`
- **Rule F — สิทธิ์:** `it('seed: product_management มี PlanFeature ครบทุกแผน · OWNER ได้ 4 สิทธิ์ · OPERATOR ไม่ได้')` · `it('เมนูสินค้าและตัวเลือก อยู่ใต้ ตั้งค่าร้าน')`

## Verification
1. Claude Code: lint · tsc · `pnpm test` · build · `prisma validate`
2. เจ้าของ: `make migrate` → `make prisma-generate` → `pnpm exec tsx prisma/seed-bakery-b2-products-menu.ts`
3. Manual: ล็อกอิน → ถูกพาไปหน้าสินค้า (ยังไม่มีแป้ง) → เพิ่ม กะทิ (5 ไส้) + ชาไทย (2 ไส้) → เข้าหน้าอื่นได้ · ลองชื่อซ้ำ · ปิด/เปิด · เลื่อนลำดับ · ลบไส้ · ใช้บนมือถือ
4. เขียนผลลง `docs/crumb/B2-RESULT.md` (รูปแบบเดียวกับ B1-RESULT) · ไม่ commit

## ส่งต่อ ก่อนขึ้นเว็บ
- คืน release gate R1 ข้าม replica ("ยังไม่ครบ → ครบ") ด้วยขั้น `hasProduct` (incident 2026-11-19)
