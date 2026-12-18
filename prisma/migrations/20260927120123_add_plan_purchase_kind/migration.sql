-- CreateEnum
CREATE TYPE "tenant"."PlanPurchaseKind" AS ENUM ('NEW', 'RENEWAL', 'UPGRADE');

-- AlterTable
ALTER TABLE "tenant"."TenantPlanPurchase" ADD COLUMN     "creditAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "fromPeriodEnd" TIMESTAMP(3),
ADD COLUMN     "fromPlanId" TEXT,
ADD COLUMN     "kind" "tenant"."PlanPurchaseKind" NOT NULL DEFAULT 'NEW';

-- AddForeignKey
ALTER TABLE "tenant"."TenantPlanPurchase" ADD CONSTRAINT "TenantPlanPurchase_fromPlanId_fkey" FOREIGN KEY ("fromPlanId") REFERENCES "tenant"."Plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
