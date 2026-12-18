-- CreateEnum
CREATE TYPE "billing"."InvoiceOrientation" AS ENUM ('PORTRAIT', 'LANDSCAPE');

-- AlterTable
ALTER TABLE "billing"."BillingConfig" ADD COLUMN     "invoiceOrientation" "billing"."InvoiceOrientation" NOT NULL DEFAULT 'PORTRAIT';
