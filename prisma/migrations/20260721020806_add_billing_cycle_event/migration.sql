-- CreateEnum
CREATE TYPE "billing"."BillingCycleEventAction" AS ENUM ('GENERATE', 'PUBLISH', 'MARK_PAID', 'DELETE', 'INVOICE_BATCH_CREATE', 'INVOICE_MARK_PAID', 'INVOICE_CANCEL', 'INVOICE_REGENERATE', 'INVOICE_ITEM_REVISE');

-- CreateTable
CREATE TABLE "billing"."BillingCycleEvent" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "billingCycleId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "action" "billing"."BillingCycleEventAction" NOT NULL,
    "actorId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingCycleEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BillingCycleEvent_billingCycleId_idx" ON "billing"."BillingCycleEvent"("billingCycleId");

-- CreateIndex
CREATE INDEX "BillingCycleEvent_workSpaceId_idx" ON "billing"."BillingCycleEvent"("workSpaceId");

-- CreateIndex
CREATE INDEX "BillingCycleEvent_invoiceId_idx" ON "billing"."BillingCycleEvent"("invoiceId");

-- AddForeignKey
ALTER TABLE "billing"."BillingCycleEvent" ADD CONSTRAINT "BillingCycleEvent_billingCycleId_fkey" FOREIGN KEY ("billingCycleId") REFERENCES "billing"."BillingCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."BillingCycleEvent" ADD CONSTRAINT "BillingCycleEvent_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "billing"."Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
