-- DropIndex
DROP INDEX "billing"."UtilitySetting_workSpaceId_type_key";

-- AlterTable
ALTER TABLE "billing"."Adjustment" ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "reason" TEXT NOT NULL DEFAULT 'บันทึกประจำเดือน',
ADD COLUMN     "referenceId" TEXT;

-- AlterTable
ALTER TABLE "billing"."CommonExpense" ADD COLUMN     "reason" TEXT NOT NULL DEFAULT 'บันทึกประจำเดือน',
ADD COLUMN     "referenceId" TEXT;

-- AlterTable
ALTER TABLE "billing"."RoomSubscription" ADD COLUMN     "reason" TEXT NOT NULL DEFAULT 'บันทึกประจำเดือน',
ADD COLUMN     "referenceId" TEXT;

-- AlterTable
ALTER TABLE "billing"."SpecialCharge" ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "reason" TEXT NOT NULL DEFAULT 'บันทึกประจำเดือน',
ADD COLUMN     "referenceId" TEXT;

-- AlterTable
ALTER TABLE "billing"."UtilitySetting" ADD COLUMN     "reason" TEXT NOT NULL DEFAULT 'บันทึกประจำเดือน',
ADD COLUMN     "referenceId" TEXT;
