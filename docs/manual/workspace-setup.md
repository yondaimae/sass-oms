# ตั้งค่าก่อนเริ่มใช้งานหอพัก (Workspace Setup)

> สรุปจากโค้ดจริงบน branch `develop` ณ 2026-10-19 — ไฟล์อ้างอิงอยู่ในวงเล็บท้ายบรรทัด

## ภาพรวม

หอพักใหม่ทุกหอ (ทั้งหอแรกตอนสมัคร และหอที่เปิดเพิ่มทีหลัง) **ต้องตั้งค่าให้ครบ 6 ขั้นก่อน** ถึงจะใช้เมนูอื่นได้
ระหว่างนี้ระบบซ่อนแถบเมนู แสดงแค่หน้าตั้งค่าพร้อมรายการเช็คลิสต์ ถ้าพยายามเปิดหน้าอื่น (เช่น ห้องพัก ใบแจ้งหนี้)
ระบบจะพากลับไปหน้าตั้งค่าขั้นแรกที่ยังไม่ทำ
(`app/(dashboard)/(protected)/layout.tsx`, `app/(dashboard)/layout.tsx`, `components/settings/onboarding-shell.tsx`, `app/(dashboard)/settings/page.tsx`)

- เช็คลิสต์นับแยก **ต่อหอพัก** — เปิดหอใหม่ต้องตั้งค่าหอนั้นใหม่ทั้งหมด (`server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts`)
- ผู้ที่ตั้งค่าได้: เจ้าของ (OWNER), ผู้ดูแล (SUPER_ADMIN), เจ้าหน้าที่ (OPERATOR) — บทบาท USER ตั้งค่าไม่ได้ (`prisma/seed.ts`)
- ถ้าแผนหมดอายุ จะดูได้แต่บันทึกการตั้งค่าไม่ได้ จนกว่าจะต่ออายุ (`server/auth/applications/authorize/authorize.orchestrator.ts`)
  — วิธีซื้อ/ต่ออายุแผน ดู `docs/manual/user-manual.md` หัวข้อ 10

---

## 6 ขั้นที่ต้องทำ (เรียงตามลำดับที่ระบบพาไป)

ระบบถือว่าขั้นนั้น "เสร็จ" เมื่อมีข้อมูลอย่างน้อย 1 รายการตามเงื่อนไขในตาราง
(`server/billing/applications/dto/onboardingChecklist.dto.ts`, `components/settings/forced-setup-checklist.tsx`)

| # | ขั้น | หน้า | ถือว่าเสร็จเมื่อ |
|---|---|---|---|
| 1 | ข้อมูลหอพัก | `/settings/information` | เปลี่ยนชื่อหอจากค่าเริ่มต้น "Default" แล้ว (`server/tenant/applications/workspace-profile-complete-check/workSpaceProfileCompleteCheck.orchestrator.ts`) |
| 2 | ช่องทางการชำระเงิน | `/settings/payment-methods` | มีช่องทางรับเงินอย่างน้อย 1 ช่องทาง (`server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts`) |
| 3 | ค่าใช้จ่ายส่วนกลาง | `/settings/common-expenses` | มีรายการค่าส่วนกลางอย่างน้อย 1 รายการ (`server/billing/infrastructure/prisma/commonExpense.prisma.repository.ts`) |
| 4 | ค่าสาธารณูปโภค | `/settings/utility-rates` | มีอัตราค่าน้ำ **หรือ** ค่าไฟอย่างน้อย 1 อย่าง (`server/billing/infrastructure/prisma/utilitySetting.prisma.repository.ts`) |
| 5 | รอบบิล | `/settings/billing-config` | บันทึกการตั้งค่าใบแจ้งหนี้แล้ว (`server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts`) |
| 6 | สร้างห้องพัก | `/settings/rooms` | มีห้องอย่างน้อย 1 ห้อง (`server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts`) |

### ขั้น 1 — ข้อมูลหอพัก

- **ต้องกรอก:** ชื่อหอ อย่างน้อย 3 ตัวอักษร (ห้ามเป็น "Default") (`server/tenant/applications/dto/workSpace.dto.ts`)
- ไม่บังคับ: ที่อยู่, เบอร์มือถือ (ต้องขึ้นต้น 06/08/09 และมี 10 หลัก), เบอร์โทร, โลโก้ (`server/tenant/applications/dto/workSpace.dto.ts`)
- ข้อมูลนี้ใช้เป็นหัวกระดาษใบแจ้งหนี้ — แนะนำกรอกที่อยู่ เบอร์ และโลโก้ให้ครบ (`docs/feature/billing/billing-report-letterhead.md`)
- หอที่สร้างเพิ่มจากหน้า "พื้นที่ทำงาน" ตั้งชื่อตอนสร้างแล้ว ขั้นนี้จึงผ่านทันที (`components/workspace/manageForm.tsx`)

### ขั้น 2 — ช่องทางการชำระเงิน (ที่ผู้เช่าจะโอนให้หอ)

- เลือกได้ 2 แบบ สูงสุด 2 ช่องทางต่อหอ (`server/billing/applications/payment-method-create/paymentMethodCreate.orchestrator.ts`)
  - **พร้อมเพย์ QR:** ต้องมีชื่อที่แสดง + อัปโหลดรูป QR (`server/billing/applications/dto/paymentMethod.dto.ts`)
  - **โอนผ่านธนาคาร:** ต้องมีชื่อที่แสดง + ชื่อธนาคาร + เลขบัญชี (`server/billing/applications/dto/paymentMethod.dto.ts`)
- ช่องทางนี้พิมพ์ลงในใบแจ้งหนี้ — ถ้ากรอกเลขพร้อมเพย์ ใบแจ้งหนี้จะมี QR ที่ใส่ยอดเงินให้อัตโนมัติ (`app/(dashboard)/(protected)/billing/components/InvoicePrintSheet.tsx`)

### ขั้น 3 — ค่าใช้จ่ายส่วนกลาง

- **ต้องกรอก:** ชื่อรายการ (เช่น ค่าขยะ) + จำนวนเงิน **บาท ต่อห้อง ต่อเดือน** — ทุกห้องถูกเก็บยอดเท่ากัน (ตอนนี้รองรับแค่ "ต่อห้อง") (`server/billing/applications/dto/commonExpense.dto.ts`, `server/billing/domain/services/billingCalculation.service.ts`)
- หอที่ไม่มีค่าส่วนกลาง กด **"หอนี้ไม่เก็บค่าส่วนกลาง"** ได้เลย ขั้นนี้นับว่าเสร็จและบิลไม่มีบรรทัดค่าส่วนกลาง — ถ้าเพิ่มรายการภายหลัง จะเริ่มเก็บในรอบบิลถัดไป (`server/billing/applications/common-expense-not-collected-set/commonExpenseNotCollectedSet.orchestrator.ts`)
- รายการยอด 0 บาทไม่ขึ้นในบิล (`server/billing/domain/services/billingCalculation.service.ts`)

### ขั้น 4 — ค่าสาธารณูปโภค

- ตั้งราคาต่อหน่วยของค่าไฟและค่าน้ำ ราคาต้องไม่ต่ำกว่า 1 บาท/หน่วย (`server/billing/applications/dto/utilitySetting.dto.ts`)
- ระบบให้ผ่านขั้นนี้เมื่อตั้งแค่อย่างใดอย่างหนึ่ง (เผื่อหอที่เหมาค่าน้ำ) แต่จะ **ขึ้นคำเตือน** ว่ายังไม่ได้ตั้งอีกอย่าง เพราะหน้าจดมิเตอร์และการคิดบิลใช้อัตราของแต่ละประเภท (`app/(dashboard)/settings/utility-rates/components/UtilityRateCoverageWarning.tsx`)

### ขั้น 5 — รอบบิล

- **วันตัดรอบ:** วันที่ 25–31 ของเดือน (ค่าเริ่มต้น 25) (`server/billing/applications/dto/billingConfig.dto.ts`, `prisma/schema/billing.prisma`)
- **รูปแบบกระดาษใบแจ้งหนี้:** แนวตั้ง (ค่าเริ่มต้น) หรือแนวนอน (`prisma/schema/billing.prisma`)

### ขั้น 6 — สร้างห้องพัก

- ใช้ตัวช่วยสร้างหลายห้องพร้อมกัน: ระบุอาคาร → จำนวนชั้น → จำนวนห้องต่อชั้น (เว้นเลขห้องบางเลขได้ทั้งหอหรือรายชั้น) (`server/rooms/applications/dto/room.dto.ts`, `app/(dashboard)/settings/rooms/components/RoomBatchCreateForm.tsx`)
- ตั้งค่าเช่าได้หลายระดับราคา แล้วเลือกว่าห้องไหนใช้ราคาใด ค่าเช่าต้องมากกว่า 0 (`server/rooms/applications/dto/room.dto.ts`)
- ระบุห้องที่มีผู้เช่าอยู่แล้วได้เลย ห้องที่ไม่ได้เลือกจะเป็น "ว่าง" (`server/rooms/applications/dto/room.dto.ts`)
- จำนวนห้องรวมต้องไม่เกินที่แผนกำหนด: ทดลองใช้ไม่จำกัด / Basic 10 / Starter 20 / Growth 50 / Pro 100 ห้อง (`prisma/planCatalog.ts`, `server/tenant/applications/tenant-room-limit-check`)
- ตัวช่วยนี้ใช้ได้ **ครั้งเดียวตอนหอยังไม่มีห้อง** — มีห้องแล้วเพิ่มทีละห้องที่หน้า **ห้องพัก** (`/rooms`) และชื่อห้องในหอเดียวกันห้ามซ้ำ (`server/rooms/applications/room-batch-create/roomBatchCreate.orchestrator.ts`, `app/(dashboard)/settings/rooms/page.tsx`)

---

## หลังตั้งค่าครบ — ตั้งเพิ่มตามต้องการ (ไม่บังคับ)

| ตั้งค่า | หน้า | ใช้ทำอะไร |
|---|---|---|
| ค่าบริการเสริมรายเดือน | `/settings/room-subscription` | ค่าประจำต่อห้อง เช่น ที่จอดรถ อินเทอร์เน็ต (`components/room-subscription/form.tsx`) |
| ค่าใช้จ่ายพิเศษ | `/settings/special-charge` | ค่าครั้งเดียวของห้อง เช่น ทำกุญแจหาย (`components/special-charge/form.tsx`) |
| ส่วนลด/ส่วนเพิ่ม | `/settings/adjustment` | ลดหรือเพิ่มยอดของห้อง กำหนดเดือนเริ่ม-สิ้นสุดได้ (`components/adjustment/form.tsx`) |
| เจ้าหน้าที่ | `/users` | เชิญทีมงาน สูงสุด 3 คนต่อบัญชี (`app/(dashboard)/(protected)/users/users-page-client.tsx`, `prisma/seed.ts`) |

หลังตั้งค่าครบ ระบบจะเปิดทัวร์แนะนำการใช้งานครั้งแรก (`components/tour/tour-provider.tsx`)
แล้วขั้นต่อไปคือ **จดมิเตอร์** → **สร้างรอบบิล** → **ส่งใบแจ้งหนี้** ดู `docs/manual/user-manual.md` หัวข้อ 5 และ 7
