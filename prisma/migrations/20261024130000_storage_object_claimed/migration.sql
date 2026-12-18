-- A6: ไฟล์ที่ domain ผู้ใช้ยืนยันว่าใช้แล้ว (เช่น แนบสลิปเข้าใบสั่งซื้อ) — null = ยังไม่ถูกใช้ job เก็บกวาดลบได้
-- (docs/fix/security/slip-upload-abuse.md)
ALTER TABLE "logger"."StorageObject" ADD COLUMN "claimed_at" TIMESTAMP(3);
