-- CreateEnum
CREATE TYPE "tenant"."TenantStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELED');

-- AlterTable
ALTER TABLE "tenant"."Plan" ADD COLUMN     "billingPeriodDays" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "price" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "tenant"."Tenant" ADD COLUMN     "currentPeriodEnd" TIMESTAMP(3),
ADD COLUMN     "status" "tenant"."TenantStatus" NOT NULL DEFAULT 'TRIALING',
ADD COLUMN     "trialEndsAt" TIMESTAMP(3);
