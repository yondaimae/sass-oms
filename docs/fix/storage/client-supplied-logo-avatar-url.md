# ไม่รับ logoUrl/avatarUrl จาก client — URL ของโลโก้/รูปโปรไฟล์มาจาก path ที่เก็บไว้เท่านั้น

> สถานะ: ✅ Implemented (2026-11-23) — ไม่มี migration, ไม่แก้ข้อมูลเดิม

## Summary for owner

- **ปัญหา:** ฟอร์มหอพัก/โปรไฟล์ส่ง `logoUrl`/`avatarUrl` เป็นข้อความอะไรก็ได้ server เก็บลง DB ตรงๆ และตอนอ่าน ถ้าไม่มี path ก็คืน URL นั้นกลับไป —
  OWNER ตั้งโลโก้เป็นรูปจากเว็บภายนอกได้ แล้วรูปไปโผล่ที่ top bar/ใบแจ้งหนี้/รายงาน (เว็บภายนอกเห็น IP ของพนักงานที่เปิดหน้า, รูปแชร์ใบแจ้งหนี้พัง) — ไม่ข้าม tenant
- **แก้:** ตัด `logoUrl`/`avatarUrl` ออกจาก zod schema ของการอัปเดต (zod strip ทิ้ง) และ entity ไม่รับ URL ตอนอัปเดต — ตอนอ่าน URL มาจาก signed URL ของ path
  ใน namespace ของตัวเองเท่านั้น ไม่มี path = `null` (UI แสดงไอคอน default เดิม) — ฟอร์มรับ URL ปัจจุบันเป็น prop แยกไว้แสดง preview อย่างเดียว
- **ข้อมูลเดิม:** dev มีแถวที่มี URL แต่ไม่มี path = **0** (workspace 0/10, profile 0/8; มี 1+1 แถวที่เก็บ public URL ของ Supabase คู่กับ path ซึ่งตอนอ่านถูก sign ใหม่อยู่แล้ว)
  — ไม่ต้องมีสคริปต์ ถ้า prod มีแถวแบบนี้ก็แสดงเป็นไม่มีโลโก้ (ไอคอน default) อัตโนมัติ ไม่แก้ข้อมูล prod — คอลัมน์ `logoUrl`/`avatarUrl` ไม่ถูกใช้แล้ว ลบทิ้งได้ใน migration ภายหลัง (ไม่ทำในงานนี้)
- **Tests:** `workSpaceProfileUpdate`/`profileUpdate` orchestrator — URL จาก client ไม่ถูกบันทึก (schema strip + entity เก็บค่าเดิม); `workSpaceProfileRead`/`profileRead` — URL ที่ค้างใน DB แต่ไม่มี path คืน `null`
