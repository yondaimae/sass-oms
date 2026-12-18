-- AlterTable
ALTER TABLE "logger"."ErrorLog" ADD COLUMN     "code" VARCHAR(100),
ADD COLUMN     "is_expected" BOOLEAN;
