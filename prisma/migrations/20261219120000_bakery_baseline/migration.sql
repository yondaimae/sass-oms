-- Bakery baseline — S2b (docs/feature/bakery/S2b-schema-baseline-seed.md)
-- แทน migration 45 ชุดของ CodeNormal Dorm (20260703104409_init_modular_monolitch … 20261208090000_payment_setup_setting) ที่ลบไปแล้ว
-- ฐาน dev ของ Bakery ยังไม่มีข้อมูลจริง — ต้องล้าง app schema ก่อนลงไฟล์นี้ (runbook ข้อ 6 ในเอกสารข้างบน)
--
-- โครงไฟล์:
--   1) CREATE SCHEMA — จาก `prisma migrate diff --from-empty --to-schema prisma/schema --script` (ไม่แก้มือ)
--   2) PRELUDE (เขียนมือ) — ต้องมาก่อน DDL เพราะ TenantPlanPurchase.orderNo มี default = tenant.next_plan_purchase_order_no()
--        - sequence + function เลขใบสั่งซื้อ  ← 20261020150000_plan_purchase_order
--   3) DDL ของ Prisma — จากคำสั่งเดียวกับข้อ 1 (ไม่แก้มือ)
--   4) ท้ายไฟล์ (เขียนมือ — Prisma schema แสดงไม่ได้):
--        - partial unique index TenantPlanPurchase_one_pending_per_tenant  ← 20260925054447_add_plan_purchase_review
--        - แถวตัวนับ PlanReceiptCounter, partial unique index PlanPurchaseReceipt_purchaseId_active_key,
--          function + trigger PlanPurchaseReceipt_immutable                ← 20261121090000_plan_purchase_receipt
--   ไม่ย้าย: SQL ของหอ (room_name_partial_unique, billing_cycle_month_unique, utility_setting_*) และ data fix/backfill ของ Dorm
--   รายการนี้คุมด้วย architecture/baselineMigration.ts (Rule C) — เพิ่ม SQL เขียนมือใหม่ให้เพิ่มที่นั่นด้วย

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "billing";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "logger";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "tenant";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "users";

-- ===== PRELUDE (เขียนมือ) — จาก 20261020150000_plan_purchase_order =====
-- เลขที่ใบสั่งซื้อ PO + เลข 6 หลัก (ยาวขึ้นเองเมื่อเกิน 999999 — ไม่ตัดหลักแบบ lpad จึงไม่ซ้ำ)
CREATE SEQUENCE "tenant"."plan_purchase_order_no_seq";

CREATE FUNCTION "tenant"."next_plan_purchase_order_no"() RETURNS TEXT
    LANGUAGE plpgsql AS
$$
DECLARE
    n BIGINT := nextval('"tenant"."plan_purchase_order_no_seq"');
BEGIN
    RETURN 'PO' || lpad(n::TEXT, greatest(6, length(n::TEXT)), '0');
END;
$$;
-- ===== จบ PRELUDE =====


-- CreateEnum
CREATE TYPE "billing"."PaymentMethodType" AS ENUM ('PROMPTPAY_QR', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "logger"."AuditActorType" AS ENUM ('USER', 'SYSTEM', 'API');

-- CreateEnum
CREATE TYPE "tenant"."TenantStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELED');

-- CreateEnum
CREATE TYPE "tenant"."ExpiryReminderStage" AS ENUM ('ENDING_SOON', 'ENDED');

-- CreateEnum
CREATE TYPE "tenant"."PlanPurchaseStatus" AS ENUM ('AWAITING_PAYMENT', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELED');

-- CreateEnum
CREATE TYPE "tenant"."PlanPurchaseKind" AS ENUM ('NEW', 'RENEWAL', 'UPGRADE');

-- CreateEnum
CREATE TYPE "users"."EnumRole" AS ENUM ('SUPER_ADMIN', 'OWNER', 'OPERATOR', 'USER');

-- CreateTable
CREATE TABLE "logger"."PasswordResetAttempt" (
    "id" BIGSERIAL NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logger"."AuthAttempt" (
    "id" BIGSERIAL NOT NULL,
    "scope" VARCHAR(32) NOT NULL,
    "key" VARCHAR(320) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logger"."PasswordResetToken" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logger"."TrialClaim" (
    "id" TEXT NOT NULL,
    "keyHash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrialClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."PaymentMethod" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "type" "billing"."PaymentMethodType" NOT NULL,
    "label" TEXT NOT NULL,
    "qrImageUrl" TEXT,
    "qrImagePath" TEXT,
    "qrImageBucket" TEXT,
    "promptPayId" TEXT,
    "qrPayload" TEXT,
    "bankName" TEXT,
    "accountName" TEXT,
    "accountNumber" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logger"."ErrorLog" (
    "id" BIGSERIAL NOT NULL,
    "trace_id" VARCHAR(64) NOT NULL,
    "layer" VARCHAR(32) NOT NULL,
    "action" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(100),
    "entityId" VARCHAR(100),
    "message" TEXT NOT NULL,
    "stack" TEXT,
    "replay" JSONB,
    "is_expected" BOOLEAN,
    "code" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ErrorLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logger"."AuditLog" (
    "id" BIGSERIAL NOT NULL,
    "action" VARCHAR(50) NOT NULL,
    "domain" VARCHAR(50),
    "input" JSONB,
    "result" JSONB,
    "entityType" VARCHAR(100) NOT NULL,
    "entityId" VARCHAR(100),
    "actorType" "logger"."AuditActorType" NOT NULL DEFAULT 'USER',
    "actorId" UUID,
    "actorName" VARCHAR(100),
    "ip" VARCHAR(45),
    "userAgent" VARCHAR(255),
    "before" JSONB,
    "after" JSONB,
    "metadata" JSONB,
    "traceId" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users"."PlatformAdmin" (
    "profileId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PlatformAdmin_pkey" PRIMARY KEY ("profileId")
);

-- CreateTable
CREATE TABLE "users"."PlatformPaymentSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "accountName" TEXT,
    "bankName" TEXT,
    "accountNumber" TEXT,
    "promptPayId" TEXT,
    "lineOaUrl" TEXT,
    "sellerBrandName" TEXT,
    "sellerLegalName" TEXT,
    "sellerAddress" TEXT,
    "sellerEmail" TEXT,
    "sellerLineId" TEXT,
    "updatedBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformPaymentSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logger"."StorageObject" (
    "id" TEXT NOT NULL,
    "bucket" VARCHAR(64) NOT NULL,
    "path" VARCHAR(512) NOT NULL,
    "scopeId" VARCHAR(64) NOT NULL,
    "actorId" VARCHAR(64),
    "sha256" CHAR(64) NOT NULL,
    "size" INTEGER NOT NULL,
    "mimeType" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimed_at" TIMESTAMP(3),

    CONSTRAINT "StorageObject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."Plan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "billingPeriodDays" INTEGER NOT NULL DEFAULT 30,
    "isPurchasable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."Feature" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isPremium" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Feature_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "tenant"."PlanFeature" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "featureKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanFeature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."FeatureLimit" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "featureKey" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "unit" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeatureLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."Menu" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "parentId" TEXT,
    "number" DOUBLE PRECISION NOT NULL,
    "icon" TEXT,
    "newTab" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "featureKey" TEXT NOT NULL,

    CONSTRAINT "Menu_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."Tenant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" "tenant"."TenantStatus" NOT NULL DEFAULT 'TRIALING',
    "trialEndsAt" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "planPrice" DECIMAL(10,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."TenantExpiryReminder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "stage" "tenant"."ExpiryReminderStage" NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantExpiryReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."TenantPlanPurchase" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL DEFAULT tenant.next_plan_purchase_order_no(),
    "amount" DECIMAL(10,2) NOT NULL,
    "listPrice" DECIMAL(10,2),
    "slipUrl" TEXT,
    "slipSubmittedAt" TIMESTAMP(3),
    "slipSha256" CHAR(64),
    "expiresAt" TIMESTAMP(3),
    "note" TEXT,
    "actorId" UUID NOT NULL,
    "billingPeriodDays" INTEGER NOT NULL DEFAULT 30,
    "workSpaceId" TEXT,
    "slipBucket" TEXT NOT NULL DEFAULT 'platFormSlip',
    "status" "tenant"."PlanPurchaseStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedBy" UUID,
    "reviewedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "kind" "tenant"."PlanPurchaseKind" NOT NULL DEFAULT 'NEW',
    "creditAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "fromPlanId" TEXT,
    "fromPeriodEnd" TIMESTAMP(3),
    "canceledBy" UUID,
    "canceledAt" TIMESTAMP(3),
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TenantPlanPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."PlanPurchaseReceipt" (
    "id" TEXT NOT NULL,
    "receiptNo" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedBy" UUID NOT NULL,
    "sellerBrandName" TEXT NOT NULL,
    "sellerLegalName" TEXT NOT NULL,
    "sellerAddress" TEXT NOT NULL,
    "sellerEmail" TEXT,
    "sellerLineId" TEXT,
    "buyerDormName" TEXT NOT NULL,
    "buyerOwnerName" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "planName" TEXT NOT NULL,
    "kind" "tenant"."PlanPurchaseKind" NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "billingPeriodDays" INTEGER NOT NULL,
    "listPrice" DECIMAL(10,2) NOT NULL,
    "creditAmount" DECIMAL(10,2) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "paymentMethod" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
    "slipSubmittedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3) NOT NULL,
    "replacesReceiptId" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedBy" UUID,
    "voidReason" TEXT,

    CONSTRAINT "PlanPurchaseReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."PlanReceiptCounter" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "lastNo" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PlanReceiptCounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."TenantFeatureOverride" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "featureKey" TEXT NOT NULL,
    "allowed" BOOLEAN NOT NULL,
    "value" INTEGER,
    "unit" TEXT,
    "source" TEXT NOT NULL DEFAULT 'custom',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantFeatureOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."WorkSpaces" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "logoUrl" TEXT,
    "logoPath" TEXT,
    "logoBucket" TEXT,
    "address" TEXT,
    "mobile" TEXT,
    "phone" TEXT,
    "tenantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "setupCompletedAt" TIMESTAMP(3),
    "tourCompletedAt" TIMESTAMP(3),

    CONSTRAINT "WorkSpaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users"."Profile" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT,
    "avatarUrl" TEXT,
    "avatarPath" TEXT,
    "avatarBucket" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users"."Membership" (
    "id" TEXT NOT NULL,
    "profileId" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users"."Role" (
    "id" TEXT NOT NULL,
    "name" "users"."EnumRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users"."Permission" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "featureKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "users"."RolePermission" (
    "id" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "permissionKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PasswordResetAttempt_email_created_at_idx" ON "logger"."PasswordResetAttempt"("email", "created_at");

-- CreateIndex
CREATE INDEX "AuthAttempt_scope_key_created_at_idx" ON "logger"."AuthAttempt"("scope", "key", "created_at");

-- CreateIndex
CREATE INDEX "AuthAttempt_created_at_idx" ON "logger"."AuthAttempt"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "logger"."PasswordResetToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PasswordResetToken_tokenHash_idx" ON "logger"."PasswordResetToken"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "TrialClaim_keyHash_key" ON "logger"."TrialClaim"("keyHash");

-- CreateIndex
CREATE INDEX "PaymentMethod_workSpaceId_idx" ON "billing"."PaymentMethod"("workSpaceId");

-- CreateIndex
CREATE INDEX "idx_trace_id" ON "logger"."ErrorLog"("trace_id");

-- CreateIndex
CREATE INDEX "idx_error_entity" ON "logger"."ErrorLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "idx_created_at" ON "logger"."ErrorLog"("created_at");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_idx" ON "logger"."AuditLog"("actorId");

-- CreateIndex
CREATE INDEX "AuditLog_domain_idx" ON "logger"."AuditLog"("domain");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "logger"."AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "logger"."AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_traceId_idx" ON "logger"."AuditLog"("traceId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "logger"."AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StorageObject_path_key" ON "logger"."StorageObject"("path");

-- CreateIndex
CREATE INDEX "StorageObject_actorId_bucket_created_at_idx" ON "logger"."StorageObject"("actorId", "bucket", "created_at");

-- CreateIndex
CREATE INDEX "StorageObject_bucket_created_at_idx" ON "logger"."StorageObject"("bucket", "created_at");

-- CreateIndex
CREATE INDEX "PlanFeature_featureKey_idx" ON "tenant"."PlanFeature"("featureKey");

-- CreateIndex
CREATE UNIQUE INDEX "PlanFeature_planId_featureKey_key" ON "tenant"."PlanFeature"("planId", "featureKey");

-- CreateIndex
CREATE INDEX "FeatureLimit_featureKey_idx" ON "tenant"."FeatureLimit"("featureKey");

-- CreateIndex
CREATE UNIQUE INDEX "FeatureLimit_planId_featureKey_key" ON "tenant"."FeatureLimit"("planId", "featureKey");

-- CreateIndex
CREATE INDEX "Menu_parentId_featureKey_idx" ON "tenant"."Menu"("parentId", "featureKey");

-- CreateIndex
CREATE INDEX "Menu_featureKey_idx" ON "tenant"."Menu"("featureKey");

-- CreateIndex
CREATE UNIQUE INDEX "TenantExpiryReminder_tenantId_stage_periodEnd_key" ON "tenant"."TenantExpiryReminder"("tenantId", "stage", "periodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "TenantPlanPurchase_orderNo_key" ON "tenant"."TenantPlanPurchase"("orderNo");

-- CreateIndex
CREATE INDEX "TenantPlanPurchase_tenantId_status_idx" ON "tenant"."TenantPlanPurchase"("tenantId", "status");

-- CreateIndex
CREATE INDEX "TenantPlanPurchase_tenantId_createdAt_idx" ON "tenant"."TenantPlanPurchase"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "TenantPlanPurchase_status_createdAt_idx" ON "tenant"."TenantPlanPurchase"("status", "createdAt");

-- CreateIndex
CREATE INDEX "TenantPlanPurchase_slipSha256_idx" ON "tenant"."TenantPlanPurchase"("slipSha256");

-- CreateIndex
CREATE UNIQUE INDEX "PlanPurchaseReceipt_receiptNo_key" ON "tenant"."PlanPurchaseReceipt"("receiptNo");

-- CreateIndex
CREATE INDEX "PlanPurchaseReceipt_purchaseId_idx" ON "tenant"."PlanPurchaseReceipt"("purchaseId");

-- CreateIndex
CREATE INDEX "PlanPurchaseReceipt_tenantId_issuedAt_idx" ON "tenant"."PlanPurchaseReceipt"("tenantId", "issuedAt");

-- CreateIndex
CREATE INDEX "TenantFeatureOverride_featureKey_idx" ON "tenant"."TenantFeatureOverride"("featureKey");

-- CreateIndex
CREATE UNIQUE INDEX "TenantFeatureOverride_tenantId_featureKey_key" ON "tenant"."TenantFeatureOverride"("tenantId", "featureKey");

-- CreateIndex
CREATE INDEX "WorkSpaces_tenantId_idx" ON "tenant"."WorkSpaces"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Profile_email_key" ON "users"."Profile"("email");

-- CreateIndex
CREATE INDEX "Membership_workspaceId_idx" ON "users"."Membership"("workspaceId");

-- CreateIndex
CREATE INDEX "Membership_tenantId_idx" ON "users"."Membership"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_profileId_workspaceId_roleId_key" ON "users"."Membership"("profileId", "workspaceId", "roleId");

-- CreateIndex
CREATE INDEX "Permission_featureKey_idx" ON "users"."Permission"("featureKey");

-- CreateIndex
CREATE INDEX "RolePermission_permissionKey_roleId_idx" ON "users"."RolePermission"("permissionKey", "roleId");

-- CreateIndex
CREATE UNIQUE INDEX "RolePermission_roleId_permissionKey_key" ON "users"."RolePermission"("roleId", "permissionKey");

-- AddForeignKey
ALTER TABLE "logger"."AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"."Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."PlanFeature" ADD CONSTRAINT "PlanFeature_featureKey_fkey" FOREIGN KEY ("featureKey") REFERENCES "tenant"."Feature"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."PlanFeature" ADD CONSTRAINT "PlanFeature_planId_fkey" FOREIGN KEY ("planId") REFERENCES "tenant"."Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."FeatureLimit" ADD CONSTRAINT "FeatureLimit_featureKey_fkey" FOREIGN KEY ("featureKey") REFERENCES "tenant"."Feature"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."FeatureLimit" ADD CONSTRAINT "FeatureLimit_planId_fkey" FOREIGN KEY ("planId") REFERENCES "tenant"."Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."Menu" ADD CONSTRAINT "Menu_featureKey_fkey" FOREIGN KEY ("featureKey") REFERENCES "tenant"."Feature"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."Tenant" ADD CONSTRAINT "Tenant_planId_fkey" FOREIGN KEY ("planId") REFERENCES "tenant"."Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."TenantExpiryReminder" ADD CONSTRAINT "TenantExpiryReminder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenant"."Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."TenantPlanPurchase" ADD CONSTRAINT "TenantPlanPurchase_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenant"."Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."TenantPlanPurchase" ADD CONSTRAINT "TenantPlanPurchase_planId_fkey" FOREIGN KEY ("planId") REFERENCES "tenant"."Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."TenantPlanPurchase" ADD CONSTRAINT "TenantPlanPurchase_fromPlanId_fkey" FOREIGN KEY ("fromPlanId") REFERENCES "tenant"."Plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."PlanPurchaseReceipt" ADD CONSTRAINT "PlanPurchaseReceipt_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "tenant"."TenantPlanPurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."TenantFeatureOverride" ADD CONSTRAINT "TenantFeatureOverride_featureKey_fkey" FOREIGN KEY ("featureKey") REFERENCES "tenant"."Feature"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."TenantFeatureOverride" ADD CONSTRAINT "TenantFeatureOverride_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenant"."Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."WorkSpaces" ADD CONSTRAINT "WorkSpaces_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenant"."Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users"."Membership" ADD CONSTRAINT "Membership_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "users"."Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users"."Membership" ADD CONSTRAINT "Membership_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "users"."Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users"."RolePermission" ADD CONSTRAINT "RolePermission_permissionKey_fkey" FOREIGN KEY ("permissionKey") REFERENCES "users"."Permission"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users"."RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "users"."Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ===== SQL เขียนมือ (Prisma schema แสดงไม่ได้) =====

-- จาก 20260925054447_add_plan_purchase_review — 1 tenant มีคำขอซื้อแผนที่รอตรวจ (PENDING) ได้ครั้งละ 1 รายการ
CREATE UNIQUE INDEX "TenantPlanPurchase_one_pending_per_tenant"
    ON "tenant"."TenantPlanPurchase" ("tenantId")
    WHERE "status" = 'PENDING' AND "deletedAt" IS NULL;

-- จาก 20261121090000_plan_purchase_receipt — ตัวนับเลขใบเสร็จ (แถวเดียว) approval increment แถวนี้ใน transaction เดียวกับการออกใบ
INSERT INTO "tenant"."PlanReceiptCounter" ("id", "lastNo") VALUES ('default', 0);

-- 1 ใบสั่งซื้อมีใบเสร็จที่ยังไม่ void ได้ไม่เกิน 1 ใบ (ด่านสุดท้ายหลัง lock ต่อใบสั่งซื้อใน repository)
CREATE UNIQUE INDEX "PlanPurchaseReceipt_purchaseId_active_key"
    ON "tenant"."PlanPurchaseReceipt" ("purchaseId")
    WHERE "voidedAt" IS NULL;

-- ใบเสร็จที่ออกแล้วแก้ไขไม่ได้และลบไม่ได้ — อนุญาตอย่างเดียวคือ void ครั้งเดียว (voidedAt/voidedBy/voidReason จาก null → มีค่า)
-- กันทั้งโค้ด, script และ SQL มือ (TRUNCATE ไม่ผ่าน row trigger)
CREATE FUNCTION "tenant"."plan_purchase_receipt_immutable"() RETURNS TRIGGER
    LANGUAGE plpgsql AS
$$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'PlanPurchaseReceipt % is immutable: delete is not allowed', OLD."receiptNo";
    END IF;
    IF OLD."voidedAt" IS NOT NULL THEN
        RAISE EXCEPTION 'PlanPurchaseReceipt % is immutable: it is already void', OLD."receiptNo";
    END IF;
    IF NEW."voidedAt" IS NULL OR NEW."voidedBy" IS NULL OR NEW."voidReason" IS NULL OR btrim(NEW."voidReason") = '' THEN
        RAISE EXCEPTION 'PlanPurchaseReceipt % is immutable: the only allowed change is a void with who and why', OLD."receiptNo";
    END IF;
    IF (to_jsonb(NEW) - 'voidedAt' - 'voidedBy' - 'voidReason') IS DISTINCT FROM (to_jsonb(OLD) - 'voidedAt' - 'voidedBy' - 'voidReason') THEN
        RAISE EXCEPTION 'PlanPurchaseReceipt % is immutable: issued details cannot change', OLD."receiptNo";
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "PlanPurchaseReceipt_immutable"
    BEFORE UPDATE OR DELETE ON "tenant"."PlanPurchaseReceipt"
    FOR EACH ROW EXECUTE FUNCTION "tenant"."plan_purchase_receipt_immutable"();
