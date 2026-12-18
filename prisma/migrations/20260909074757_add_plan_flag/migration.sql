-- AlterTable
ALTER TABLE "tenant"."Plan" ADD COLUMN     "isPurchasable" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "tenant"."TenantPlanPurchase" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "slipUrl" TEXT NOT NULL,
    "note" TEXT,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TenantPlanPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TenantPlanPurchase_tenantId_idx" ON "tenant"."TenantPlanPurchase"("tenantId");

-- AddForeignKey
ALTER TABLE "tenant"."TenantPlanPurchase" ADD CONSTRAINT "TenantPlanPurchase_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenant"."Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."TenantPlanPurchase" ADD CONSTRAINT "TenantPlanPurchase_planId_fkey" FOREIGN KEY ("planId") REFERENCES "tenant"."Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
