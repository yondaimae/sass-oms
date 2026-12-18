# Task: Upgrade Meter Record Management

## Story

๊เพิ่มเงือนไขในการบันทึกข้อมูลมิเตอร์

1. ต้องตรวจสอบ `cutOffDay` จาก `BillingConfig` ว่าเริ่มตั้งแต่วันที่กำหนดหรือไม่ เช่น ถ้า `cutOffDay` เป็น 15
   ต้องตรวจสอบว่าวันที่ปัจจุบันอยู่ในช่วง 15–31 ของเดือนหรือไม่ (Backend)
2. ในหน้าการบันทึกมิเอตร์หากข้อมูล `MeterRecord` เป็นรายการแรกของ WorkSpace หรือค่ามิเตอร์จากเดือนที่แล้วเป็น 0
   จะต้องเปิดให้สามารถใส่ค่ามิเตอร์ก่อนหน้าได้ (Frontend)

## Execution Policy

1. **Analyze:** อ่านและทำความเข้าใจ Pattern การเขียนโค้ดจาก `@CLAUDE.md` ก่อนเริ่มงานทุกขั้นตอน
2. **Sequential Execution:** ทำตามลำดับ Task ด้านล่างทีละข้อ
3. **Wait for Approval:** หลังจากจบแต่ละ Task ให้ **"หยุด"** รอการยืนยันจากผู้ใช้ก่อนเริ่ม Task ถัดไปเสมอ
4. **Quality Gates:** ก่อนส่งงานทุกครั้ง ให้รัน `pnpm lint` และ `pnpm build` (หรือ `tsc --noEmit`) เพื่อผ่านเงื่อนไขใน
   `@CLAUDE.md`
   ``

---

## Task Breakdown

### 1. Create Meter Record (Backend)

- [x] Target: `@server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`
- [x] เพื่มเงื่อนไขการตรวจสอบ `cutOffDay` ที่ได้จาก `BillingConfig` เข้าตามเงื่อนไข nowDate>=`cutOffDay`หรืิอไม่
- [x] ใช้ injection dependency จาก `@server/meter/domain/contracts/billingConfig.repository.ts`
- [x] Update CLAUDE.md เพิ่มคำอธิบายการใช้ injection dependency จากการเรียกใช้ dependency จาก Domain เพื่อปรับสู่การเป็น
  Modular Monolith Architecture
- [x] Quality Gates check

### 2. List Meter Record (Frontend)

- [x] Target: `@app/meter-record/page.tsx`
- [x] เรียกใช้ Action: `@server/billing/infrastructure/actions/billingConfigRead.action.ts` เพื่อดึง `cutOff` Day
  มาตรวจสอบหาก `cutOffDay` หากงื่อนไข nowDate>=`cutOffDay` ไม่เป็นจริง ให้แสดงข้อความแจ้งเตือน
  `หากต้องการบันทึกข้อมูลมิเตอร์ให้แก้ไขที่ settings/billing-config` ทำเป็น link และ Disable input ทั้งหมดยกเว้นส่วน
  Filter
- [x] หาก List Meter Record เป็นรายการแรกของ WorkSpace หรือค่ามิเตอร์จากเดือนที่แล้วเป็น 0
  จะต้องเปิดให้สามารถใส่ค่ามิเตอร์ก่อนหน้าได้
- [x] Quality Gates check

### 3. Testing Implementation

- [x] Unit Tests: เขียน .spec.ts สำหรับ cutOffDay Logic ในระดับ Domain/Application

- [x] Integration Tests: เขียน .int-spec.ts เพื่อทดสอบการทำงานร่วมกับ Database/Repository

- [x] E2E Tests: เขียน .e2e-spec.ts เพื่อจำลอง User Scenario บนหน้าจอ

- [x] Quality Gates: รัน pnpm test ให้ผ่าน 100% ตามมาตรฐาน

---

## Execution Instructions

เมื่อเริ่มงาน ให้คุณพิมพ์ยืนยันว่า:
"ฉันได้อ่าน CLAUDE.md แล้ว และพร้อมจะเริ่ม Task ที่ 1 [Create Meter Record (Backend)] ตาม Pattern ที่กำหนด"
