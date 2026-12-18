-- Phase 6: ตัดการข้ามจาก platformAdmin ไป users (Profile) — docs/fix/architecture/phase6-boundary-closeout.md
-- ถอด FK อย่างเดียว ไม่แตะข้อมูล — ชื่อ/อีเมลของ admin มาจาก ProfilePublicService แทน join
-- (ตรงกับ SQL ที่ Prisma generate ซึ่งตรวจด้วย prisma migrate diff แบบ offline แล้ว)
ALTER TABLE "users"."PlatformAdmin" DROP CONSTRAINT "PlatformAdmin_profileId_fkey";
