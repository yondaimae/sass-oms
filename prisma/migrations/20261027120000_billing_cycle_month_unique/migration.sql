-- BR-60: one live billing cycle per workspace per month (docs/fix/business-rules/phase1-br-fixes.md).
-- The cycle used to be keyed by its dates (startDate, endDate, dueDate), which are computed from the
-- previous cycle and can come out different for the same month — a second cycle for the same month then
-- passed. The old key also ignored deletedAt, so a deleted draft blocked recreating the same dates.
-- Prisma cannot express a partial unique index, so it lives only in this raw SQL migration
-- (same approach as 20261020120000_room_name_partial_unique).
-- BEFORE deploying, this must return no rows (otherwise index creation fails):
--   SELECT "workSpaceId", "cycleYear", "cycleMonth", count(*) FROM "billing"."BillingCycle"
--   WHERE "deletedAt" IS NULL GROUP BY 1, 2, 3 HAVING count(*) > 1;
DROP INDEX "billing"."BillingCycle_workSpaceId_startDate_endDate_dueDate_key";

CREATE UNIQUE INDEX "BillingCycle_workSpaceId_month_live_key"
ON "billing"."BillingCycle" ("workSpaceId", "cycleYear", "cycleMonth")
WHERE "deletedAt" IS NULL;
