-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "billing";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "logger";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "meter";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "rooms";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "tenant";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "users";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "workspaces";

-- CreateEnum
CREATE TYPE "billing"."UtilityType" AS ENUM ('ELECTRIC', 'WATER');

-- CreateEnum
CREATE TYPE "billing"."ExpenseMethod" AS ENUM ('FIXED', 'PER_ROOM', 'PER_PERSON');

-- CreateEnum
CREATE TYPE "billing"."AdjustmentType" AS ENUM ('DISCOUNT', 'SURCHARGE');

-- CreateEnum
CREATE TYPE "billing"."BillStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'PAID');

-- CreateEnum
CREATE TYPE "billing"."ItemCategory" AS ENUM ('BASE_RENT', 'COMMON_EXPENSE', 'UTILITY', 'SUBSCRIPTION', 'ADJUSTMENT', 'SPECIAL_CHARGE');

-- CreateEnum
CREATE TYPE "logger"."AuditActorType" AS ENUM ('USER', 'SYSTEM', 'API');

-- CreateEnum
CREATE TYPE "rooms"."RoomStatus" AS ENUM ('VACANT', 'OCCUPIED');

-- CreateEnum
CREATE TYPE "users"."EnumRole" AS ENUM ('SUPER_ADMIN', 'OWNER', 'OPERATOR', 'USER');

-- CreateTable
CREATE TABLE "billing"."BillingConfig" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "cutoffDay" INTEGER NOT NULL DEFAULT 25,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BillingConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."UtilitySetting" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "type" "billing"."UtilityType" NOT NULL,
    "unitPrice" DECIMAL(10,4) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "UtilitySetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."CommonExpense" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "method" "billing"."ExpenseMethod" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "CommonExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."Adjustment" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "type" "billing"."AdjustmentType" NOT NULL,
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Adjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."RoomSubscription" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "RoomSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."SpecialCharge" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "isPaid" BOOLEAN NOT NULL DEFAULT false,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "SpecialCharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."BillingCycle" (
    "id" TEXT NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "cycleMonth" INTEGER NOT NULL,
    "cycleYear" INTEGER NOT NULL,
    "status" "billing"."BillStatus" NOT NULL DEFAULT 'DRAFT',
    "totalAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BillingCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."Invoice" (
    "id" TEXT NOT NULL,
    "billingCycleId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "grandTotal" DECIMAL(12,2) NOT NULL,
    "status" "billing"."BillStatus" NOT NULL DEFAULT 'DRAFT',
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."InvoiceItem" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "category" "billing"."ItemCategory" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT NOT NULL,
    "referenceId" TEXT,
    "sourceId" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "InvoiceItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."Slip" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "slipUrl" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Slip_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "meter"."MeterReading" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "type" "billing"."UtilityType" NOT NULL,
    "prevReading" DECIMAL(10,2) NOT NULL,
    "currReading" DECIMAL(10,2) NOT NULL,
    "unitPrice" DECIMAL(10,2) NOT NULL,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "cycleMonth" INTEGER NOT NULL,
    "cycleYear" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT NOT NULL,
    "referenceId" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MeterReading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms"."Room" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "baseRent" DECIMAL(10,4) NOT NULL,
    "workSpaceId" TEXT NOT NULL,
    "roomTypeId" INTEGER NOT NULL,
    "status" "rooms"."RoomStatus" NOT NULL DEFAULT 'VACANT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant"."Plan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "users"."Profile" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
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
    "roleId" TEXT NOT NULL,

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

-- CreateTable
CREATE TABLE "workspaces"."WorkSpaces" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "tenantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "WorkSpaces_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BillingConfig_workspaceId_key" ON "billing"."BillingConfig"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "UtilitySetting_workSpaceId_type_key" ON "billing"."UtilitySetting"("workSpaceId", "type");

-- CreateIndex
CREATE INDEX "RoomSubscription_roomId_idx" ON "billing"."RoomSubscription"("roomId");

-- CreateIndex
CREATE INDEX "SpecialCharge_roomId_idx" ON "billing"."SpecialCharge"("roomId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingCycle_workSpaceId_startDate_endDate_dueDate_key" ON "billing"."BillingCycle"("workSpaceId", "startDate", "endDate", "dueDate");

-- CreateIndex
CREATE INDEX "Slip_invoiceId_idx" ON "billing"."Slip"("invoiceId");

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
CREATE INDEX "MeterReading_roomId_type_cycleMonth_cycleYear_idx" ON "meter"."MeterReading"("roomId", "type", "cycleMonth", "cycleYear");

-- CreateIndex
CREATE INDEX "Room_workSpaceId_idx" ON "rooms"."Room"("workSpaceId");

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
CREATE INDEX "TenantFeatureOverride_featureKey_idx" ON "tenant"."TenantFeatureOverride"("featureKey");

-- CreateIndex
CREATE UNIQUE INDEX "TenantFeatureOverride_tenantId_featureKey_key" ON "tenant"."TenantFeatureOverride"("tenantId", "featureKey");

-- CreateIndex
CREATE UNIQUE INDEX "Profile_email_key" ON "users"."Profile"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_profileId_workspaceId_roleId_key" ON "users"."Membership"("profileId", "workspaceId", "roleId");

-- CreateIndex
CREATE INDEX "RolePermission_permissionKey_roleId_idx" ON "users"."RolePermission"("permissionKey", "roleId");

-- CreateIndex
CREATE UNIQUE INDEX "RolePermission_roleId_permissionKey_key" ON "users"."RolePermission"("roleId", "permissionKey");

-- CreateIndex
CREATE INDEX "WorkSpaces_tenantId_idx" ON "workspaces"."WorkSpaces"("tenantId");

-- AddForeignKey
ALTER TABLE "billing"."BillingConfig" ADD CONSTRAINT "BillingConfig_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"."WorkSpaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."UtilitySetting" ADD CONSTRAINT "UtilitySetting_workSpaceId_fkey" FOREIGN KEY ("workSpaceId") REFERENCES "workspaces"."WorkSpaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."CommonExpense" ADD CONSTRAINT "CommonExpense_workSpaceId_fkey" FOREIGN KEY ("workSpaceId") REFERENCES "workspaces"."WorkSpaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."Adjustment" ADD CONSTRAINT "Adjustment_workSpaceId_fkey" FOREIGN KEY ("workSpaceId") REFERENCES "workspaces"."WorkSpaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."Adjustment" ADD CONSTRAINT "Adjustment_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "rooms"."Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."RoomSubscription" ADD CONSTRAINT "RoomSubscription_workSpaceId_fkey" FOREIGN KEY ("workSpaceId") REFERENCES "workspaces"."WorkSpaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."RoomSubscription" ADD CONSTRAINT "RoomSubscription_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "rooms"."Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."SpecialCharge" ADD CONSTRAINT "SpecialCharge_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "rooms"."Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."SpecialCharge" ADD CONSTRAINT "SpecialCharge_workSpaceId_fkey" FOREIGN KEY ("workSpaceId") REFERENCES "workspaces"."WorkSpaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."BillingCycle" ADD CONSTRAINT "BillingCycle_workSpaceId_fkey" FOREIGN KEY ("workSpaceId") REFERENCES "workspaces"."WorkSpaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."Invoice" ADD CONSTRAINT "Invoice_billingCycleId_fkey" FOREIGN KEY ("billingCycleId") REFERENCES "billing"."BillingCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."Invoice" ADD CONSTRAINT "Invoice_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "rooms"."Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."InvoiceItem" ADD CONSTRAINT "InvoiceItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "billing"."Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."Slip" ADD CONSTRAINT "Slip_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "billing"."Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "logger"."AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"."Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meter"."MeterReading" ADD CONSTRAINT "MeterReading_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "rooms"."Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms"."Room" ADD CONSTRAINT "Room_workSpaceId_fkey" FOREIGN KEY ("workSpaceId") REFERENCES "workspaces"."WorkSpaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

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
ALTER TABLE "tenant"."TenantFeatureOverride" ADD CONSTRAINT "TenantFeatureOverride_featureKey_fkey" FOREIGN KEY ("featureKey") REFERENCES "tenant"."Feature"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant"."TenantFeatureOverride" ADD CONSTRAINT "TenantFeatureOverride_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenant"."Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users"."Membership" ADD CONSTRAINT "Membership_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "users"."Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users"."Membership" ADD CONSTRAINT "Membership_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"."WorkSpaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users"."Membership" ADD CONSTRAINT "Membership_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "users"."Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users"."RolePermission" ADD CONSTRAINT "RolePermission_permissionKey_fkey" FOREIGN KEY ("permissionKey") REFERENCES "users"."Permission"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users"."RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "users"."Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspaces"."WorkSpaces" ADD CONSTRAINT "WorkSpaces_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenant"."Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
