-- ใบเสร็จรับเงินค่าแผน — docs/feature/tenant/plan-purchase-receipt.md
-- ส่วน DDL ด้านล่าง (ถึง "AddForeignKey") สร้างด้วย `prisma migrate diff` จาก schema ก่อนหน้า (ไม่แก้มือ) ส่วนท้ายไฟล์เป็น SQL ที่ Prisma เขียนไม่ได้
-- (counter seed, partial unique index, trigger กันแก้/ลบ)
-- AlterTable
ALTER TABLE "users"."PlatformPaymentSetting" ADD COLUMN     "sellerAddress" TEXT,
ADD COLUMN     "sellerBrandName" TEXT,
ADD COLUMN     "sellerEmail" TEXT,
ADD COLUMN     "sellerLegalName" TEXT,
ADD COLUMN     "sellerLineId" TEXT;

-- AlterTable
ALTER TABLE "tenant"."TenantPlanPurchase" ADD COLUMN     "periodEnd" TIMESTAMP(3),
ADD COLUMN     "periodStart" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "tenant"."PlanPurchaseReceipt" (
    "id" TEXT NOT NULL,
    "receiptNo" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedBy" UUID NOT NULL,
    "sellerBrandName" TEXT NOT NULL,
    "sellerLegalName" TEXT NOT NULL,
    "sellerAddress" TEXT NOT NULL,
    "sellerEmail" TEXT,
    "sellerLineId" TEXT,
    "buyerDormName" TEXT NOT NULL,
    "buyerOwnerName" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "planName" TEXT NOT NULL,
    "kind" "tenant"."PlanPurchaseKind" NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "billingPeriodDays" INTEGER NOT NULL,
    "listPrice" DECIMAL(10,2) NOT NULL,
    "creditAmount" DECIMAL(10,2) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "paymentMethod" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
    "slipSubmittedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3) NOT NULL,
    "replacesReceiptId" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedBy" UUID,
    "voidReason" TEXT,

    CONSTRAINT "PlanPurchaseReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."PlanReceiptCounter" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "lastNo" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PlanReceiptCounter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanPurchaseReceipt_receiptNo_key" ON "tenant"."PlanPurchaseReceipt"("receiptNo");

-- CreateIndex
CREATE INDEX "PlanPurchaseReceipt_purchaseId_idx" ON "tenant"."PlanPurchaseReceipt"("purchaseId");

-- CreateIndex
CREATE INDEX "PlanPurchaseReceipt_tenantId_issuedAt_idx" ON "tenant"."PlanPurchaseReceipt"("tenantId", "issuedAt");

-- AddForeignKey
ALTER TABLE "tenant"."PlanPurchaseReceipt" ADD CONSTRAINT "PlanPurchaseReceipt_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "tenant"."TenantPlanPurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ตัวนับเลขใบเสร็จ (แถวเดียว) — approval increment แถวนี้ใน transaction เดียวกับการออกใบ
INSERT INTO "tenant"."PlanReceiptCounter" ("id", "lastNo") VALUES ('default', 0);

-- 1 ใบสั่งซื้อมีใบเสร็จที่ยังไม่ void ได้ไม่เกิน 1 ใบ (ด่านสุดท้ายหลัง lock ต่อใบสั่งซื้อใน repository) — Prisma เขียน partial index ไม่ได้
-- (แนวเดียวกับ 20261020120000_room_name_partial_unique)
CREATE UNIQUE INDEX "PlanPurchaseReceipt_purchaseId_active_key"
    ON "tenant"."PlanPurchaseReceipt" ("purchaseId")
    WHERE "voidedAt" IS NULL;

-- ใบเสร็จที่ออกแล้วแก้ไขไม่ได้และลบไม่ได้ — อนุญาตอย่างเดียวคือ void ครั้งเดียว (voidedAt/voidedBy/voidReason จาก null → มีค่า)
-- กันทั้งโค้ด, script และ SQL มือ (TRUNCATE ไม่ผ่าน row trigger — ใช้แค่ใน reset ของ staging ที่ล้างทั้งตาราง)
CREATE FUNCTION "tenant"."plan_purchase_receipt_immutable"() RETURNS TRIGGER
    LANGUAGE plpgsql AS
$$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'PlanPurchaseReceipt % is immutable: delete is not allowed', OLD."receiptNo";
    END IF;
    IF OLD."voidedAt" IS NOT NULL THEN
        RAISE EXCEPTION 'PlanPurchaseReceipt % is immutable: it is already void', OLD."receiptNo";
    END IF;
    IF NEW."voidedAt" IS NULL OR NEW."voidedBy" IS NULL OR NEW."voidReason" IS NULL OR btrim(NEW."voidReason") = '' THEN
        RAISE EXCEPTION 'PlanPurchaseReceipt % is immutable: the only allowed change is a void with who and why', OLD."receiptNo";
    END IF;
    IF (to_jsonb(NEW) - 'voidedAt' - 'voidedBy' - 'voidReason') IS DISTINCT FROM (to_jsonb(OLD) - 'voidedAt' - 'voidedBy' - 'voidReason') THEN
        RAISE EXCEPTION 'PlanPurchaseReceipt % is immutable: issued details cannot change', OLD."receiptNo";
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "PlanPurchaseReceipt_immutable"
    BEFORE UPDATE OR DELETE ON "tenant"."PlanPurchaseReceipt"
    FOR EACH ROW EXECUTE FUNCTION "tenant"."plan_purchase_receipt_immutable"();
