-- CreateEnum
CREATE TYPE "tenant"."ExpiryReminderStage" AS ENUM ('ENDING_SOON', 'ENDED');

-- CreateTable
CREATE TABLE "tenant"."TenantExpiryReminder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "stage" "tenant"."ExpiryReminderStage" NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantExpiryReminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenantExpiryReminder_tenantId_stage_periodEnd_key" ON "tenant"."TenantExpiryReminder"("tenantId", "stage", "periodEnd");

-- AddForeignKey
ALTER TABLE "tenant"."TenantExpiryReminder" ADD CONSTRAINT "TenantExpiryReminder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenant"."Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
