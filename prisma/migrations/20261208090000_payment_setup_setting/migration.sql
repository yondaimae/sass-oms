-- K9-1 — skip the payment-method step of first-time setup (docs/keen/k9-onboarding-skip-payment-plan.md)
-- CREATE TABLE only: no existing table or payment data is touched, no backfill (no row = not skipped)
-- CreateTable
CREATE TABLE "billing"."PaymentSetupSetting" (
    "workSpaceId" TEXT NOT NULL,
    "skippedAt" TIMESTAMP(3),
    "skippedBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentSetupSetting_pkey" PRIMARY KEY ("workSpaceId")
);
