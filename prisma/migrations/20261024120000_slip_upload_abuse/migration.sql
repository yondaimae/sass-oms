-- A5/A6: สลิปซ้ำ + จำกัดการอัปโหลด + เก็บกวาดไฟล์ที่ไม่ถูกใช้ (docs/fix/security/slip-upload-abuse.md)

-- บันทึกไฟล์ที่อัปโหลดผ่าน server (storage domain) — อยู่ใน Postgres schema logger แบบเดียวกับ AuthAttempt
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

    CONSTRAINT "StorageObject_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StorageObject_path_key" ON "logger"."StorageObject"("path");
CREATE INDEX "StorageObject_actorId_bucket_created_at_idx" ON "logger"."StorageObject"("actorId", "bucket", "created_at");
CREATE INDEX "StorageObject_bucket_created_at_idx" ON "logger"."StorageObject"("bucket", "created_at");

-- SHA-256 ของสลิปที่แนบกับใบสั่งซื้อ — แถวเดิมเป็น null (ไม่เตือนซ้ำย้อนหลัง)
ALTER TABLE "tenant"."TenantPlanPurchase" ADD COLUMN "slipSha256" CHAR(64);
CREATE INDEX "TenantPlanPurchase_slipSha256_idx" ON "tenant"."TenantPlanPurchase"("slipSha256");
