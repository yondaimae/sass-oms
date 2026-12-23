-- B4b — OrderPreset: สูตรที่เติมในออเดอร์ (สั่งตามสูตร) แยกจากแถวสั่งเดี่ยว — docs/crumb/B4b-ORDER-PRESET-HANDOFF.md
-- DDL ด้านล่างสร้างด้วย `prisma migrate diff` (ไม่ต่อ DB) — ไม่มี DROP · ออเดอร์เดิมไม่ต้อง backfill
-- unique (orderId, presetId) = 1 สูตรต่อออเดอร์ (เติมสูตรเดิมอีก = เพิ่มจำนวนแพ็ก) — Prisma schema แสดงได้เอง จึงไม่ใช่ SQL เขียนมือ

-- CreateTable
CREATE TABLE "orders"."OrderPreset" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "presetId" TEXT NOT NULL,
    "presetName" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderPreset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderPreset_workSpaceId_idx" ON "orders"."OrderPreset"("workSpaceId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderPreset_orderId_presetId_key" ON "orders"."OrderPreset"("orderId", "presetId");

-- AddForeignKey
ALTER TABLE "orders"."OrderPreset" ADD CONSTRAINT "OrderPreset_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"."Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ===== SQL เขียนมือ (Prisma schema แสดงไม่ได้) — ลง LATER_SQL ใน architecture/baselineMigration.ts =====
ALTER TABLE "orders"."OrderPreset" ADD CONSTRAINT "OrderPreset_quantity_positive_check" CHECK ("quantity" >= 1);
