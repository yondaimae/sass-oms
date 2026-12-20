# B3 · แพ็ก + สูตร — RESULT (ส่งให้ Crumb)

> branch `feature/bakery-b3` (แตกจาก develop `df14ce3`) · ยังไม่ commit (เจ้าของ commit เอง) · แผน: `docs/feature/bakery/B3-pack-types-presets.md` (✅ Implemented)
> Claude Code ไม่ได้รันคำสั่งที่แตะ DB ใดๆ — migration สร้างด้วย `prisma migrate diff` (ไม่ต่อ DB) · seed/migrate เป็นงานของเจ้าของ (ท้ายไฟล์)

## สรุปสั้น
- **แพ็ก** (`/settings/pack-types`): ชื่อ · ใส่ได้กี่ลูก (จำนวนเต็ม 1–1000) · เปิด/ปิด · เลื่อนขึ้น/ลง · แก้ · ลบ (soft delete) — **ขั้นบังคับตอนตั้งค่าครั้งแรก** (`hasPackType`)
- **สูตร** (`/settings/presets`): ชื่อ · แพ็ก · แถว (แป้ง → ไส้ของแป้งนั้น → จำนวนลูก) · ยอดสด "x / ขนาดแพ็ก ลูก" · ⭐ บันทึกได้เมื่อเท่ากันพอดี — ไม่บังคับ
- ⭐ ลบ/ปิดแป้ง ไส้ หรือแพ็กที่สูตรใช้อยู่ได้เสมอ → สูตรขึ้นป้าย **"ต้องแก้"** พร้อมเหตุผล (คำนวณตอนอ่าน ไม่เก็บลง DB)
- domain `catalog` เดิม: 3 ตารางใหม่ `PackType` · `Preset` · `PresetItem` · 10 action · 11 use case · domain service `presetProblems()` ใช้ร่วมทั้งตอนบันทึกและตอนอ่าน
- Backlog B2 ที่อยู่ในขอบเขต: **L1** (อ่าน/แก้ไส้ตรงกรองผ่านแป้งที่ยังไม่ถูกลบ) · **groupName** (client ส่งไม่ได้แล้ว server ใส่ "ไส้" เสมอ)
- เมนู "ตั้งค่าร้าน › แพ็ก" (ลำดับ 3) · "› สูตร" (ลำดับ 4) — 1 เมนู = 1 feature (`pack_type_management` · `preset_management`) ทุกแผน · OWNER ได้ 8 สิทธิ์ · OPERATOR ไม่ได้

## ช่องว่างเล็กที่แก้ภายในเจตนาแผน (architect: ไม่มีข้อขัด CLAUDE.md/กติกาธุรกิจ)
รายละเอียดเต็มอยู่ท้ายแผน หัวข้อ "ปรับตามโค้ดจริง" ข้อ 1–13 — ย่อ:
1. onboarding ต้องแก้ฝั่ง server ด้วย (`onboardingChecklist.dto` · orchestrator dependency ที่ 4 · container ผ่าน `packTypePublicService()` ไม่ cache)
2. คู่ (แป้ง, ไส้) ซ้ำ: unique index บน `COALESCE("productAttributeId", '')` (SQL เขียนมือ) + ตรวจใน domain ก่อน · P2002 แยก "รายการซ้ำ" กับ "ชื่อซ้ำ" ด้วยชื่อ index
3. แก้สูตร = interactive transaction — ไม่เจอสูตร (ร้านอื่น/ถูกลบ) หยุดก่อนแตะรายการ · แทนรายการทั้งชุด (`deleteMany` + `createMany`)
4. หน้าสูตรอ่านด้วย `view_preset` ตัวเดียว (action คืนตัวเลือกแพ็ก/แป้ง/ไส้ที่เปิดอยู่มาด้วย)
5. "ใช้ได้" = ถ้าบันทึกตอนนี้จะผ่าน → เหตุผลเพิ่ม `ATTRIBUTE_REQUIRED` (แป้งเพิ่มไส้ทีหลัง) · `DUPLICATE_ITEM` · `NO_ITEMS`
6. เปิด/ปิด หรือแก้ชื่อสูตรไม่ตรวจเนื้อสูตร · แก้เนื้อต้องส่งแพ็ก + รายการคู่กัน
7. `PACK_BALL_MAX = 1000` · 8. `PresetItem.sortOrder` (ลำดับแถว) · 9. SUPER_ADMIN ได้ 8 สิทธิ์ตามกติกาเดิมของ `SHOP_FEATURE_KEYS`
10. phase seed ใช้ตัววางแผนของ B2 วน 2 feature ใน `$transaction` เดียว · 11. L1 แก้ 4 method ของ `ProductPrismaRepository`
12. ไม่ทำ Public Service ของสูตรล่วงหน้า (ดู "ส่งต่อ B4") · 13. แก้หลัง review L1–L3 (ตัวแก้สูตร)

## สิ่งที่เปลี่ยน
**Schema/migration**
- `prisma/schema/catalog.prisma` — `PackType` · `Preset` (FK แพ็ก Restrict) · `PresetItem` (สูตร Cascade · แป้ง/ไส้ Restrict — ลบเป็น soft delete จึงไม่ติด) · back-relation
- `prisma/migrations/20261220150000_bakery_b3_packs_presets/migration.sql` — DDL จาก `migrate diff` (ไม่มี DROP) + SQL เขียนมือ 3 index (ลง `LATER_SQL` ใน `architecture/baselineMigration.ts`)

**Backend (`server/catalog/`)**
- entity `packType` · `preset` · repository interface + Prisma repo ทั้งคู่ · error 9 ตัว (`error.catalog.*`)
- `domain/services/presetValidity.service.ts` — `presetProblems()` · `presetBallTotal()` · `presetProblemError()`
- dto `packType.dto.ts` · `preset.dto.ts` (export `CatalogNameSchema`/`WorkSpaceIdSchema`/`IdSchema` จาก `product.dto.ts`)
- use case: `pack-type-{list,create,update,move,delete,has-active-check}` · `preset-{list,create,update,move,delete}` (+ `preset-create/presetComposition.ts`)
- action 10 ตัว (`packType*` · `preset*`) แต่ละตัว `requiredPermission` ของตัวเอง · `PackTypePublicService` + `di/packTypePublic.container.ts`
- `productAttributeCreate` → `groupName` = "ไส้" เสมอ · `product.prisma.repository.ts` L1 (`LIVE_ATTRIBUTE`)

**billing/onboarding** — contract `packType.repository.ts` · `hasPackType` ใน dto/orchestrator/container · `components/settings/settingsHome.ts` (`REQUIRED_SETTINGS_PAGES` + แพ็ก)

**Seed/เมนู** — `prisma/planCatalog.ts` · `prisma/seedCatalog.ts` (feature · crud · เมนูลูก 3–4) · `components/dashboard/menuIcons.ts` (`package` · `list-checks`)
· phase seed `prisma/bakeryB3PacksPresetsMenuSeed.ts` + `prisma/seed-bakery-b3-packs-presets-menu.ts` · `scripts/data-ops/registry.ts` · `Makefile`
· `prisma/seed-e2e-workspace.ts` (+ "E2E ถุง" 10 ลูก) · `scripts/staging/resetStagingPlan.ts` (+ 3 ตาราง)

**หน้า** — `app/(dashboard)/settings/pack-types/*` · `app/(dashboard)/settings/presets/*` (SSR-first · การ์ด error + ลองใหม่ · `useRequirePermission` · ปุ่มซ่อนตามสิทธิ์)
· `components/catalog/{pack-type-dialog,preset-card,preset-editor-dialog}.tsx` · `preset-problems.ts` · `use-catalog-run.ts`
· ข้อความ `messages/key|locales/th/content/{packTypePage,presetPage}.ts` · error catalog 9 key · validate 4 key · ไฟล์ใหม่เข้า `SHOP_DAILY_FILES`

### Tests
- **red ก่อน implement:** 28 ไฟล์ spec fail (ไฟล์ใหม่ import ไม่เจอ + assertion ของไฟล์เดิมที่แก้) → green หลัง implement
- Rule A–G ตามแผน: `presetValidity.service.spec.ts` (B · C · D) · `packPreset.dto.spec.ts` (A · B) · orchestrator spec 11 use case (A · B · C · E)
  · `packType/preset.prisma.repository.spec.ts` (E — ทุก query scope `workSpaceId` · tx ไม่แตะรายการเมื่อไม่เจอสูตร · P2002 แยก index) · `product.prisma.repository.spec.ts` (L1)
  · `product.dto.spec.ts` + `productAttributeCreate.orchestrator.spec.ts` (G) · onboarding/settings/seed spec (F) · `prisma/bakeryB3PacksPresetsMenuSeed.spec.ts`
- wiring: `actionPermissions.spec.ts` (+10) · `readUseCaseLogging.spec.ts` (+3) · `baselineMigration.spec.ts` (LATER_SQL) · `resetStagingPlan.spec.ts` · layout/page spec (`hasPackType`)
- int spec อัปเดตค่าที่คาด (ไม่ได้รัน — ไม่ใช่การคำนวณออเดอร์): `seededMenu.int-spec.ts` · `seededRolePermission.int-spec.ts` · ไม่มี int/e2e ใหม่

## Gate
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ 0 error 0 warning |
| `pnpm exec tsc --noEmit` | ✅ |
| `pnpm test` | ✅ 460 ไฟล์ · 2684 test |
| `pnpm build` | ✅ (มี `/settings/pack-types` · `/settings/presets`) · คืน `next-env.d.ts` แล้ว |
| `pnpm exec prisma validate` | ✅ |
| `pnpm test:int` · `pnpm test:e2e` | ไม่รัน — ไม่แตะการคำนวณออเดอร์ (กติกาใช้ภายใน 20 ธ.ค. 2569) |

## Review (code-reviewer agent — ไม่มี Critical/High)
| # | เรื่อง | ผล |
|---|---|---|
| L1 | ตัวแก้สูตร reset ค่าที่กรอกเมื่อ `router.refresh()` ระหว่างเปิด | ✅ แก้ — reset เฉพาะตอนเปิด/เปลี่ยนสูตร |
| L2 | แถวที่ต้องเลือกไส้/คู่ซ้ำ ไม่มีข้อความในแถว (รู้ตอน server ตอบ) | ✅ แก้ — ตรวจสดด้วย `presetProblems()` + ปุ่มบันทึกปิด |
| L3 | สูตร "ต้องแก้" เปลี่ยนชื่ออย่างเดียวไม่ได้ | ✅ แก้ — ไม่แตะแพ็ก/รายการ = ส่งแค่ชื่อ |
| L4 | ต้องรัน phase seed ก่อนเปิดแอปหลัง migrate | ✅ ระบุในลำดับงานเจ้าของ + หัวสคริปต์ |
| L5 | ไม่มี test การแปล P2002 ตามชื่อ index | ✅ เพิ่ม test 2 ข้อ |
| L6 | banner แผนยังเป็นดราฟต์ | ✅ แก้ |

## งานของเจ้าของ (ตามลำดับ)
> **ห้ามเปิดแอปหลัง migrate ก่อนรันข้อ 3** — checklist บังคับ `hasPackType` แต่ OWNER ยังไม่มี `view_pack_type` = ติดหน้าตั้งค่า ออกไม่ได้

1. `make migrate` (ใช้ migration `20261220150000_bakery_b3_packs_presets`: 3 ตาราง + 3 index เขียนมือ)
2. `make prisma-generate` (Claude Code รันในเครื่องแล้ว รันซ้ำได้)
3. Phase seed (ฐานที่ seed ไปแล้ว — ฐานใหม่ที่รัน `pnpm seed` ไม่ต้อง):
   - `make seed-bakery-b3-packs-presets-menu ENV=dev` (dry-run — ดูรายการ: 2 feature · PlanFeature ทุกแผน · 8 permission · RolePermission · 2 เมนู)
   - `make seed-bakery-b3-packs-presets-menu ENV=dev APPLY=1` (เขียนจริง แล้วอ่านกลับยืนยัน)
   - `pnpm exec tsx prisma/seed-bakery-b3-packs-presets-menu.ts --dry-run --expect-none` → exit 0 = ครบ
4. (ถ้าจะรัน e2e ภายหลัง) `pnpm exec tsx prisma/seed-e2e-workspace.ts` — เพิ่ม "E2E ถุง" ให้ workspace ทดสอบ
5. ตรวจด้วยมือ (`pnpm dev`):
   - ล็อกอิน OWNER (ยังไม่มีแพ็ก) → ถูกพาไป `/settings/pack-types` · checklist "2 / 3" · sidebar มี แพ็ก · สูตร ใต้ตั้งค่าร้าน
   - เพิ่ม "ถุง" 10 ลูก → ตั้งค่าครบ · ชื่อ "ถุง"/"ถุง " ซ้ำไม่ได้ (ไม่สนตัวพิมพ์) · 0 / 1.5 / 1001 ลูก ไม่ผ่าน
   - สูตร "กะทิคละไส้ 1 ถุง": กะทิ × 5 ไส้ × 2 → ยอด "10 / 10" บันทึกได้ · ลด 1 ลูก → ปุ่มปิด · แป้งที่มีไส้ไม่เลือกไส้ / คู่ซ้ำ → ขึ้นข้อความในแถว
   - ลบไส้ 1 ตัวที่สูตรใช้ → ลบได้ · สูตรขึ้น "ต้องแก้ · ไส้ … ถูกปิดหรือลบ" · เปลี่ยนชื่อสูตรได้เลย · แก้รายการให้ครบ → ป้ายหาย
   - แก้แพ็กเป็น 12 ลูก → สูตรขึ้น "รวม 10 ลูก แต่แพ็กใส่ 12 ลูก" · ปิด/ลบแพ็ก → "แพ็กถูกปิดหรือลบ"
   - ปิดแพ็กตัวสุดท้ายที่เปิดอยู่ → หน้านอก `/settings` พากลับไปตั้งค่า · ไม่มีสูตรเลยก็ตั้งค่าครบ
   - เพิ่มไส้ใหม่ "ชาไทย" (B2) → ไม่มีช่องกลุ่ม · ใช้บนมือถือ (ปุ่มไม่ล้นจอ)
   - (ถ้ามีบัญชี OPERATOR) ไม่เห็นเมนูแพ็ก/สูตร · เปิด URL ตรง → access-denied
6. Review แล้ว commit เอง

---

## ส่งต่อ B4 (กรอกออเดอร์)
- **อ่านสูตรที่ใช้ได้:** B4 อยู่ domain ใหม่ (เช่น `order`) → สร้าง contract ฝั่ง B4 เช่น `server/order/domain/contracts/preset.repository.ts`
  `{listUsablePresets(workSpaceId): Promise<UsablePreset[]>}` แล้วเพิ่ม `PresetPublicService` ใน catalog (`infrastructure/services/presetPublic.service.ts`
  + `di/presetPublic.container.ts`) ผ่าน use case อ่านใหม่ (`pnpm gen:usecase --kind read` · เพิ่มเข้า `readUseCaseLogging.spec.ts`) · ไม่ cache
- use case นั้นทำแบบ `PresetListOrchestrator`: `presetRepository.list` + `packTypeRepository.list` + `productRepository.list` → `toPresetResponses()`
  (export อยู่แล้วใน `preset-list/presetList.orchestrator.ts`) → กรอง `isActive && isUsable` — ห้ามเชื่อ `isUsable` ที่เก็บไว้ (ไม่มี) คำนวณสดทุกครั้ง
- **แถวที่เติม:** `IResponsePreset.items` = `{productId, productAttributeId|null, ballCount, sortOrder, productName, attributeName}` เรียงตาม `sortOrder`
  · ขนาดแพ็ก `packSize` · ชื่อแพ็ก `packTypeName` — B4 เติมเป็นไส้จริงทุกลูก (ไม่มี "คละให้") แล้วให้แก้ก่อนบันทึก
- **ออเดอร์ต้องไม่อ้างสูตร**เป็นแหล่งจำนวน — คัดลอกแถวลงออเดอร์ตอนบันทึก (แก้/ลบสูตรทีหลังออเดอร์เดิมไม่เปลี่ยน — ข้อความยืนยันลบสูตรสัญญาไว้แล้ว)
- ตอนบันทึกออเดอร์ตรวจแป้ง/ไส้ซ้ำด้วยข้อมูลสด (แป้ง/ไส้อาจถูกปิดหลังเลือกสูตร) — ใช้ `presetProblems()` ส่วนของแป้ง/ไส้ หรือ public method ของ catalog
- แพ็กสำหรับออเดอร์ที่ไม่ใช้สูตร: `PackTypeRepository.list` กรอง `isActive` (เพิ่ม public method ฝั่ง catalog ตามต้องการ)

## Backlog / ส่งต่อ
- **⛔ ก่อนขึ้นเว็บ:** release gate R1 ข้าม replica ต้องเพิ่มขั้นสร้างแป้ง **และแพ็ก** ใน `e2e/support/replicasWorkspace.ts` (ต่อจาก B2 N2) — prodlike ยังพัก
- ราคาแพ็ก (`price`) มีคอลัมน์แต่ยังไม่มี UI (เหมือนราคาแป้ง)
- เมนูลูกซ่อนตาม parent (ค้างจาก B2) — ใช้กับแพ็ก/สูตรด้วยถ้าเปิดสิทธิ์ให้ OPERATOR โดยไม่มี `view_setting`
- phase seed ไม่ซ่อมแถวที่มีอยู่แต่ค่าผิด (เหมือน B2 L2)
- ชื่อซ้ำไม่สนตัวพิมพ์ + index เขียนมือ ตรวจได้ด้วยมือเท่านั้นช่วงใช้ภายใน
- เลื่อนลำดับพร้อมกันหลายการ์ด (เหมือน B2 L4/L5)
