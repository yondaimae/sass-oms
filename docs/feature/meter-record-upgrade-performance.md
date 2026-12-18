# Task: Meter Record Upgrade Performance (Backend)

## Story

๊เพิ่มเงือนไขในการบันทึกข้อมูลมิเตอร์

1. ปรับการบันทึกข้อมูลมิเตอร์ให้สามารถบันทึกข้อมูลได้หลายรายการโดยการเรียกใช้ครั้งเดียว
2. การบันทีก `MeterReading.unitPrice` ให้ดึงค่าจาก `UtilitySetting.unitPrice`
3. การคำนวน `MeterReading.totalAmount` ให้ทำจากฝั่ง Backend
4. ทำแค่ในส่วน Backend `@server` เท่านั้น

## Execution Policy

1. **Analyze:** อ่านและทำความเข้าใจ Pattern การเขียนโค้ดจาก `@CLAUDE.md` ก่อนเริ่มงานทุกขั้นตอน
2. **Sequential Execution:** ทำตามลำดับ Task ด้านล่างทีละข้อ
3. **Wait for Approval:** หลังจากจบแต่ละ Task ให้ **"หยุด"** รอการยืนยันจากผู้ใช้ก่อนเริ่ม Task ถัดไปเสมอ
4. **Quality Gates:** ก่อนส่งงานทุกครั้ง ให้รัน `pnpm lint` และ `pnpm build` (หรือ `tsc --noEmit`) เพื่อผ่านเงื่อนไขใน
   `@CLAUDE.md`
   ``

---

## Task Breakdown

### 1. Upgrade createManyMeterRecord (Backend)

- [ ] Target: `@server/meter/domain/repositories/meterRecord.repository.ts`
- [ ] Create new method signature: `createManyMeterRecord`
- [ ] Target: `@server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts`
- [ ] Implement new method: `createManyMeterRecord` args MeterRecordEntity[] return Promise<void | null> use transaction
- [ ] Target: `@server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`
- [ ] injection dependencies: `UtilitySettingSettingRepository` from `server/meter/domain/contracts`
- [ ] Upgrade execute method:
    - [ ] change args: MeterRecordCommand[]
    - [ ] flow:
        - [ ] validate cutOffDay
          ```ts 
          const {cutOffDay} = await this.billingConfigRepository.findByWorkSpaceId(workSpaceId);
          const nowDay = new Date().getDate();
          const nowMonth = new Date().getMonth() + 1;
          const nowYear = new Date().getFullYear();
          if (cutOffDay > 0 && nowDay < cutOffDay) {
              throw new MeterRecordCutOffDayError();
          }
          ```
        - [ ] find roomExist by roomId and workspaceId condition find in roomId, workSpaceId ,deletedAt is null return
          roomIds[]
        - [ ] find utilitySetting by workspaceId
        - [ ] mapping roomIds,utilitySetting and process `totalAmount` with command
        - [ ] create MeterRecordEntity[]
        - [ ] save MeterRecordEntity[] use `createManyMeterRecord`

- [ ] Quality Gates check

### 2. Testing Implementation

- [ ] Unit Tests

- [ ] Integration Tests:

- [ ] E2E Tests

- [ ] Quality Gates: รัน pnpm test ให้ผ่าน 100% ตามมาตรฐาน

---

## Execution Instructions

เมื่อเริ่มงาน ให้คุณพิมพ์ยืนยันว่า:
"ฉันได้อ่าน CLAUDE.md แล้ว และพร้อมจะเริ่ม Task ที่ 1 [Upgrade createManyMeterRecord (Backend)] ตาม Pattern ที่กำหนด"
