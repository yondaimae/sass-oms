# Task: Meter Record Upgrade Performance (Frontend)

## Story

ปรับการบันทึกข้อมูลมิเตอร์ ให้มีประสิทธิภาพ

1. ส่งการบันทึกข้อมูลครั้งละหลายรายการโดยการเรียกใช้คลิ๊กครั้งเดียว
2. ส่งการบันทึกข้อมูลโดยใช้ react-hook-form, zod, zodResolver,useFormAction

## Execution Policy

1. **Analyze:** อ่านและทำความเข้าใจ Pattern การเขียนโค้ดจาก `@CLAUDE.md` ก่อนเริ่มงานทุกขั้นตอน
2. **Sequential Execution:** ทำตามลำดับ Task ด้านล่างทีละข้อ
3. **Wait for Approval:** หลังจากจบแต่ละ Task ให้ **"หยุด"** รอการยืนยันจากผู้ใช้ก่อนเริ่ม Task ถัดไปเสมอ
4. **Quality Gates:** ก่อนส่งงานทุกครั้ง ให้รัน `pnpm lint` และ `pnpm build` (หรือ `tsc --noEmit`) เพื่อผ่านเงื่อนไขใน
   `@CLAUDE.md`
   ``

---

## Task Breakdown

### 1. Upgrade create meter record (Frontend)

- [ ] Target: `@app/meter-record/page.tsx`
- [ ] Use `useFormAction` hook from `react-hook-form`, `zod`,`zodResolver`, `useFormAction` from
  `@hooks/useFormAction.tsx`
- [ ] Call action when submit use function `meterRecordCreateAction` from
  `@server/meter/infrastructure/actions/meterRecordCreate.action.ts`

- [ ] Quality Gates check

### 2. Testing Implementation

- [ ] E2E Tests

- [ ] Quality Gates: รัน pnpm test ให้ผ่าน 100% ตามมาตรฐาน

---

## Execution Instructions

เมื่อเริ่มงาน ให้คุณพิมพ์ยืนยันว่า:
"ฉันได้อ่าน CLAUDE.md แล้ว และพร้อมจะเริ่ม Task ที่ 1 [Upgrade create meter record (Frontend)] ตาม Pattern ที่กำหนด"
