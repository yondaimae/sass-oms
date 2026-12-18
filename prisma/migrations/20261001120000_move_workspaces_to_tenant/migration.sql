-- ย้ายตาราง WorkSpaces ข้าม schema แบบ metadata-only: ไม่คัดลอกข้อมูล — primary key, index, FK ขาออก (→ tenant.Tenant)
-- และ FK ขาเข้าทั้ง 9 ตัว (billing ×7, rooms.Room, users.Membership → WorkSpaces) ตามตารางไปเอง เพราะ Postgres อ้างอิง
-- constraint ด้วย OID ไม่ใช่ชื่อ schema
--
-- เขียนเอง ไม่ใช้ SQL ที่ Prisma generate: Prisma มองการเปลี่ยน @@schema เป็น DROP TABLE + CREATE TABLE (ข้อมูลหาย และไม่
-- สร้าง FK ขาเข้าใหม่) — รันด้วย `make migrate` เท่านั้น ห้าม `make migrate-dev`
-- ดู docs/fix/architecture/merge-workspaces-into-tenant.md
ALTER TABLE "workspaces"."WorkSpaces" SET SCHEMA "tenant";

-- schema ว่างแล้ว — DROP SCHEMA แบบ RESTRICT (ค่า default) จะล้มถ้ายังมี object อื่นค้างอยู่ กันลบของที่ไม่รู้จัก
DROP SCHEMA "workspaces";
