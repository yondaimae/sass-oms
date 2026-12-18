# Security Risk Review

> รายงานฉบับเต็มอยู่ที่ [`docs/risk/security.md`](../../docs/risk/security.md) ในซอร์สโค้ด (repo root) —
> หน้านี้เป็นสรุปย่อสำหรับ Writerside เท่านั้น

ตรวจสอบความเสี่ยงด้านความปลอดภัยของทั้งโปรเจกต์ (authorization/IDOR, injection, file upload, auth/session,
secrets, unsafe rendering) ครั้งล่าสุดเมื่อ 2026-08-14

## สรุปผล

| # | หัวข้อ | Severity | สถานะ |
|---|--------|----------|--------|
| 1 | Cross-tenant IDOR ใน Storage Delete/Upload Action | **HIGH** | ✅ แก้แล้ว |

### Vuln 1: Cross-tenant Broken Access Control (IDOR) ใน Storage Delete/Upload — HIGH (แก้แล้ว)

`storageDeleteAction`/`storageUploadAction` (`server/storage/infrastructure/actions/`) เดิมเรียก
`authorizedHelper()` เพื่อพิสูจน์แค่ว่ามี user login อยู่ แต่ทิ้งค่า `{workSpaceId}` ที่ได้กลับมาไปเลย — ไม่มี
การตรวจว่า `path`/`bucket` ที่ client ส่งมาเป็นของ workspace ตัวเองจริงหรือไม่ ก่อนลบ/เขียนทับใน Supabase
Storage (ผ่าน service-role client ที่ bypass RLS) ผู้ใช้ที่ login อยู่จากหอพักใดก็ได้จึงลบไฟล์หลักฐานการชำระเงิน
โลโก้ QR พร้อมเพย์ หรือ avatar ของหอพักอื่นได้ข้าม tenant

**แก้ไขแล้ว** — ทุก storage path ถูก namespace ด้วย `workSpaceId`/`actorId` ที่ server derive เองจาก session
(ไม่รับจาก client) และ `StorageDeleteOrchestrator` บังคับ ownership check ก่อน delete ทุกครั้ง

ดูรายละเอียดเต็ม (code snippet, exploit scenario) ใน [`docs/risk/security.md`](../../docs/risk/security.md)
และแผน/การแก้แบบเต็มที่ [`docs/fix/storage/cross-tenant-storage-idor.md`](../../docs/fix/storage/cross-tenant-storage-idor.md)
