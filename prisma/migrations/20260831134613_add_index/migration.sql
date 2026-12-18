-- CreateIndex
CREATE INDEX "Adjustment_workSpaceId_idx" ON "billing"."Adjustment"("workSpaceId");

-- CreateIndex
CREATE INDEX "CommonExpense_workSpaceId_idx" ON "billing"."CommonExpense"("workSpaceId");

-- CreateIndex
CREATE INDEX "Invoice_billingCycleId_roomId_idx" ON "billing"."Invoice"("billingCycleId", "roomId");

-- CreateIndex
CREATE INDEX "InvoiceItem_invoiceId_idx" ON "billing"."InvoiceItem"("invoiceId");

-- CreateIndex
CREATE INDEX "RoomSubscription_workSpaceId_idx" ON "billing"."RoomSubscription"("workSpaceId");

-- CreateIndex
CREATE INDEX "SpecialCharge_workSpaceId_idx" ON "billing"."SpecialCharge"("workSpaceId");

-- CreateIndex
CREATE INDEX "UtilitySetting_workSpaceId_idx" ON "billing"."UtilitySetting"("workSpaceId");
