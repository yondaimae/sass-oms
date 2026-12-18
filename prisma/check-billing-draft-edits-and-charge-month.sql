-- Read-only check for docs/fix/billing/draft-removals-and-charge-month.md — run BEFORE deploying this branch.
-- Each count says whether a backfill/move script is needed. 0 everywhere = no script, migrations only.
-- psql "$DIRECT_URL" -f prisma/check-billing-draft-edits-and-charge-month.sql
-- "SpecialCharge"."occurredAt" is stored as UTC (timestamp without time zone); months are checked in UTC (production server)
-- and Asia/Bangkok (what the owner picked) — a row counts if either month disagrees.
WITH live_invoice AS (
    SELECT i."id", i."roomId", i."status", c."id" AS "cycleId", c."cycleYear" * 12 + c."cycleMonth" AS "ym"
    FROM "billing"."Invoice" i
    JOIN "billing"."BillingCycle" c ON c."id" = i."billingCycleId"
    WHERE i."deletedAt" IS NULL AND c."deletedAt" IS NULL
),
locked_cycle AS (
    SELECT c."id", c."workSpaceId", c."cycleYear" * 12 + c."cycleMonth" AS "ym"
    FROM "billing"."BillingCycle" c
    WHERE c."deletedAt" IS NULL
      AND (c."status" <> 'DRAFT' OR EXISTS (SELECT 1 FROM "billing"."Invoice" i
                                            WHERE i."billingCycleId" = c."id" AND i."deletedAt" IS NULL AND i."status" <> 'DRAFT'))
),
charge AS (
    SELECT s.*,
           extract(year FROM s."occurredAt") * 12 + extract(month FROM s."occurredAt") AS "ymUtc",
           extract(year FROM (s."occurredAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Bangkok') * 12
               + extract(month FROM (s."occurredAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Bangkok') AS "ymBkk"
    FROM "billing"."SpecialCharge" s
    WHERE s."deletedAt" IS NULL
)
-- A1: drafts edited through Edit Invoice. After deploy a draft must equal a fresh calculation, so a line removed on a draft
-- (inactive, not replaced by another row) shows the draft as out of date and comes back when the owner recreates it.
SELECT 'A1 live draft bills with a line removed through Edit Invoice' AS "check", count(DISTINCT i."id") AS "count"
FROM live_invoice i
JOIN "billing"."InvoiceItem" it ON it."invoiceId" = i."id" AND it."deletedAt" IS NULL AND it."isActive" = false
WHERE i."status" = 'DRAFT'
  AND NOT EXISTS (SELECT 1 FROM "billing"."InvoiceItem" r WHERE r."referenceId" = it."id")
UNION ALL
SELECT 'A1 live draft bills with any Edit Invoice change', count(DISTINCT i."id")
FROM live_invoice i
JOIN "billing"."InvoiceItem" it ON it."invoiceId" = i."id" AND it."deletedAt" IS NULL
WHERE i."status" = 'DRAFT' AND (it."isActive" = false OR it."referenceId" IS NOT NULL)
-- A2: a deferred special charge carried into a bill of the same month (or earlier) as the bill it was deferred from.
UNION ALL
SELECT 'A2 carried charges on a bill not after the bill they were deferred from', count(DISTINCT carry."id")
FROM charge carry
JOIN "billing"."SpecialCharge" deferred ON deferred."id" = carry."referenceId" AND deferred."reason" = 'เลื่อนเก็บเงินไปงวดถัดไป'
JOIN "billing"."InvoiceItem" carryItem ON carryItem."sourceId" = carry."id" AND carryItem."category" = 'SPECIAL_CHARGE' AND carryItem."deletedAt" IS NULL
JOIN live_invoice carryBill ON carryBill."id" = carryItem."invoiceId"
JOIN "billing"."InvoiceItem" fromItem ON fromItem."sourceId" = deferred."id" AND fromItem."category" = 'SPECIAL_CHARGE' AND fromItem."deletedAt" IS NULL
JOIN live_invoice fromBill ON fromBill."id" = fromItem."invoiceId"
WHERE carryBill."ym" <= fromBill."ym"
-- A2 (after deploy): deferred, not yet carried, and dated in or after the month it should be carried into → carried a month late.
UNION ALL
SELECT 'A2 deferred charges waiting, dated too late for the next bill', count(DISTINCT deferred."id")
FROM charge deferred
JOIN "billing"."InvoiceItem" fromItem ON fromItem."sourceId" = deferred."id" AND fromItem."category" = 'SPECIAL_CHARGE' AND fromItem."deletedAt" IS NULL
JOIN live_invoice fromBill ON fromBill."id" = fromItem."invoiceId"
WHERE deferred."isActive" = false AND deferred."isPaid" = false AND deferred."reason" = 'เลื่อนเก็บเงินไปงวดถัดไป'
  AND NOT EXISTS (SELECT 1 FROM "billing"."SpecialCharge" c WHERE c."referenceId" = deferred."id" AND c."deletedAt" IS NULL)
  AND greatest(deferred."ymUtc", deferred."ymBkk") > fromBill."ym"
-- special-charge-cycle-date (commit 1ab4185): carried/added charges dated outside their bill's month (what
-- prisma/fix-special-charge-cycle-date.ts moves). Inactive rows included — a deferred row dated in the month before its bill
-- would be carried straight back into that bill's month after A2.
UNION ALL
SELECT 'cycle-date charges on a bill but dated outside its month', count(DISTINCT s."id")
FROM charge s
JOIN "billing"."InvoiceItem" it ON it."sourceId" = s."id" AND it."category" = 'SPECIAL_CHARGE'
JOIN "billing"."Invoice" i ON i."id" = it."invoiceId"
JOIN "billing"."BillingCycle" c ON c."id" = i."billingCycleId"
WHERE s."ymUtc" <> c."cycleYear" * 12 + c."cycleMonth" OR s."ymBkk" <> c."cycleYear" * 12 + c."cycleMonth"
-- B: active charges on no live bill, whose month is already billed for that room (published/paid) → never collected.
UNION ALL
SELECT 'B active charges never billed in a month already billed for the room', count(DISTINCT s."id")
FROM charge s
JOIN locked_cycle lc ON lc."workSpaceId" = s."workSpaceId" AND lc."ym" IN (s."ymUtc", s."ymBkk")
JOIN live_invoice roomBill ON roomBill."cycleId" = lc."id" AND roomBill."roomId" = s."roomId" AND roomBill."status" <> 'DRAFT'
WHERE s."isActive" = true
  AND NOT EXISTS (SELECT 1 FROM "billing"."InvoiceItem" it JOIN live_invoice li ON li."id" = it."invoiceId"
                  WHERE it."sourceId" = s."id" AND it."category" = 'SPECIAL_CHARGE');
