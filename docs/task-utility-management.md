# Task: Utility Rate Management Interface

## Story

ในฐานะ Admin ของ WorkSpace ระบบต้องการหน้าสำหรับจัดการเรทค่าน้ำและค่าไฟ (Utility) เพื่อใช้ในการคำนวณ

## Execution Policy

1. **Analyze:** อ่านและทำความเข้าใจ Pattern การเขียนโค้ดจาก `@CLAUDE.md` ก่อนเริ่มงานทุกขั้นตอน
2. **Sequential Execution:** ทำตามลำดับ Task ด้านล่างทีละข้อ
3. **Wait for Approval:** หลังจากจบแต่ละ Task ให้ **"หยุด"** รอการยืนยันจากผู้ใช้ก่อนเริ่ม Task ถัดไปเสมอ
4. **Quality Gates:** ก่อนส่งงานทุกครั้ง ให้รัน `pnpm lint` และ `pnpm build` (หรือ `tsc --noEmit`) เพื่อผ่านเงื่อนไขใน
   `@CLAUDE.md`

---

## Task Breakdown

### 1. List View

- [x] สร้าง Table component แสดงรายการ `UtilitySetting` ใน `@app/settings/utility-rates/page.tsx`
- [x] เชื่อมต่อข้อมูลจาก `@server/billing/infrastructure/actions/utilitySettingList.action.ts`
- [x] Quality Gates check

### 2. Create Modal

- [x] สร้าง Form สำหรับ Add ข้อมูล พร้อม Zod Validation
- [x] เชื่อมต่อ Action: `@server/billing/infrastructure/actions/utilitySettingCreate.action.ts`
- [x] Quality Gates check

### 3. Update Modal

- [x] สร้าง Edit form modal
- [x] เชื่อมต่อ Action: `@server/billing/infrastructure/actions/utilitySettingUpdate.action.ts`
- [x] Quality Gates check

### 4. Delete Action

- [x] สร้าง Confirmation dialog สำหรับลบข้อมูล
- [x] เชื่อมต่อ Action: `@server/billing/infrastructure/actions/utilitySettingDelete.action.ts`
- [x] Quality Gates check

---

## Execution Instructions

เมื่อเริ่มงาน ให้คุณพิมพ์ยืนยันว่า:
"ฉันได้อ่าน CLAUDE.md แล้ว และพร้อมจะเริ่ม Task ที่ 1 [List View] ตาม Pattern ที่กำหนด"
