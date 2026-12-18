-- CreateEnum
CREATE TYPE "billing"."PaymentMethodType" AS ENUM ('PROMPTPAY_QR', 'BANK_TRANSFER');

-- CreateTable
CREATE TABLE "billing"."PaymentMethod" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "type" "billing"."PaymentMethodType" NOT NULL,
    "label" TEXT NOT NULL,
    "qrImageUrl" TEXT,
    "qrImagePath" TEXT,
    "qrImageBucket" TEXT,
    "promptPayId" TEXT,
    "bankName" TEXT,
    "accountName" TEXT,
    "accountNumber" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentMethod_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentMethod_workSpaceId_idx" ON "billing"."PaymentMethod"("workSpaceId");
