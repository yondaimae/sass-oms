-- B3 — แพ็ก + สูตร — docs/feature/bakery/B3-pack-types-presets.md
-- ต่อจาก 20261220130000_bakery_b2_catalog · schema "catalog" (domain server/catalog)
--
-- โครงไฟล์:
--   1) DDL ของ Prisma — จาก `prisma migrate diff --from-schema <prisma/schema ของ HEAD df14ce3> --to-schema prisma/schema --script`
--      (ไม่แตะ DB · ไม่แก้มือ)
--   2) ท้ายไฟล์ (เขียนมือ — Prisma schema แสดงไม่ได้):
--        - partial unique index PackType_workSpaceId_lower_name_active_key   ชื่อแพ็กซ้ำในร้านไม่ได้ (ไม่สนตัวพิมพ์ · เฉพาะที่ไม่ถูกลบ)
--        - partial unique index Preset_workSpaceId_lower_name_active_key     ชื่อสูตรซ้ำในร้านไม่ได้ (ไม่สนตัวพิมพ์ · เฉพาะที่ไม่ถูกลบ)
--        - unique index PresetItem_presetId_productId_attribute_key          คู่ (แป้ง, ไส้) ซ้ำในสูตรเดียวไม่ได้ (ไส้ว่างนับเป็นค่าเดียวกัน)
--   รายการนี้คุมด้วย architecture/baselineMigration.ts (LATER_SQL)
-- CreateTable
CREATE TABLE "catalog"."PackType" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ballCount" INTEGER NOT NULL,
    "price" DECIMAL(10,2),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PackType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."Preset" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "packTypeId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Preset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."PresetItem" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "presetId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productAttributeId" TEXT,
    "ballCount" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PresetItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PackType_workSpaceId_idx" ON "catalog"."PackType"("workSpaceId");

-- CreateIndex
CREATE INDEX "Preset_workSpaceId_idx" ON "catalog"."Preset"("workSpaceId");

-- CreateIndex
CREATE INDEX "Preset_packTypeId_idx" ON "catalog"."Preset"("packTypeId");

-- CreateIndex
CREATE INDEX "PresetItem_workSpaceId_idx" ON "catalog"."PresetItem"("workSpaceId");

-- CreateIndex
CREATE INDEX "PresetItem_presetId_idx" ON "catalog"."PresetItem"("presetId");

-- CreateIndex
CREATE INDEX "PresetItem_productId_idx" ON "catalog"."PresetItem"("productId");

-- CreateIndex
CREATE INDEX "PresetItem_productAttributeId_idx" ON "catalog"."PresetItem"("productAttributeId");

-- AddForeignKey
ALTER TABLE "catalog"."Preset" ADD CONSTRAINT "Preset_packTypeId_fkey" FOREIGN KEY ("packTypeId") REFERENCES "catalog"."PackType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."PresetItem" ADD CONSTRAINT "PresetItem_presetId_fkey" FOREIGN KEY ("presetId") REFERENCES "catalog"."Preset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."PresetItem" ADD CONSTRAINT "PresetItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "catalog"."Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."PresetItem" ADD CONSTRAINT "PresetItem_productAttributeId_fkey" FOREIGN KEY ("productAttributeId") REFERENCES "catalog"."ProductAttribute"("id") ON DELETE RESTRICT ON UPDATE CASCADE;




-- ===== SQL เขียนมือ (Prisma schema แสดงไม่ได้) =====

-- ชื่อแพ็กห้ามซ้ำในร้านเดียวกัน — ไม่สนตัวพิมพ์เล็กใหญ่ · แพ็กที่ถูกลบแล้วไม่นับ ชื่อนั้นจึงใช้ใหม่ได้
CREATE UNIQUE INDEX "PackType_workSpaceId_lower_name_active_key"
    ON "catalog"."PackType" ("workSpaceId", lower("name"))
    WHERE "deletedAt" IS NULL;

-- ชื่อสูตรห้ามซ้ำในร้านเดียวกัน — ไม่สนตัวพิมพ์ · ที่ถูกลบไม่นับ
CREATE UNIQUE INDEX "Preset_workSpaceId_lower_name_active_key"
    ON "catalog"."Preset" ("workSpaceId", lower("name"))
    WHERE "deletedAt" IS NULL;

-- ในสูตรเดียว คู่ (แป้ง, ไส้) ซ้ำไม่ได้ — แป้งที่ไม่มีไส้ (NULL) ก็ซ้ำไม่ได้ จึงใช้ COALESCE (unique ธรรมดาถือ NULL ไม่เท่ากัน)
-- รายการไม่มี soft delete (แก้สูตร = ลบชุดเดิมแล้วเขียนใหม่) จึงไม่ต้องมี WHERE
CREATE UNIQUE INDEX "PresetItem_presetId_productId_attribute_key"
    ON "catalog"."PresetItem" ("presetId", "productId", COALESCE("productAttributeId", ''));
