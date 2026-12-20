# B2 · สินค้า (แป้ง) + ตัวเลือก (ไส้) — RESULT (ส่งให้ Crumb)

> **สถานะ: ✅ Implemented 20 ธ.ค. 2569 · ยังไม่ commit · ยังไม่ migrate** · branch `feature/bakery-b2` (แตกจาก `develop` `2051c6e` — คำสั่งบอกให้แตกจาก
> `feature/bakery-docs-cleanup` แต่ตอนเริ่ม checkout อยู่ที่ `develop` · สองตัวเนื้อไฟล์เท่ากัน (`git diff` ว่าง — D1 ถูก rebase เข้า develop แล้ว))
> แผน: `docs/feature/bakery/B2-products-attributes.md` (มีมติหลังตรวจโค้ดท้ายไฟล์) · คนลงมือ: Claude Code

---

## สรุปสั้น
- **domain ใหม่ `server/catalog`** (โครงมาตรฐาน) · `prisma/schema/catalog.prisma` (`Product`, `ProductAttribute`) ใน Postgres schema `catalog`
- **migration ใหม่** `20261220130000_bakery_b2_catalog` ต่อจาก baseline — สร้างด้วย `prisma migrate diff` (ไม่แตะ DB) + partial unique index เขียนมือ 2 ตัว
  ลงรายการใน `architecture/baselineMigration.ts` (`LATER_SQL`)
- **หน้า `/settings/products`** (SSR-first · ใช้บนมือถือได้): เพิ่ม · แก้ชื่อ · เปิด/ปิด · ขึ้น/ลง · ลบ (ยืนยันก่อน) ทั้งแป้งและไส้
- **onboarding:** ขั้นบังคับใหม่ "มีแป้งที่เปิดอยู่อย่างน้อย 1 อย่าง" (`hasProduct`) อ่านผ่าน `ProductPublicService` (ไม่ cache) · ตั้งค่าครบระหว่างอยู่หน้า
  `/settings/*` → แสดงข้อความแล้วอยู่หน้าเดิม
- **เมนู/สิทธิ์ครบชุด "Dynamic Menu" 1–8:** `product_management` ทุกแผน · OWNER ได้ `view/add/change/delete_product` · OPERATOR ไม่ได้
- **phase seed** `prisma/seed-bakery-b2-products-menu.ts` (idempotent + สัญญาสคริปต์ข้อมูล)
- **Gate:** lint ✅ · tsc ✅ · unit 432 ไฟล์ / 2546 test ✅ · build ✅ · `prisma validate` ✅ · ไม่มี int/e2e ใหม่ (ไม่ใช่การคำนวณออเดอร์)

---

## มติของเจ้าของระหว่างทาง (หลัง architect ตรวจแผน)
architect พบจุดที่ต้องหยุด 4 ข้อ + คำถาม 3 ข้อ → หยุดถาม → เจ้าของตอบ (บันทึกในแผนแล้ว "มติหลัง architect ตรวจโค้ด"):
1. `prisma generate` — agent รันเองได้ในชิ้นนี้ (validate · format · generate · migrate diff)
2. ราคา optional — `null` หรือ > 0 ทศนิยมไม่เกิน 2 ตำแหน่ง · ยังไม่มี UI
3. case เดือน/วันที่ใน `zodContract.spec.ts` — เก็บไว้ ติด `// B4:`
4. ตั้งค่าครบตอนอยู่หน้า `/settings/*` — ข้อความแล้วอยู่หน้าเดิม
5. test migration โฟลเดอร์เดียว → "baseline คือโฟลเดอร์แรก · migration ถัดไปมีได้ · SQL เขียนมือลงรายการแบบเดียวกัน" (ไม่ลบ test)
6. phase seed ตาม "Dynamic Menu" ข้อ 8 **และ** สัญญาสคริปต์ข้อมูล (CLAUDE.md §1)
7. ช่องว่างอื่นที่ architect เสนอ — ทำได้ บันทึกที่นี่ (ตารางถัดไป)

---

## สิ่งที่เปลี่ยน
| ส่วน | ไฟล์ | ทำอะไร |
|---|---|---|
| Schema | `prisma/schema/catalog.prisma` (ใหม่) · `base.prisma` | `Product` (`price Decimal(10,2)?` ยังไม่ใช้) · `ProductAttribute` (`groupName` default `"ไส้"`, relation ภายใน domain `onDelete: Restrict`) · ไม่มี `@@unique` · เพิ่ม `"catalog"` ใน `schemas` |
| Migration | `prisma/migrations/20261220130000_bakery_b2_catalog/migration.sql` (ใหม่) | DDL จาก `migrate diff --from-schema <snapshot HEAD> --to-schema prisma/schema` (มีแค่ schema catalog + 2 ตาราง + index + FK) · ท้ายไฟล์: `Product_workSpaceId_lower_name_active_key` (`workSpaceId, lower(name)`) และ `ProductAttribute_productId_groupName_lower_name_active_key` (`productId, groupName, lower(name)`) `WHERE "deletedAt" IS NULL` |
| Migration guard | `architecture/baselineMigration.ts` · `.spec.ts` | `LATER_SQL` (ต่อ migration) · `listedIndexNames` · `droppedIndexes` — baseline = โฟลเดอร์แรกและมีชุดเดียว · migration ถัดไปที่มีส่วน "SQL เขียนมือ" ต้องลงรายการ · ทุกรายการต้องพบในไฟล์ · ห้าม `DROP INDEX` ที่ลงรายการไว้ |
| Domain | `server/catalog/**` (ใหม่) | entity 2 · `IProductRepository` (aggregate แป้ง+ไส้) · error 4 (`error.catalog.*`) · `catalogSortOrder.service` (`nextSortOrder`, `moveItem` — เรียงเลขใหม่ถ้าใน DB ซ้ำ/เว้นช่วง) · DTO (`ProductCreate/Update/Move`, `ProductAttributeCreate/Update/Move`, `CatalogNameFormSchema`, `PriceSchema`) · use case 10 ตัว (สร้างด้วย `pnpm gen:usecase`) · `ProductPrismaRepository` · action 9 ตัว · `ProductPublicService` + `productPublic.container` · `catalog.container` |
| Repository | `product.prisma.repository.ts` | ทุก query scope `workSpaceId` · เขียนด้วย `updateMany({id, workSpaceId, deletedAt: null})` (0 แถว = ไม่พบ) · ลบแป้ง = `$transaction([product.updateMany, productAttribute.updateMany])` · เลื่อนลำดับ = `updateMany` ต่อแถวที่เปลี่ยนใน `$transaction` เดียว · เช็คชื่อ `mode: 'insensitive'` · P2002 → error ชื่อซ้ำ · รับ `PrismaClient` (repository เปิด transaction เอง) |
| Actions | `server/catalog/infrastructure/actions/*` | list `view_product` · create (แป้ง/ไส้) `add_product` · update/move (แป้ง/ไส้) `change_product` · delete (แป้ง/ไส้) `delete_product` · `workSpaceId` ใส่หลัง spread · `revalidatePath('/settings/products')` |
| Onboarding (billing) | `onboardingChecklist.dto.ts` · `onboardingChecklistRead.orchestrator.ts` · `onboardingChecklist.container.ts` · `domain/contracts/product.repository.ts` (ใหม่) | `hasProduct` · `isOnboardingComplete = hasWorkSpaceProfile && hasProduct` · inject `productPublicService()` (อ่านสด ไม่ cache) |
| Onboarding (หน้า) | `components/settings/settingsHome.ts` · `settings/page.tsx` · `(protected)/layout.tsx` · `forced-setup-checklist.tsx` · `onboarding-complete-redirect.tsx` | รายการหน้าบังคับที่เดียว `REQUIRED_SETTINGS_PAGES` (ข้อมูลร้าน → สินค้าและตัวเลือก) + `nextRequiredSettingsHref` · `(protected)` พาไปหน้าบังคับแรกที่ยังไม่ครบที่ role เปิดได้ · checklist 2 ขั้น · ครบตอนอยู่ `/settings/*` = ข้อความอย่างเดียว |
| เมนู/สิทธิ์ | `prisma/planCatalog.ts` · `prisma/seedCatalog.ts` · `components/dashboard/menuIcons.ts` | Feature `product_management` (PlanFeature ทุกแผนอัตโนมัติ) · `crud('product')` · `SHOP_FEATURE_KEYS` + `product_management` (OWNER + SUPER_ADMIN ตามกติกาเดิม) · เมนูลูก "สินค้าและตัวเลือก" `/settings/products` icon `cookie` ลำดับ 2 ใต้ "ตั้งค่าร้าน" |
| Phase seed | `prisma/bakeryB2ProductsMenuSeed.ts` (pure planner) · `prisma/seed-bakery-b2-products-menu.ts` · `scripts/data-ops/registry.ts` · `Makefile` | Feature → PlanFeature (ทุกแผนที่ไม่ถูกลบใน DB) → Permission 4 → RolePermission → Menu ใต้ `/settings` · สร้าง/กู้คืนเฉพาะที่ขาด · `--dry-run` / `--expect-none` · ไม่มีเมนู `/settings` = หยุด exit 1 ไม่เขียน |
| หน้า | `app/(dashboard)/settings/products/page.tsx` · `products-page-client.tsx` · `components/catalog/product-card.tsx` · `catalog-name-dialog.tsx` | Server Component อ่าน `productListAction` → Client (`useRequirePermission('view_product')`, `router.refresh()` หลังแก้) · ปุ่มซ่อนตามสิทธิ์ (`hasPermission`) · dialog ชื่อใช้ react-hook-form + zodResolver + useFormAction |
| ข้อความ | `messages/key|locales/th/content/productPage.ts` · `error/catalog.ts` · `validate.ts` (`nameMaxLength`, `priceMaxTwoDecimals`) | key ขึ้นต้น `productPage…` (content key ถูก spread รวมกัน — กันชื่อชนในอนาคต) |
| อื่นๆ | `server/logger/errorDomain.ts` (`CATALOG`) · `scripts/generateUseCase.template.ts` (`catalog`) · `scripts/staging/resetStagingPlan.ts` (Product/ProductAttribute = WIPE) · `server/share/testing/recordingPrisma.ts` (`updateMany` คืน `{count: 0}`) · `prisma/seed-e2e-workspace.ts` + `e2eWorkspace.constants.ts` (แป้ง "E2E แป้ง" ต่อ workspace ทดสอบ) | |

### Tests
- **Business rule (ใหม่):** Rule A `productCreate/productUpdate/productAttributeCreate/productAttributeUpdate.orchestrator.spec.ts` + `product.dto.spec.ts` · Rule B `productDelete/productAttributeDelete/productList.orchestrator.spec.ts` + `product.prisma.repository.spec.ts` · Rule C `catalogSortOrder.service.spec.ts` + `productMove/productAttributeMove.orchestrator.spec.ts` · Rule D ทุก orchestrator ที่แก้/ลบ/เลื่อน + `product.prisma.repository.spec.ts` (`it.each` 15 method ต้อง scope `workSpaceId`) · Rule E `onboardingChecklist.dto.spec.ts`, `onboardingChecklistRead.orchestrator.spec.ts`, `productHasActiveCheck.orchestrator.spec.ts`, repository (`isActive: true, deletedAt: null`) · Rule F `prisma/seedCatalog.spec.ts`, `prisma/bakeryB2ProductsMenuSeed.spec.ts`
- **Wiring (ใหม่/ปรับ):** use case spec 10 ตัว (generated) · `productPublic.service.spec.ts` · `actionPermissions.spec.ts` (action ทุกตัว ↔ สิทธิ์) · `onboardingChecklist.container.spec.ts` (ต่อ productPublicService · ไม่ผ่าน cache) · `settingsHome.spec.ts` · `settings/page.spec.tsx` · `(protected)/layout.spec.tsx` · `forced-setup-checklist.spec.tsx` · `onboarding-complete-redirect.spec.tsx` · `baselineMigration.spec.ts` · `readUseCaseLogging` (+2 read) · `billingWorkspaceSource` (+ catalog actions) · `shopWording` (+6 ไฟล์) · `resetStagingPlan` (จัดกลุ่ม model ใหม่)
- **`zodContract.spec.ts`:** case `// B2:` 7 ตัว → ชี้ schema จริง (`ProductCreateSchema.price/name`, `ProductMoveSchema.direction`) รวม 2 บรรทัดที่ใช้ `PATTERN` โดยไม่ติด tag (Infinity · enum ที่ไม่รู้จัก) · เหลือ `PATTERN` แค่ `date`/`monthYear` ติด `// B4:` 3 case
- **int spec เดิมที่แก้ค่าคาด (ไม่ได้รัน — ไม่ใช่การคำนวณออเดอร์):** `seededMenu.int-spec.ts` · `seededRolePermission.int-spec.ts`
- **ไม่ลบ/ไม่ skip test ใด**
- **TDD:** red ทุกกลุ่มก่อน green — baseline 5 · seed 4 + planner (import ไม่ได้) · orchestrator 22 · repository (import ไม่ได้) · billing 6 · หน้า onboarding 10
  - **ข้อยอมรับ:** `catalogSortOrder.service.ts` และ `product.dto.ts` เขียนก่อน spec ของมัน (spec เขียนตามหลังแล้วผ่านเลย — มี 1 ข้อที่ spec ผิดเองต้องแก้ spec) · case ใน `zodContract.spec.ts` ที่ย้ายมาจึงผ่านตั้งแต่แรก

---

## Gate
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ 0 warning |
| `pnpm exec tsc --noEmit` | ✅ (ก่อนและหลัง build) |
| `pnpm test` | ✅ 432 ไฟล์ / 2546 test (หลังแก้ตาม review) |
| `pnpm build` | ✅ มี `/settings/products` (คืน `next-env.d.ts` แล้ว) |
| `pnpm exec prisma validate` | ✅ · `prisma generate` รันแล้ว (อนุญาตในชิ้นนี้) |
| `pnpm test:int` / `test:e2e` | ไม่รัน — ไม่แตะการคำนวณออเดอร์ |
| code-reviewer | ✅ Critical 0 · High 0 · Medium 3 · Low 6 · ต้องยืนยัน 2 — แก้แล้ว/ส่งต่อตามหัวข้อ Review · gate ทั้งหมดรันซ้ำหลังแก้ ผ่าน |

---

## Review (code-reviewer agent — ไม่มี Critical/High)
| # | เรื่อง | ทำอะไร |
|---|---|---|
| M1 | `ProductCard.run()` ไม่มี `catch` — action reject (เน็ตหลุด) เงียบ | ✅ แก้: `catch` → toast `error.common` แบบ useFormAction |
| M2 | migrate แล้วยังไม่รัน phase seed → OWNER ไม่มี `view_product` แต่ checklist บังคับ `hasProduct` = ติดหน้าตั้งค่า | ✅ เขียนในแผน (Verification ข้อ 2) และ "งานของเจ้าของ" ด้านล่าง: **seed ก่อนเปิดแอป** (ไม่ใช่บั๊กโค้ด) |
| M3 | อ่านรายการพังแสดงเป็น "ยังไม่มีแป้ง" → เจ้าของเพิ่มซ้ำแล้วเจอชื่อซ้ำ | ✅ แก้: ไม่ใช่ 403 → การ์ด error + ปุ่ม "ลองใหม่" (`router.refresh()`) |
| L1 | เพิ่มไส้แข่งกับลบแป้ง (2 แท็บ) → ไส้ที่ไม่ถูกลบค้างใต้แป้งที่ลบแล้ว | ส่งต่อ B3/B4 (Backlog) |
| L2 | phase seed สร้าง/กู้คืนอย่างเดียว ไม่ซ่อมแถวที่มีอยู่แต่ค่าผิด (parent/featureKey) | ส่งต่อ (Backlog) — ฐานใหม่ไม่มีแถวแบบนี้ |
| L3 | ราคาไม่มีเพดาน — เกิน `Decimal(10,2)` ได้ 500 แทนข้อความ | ✅ แก้ (TDD red→green): `PRICE_MAX = 99,999,999.99` + key `validate.priceTooHigh` |
| L4 | เลื่อนลำดับจากหลายการ์ดพร้อมกัน → sortOrder ซ้ำชั่วคราว | ยอมรับ — เรียงด้วย createdAt แล้ว และการเลื่อนครั้งถัดไปเรียงเลขใหม่ 0..n-1 (Backlog) |
| L5 | `ProductMoveOrchestrator` โหลดไส้ทั้งหมดเพื่อเลื่อนแป้ง | ส่งต่อ (Backlog) — จำนวนน้อย |
| L6 | ข้อความ dialog ลบสลับเป็น "ลบแป้ง" ระหว่าง animation ปิด | ✅ แก้: เก็บรายการที่กำลังลบไว้แสดงจนปิด |
| N1 | `mode: 'insensitive'` อาจเป็น ILIKE ที่ถือ `_` `%` เป็น wildcard → `a_b` ชนกับ `axb` | ✅ แก้ (TDD red→green): DB คืนแถวที่ตรง แล้วเทียบชื่อตรงตัว (ไม่สนตัวพิมพ์) อีกชั้น ให้ตรงกับ index `lower(name)` |
| N2 | prodlike R1 (`e2e/prodlike/onboardingAcrossReplicas.e2e-spec.ts`) — `resetReplicasWorkspace` ไม่แตะสินค้า ขั้น "ครบ" ตอนนี้ต้องมีแป้งด้วย | ส่งต่อ "ก่อนขึ้นเว็บ" (gate พักตามกติกา 20 ธ.ค.) |
- หมายเหตุ reviewer: `groupName` ของไส้ client ส่งค่าอื่นได้ (1–100 ตัว) — หน้าแสดงทุกตัวใต้หัว "ไส้" · ให้ B3 ตัดสินว่าจะจำกัดค่าไหม

---

## งานของเจ้าของ (ตามลำดับ)
> **ห้ามเปิดแอปหลัง migrate ก่อนรันข้อ 3** — ไม่งั้น OWNER ติดหน้าตั้งค่า (review M2)

1. `make migrate` (= `prisma migrate deploy` — ใช้ migration `20261220130000_bakery_b2_catalog`: สร้าง schema `catalog` + 2 ตาราง + partial unique index 2 ตัว)
2. `make prisma-generate` (Claude Code รันในเครื่องแล้ว แต่รันซ้ำได้ ไม่มีผลเสีย)
3. Phase seed (ฐานที่ seed ไปแล้ว — ฐานใหม่ที่รัน `pnpm seed` ไม่ต้อง):
   - `pnpm exec tsx prisma/seed-bakery-b2-products-menu.ts --dry-run` → ดูรายการที่จะสร้าง
   - `pnpm exec tsx prisma/seed-bakery-b2-products-menu.ts` → เขียนจริง
   - `pnpm exec tsx prisma/seed-bakery-b2-products-menu.ts --expect-none` → ต้องไม่มีงานค้าง (exit 0)
   - หรือผ่าน runner: `make seed-bakery-b2-products-menu ENV=dev` (dry-run) → `make seed-bakery-b2-products-menu ENV=dev APPLY=1`
4. (ถ้าจะรัน e2e ภายหลัง) `pnpm exec tsx prisma/seed-e2e-workspace.ts` — เพิ่ม "E2E แป้ง" ให้ workspace ทดสอบ (ไม่งั้น global-setup ติดหน้าตั้งค่า)
5. ตรวจด้วยมือ (`pnpm dev`):
   - ล็อกอิน OWNER → ถูกพาไป `/settings/products` (ยังไม่มีแป้ง) · sidebar มี "ตั้งค่าร้าน › สินค้าและตัวเลือก" · checklist "1 / 2"
   - เพิ่ม "กะทิ" → ขึ้นข้อความ "ตั้งค่าร้านครบแล้ว" และ**อยู่หน้าเดิม** → เพิ่มไส้ 5 อย่าง · เพิ่ม "ชาไทย" + ไส้ 2 อย่าง → เข้าหน้า `/users` ได้
   - ชื่อซ้ำไม่สนตัวพิมพ์: แป้ง "Dark" แล้ว "dark" → ขึ้นข้อความชื่อซ้ำ · ไส้ชื่อเดียวกันในแป้งต่างกันได้
   - ลบแป้ง/ไส้แล้วเพิ่มชื่อเดิมได้ · ชื่อมี `_` เช่น "a_b" กับ "axb" เพิ่มได้ทั้งคู่
   - ปิด/เปิดแป้งและไส้ · เลื่อนขึ้น/ลง · ลบไส้ (ยืนยันก่อน) · ใช้บนมือถือ (ปุ่มไม่ล้นจอ)
   - ปิดแป้งตัวสุดท้ายที่เปิดอยู่ → หน้านอก `/settings` พากลับไปตั้งค่า (`hasProduct = false`)
   - (ถ้ามีบัญชี OPERATOR) ล็อกอิน → ไม่เห็นเมนูสินค้า · เปิด `/settings/products` ตรงๆ → access-denied
6. Review แล้ว commit เอง (Claude Code ไม่ commit)

---

## Backlog / ส่งต่อ
- **⛔ ก่อนขึ้นเว็บ (incident 2026-11-19):** คืน release gate R1 ข้าม replica ("ไม่ครบ → ครบ") ด้วยขั้น `hasProduct` — ยังไม่ทำ (prodlike พักตามกติกาใช้ภายใน)
- เมนูลูกซ่อนตาม parent: ถ้าเปิด `view_product` ให้ OPERATOR โดยไม่มี `view_setting` เมนู "สินค้าและตัวเลือก" ไม่ขึ้น (หน้ายังเข้าทาง URL ได้) — `menuAccess.service.ts`
- ตัวพิมพ์เล็ก/ใหญ่ซ้ำ + partial unique index ตรวจได้ด้วยมือเท่านั้นตอนนี้ (ห้าม int test ช่วงใช้ภายใน)
- `zodContract.spec.ts` — B4 ย้าย case เดือน/วันที่ (`// B4:`) ไปชี้ schema ออเดอร์ แล้วลบ `PATTERN`
- B3: เพิ่มหน้าบังคับแพ็กใน `REQUIRED_SETTINGS_PAGES` ที่เดียว (+ `key` ใน type) · `hasPackType` ใน checklist
- ราคา (`price`) ยังไม่มี UI
- review L1: B3/B4 ที่อ่าน `ProductAttribute` ตรงต้องกรองผ่านแป้งที่ยังไม่ถูกลบเสมอ (กันไส้ค้างจากการแข่งเพิ่มไส้/ลบแป้ง) — หรือเช็คแป้งซ้ำใน transaction
- review L2: phase seed ไม่ซ่อมแถวเมนู/สิทธิ์ที่มีอยู่แต่ค่าผิด
- review L4/L5: เลื่อนลำดับพร้อมกันหลายการ์ด (หายเองเมื่อเลื่อนครั้งถัดไป) · `listSortKeys` แทน `list()` ตอนเลื่อน
- review N2: prodlike R1 ต้องเพิ่มขั้นสร้างแป้งใน `e2e/support/replicasWorkspace.ts` / spec (พร้อมข้อ ⛔ ด้านบน)
- B3: ตัดสินว่า `groupName` ของไส้รับค่าอิสระหรือจำกัด
