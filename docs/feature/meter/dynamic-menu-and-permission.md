# Feature: Meter — Dynamic Menu + Role-Permission Enforcement (Phase 3)

> สถานะ: ✅ Implemented (2026-09-11) — ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` ครบ (1063 tests) — ยังไม่ได้รัน
> `prisma/seed-meter-phase3.ts` จริงกับ DB (user รันเอง)

## บริบท/ปัญหา

Phase 3 ของ roadmap `docs/feature/tenant/dynamic-menu-by-feature.md` — ทำ domain ถัดไปหลัง Dashboard (Phase 1)
และ Rooms (Phase 2, `docs/feature/rooms/dynamic-menu-and-permission.md`)

### สิ่งที่มีอยู่แล้ว (trace แล้ว)

- **ไม่มี `Feature` `meter_management` เลยในระบบ** (grep `prisma/schema/tenant.prisma` + `prisma/seed.ts` ไม่พบ) —
  ต่างจาก Rooms phase ที่ `room_management` มีอยู่แล้วตั้งแต่ก่อน ต้องสร้างใหม่ทั้งหมด (Feature, PlanFeature,
  Permission, RolePermission, Menu)
- 4 actions ใน `server/meter/infrastructure/actions/` (`meterRecordList`, `meterRecordCreate`,
  `meterRecordUpdate`, `meterRecordDelete`) **ใช้ `getAuthorizedActionContext()` ตาม convention ปัจจุบันอยู่แล้ว
  ทั้งหมด** (ไม่มี action ไหนใช้ pattern เก่าแบบที่ Rooms phase เจอ `roomList`/`roomCreate`) — ไม่มี
  `requiredPermission` ส่งเข้าไปเลยสักตัว เหมือนทุก domain ก่อนแก้
- **`meterRecordUpdateAction`/`meterRecordDeleteAction` ไม่มี UI component ไหนเรียกใช้เลย** (grep ทั้ง `app/`
  ไม่พบ) — มีแค่ `meterRecordCreateAction` ที่ `app/(dashboard)/(protected)/meter-record/page.tsx:222` เรียกผ่าน
  ปุ่ม "บันทึก" (`SaveActionBar`) เท่านั้น คอมเมนต์ในหน้านี้ (บรรทัด 111-112) บอกว่าการแก้ไขมิเตอร์หลังมี
  BillingCycle แล้วต้องผ่าน "Edit Invoice" บนหน้า Billing แทน — แปลว่า `change_meter`/`delete_meter` วันนี้
  **เป็นแค่ server-side guard ที่ยังไม่มีปุ่มใน UI ให้ gate** (ต่างจาก Rooms ที่มีปุ่ม แก้ไข/ลบ ชัดเจน)
- หน้า `/meter-record` เป็น spreadsheet-style bulk entry (กรอกเลขมิเตอร์ทุกห้องพร้อมกันแล้วกดบันทึกทีเดียว) ไม่ใช่
  list + add/edit/delete ทีละแถวแบบ Rooms — ปุ่มเดียวที่มีความหมายต้อง gate คือ "บันทึก" (`SaveActionBar`,
  ผูกกับ `meterRecordCreateAction`)
- เมนู "บันทึกมิเตอร์" (`components/dashboard/sidebar.tsx:69`) ยัง hardcode อยู่ใน `staticNavigation`

### การตัดสินใจที่ตกลงกันแล้ว/นำมาต่อจาก Rooms phase (ยังไม่ได้ถาม user ใหม่ — ใช้ convention เดิม)

1. Role matrix เดียวกับ Rooms: **`SUPER_ADMIN`/`OWNER`/`OPERATOR` เข้าถึงได้ทั้งหมด (view/add/change/delete),
   `USER` ไม่ได้เลย** — เหตุผลเดิม (staff ที่จดมิเตอร์เป็นงาน operation ที่ OPERATOR ควรทำได้อยู่แล้ว)
2. `meter_management` เพิ่มเข้า `PlanFeature` ของ**ทุกแผน** (`FreeTrial`/`Basic`/`Starter`/`Reference`) เหมือน
   `room_management` — เป็น core operation ไม่ใช่ feature ระดับ tier ที่ควร gate ด้วยแผน
3. ชุด permission ตาม convention เดิม: `view_meter`/`add_meter`/`change_meter`/`delete_meter`
   (`featureKey: 'meter_management'`)

**ถ้าไม่ตรงกับที่ user คิดไว้ บอกได้ก่อน implement — ใช้ default นี้เพราะ pattern เดิมจาก Rooms**

## แนวทางแก้ไข

### 1. Seed data

- `prisma/schema/tenant.prisma` ไม่ต้องแก้ (ไม่มี schema change ใหม่ — ใช้ column `Permission.featureKey` ที่มี
  อยู่แล้วจาก Phase 1)
- `prisma/seed.ts` (fresh-seed path): เพิ่ม `Feature` row `meter_management`, เพิ่มเข้า `PlanFeature` ทั้ง 4 แผน,
  เพิ่ม permission 4 ตัว, เพิ่ม `RolePermission` ให้ `SUPER_ADMIN`/`OWNER`/`OPERATOR`, เพิ่ม `Menu` row
  "บันทึกมิเตอร์" (`url: '/meter-record'`, `icon: 'gauge'`, `number: 3` ต่อจาก Rooms)
- `prisma/seed-meter-phase3.ts` (ใหม่ — idempotent script ตาม pattern
  `seed-dynamic-menu-phase1.ts`/`seed-rooms-phase2.ts`) สำหรับ apply เข้า DB ที่ seed ไปแล้วโดยไม่ต้อง reset

### 2. `components/dashboard/menuIcons.ts`

- เพิ่ม mapping `'gauge': Gauge` (icon เดียวกับที่ `staticNavigation` ใช้อยู่ตอนนี้)

### 3. `components/dashboard/sidebar.tsx`

- ตัดรายการ "บันทึกมิเตอร์" ออกจาก `staticNavigation`

### 4. `server/meter/infrastructure/actions/` — wire `requiredPermission`

- `meterRecordList.action.ts` → `'view_meter'`
- `meterRecordCreate.action.ts` → `'add_meter'`
- `meterRecordUpdate.action.ts` → `'change_meter'`
- `meterRecordDelete.action.ts` → `'delete_meter'`

> **[อัปเดต 2026-09-30]** `meterRecordUpdate.action.ts` และ `meterRecordDelete.action.ts` ถูกลบแล้ว (ไม่มี UI ใช้ และ
> update ข้าม billing lock/เชื่อยอดเงินจาก client ได้) — permission `change_meter`/`delete_meter` ยังอยู่ใน seed/DB แต่
> ไม่มี action ไหนตรวจแล้ว ดู `docs/fix/meter/meter-record-write-integrity.md`

(ทั้ง 4 action ใช้ `getAuthorizedActionContext()` อยู่แล้ว — แค่เพิ่ม argument ที่สอง ไม่ต้อง migrate pattern
เหมือน Rooms phase)

### 5. `app/(dashboard)/(protected)/meter-record/page.tsx`

- `useRequirePermission('view_meter')` ที่ต้นฟังก์ชัน (route guard เหมือน Rooms)
- `hasPermission('add_meter')` gate ปุ่ม "บันทึก" ใน `SaveActionBar` (prop `canSave` ที่มีอยู่แล้วบรรทัด 283 —
  เพิ่มเงื่อนไข `hasPermission('add_meter')` เข้าไปใน expression เดิม `!isSaving && filledCount > 0 &&
  isRecordAllowed`)
- **ไม่ gate อะไรเพิ่มสำหรับ `change_meter`/`delete_meter`** — ไม่มีปุ่มในหน้านี้ที่ผูกกับ action สองตัวนี้เลย
  (ตาม trace ข้างบน) การ gate ที่มีความหมายจริงต้องทำตอนแตะ `EditInvoiceDialog` บนหน้า Billing ซึ่งเป็นคนละ
  domain/phase — **นอกขอบเขตแผนนี้โดยตั้งใจ**

## Tests

เหมือน Rooms phase — mechanism (`MenuAccessService`, `AuthorizeOrchestrator`, `useRequirePermission`,
`hasPermission`) generic และมี test คลุมอยู่แล้ว ไม่มี business logic ใหม่ให้ unit test เพิ่ม

### Wiring/plumbing verification

- Code review ยืนยัน permission key ที่ส่งเข้า `getAuthorizedActionContext` ของแต่ละ action ตรงกับหัวข้อ 4
- **`app/(dashboard)/(protected)/meter-record/page.spec.tsx` (ใหม่)** — component test:
    - `it('redirects to /access-denied when the actor lacks view_meter')`
    - `it('disables the save button when the actor lacks add_meter, even with rooms filled')`

## Verification

1. `pnpm lint`
2. `pnpm build`
3. `pnpm test`
4. รัน `pnpm exec tsx prisma/seed-meter-phase3.ts`
5. Manual: role `OPERATOR` เข้า `/meter-record` กรอกเลขมิเตอร์บันทึกได้ปกติ — role `USER` พิมพ์ URL ตรงๆ ต้องเด้ง
   ไป `/access-denied`
