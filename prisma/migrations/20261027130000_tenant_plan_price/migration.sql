-- BR-14: ราคาต่อรอบที่ลูกค้าซื้อแผนปัจจุบัน — ต่ออายุแผนเดิมด้วยราคานี้จนกว่าจะพ้นช่วงผ่อนผัน
-- ไม่ backfill: ยังไม่มีลูกค้าจ่ายเงินก่อนเปิดขาย (null = ใช้ราคาปัจจุบัน) ดู docs/fix/business-rules/phase1-br-fixes.md
ALTER TABLE "tenant"."Tenant" ADD COLUMN "planPrice" DECIMAL(10,2);
