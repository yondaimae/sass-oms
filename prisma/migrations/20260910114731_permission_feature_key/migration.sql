-- AlterTable
ALTER TABLE "users"."Permission" ADD COLUMN     "featureKey" TEXT;

-- CreateIndex
CREATE INDEX "Permission_featureKey_idx" ON "users"."Permission"("featureKey");
