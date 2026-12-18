-- Partial unique index: at most one isActive row per (workSpaceId, type) among non-deleted rows.
-- Replaces the old hard unique constraint (dropped in 20260709034142_add_audit_trail_billing_configs)
-- which cannot coexist with the audit-trail soft-replace pattern (deactivated history rows must be
-- allowed to accumulate for the same workSpaceId/type).
CREATE UNIQUE INDEX "UtilitySetting_workSpaceId_type_active_key"
ON "billing"."UtilitySetting" ("workSpaceId", "type")
WHERE "isActive" = true AND "deletedAt" IS NULL;
