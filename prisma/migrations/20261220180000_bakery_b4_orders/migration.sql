-- B4 — ออเดอร์ (แท็บ 1 กรอกออเดอร์) — docs/feature/bakery/B4-order-entry.md
-- ต่อจาก 20261220150000_bakery_b3_packs_presets · schema ใหม่ "orders" (domain server/order — "order" เป็นคำสงวนใน SQL)
--
-- โครงไฟล์:
--   1) DDL ของ Prisma — จาก `prisma migrate diff --from-schema <prisma/schema ของ HEAD b91b4f3> --to-schema prisma/schema --script`
--      (ไม่แตะ DB · ไม่แก้มือ)
--   2) ท้ายไฟล์ (เขียนมือ — Prisma schema แสดงไม่ได้):
--        - CHECK Order_amounts_non_negative_check       ค่าขนม/ค่าส่ง ≥ 0
--        - CHECK Order_due_not_before_ordered_check     วันส่งไม่ก่อนวันสั่ง
--        - CHECK OrderItem_ballCount_positive_check     จำนวนลูก ≥ 1
--        - CHECK OrderPack_quantity_positive_check      จำนวนแพ็ก ≥ 1 (เก็บเฉพาะที่ > 0)
--   รายการนี้คุมด้วย architecture/baselineMigration.ts (LATER_SQL)
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "orders";

-- CreateEnum
CREATE TYPE "orders"."OrderChannel" AS ENUM ('LINE', 'FACEBOOK', 'PHONE', 'STOREFRONT', 'OTHER');

-- CreateEnum
CREATE TYPE "orders"."OrderStatus" AS ENUM ('PENDING', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "orders"."Order" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "channel" "orders"."OrderChannel" NOT NULL,
    "orderedOn" DATE NOT NULL,
    "dueOn" DATE NOT NULL,
    "itemsAmount" DECIMAL(10,2) NOT NULL,
    "shippingAmount" DECIMAL(10,2) NOT NULL,
    "status" "orders"."OrderStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "doneAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders"."OrderItem" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productAttributeId" TEXT,
    "productName" TEXT NOT NULL,
    "attributeName" TEXT,
    "ballCount" INTEGER NOT NULL,
    "presetId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders"."OrderPack" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "packTypeId" TEXT NOT NULL,
    "packTypeName" TEXT NOT NULL,
    "packBallCount" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderPack_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Order_workSpaceId_status_dueOn_idx" ON "orders"."Order"("workSpaceId", "status", "dueOn");

-- CreateIndex
CREATE INDEX "OrderItem_workSpaceId_idx" ON "orders"."OrderItem"("workSpaceId");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "orders"."OrderItem"("orderId");

-- CreateIndex
CREATE INDEX "OrderPack_workSpaceId_idx" ON "orders"."OrderPack"("workSpaceId");

-- CreateIndex
CREATE INDEX "OrderPack_orderId_idx" ON "orders"."OrderPack"("orderId");

-- AddForeignKey
ALTER TABLE "orders"."OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"."Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders"."OrderPack" ADD CONSTRAINT "OrderPack_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"."Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ===== SQL เขียนมือ (Prisma schema แสดงไม่ได้) =====

-- กันข้อมูลผิดที่หลุด validation ของแอป (DTO ตรวจก่อนแล้ว — ที่นี่คือด่านสุดท้ายของข้อมูลต้นทางแท็บ "ทำ"/"แพ็ก")
ALTER TABLE "orders"."Order" ADD CONSTRAINT "Order_amounts_non_negative_check" CHECK ("itemsAmount" >= 0 AND "shippingAmount" >= 0);

ALTER TABLE "orders"."Order" ADD CONSTRAINT "Order_due_not_before_ordered_check" CHECK ("dueOn" >= "orderedOn");

ALTER TABLE "orders"."OrderItem" ADD CONSTRAINT "OrderItem_ballCount_positive_check" CHECK ("ballCount" >= 1);

ALTER TABLE "orders"."OrderPack" ADD CONSTRAINT "OrderPack_quantity_positive_check" CHECK ("quantity" >= 1);
