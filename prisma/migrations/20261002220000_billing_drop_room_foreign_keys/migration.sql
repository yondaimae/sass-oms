-- Phase 5b: ตัดการข้ามจาก billing ไป rooms — docs/fix/architecture/phase5b-billing-room-boundary.md
-- ถอด FK อย่างเดียว ไม่แตะข้อมูล — คอลัมน์ roomId ของแต่ละตารางมีอยู่แล้ว ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แทน
-- (ตรงกับ SQL ที่ Prisma generate ซึ่งตรวจด้วย prisma migrate diff แบบ offline แล้ว)
ALTER TABLE "billing"."Adjustment" DROP CONSTRAINT "Adjustment_roomId_fkey";
ALTER TABLE "billing"."RoomSubscription" DROP CONSTRAINT "RoomSubscription_roomId_fkey";
ALTER TABLE "billing"."SpecialCharge" DROP CONSTRAINT "SpecialCharge_roomId_fkey";
ALTER TABLE "billing"."Invoice" DROP CONSTRAINT "Invoice_roomId_fkey";
