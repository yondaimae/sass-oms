-- CreateEnum
CREATE TYPE "tenant"."PlanPurchaseStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- DropIndex
DROP INDEX "tenant"."TenantPlanPurchase_tenantId_idx";

-- AlterTable
ALTER TABLE "tenant"."TenantPlanPurchase"
    ADD COLUMN "billingPeriodDays" INTEGER                       NOT NULL DEFAULT 30,
    ADD COLUMN "rejectReason"      TEXT,
    ADD COLUMN "reviewedAt"        TIMESTAMP(3),
    ADD COLUMN "reviewedBy"        UUID,
    ADD COLUMN "slipBucket"        TEXT                          NOT NULL DEFAULT 'platFormSlip',
    ADD COLUMN "status"            "tenant"."PlanPurchaseStatus" NOT NULL DEFAULT 'PENDING',
    ADD COLUMN "workSpaceId"       TEXT;

-- CreateTable
CREATE TABLE "users"."PlatformAdmin"
(
    "profileId" UUID         NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PlatformAdmin_pkey" PRIMARY KEY ("profileId")
);

-- CreateIndex
CREATE INDEX "TenantPlanPurchase_tenantId_status_idx" ON "tenant"."TenantPlanPurchase" ("tenantId", "status");

-- CreateIndex
CREATE INDEX "TenantPlanPurchase_status_createdAt_idx" ON "tenant"."TenantPlanPurchase" ("status", "createdAt");

-- AddForeignKey
ALTER TABLE "users"."PlatformAdmin"
    ADD CONSTRAINT "PlatformAdmin_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "users"."Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- แถวเดิมทุกแถว ณ ตอนนี้คือรายการที่ activate ทันที (ก่อนมีระบบตรวจสอบ) → APPROVED + สลิปอยู่ bucket เดิม + ระยะเวลาตาม plan
UPDATE "tenant"."TenantPlanPurchase" AS tpp
SET "status"            = 'APPROVED',
    "slipBucket"        = 'slips',
    "billingPeriodDays" = p."billingPeriodDays"
FROM "tenant"."Plan" AS p
WHERE p."id" = tpp."planId";

-- safety net ระดับ DB ควบคู่กับ guard ใน orchestrator (Rule B)
CREATE UNIQUE INDEX "TenantPlanPurchase_one_pending_per_tenant"
    ON "tenant"."TenantPlanPurchase" ("tenantId")
    WHERE "status" = 'PENDING' AND "deletedAt" IS NULL;
