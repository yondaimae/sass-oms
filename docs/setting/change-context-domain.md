# Task: ย้าย Sub-domain ใน `server/settings/` ไปยัง Context ที่เหมาะสม

## Story

`server/settings/` ปัจจุบันรวม 6 sub-domain ไว้ด้วยกัน (adjustment, billing-config, common-expense,
room-subscription, special-charge, utility-setting) แต่จากการตรวจโค้ดจริงพบว่าเกือบทั้งหมด **ไม่ใช่ "settings" ในความหมาย
bounded-context** แต่เป็น input/ค่าตั้งต้นของ "การออกบิล" (billing) ที่ถูกจัดกลุ่มไว้ผิดที่ตั้งแต่แรก — ทำให้เกิดการ import
ข้าม domain แบบผิด pattern (bypass contract) อยู่หลายจุดแล้วในปัจจุบัน

เป้าหมายของเอกสารนี้คือสรุปหลักฐาน + แผนย้ายทีละ phase ก่อนลงมือแก้จริง (ตามที่ผู้ใช้ขอ — เอกสารนี้เป็น "แผน" ยังไม่ลงมือ
implement)

## หลักฐานที่พบ (Findings)

1. **Audit domain tag ที่เขียนไว้ในโค้ดเองแล้ว** — ทุก `.usecase.ts` ของ adjustment, common-expense,
   room-subscription, special-charge, utility-setting log ด้วย `domain: ErrorDomain.BILLING` ทั้งหมด (ดู
   `server/logger/errorDomain.ts` ที่มี `METER` และ `SETTINGS` ให้เลือกอยู่แล้ว แต่ผู้เขียนโค้ดเดิมเลือก `BILLING`) มีแค่
   `billing-config` เท่านั้นที่ log เป็น `ErrorDomain.SETTINGS`
2. **i18n error code namespace** — error class ทั้งหมดที่มีอยู่ (`UtilitySettingExistError`,
   `BillingConfigExistError`, `BillingConfigNotFoundError`) ใช้ code ขึ้นต้นด้วย `error.billing.*` ทั้งหมด (ไม่มี
   `error.settings.*` อยู่จริงในระบบเลย — grep ทั้ง repo ไม่เจอ)
3. **Prisma schema comment grouping** — ใน `prisma/schema.prisma` ผู้เขียน schema เองคอมเมนต์กำกับส่วน
   `CommonExpense / Adjustment / RoomSubscription / SpecialCharge` ไว้ว่า `// Billing` ชัดเจน ส่วน `BillingConfig` และ
   `UtilitySetting` อยู่ติดกับ `Room` ในหมวด core config
4. **Domain boundary violation ที่เกิดขึ้นแล้วในโค้ดจริง** — `server/billing/domain/services/billingCalculation.service.ts`
   ซึ่งควรเป็น pure domain service ไม่มี dependency กลับ import type `AdjustmentType` และ `CommonExpenseMethod`
   ตรงจาก `server/settings/domain/entities/...` (ข้าม domain โดยไม่ผ่าน contract ตามที่ CLAUDE.md กำหนดไว้)
5. **Repository ของ billing เข้าถึงตาราง settings ตรงๆ** — `billingCycle.prisma.repository.ts`
   (`fetchGenerationData*`) เรียก `this.client.commonExpense.findMany / roomSubscription.findMany /
   adjustment.findMany / specialCharge.findMany` ตรงๆ ผ่าน raw Prisma client ข้าม domain โดยไม่ผ่าน repository
   interface ของ settings เลย — เท่ากับ billing "เป็นเจ้าของ" ตารางเหล่านี้โดยพฤตินัยอยู่แล้ว
6. **Frontend ก็ import ข้าม domain ตรงอยู่แล้วเช่นกัน** — `app/billing/page.tsx` import
   `roomSubscriptionListAction` และ `billingConfigReadAction` จาก `server/settings/infrastructure/actions/` ตรงๆ
7. **`utility-setting`** consumer หลักคือ `server/meter/` ผ่าน contract `IUtilitySettingRepository` (ตาม pattern
   cross-domain DI ที่ถูกต้องอยู่แล้ว) — แต่ตัว usecase เองถูก tag เป็น `ErrorDomain.BILLING` และ error code
   `error.billing.utilitySettingExist` เช่นกัน ไม่ใช่ `METER`
8. **`billing-config`** consumer มี 2 ฝั่งคือ `server/billing/` (คำนวณช่วงบิล) และ `server/meter/` (guard ช่วงแก้ไข)
   ทั้งคู่เข้าถึงผ่าน contract (`IBillingConfigRepository`) ที่แต่ละ domain ประกาศเอง — implementation ปัจจุบันมาจาก
   settings แต่ error code ก็เป็น `error.billing.*`
9. Route หน้าเว็บ (`/settings/...`) เป็นแค่การจัดกลุ่มเมนู "ตั้งค่าระบบ" ฝั่ง UI (`components/dashboard/sidebar.tsx`)
   **ไม่ผูกกับโครงสร้าง backend domain** — ย้าย backend module ไม่กระทบ URL/เมนู

## สรุปคำแนะนำ

| Sub-domain (เดิมใน `server/settings/`) | ย้ายไปที่ | เหตุผลหลัก |
|---|---|---|
| `adjustment` | `server/billing/` | ErrorDomain.BILLING, ใช้เป็น input คำนวณ invoice เท่านั้น, schema comment `// Billing` |
| `room-subscription` | `server/billing/` | เช่นเดียวกับข้างต้น + billing UI import action ตรงอยู่แล้ว |
| `special-charge` | `server/billing/` | เช่นเดียวกับข้างต้น |
| `common-expense` | `server/billing/` | เช่นเดียวกับข้างต้น, ใช้ตรงใน `billingCalculation.service.ts` อยู่แล้ว |
| `utility-setting` | `server/billing/` | ErrorDomain.BILLING + error code `error.billing.*`; meter ใช้ผ่าน contract อยู่แล้วจึงไม่กระทบโครงสร้าง meter |
| `billing-config` | `server/billing/` | error code `error.billing.*`; เป็นค่าตั้งต้นของ "รอบบิล" โดยตรง (cutoff day); meter ใช้ผ่าน contract อยู่แล้ว |

**ผลลัพธ์:** หลังย้ายครบ `server/settings/` จะไม่เหลือ sub-domain ใดเลย → **ลบโฟลเดอร์ `server/settings/` ทิ้งทั้งหมด**
ไม่ต้องเก็บ domain เปล่าไว้ (ถ้าอนาคตมี setting ที่เป็น cross-cutting จริง เช่น notification preference,
ค่า timezone ของ workspace ฯลฯ ค่อยสร้าง domain `settings` ใหม่ตอนนั้น)

> หมายเหตุ: `/settings/information` (ข้อมูลหอพัก) ที่เห็นใน sidebar ไม่ได้อยู่ใน `server/settings/` อยู่แล้ว (คนละ
> backend module) จึงไม่อยู่ในสโคปของการย้ายนี้

## โครงสร้างเป้าหมายหลังย้าย

ย้ายทั้ง folder แบบ 1:1 เข้าไปใน `server/billing/` โดยคงชื่อไฟล์/คลาสเดิมทั้งหมด (ชื่อไม่ชนกับของเดิมใน billing):

```
server/billing/
├── di/
│   ├── adjustment.container.ts              (ย้ายมาเหมือนเดิม)
│   ├── billingConfig.container.ts
│   ├── commonExpense.container.ts
│   ├── roomSubscription.container.ts
│   ├── specialCharge.container.ts
│   └── utilitySetting.container.ts
├── domain/
│   ├── entities/{adjustment,billingConfig,commonExpense,roomSubscription,specialCharge,utilitySetting}.entity.ts
│   ├── repositories/{...}.repository.ts
│   └── errors/{billingConfig.errors.ts, utility.error.ts}
├── applications/
│   ├── dto/{adjustment,billingConfig,commonExpense,roomSubscription,specialCharge,utilitySetting}.dto.ts
│   └── <use-case-เดิมทั้งหมด>/
└── infrastructure/
    ├── prisma/{...}.prisma.repository.ts
    └── actions/{...}.action.ts   ⚠️ ดูหมายเหตุด้านล่างเรื่องชื่อโฟลเดอร์
```

⚠️ **สิ่งที่ต้องตัดสินใจก่อนย้าย:** `server/billing/infrastructure/` ปัจจุบันใช้ชื่อโฟลเดอร์ **`action/`** (เอกพจน์)
ต่างจาก standard ที่ CLAUDE.md กำหนดไว้ (`actions/` พหูพจน์) และต่างจาก `settings`, `rooms`, `meter` ที่ใช้ `actions/`
พหูพจน์ตรงตาม spec ทุก domain — ต้องเลือกอย่างใดอย่างหนึ่ง แนะนำให้ **rename `server/billing/infrastructure/action/` →
`actions/`** ให้ตรง CLAUDE.md แทนที่จะเอา action ใหม่ไปไว้ผิด pattern ซ้ำ (แก้ debt นี้ไปพร้อมกันในรอบเดียว)

## แผนการย้าย (แบ่งเป็น Phase เพื่อลด risk — แต่ละ phase ควร lint+build+test ผ่านก่อนไป phase ถัดไป)

### Phase 0 — เตรียมการ
- [ ] สร้าง branch แยกสำหรับงานนี้
- [ ] รัน `pnpm lint && pnpm build && pnpm test` เพื่อ baseline ว่าผ่านอยู่ก่อนแก้อะไร
- [ ] ตัดสินใจเรื่องชื่อโฟลเดอร์ `action` vs `actions` ใน `server/billing/infrastructure/` (ข้อเสนอ: rename เป็น
  `actions/` ทั้งหมดก่อนเริ่มย้ายไฟล์ใหม่เข้าไป)

### Phase 1 — ย้าย sub-domain ที่ risk ต่ำสุด (ไม่มี consumer นอก settings เดิม): `adjustment`, `special-charge`
- [ ] ย้ายไฟล์ทั้งชุด (entity, repository interface, dto, use-case ทุกตัว, prisma repository, action, di container)
  จาก `server/settings/...` → `server/billing/...` (ใช้ `git mv` เพื่อรักษา history)
- [ ] แก้ import path ภายในไฟล์ที่ย้าย จาก `@/server/settings/...` → `@/server/billing/...`
- [ ] แก้ import ฝั่ง frontend: `app/settings/adjustment/page.tsx`, `app/settings/special-charge/page.tsx`
- [ ] เช็คว่า `entityType`/audit message string ในไฟล์ usecase ไม่มี hardcode คำว่า "settings" หลงเหลือ
- [ ] `pnpm lint && pnpm build && pnpm test`

### Phase 2 — ย้าย `room-subscription`, `common-expense` (มี consumer ข้าม domain อยู่แล้วผ่าน raw prisma)
- [ ] ย้ายไฟล์ทั้งชุดเหมือน Phase 1
- [ ] แก้ import ฝั่ง frontend: `app/settings/room-subscription/page.tsx`, `app/settings/common-expenses/page.tsx`,
  และ `app/billing/page.tsx` (ที่ import `roomSubscriptionListAction`/`RoomSubscriptionCommand` ตรงจาก settings เดิม)
- [ ] `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` ไม่ต้องแก้ query (ยังใช้
  `this.client.commonExpense` / `roomSubscription` ผ่าน raw Prisma เหมือนเดิม — ตอนนี้ถูกต้องแล้วเพราะอยู่ domain
  เดียวกัน ตรงตาม pattern "Generation/Aggregation Repository" ใน CLAUDE.md)
- [ ] `pnpm lint && pnpm build && pnpm test`

### Phase 3 — ย้าย `utility-setting`
- [ ] ย้ายไฟล์ทั้งชุดเหมือนเดิม
- [ ] แก้ import ฝั่ง frontend: `app/settings/utility-rates/page.tsx`
- [ ] แก้ `server/meter/di/meterRecord.container.ts`: เปลี่ยน import `UtilitySettingPrismaRepository` จาก
  `@/server/settings/infrastructure/prisma/utilitySetting.prisma.repository` →
  `@/server/billing/infrastructure/prisma/utilitySetting.prisma.repository` (contract `IUtilitySettingRepository`
  ใน `server/meter/domain/contracts/` ไม่ต้องแก้ — เป็น interface อยู่แล้ว)
- [ ] `pnpm lint && pnpm build && pnpm test`

### Phase 4 — ย้าย `billing-config`
- [ ] ย้ายไฟล์ทั้งชุดเหมือนเดิม
- [ ] แก้ import ฝั่ง frontend: `app/settings/billing-config/page.tsx`, `app/billing/page.tsx`
  (`billingConfigReadAction`)
- [ ] แก้ `server/meter/di/meterRecord.container.ts`: เปลี่ยน import `BillingConfigPrismaRepository` →
  `@/server/billing/infrastructure/prisma/billingConfig.prisma.repository`
- [ ] แก้ `server/billing/di/*.container.ts` ที่เคย inject `BillingConfigPrismaRepository` จาก settings (ถ้ามี — เช่น
  ใน `invoice.container.ts` / `billing.container.ts` ที่ใช้ `IBillingConfigRepository` contract ของ billing เอง)
- [ ] `pnpm lint && pnpm build && pnpm test`

### Phase 5 — แก้ domain boundary violation ที่มีอยู่เดิม
- [ ] `server/billing/domain/services/billingCalculation.service.ts`: import `AdjustmentType`,
  `CommonExpenseMethod` จาก entity ภายใน `server/billing/domain/entities/` เอง (ตอนนี้ path เดียวกันแล้ว ไม่ใช่ cross
  domain อีกต่อไป — ยืนยันว่า type ที่ import ตรงกับที่ orchestrator อื่นๆ ใช้)
- [ ] Grep หา import ค้างที่ยังชี้ไป `@/server/settings/` ทั้ง repo ให้เหลือ 0 จุด ก่อนลบโฟลเดอร์

### Phase 6 — Cleanup
- [ ] ลบโฟลเดอร์ `server/settings/` ทั้งหมด (ต้องว่างสนิทแล้วจาก Phase 1-5)
- [ ] อัปเดตตัวอย่างใน `CLAUDE.md` หัวข้อ "Cross-Domain Dependency Injection" ที่อ้างอิง
  `BillingConfigPrismaRepository` จาก `server/settings/` ให้เป็น `server/billing/`
- [ ] Grep หาคำว่า `server/settings` ที่เหลือทั้ง repo (รวม docs, README) แล้วอัปเดต/ลบให้หมด

### Phase 7 — Verification (Quality Gates ตาม CLAUDE.md)
- [ ] `pnpm lint` ผ่านไม่มี error ใหม่
- [ ] `pnpm build` (`tsc` strict mode) ผ่าน
- [ ] `pnpm test` ผ่านทั้งหมด
- [ ] ทดสอบ manual ทุกหน้าใน sidebar "ตั้งค่าระบบ" (`/settings/adjustment`, `/settings/billing-config`,
  `/settings/utility-rates`, `/settings/common-expenses`, `/settings/room-subscription`, `/settings/special-charge`)
  ว่า list/create/update/delete ทำงานปกติ
- [ ] ทดสอบ manual `/billing` (generate/preview invoice) และ `/meter-record` (create meter record ที่ต้องอ่าน
  utility rate + billing config) ว่ายังคำนวณถูกต้องเหมือนเดิม

## Risk / สิ่งที่ต้องระวังเป็นพิเศษ

- **Server Actions (`'use server'`)**: การย้ายไฟล์เปลี่ยนแค่ module path ฝั่ง build-time, Next.js จะ generate action
  id ใหม่ตอน build ไม่กระทบ runtime แต่ต้องรัน build ใหม่เสมอหลังย้าย (ห้ามใช้ dev server cache เก่าเทียบผล)
  entities ที่มี relation `roomId` (adjustment, room-subscription, special-charge) — ตรวจว่า `server/rooms/` ไม่มี
  reverse-dependency กลับมาที่ entity เหล่านี้ (จาก grep เบื้องต้นไม่พบ)
- **Prisma schema ไม่ต้องแก้เลย** — ย้ายเฉพาะ code layer, ตาราง/relation ในฐานข้อมูลเดิมทั้งหมด ไม่มี migration ใหม่
- **ไม่มี `.spec.ts` อยู่เดิมเลยใน `server/settings/`** (coverage 0% ของทั้ง 6 sub-domain) — ไม่ใช่ blocker ของการย้าย
  แต่เป็นโอกาสเพิ่ม unit test ให้ orchestrator ระหว่างทางเพื่อให้เข้าเกณฑ์ 80% ตาม CLAUDE.md (แนะนำทำเป็นงานแยกหลังย้ายเสร็จ
  ไม่ควร block phase ไหนใน plan นี้)
- **โฟลเดอร์ `action` vs `actions` ใน billing** ต้องตัดสินใจก่อน Phase 1 (ดูหัวข้อโครงสร้างเป้าหมายด้านบน) ไม่งั้นจะย้าย
  ของใหม่ไปผิด pattern ซ้ำของเดิม
- **Route/เมนู UI ไม่ต้องแก้** — `/settings/*` ยังคงเป็น path เดิมทั้งหมด เปลี่ยนแค่ backend import path เท่านั้น

## ไฟล์ที่ต้องแก้ import path ฝั่ง Frontend (สรุปจาก grep วันที่เขียนเอกสารนี้)

- `app/settings/adjustment/page.tsx`
- `app/settings/utility-rates/page.tsx`
- `app/settings/room-subscription/page.tsx`
- `app/settings/special-charge/page.tsx`
- `app/settings/common-expenses/page.tsx`
- `app/settings/billing-config/page.tsx`
- `app/billing/page.tsx` (import `roomSubscriptionListAction`, `billingConfigReadAction` ตรงจาก settings เดิม)

## ไฟล์ที่ต้องแก้ import path ฝั่ง Server (สรุปจาก grep วันที่เขียนเอกสารนี้)

- `server/billing/di/invoice.container.ts`
- `server/billing/domain/services/billingCalculation.service.ts`
- `server/meter/di/meterRecord.container.ts`
