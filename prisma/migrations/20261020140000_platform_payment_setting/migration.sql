-- CreateTable
CREATE TABLE "users"."PlatformPaymentSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "accountName" TEXT,
    "bankName" TEXT,
    "accountNumber" TEXT,
    "promptPayId" TEXT,
    "lineOaUrl" TEXT,
    "updatedBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformPaymentSetting_pkey" PRIMARY KEY ("id")
);
