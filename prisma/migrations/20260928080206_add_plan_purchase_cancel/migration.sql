-- AlterEnum
ALTER TYPE "tenant"."PlanPurchaseStatus" ADD VALUE 'CANCELED';

-- AlterTable
ALTER TABLE "tenant"."TenantPlanPurchase" ADD COLUMN     "canceledAt" TIMESTAMP(3),
ADD COLUMN     "canceledBy" UUID;

-- CreateIndex
CREATE INDEX "TenantPlanPurchase_tenantId_createdAt_idx" ON "tenant"."TenantPlanPurchase"("tenantId", "createdAt");
