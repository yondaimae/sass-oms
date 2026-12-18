# Task: Billing config service Interface

## Story

ในฐานะ Admin ของ WorkSpace ระบบต้อง service สำหรับจัดการวันที่ตัดบิล

## Execution Policy

1. **Analyze:** อ่านและทำความเข้าใจ Pattern การเขียนโค้ดจาก `@CLAUDE.md` ก่อนเริ่มงานทุกขั้นตอน
2. **Sequential Execution:** ทำตามลำดับ Task ด้านล่างทีละข้อ
3. **Wait for Approval:** หลังจากจบแต่ละ Task ให้ **"หยุด"** รอการยืนยันจากผู้ใช้ก่อนเริ่ม Task ถัดไปเสมอ
4. **Quality Gates:** ก่อนส่งงานทุกครั้ง ให้รัน `pnpm lint` และ `pnpm build` (หรือ `tsc --noEmit`) เพื่อผ่านเงื่อนไขใน
   `@CLAUDE.md`
   ``

---

## Task Breakdown

### 1. Prepare BillingConfig Service

- [ ] อ่านโครงสร้าง Schema ของ `BillingConfig` ตามนี้

```prisma
model BillingConfig {
  id          String     @id @default(uuid())
  workspaceId String     @unique
  workspace   WorkSpaces @relation(fields: [workspaceId], references: [id])
  cutoffDay   Int        @default(25)
  createdAt   DateTime   @default(now())
  updatedAt   DateTime   @updatedAt
  deletedAt   DateTime?  
}
```

- [ ] สร้าง dto สำหรับ `BillingConfig` ไว้ใน
  `@server/billing/applications/dto/billingConfig.dto.ts` รองรับการ validate ด้วย zod และการใช้งาน list, create,
  update, softDelete,
- [ ] สร้าง domain entity สำหรับ `BillingConfig` ไว้ใน `@server/billing/domain/entities/billingConfig.entity.ts`
- [ ] สร้าง domain repository สำหรับ `BillingConfig` ไว้ใน
  `@server/billing/domain/repositories/billingConfig.repository.ts` ให้ชื่อ interface `IBillingConfigRepository` ประกาศ
  Method Signature สำหรับ list, create, update, softDelete,
- [ ] สร้าง domain errors สำหรับ `BillingConfig` ไว้ใน
  `@server/billing/domain/errors/billingConfig.errors.ts`
- [ ] สร้าง infrastructure prisma สำหรับ `BillingConfig` ไว้ใน
  `@server/billing/infrastructure/prisma/billingConfig.prisma.ts` ต้่อง implement ตาม `IBillingConfigRepository`
  และสร้าง
  Method สำหรับ list, create, update, softDelete, toDomain, toPersistence
- [ ] Quality Gates check

### 2. Create All Services

- [ ] สร้าง `BillingConfigListOrchestrator` ไว้ใน
  `@app/settings/applications/billing-config/billingConfigList.orchestrator.ts`
- [ ] สร้าง `BillingConfigListUseCase` ไว้ใน
  `@app/settings/applications/billing-config/billingConfigList.usecase.ts`
- [ ] สร้าง `BillingConfigCreateOrchestrator` ไว้ใน
  `@app/settings/applications/billing-config/billingConfigCreate.orchestrator.ts`
- [ ] สร้าง `BillingConfigCreateUseCase` ไว้ใน
  `@app/settings/applications/billing-config/billingConfigCreate.usecase.ts`
- [ ] สร้าง `BillingConfigUpdateOrchestrator` ไว้ใน
  `@app/settings/applications/billing-config/billingConfigUpdate.orchestrator.ts`
- [ ] สร้าง `BillingConfigUpdateUseCase` ไว้ใน
  `@app/settings/applications/billing-config/billingConfigUpdate.usecase.ts`
    - [ ] สร้าง `BillingConfigDeleteOrchestrator` ไว้ใน
      `@app/settings/applications/billing-config/billingConfigDelete.orchestrator.ts`
- [ ] สร้าง `BillingConfigDeleteUseCase` ไว้ใน
  `@app/settings/applications/billing-config/billingConfigDelete.usecase.ts`
- [ ] Quality Gates check

### 3. Create di container all services

- [ ] สร้าง `BillingConfigContainer` ไว้ใน `@app/settings/di/billingConfig.container.ts` เพื่อเรียกใช้งาน BillingConfig
  Services และ return `billingConfigListUseCase`, `billingConfigCreateUseCase`, `billingConfigUpdateUseCase`,
  `BillingConfigDeleteUseCase`
- [ ] Quality Gates check

### 4. Create infrastructure actions for BillingConfig

- [ ] สร้าง `billingConfigListAction` ไว้ใน `@server/billing/infrastructure/actions/billingConfigList.action.ts`
- [ ] สร้าง `billingConfigCreateAction` ไว้ใน `@server/billing/infrastructure/actions/billingConfigCreate.action.ts`
- [ ] สร้าง `billingConfigUpdateAction` ไว้ใน `@server/billing/infrastructure/actions/billingConfigUpdate.action.ts`
- [ ] สร้าง `billingConfigDeleteAction` ไว้ใน `@server/billing/infrastructure/actions/billingConfigDelete.action.ts`
- [ ] Quality Gates check

---

## Execution Instructions

เมื่อเริ่มงาน ให้คุณพิมพ์ยืนยันว่า:
"ฉันได้อ่าน CLAUDE.md แล้ว และพร้อมจะเริ่ม Task ที่ 1 [Prepare BillingConfig Service] ตาม Pattern ที่กำหนด"
