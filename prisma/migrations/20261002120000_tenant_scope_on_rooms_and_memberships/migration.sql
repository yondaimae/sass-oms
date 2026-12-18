-- phase 2 ของ docs/fix/architecture/schema-boundary-separation.md — ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md
-- เขียนเอง: SQL ที่ Prisma generate จะ ADD COLUMN "tenantId" NOT NULL ตรงๆ ซึ่งล้มกับแถวที่มีอยู่ (ไม่มีค่า default) — ต้อง
-- เพิ่มแบบ nullable → backfill → SET NOT NULL — ชื่อ constraint/index ตรงกับที่ Prisma คาด (migrate diff หลังรันต้องไม่มี diff)

-- 1. คอลัมน์ tenantId (nullable ก่อน backfill)
ALTER TABLE "rooms"."Room" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "users"."Membership" ADD COLUMN "tenantId" TEXT;

-- 2. backfill tenantId จาก workspace — migration เป็นจุดเดียวที่ join ข้าม schema ได้ (ระดับ DB ครั้งเดียว ไม่ใช่โค้ดแอป)
UPDATE "rooms"."Room" r SET "tenantId" = w."tenantId" FROM "tenant"."WorkSpaces" w WHERE w."id" = r."workSpaceId";
UPDATE "users"."Membership" m SET "tenantId" = w."tenantId" FROM "tenant"."WorkSpaces" w WHERE w."id" = m."workspaceId";

-- 3. backfill ของ cascade: membership ของ workspace ที่ถูก soft-delete ไปแล้ว ให้ถูก soft-delete ตาม (แทน join
--    workspace.deletedAt ที่ authorization เคยใช้)
UPDATE "users"."Membership" m SET "deletedAt" = w."deletedAt"
FROM "tenant"."WorkSpaces" w
WHERE w."id" = m."workspaceId" AND w."deletedAt" IS NOT NULL AND m."deletedAt" IS NULL;

-- 4. บังคับมีค่าเสมอ — ล้มถ้ายังมีแถวที่หา workspace ไม่เจอ (ต้องตรวจก่อนรัน ดูหัวข้อ Verification ของแผน)
ALTER TABLE "rooms"."Room" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "users"."Membership" ALTER COLUMN "tenantId" SET NOT NULL;

-- 5. index
CREATE INDEX "Room_tenantId_idx" ON "rooms"."Room"("tenantId");
CREATE INDEX "Membership_workspaceId_idx" ON "users"."Membership"("workspaceId");
CREATE INDEX "Membership_tenantId_idx" ON "users"."Membership"("tenantId");

-- 6. ตัด FK ข้าม domain (relation ถูกลบจาก schema) — integrity ย้ายไปที่แอป: เขียนผ่าน workspace ที่ authorize แล้วเท่านั้น
--    (Membership_workspaceId_fkey เดิมเป็น ON DELETE CASCADE แบบ hard delete — ระบบใช้ soft delete อย่างเดียว ไม่มีผลจริง
--    และ cascade แบบ soft ใน WorkSpaceDeleteOrchestrator มาแทน)
ALTER TABLE "rooms"."Room" DROP CONSTRAINT "Room_workSpaceId_fkey";
ALTER TABLE "users"."Membership" DROP CONSTRAINT "Membership_workspaceId_fkey";
