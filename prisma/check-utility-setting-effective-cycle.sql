-- Read-only check after 20261030090000_utility_setting_effective_cycle (docs/fix/billing/rate-change-flow.md).
-- Every count must be 0.
SELECT 'rows that replaced another but have no start month' AS "check", count(*) AS "count"
FROM "billing"."UtilitySetting"
WHERE "referenceId" IS NOT NULL AND "effectiveFromCycle" IS NULL
UNION ALL
SELECT 'chain roots with a start month', count(*)
FROM "billing"."UtilitySetting"
WHERE "referenceId" IS NULL AND "effectiveFromCycle" IS NOT NULL
UNION ALL
SELECT 'live rows replacing a deleted row', count(*)
FROM "billing"."UtilitySetting" u JOIN "billing"."UtilitySetting" prev ON prev."id" = u."referenceId"
WHERE u."deletedAt" IS NULL AND prev."deletedAt" IS NOT NULL
UNION ALL
SELECT 'workspace/type with more than one live chain', count(*)
FROM (SELECT 1 FROM "billing"."UtilitySetting"
      WHERE "referenceId" IS NULL AND "deletedAt" IS NULL
      GROUP BY "workSpaceId", "type" HAVING count(*) > 1) t
UNION ALL
SELECT 'old one-active index still present', count(*)
FROM pg_indexes WHERE schemaname = 'billing' AND indexname = 'UtilitySetting_workSpaceId_type_active_key';
