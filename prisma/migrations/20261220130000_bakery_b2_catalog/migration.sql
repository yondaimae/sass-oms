-- B2 — สินค้า (แป้ง) + ตัวเลือก (ไส้) — docs/feature/bakery/B2-products-attributes.md
-- ต่อจาก 20261219120000_bakery_baseline · schema ใหม่ "catalog" (domain server/catalog)
--
-- โครงไฟล์:
--   1) DDL ของ Prisma — จาก `prisma migrate diff --from-schema <prisma/schema ของ HEAD ก่อน B2> --to-schema prisma/schema --script`
--      (ไม่แตะ DB · ไม่แก้มือ)
--   2) ท้ายไฟล์ (เขียนมือ — Prisma schema แสดงไม่ได้):
--        - partial unique index Product_workSpaceId_lower_name_active_key           ชื่อแป้งซ้ำในร้านไม่ได้ (ไม่สนตัวพิมพ์ · เฉพาะที่ไม่ถูกลบ)
--        - partial unique index ProductAttribute_productId_groupName_lower_name_active_key  ชื่อไส้ซ้ำในกลุ่มเดียวกันของแป้งเดียวกันไม่ได้
--   รายการนี้คุมด้วย architecture/baselineMigration.ts (LATER_SQL) — เพิ่ม SQL เขียนมือใหม่ให้เพิ่มที่นั่นด้วย
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "catalog";

-- CreateTable
CREATE TABLE "catalog"."Product" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."ProductAttribute" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "groupName" TEXT NOT NULL DEFAULT 'ไส้',
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "ProductAttribute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Product_workSpaceId_idx" ON "catalog"."Product"("workSpaceId");

-- CreateIndex
CREATE INDEX "ProductAttribute_workSpaceId_idx" ON "catalog"."ProductAttribute"("workSpaceId");

-- CreateIndex
CREATE INDEX "ProductAttribute_productId_idx" ON "catalog"."ProductAttribute"("productId");

-- AddForeignKey
ALTER TABLE "catalog"."ProductAttribute" ADD CONSTRAINT "ProductAttribute_productId_fkey" FOREIGN KEY ("productId") REFERENCES "catalog"."Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ===== SQL เขียนมือ (Prisma schema แสดงไม่ได้) =====

-- ชื่อแป้งห้ามซ้ำในร้านเดียวกัน — ไม่สนตัวพิมพ์เล็กใหญ่ · แป้งที่ถูกลบแล้ว (deletedAt) ไม่นับ ชื่อนั้นจึงใช้ใหม่ได้
CREATE UNIQUE INDEX "Product_workSpaceId_lower_name_active_key"
    ON "catalog"."Product" ("workSpaceId", lower("name"))
    WHERE "deletedAt" IS NULL;

-- ชื่อไส้ห้ามซ้ำในกลุ่มเดียวกันของแป้งเดียวกัน (ซ้ำข้ามแป้งได้ เช่น ดาร์กช็อกของกะทิ/ชาไทย) — ไม่สนตัวพิมพ์ · ที่ถูกลบไม่นับ
CREATE UNIQUE INDEX "ProductAttribute_productId_groupName_lower_name_active_key"
    ON "catalog"."ProductAttribute" ("productId", "groupName", lower("name"))
    WHERE "deletedAt" IS NULL;
