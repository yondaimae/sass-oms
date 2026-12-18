-- Utility rates get the month they start to apply (docs/fix/billing/rate-change-flow.md, "Migration + backfill").
-- The rate of month M = the newest non-deleted row of the type whose effectiveFromCycle is NULL or <= M
-- (YYYYMM, NULL = applies from the start). isActive now only means "enabled" (the form switch); being
-- replaced is told by referenceId alone, so replaced rows keep their own isActive.
-- Columns, checks, backfill and the index swap run in one transaction: the new one-chain-per-type index
-- fails while chains whose head was deleted still have live rows, and `migrate deploy` applies every
-- pending migration in one go, so a separate backfill script could not run in between.
BEGIN;

ALTER TABLE "billing"."UtilitySetting"
    ADD COLUMN "effectiveFromCycle" INTEGER,
    ADD COLUMN "actorId" TEXT;

-- A row replaced by more than one row is a broken chain — stop and look at it by hand.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "billing"."UtilitySetting"
        WHERE "referenceId" IS NOT NULL
        GROUP BY "referenceId" HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'UtilitySetting: a row has more than one successor — fix the chain before migrating';
    END IF;
END $$;

-- 1) Chains whose head was deleted (the owner deleted the rate): delete the rest of the chain too,
--    otherwise an older row would become the rate of older months again.
WITH RECURSIVE chain AS (
    SELECT "id" AS "rootId", "id" FROM "billing"."UtilitySetting" WHERE "referenceId" IS NULL
    UNION ALL
    SELECT chain."rootId", next."id"
    FROM chain JOIN "billing"."UtilitySetting" next ON next."referenceId" = chain."id"
),
deleted_heads AS (
    SELECT chain."rootId"
    FROM chain JOIN "billing"."UtilitySetting" head ON head."id" = chain."id"
    WHERE head."deletedAt" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "billing"."UtilitySetting" s WHERE s."referenceId" = head."id")
)
UPDATE "billing"."UtilitySetting" u
SET "deletedAt" = now()
FROM chain
WHERE u."id" = chain."id"
  AND chain."rootId" IN (SELECT "rootId" FROM deleted_heads)
  AND u."deletedAt" IS NULL;

-- 2) Replaced rows were switched off because they were replaced, not by the owner: switch them back on.
UPDATE "billing"."UtilitySetting" u
SET "isActive" = true
WHERE u."deletedAt" IS NULL
  AND EXISTS (SELECT 1 FROM "billing"."UtilitySetting" s WHERE s."referenceId" = u."id" AND s."deletedAt" IS NULL);

-- 3) Rows that replaced another started in the month they were saved (Thai time) — same as before,
--    when readings saved after the change got the new price. Chain roots stay NULL (from the start).
UPDATE "billing"."UtilitySetting"
SET "effectiveFromCycle" = to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Bangkok', 'YYYYMM')::int
WHERE "referenceId" IS NOT NULL;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "billing"."UtilitySetting"
        WHERE "referenceId" IS NULL AND "deletedAt" IS NULL
        GROUP BY "workSpaceId", "type" HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'UtilitySetting: more than one live chain for a workspace and type — fix by hand before migrating';
    END IF;
END $$;

DROP INDEX "billing"."UtilitySetting_workSpaceId_type_active_key";

-- Each row can be replaced once (two owners editing the same version: the second insert fails).
CREATE UNIQUE INDEX "UtilitySetting_one_successor_key"
ON "billing"."UtilitySetting" ("referenceId")
WHERE "referenceId" IS NOT NULL AND "deletedAt" IS NULL;

-- One chain per workspace and type.
CREATE UNIQUE INDEX "UtilitySetting_one_chain_key"
ON "billing"."UtilitySetting" ("workSpaceId", "type")
WHERE "referenceId" IS NULL AND "deletedAt" IS NULL;

COMMIT;
