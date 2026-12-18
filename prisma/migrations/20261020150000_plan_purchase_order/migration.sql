-- APP-18: ใบสั่งซื้อแผน (docs/feature/launch/phase1-sales-launch.md § 3)

-- สถานะใหม่ "ออกใบแล้ว รอชำระ" — ไม่ใช้ค่านี้ใน migration เดียวกัน (Postgres ห้ามใช้ enum value ที่เพิ่งเพิ่มใน transaction เดียวกัน)
ALTER TYPE "tenant"."PlanPurchaseStatus" ADD VALUE 'AWAITING_PAYMENT' BEFORE 'PENDING';

-- เลขที่ใบสั่งซื้อ PO + เลข 6 หลัก (ยาวขึ้นเองเมื่อเกิน 999999 — ไม่ตัดหลักแบบ lpad จึงไม่ซ้ำ)
CREATE SEQUENCE "tenant"."plan_purchase_order_no_seq";

CREATE FUNCTION "tenant"."next_plan_purchase_order_no"() RETURNS TEXT
    LANGUAGE plpgsql AS
$$
DECLARE
    n BIGINT := nextval('"tenant"."plan_purchase_order_no_seq"');
BEGIN
    RETURN 'PO' || lpad(n::TEXT, greatest(6, length(n::TEXT)), '0');
END;
$$;

-- default เป็น volatile → แถวเดิมทุกแถวได้เลขของตัวเองตอนเพิ่มคอลัมน์
ALTER TABLE "tenant"."TenantPlanPurchase"
    ADD COLUMN "orderNo" TEXT NOT NULL DEFAULT "tenant"."next_plan_purchase_order_no"(),
    ADD COLUMN "listPrice" DECIMAL(10,2),
    ADD COLUMN "slipSubmittedAt" TIMESTAMP(3),
    ADD COLUMN "expiresAt" TIMESTAMP(3),
    ALTER COLUMN "slipUrl" DROP NOT NULL;

CREATE UNIQUE INDEX "TenantPlanPurchase_orderNo_key" ON "tenant"."TenantPlanPurchase"("orderNo");
