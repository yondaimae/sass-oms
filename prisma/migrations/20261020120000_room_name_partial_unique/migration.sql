-- APP-20: room names are unique per workspace among live (non-deleted) rooms.
-- Last line of defence behind the app-level checks (findByName / findExistByNames), which two
-- concurrent requests can both pass. Soft-deleted rooms keep their name and do not block reuse.
-- Prisma cannot express a partial unique index, so it lives only in this raw SQL migration
-- (same approach as 20260709034610_utility_setting_partial_unique_index).
-- BEFORE deploying, this must return no rows (otherwise index creation fails):
--   SELECT "workSpaceId", name, count(*) FROM "rooms"."Room" WHERE "deletedAt" IS NULL GROUP BY 1, 2 HAVING count(*) > 1;
CREATE UNIQUE INDEX "Room_workSpaceId_name_live_key"
ON "rooms"."Room" ("workSpaceId", "name")
WHERE "deletedAt" IS NULL;
