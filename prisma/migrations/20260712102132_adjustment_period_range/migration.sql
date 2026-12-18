/*
  Warnings:

  - You are about to drop the column `appliedAt` on the `Adjustment` table. All the data in the column will be lost.
  - Added the required column `startMonth` to the `Adjustment` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "billing"."Adjustment" DROP COLUMN "appliedAt",
ADD COLUMN     "endMonth" TEXT NOT NULL DEFAULT '9999-12',
ADD COLUMN     "startMonth" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "Adjustment_roomId_startMonth_endMonth_idx" ON "billing"."Adjustment"("roomId", "startMonth", "endMonth");
