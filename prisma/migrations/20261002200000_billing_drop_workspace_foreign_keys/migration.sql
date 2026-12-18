-- Phase 5a: ตัดการข้ามจาก billing ไป workspaces (tenant) — docs/fix/architecture/phase5a-billing-workspace-boundary.md
-- ถอด FK อย่างเดียว ไม่แตะข้อมูล — คอลัมน์ workSpaceId/workspaceId และ index ของแต่ละตารางมีอยู่แล้ว
-- (ตรงกับ SQL ที่ Prisma generate ซึ่งตรวจด้วย prisma migrate diff แบบ offline แล้ว)
ALTER TABLE "billing"."BillingConfig" DROP CONSTRAINT "BillingConfig_workspaceId_fkey";
ALTER TABLE "billing"."UtilitySetting" DROP CONSTRAINT "UtilitySetting_workSpaceId_fkey";
ALTER TABLE "billing"."CommonExpense" DROP CONSTRAINT "CommonExpense_workSpaceId_fkey";
ALTER TABLE "billing"."Adjustment" DROP CONSTRAINT "Adjustment_workSpaceId_fkey";
ALTER TABLE "billing"."RoomSubscription" DROP CONSTRAINT "RoomSubscription_workSpaceId_fkey";
ALTER TABLE "billing"."SpecialCharge" DROP CONSTRAINT "SpecialCharge_workSpaceId_fkey";
ALTER TABLE "billing"."BillingCycle" DROP CONSTRAINT "BillingCycle_workSpaceId_fkey";
