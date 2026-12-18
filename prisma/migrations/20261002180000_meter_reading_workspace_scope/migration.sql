-- Phase 4: ตัดการข้ามจาก meter ไป rooms — docs/fix/architecture/phase4-meter-boundary.md
-- เขียนมือ: SQL ที่ Prisma generate จะ ADD COLUMN "workSpaceId" TEXT NOT NULL ตรงๆ ซึ่งล้มกับแถวเดิม
-- ชื่อ index/constraint ตรงกับที่ Prisma คาด (ตรวจด้วย prisma migrate diff แบบ offline แล้ว)

-- 1) คอลัมน์ scope ของตัวเอง (nullable ก่อน backfill)
ALTER TABLE "meter"."MeterReading" ADD COLUMN "workSpaceId" TEXT;

-- 2) backfill จาก workspace ของห้อง — join ข้าม schema ได้เพราะเป็น migration ครั้งเดียว ไม่ใช่โค้ดของ domain
--    FK เดิมรับประกันว่าทุกแถวเจอห้อง (ผู้ใช้รัน pre-check ก่อน migrate)
UPDATE "meter"."MeterReading" m
SET "workSpaceId" = r."workSpaceId"
FROM "rooms"."Room" r
WHERE r."id" = m."roomId";

-- 3) บังคับมีค่าเสมอ
ALTER TABLE "meter"."MeterReading" ALTER COLUMN "workSpaceId" SET NOT NULL;

-- 4) index สำหรับ query ที่ scope ด้วย workspace + รอบบิล
CREATE INDEX "MeterReading_workSpaceId_cycleYear_cycleMonth_idx"
    ON "meter"."MeterReading"("workSpaceId", "cycleYear", "cycleMonth");

-- 5) ถอด FK ข้าม domain — ห้องตรวจที่ orchestrator ผ่าน RoomPublicService แทน
ALTER TABLE "meter"."MeterReading" DROP CONSTRAINT "MeterReading_roomId_fkey";
