# Task: Billing Config Management Interface

## Story

ในฐานะ Admin ของ WorkSpace ระบบต้องการหน้าสำหรับจัดการการตั้งค่าของใบแจ้งหนี้

## Execution Policy

1. **Analyze:** อ่านและทำความเข้าใจ Pattern การเขียนโค้ดจาก `@CLAUDE.md` ก่อนเริ่มงานทุกขั้นตอน
2. **Sequential Execution:** ทำตามลำดับ Task ด้านล่างทีละข้อ
3. **Wait for Approval:** หลังจากจบแต่ละ Task ให้ **"หยุด"** รอการยืนยันจากผู้ใช้ก่อนเริ่ม Task ถัดไปเสมอ
4. **Quality Gates:** ก่อนส่งงานทุกครั้ง ให้รัน `pnpm lint` และ `pnpm build` (หรือ `tsc --noEmit`) เพื่อผ่านเงื่อนไขใน
   `@CLAUDE.md`
   ``

---

## Task Breakdown

### 1. List View

- [ ] สร้าง Table component แสดงรายการ `BillingConfig` ใน `@app/settings/billing-config/page.tsx`
- [ ] เชื่อมต่อข้อมูลจาก `@server/billing/infrastructure/actions/billingConfigList.action.ts`
- [ ] Quality Gates check

### 2. Create Modal

- [ ] สร้าง Form สำหรับ Add ข้อมูล พร้อม Zod Validation
- [ ] สร้างได้แค่ 1 รายการเท่านั้น เมื่อมีรายการอยู่แล้ว ปุ่มเพิ่มจะไม่แสดง
- [ ] เชื่อมต่อ Action: `@server/billing/infrastructure/actions/billingConfigCreate.action.ts`
- [ ] Quality Gates check

### 3. Update Modal

- [ ] สร้าง Edit form modal
- [ ] เชื่อมต่อ Action: `@server/billing/infrastructure/actions/billingConfigUpdate.action.ts`
- [ ] Quality Gates check

---

## Execution Instructions

เมื่อเริ่มงาน ให้คุณพิมพ์ยืนยันว่า:
"ฉันได้อ่าน CLAUDE.md แล้ว และพร้อมจะเริ่ม Task ที่ 1 [List View] ตาม Pattern ที่กำหนด"
