# Feature: Settings — Dynamic Menu + Role-Permission Enforcement (Phase 5)

> สถานะ: ✅ Implemented (2026-09-12) — ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` ครบ (1067 tests) — ยังไม่ได้รัน
> `prisma/seed-settings-phase5.ts` จริงกับ DB (user รันเอง)

## บริบท/ปัญหา

Phase 5 ของ roadmap `docs/feature/tenant/dynamic-menu-by-feature.md` — ทำ domain ถัดไปหลัง Dashboard/Rooms/
Meter/Billing เป็น **phase ใหญ่ที่สุดเท่าที่เคยทำ** (31 actions ข้าม 8 sub-domain) เพราะเมนู "ตั้งค่าระบบ" เป็น
menu group ที่รวบรวมหน้า config ของแทบทุก domain เข้าด้วยกัน

### สิ่งที่ trace แล้ว

1. **`Feature` `setting_management` มีอยู่แล้ว** (seed ตั้งแต่ Dashboard phase, อยู่ใน `PlanFeature` ครบทั้ง 4
   แผนแล้ว) — phase นี้ **ไม่ต้องแก้ Feature/PlanFeature เลย** ต่างจาก Meter/Billing ที่ต้องสร้าง Feature ใหม่
2. **เมนู "ตั้งค่าระบบ" มี 9 children** (`components/dashboard/sidebar.tsx` → `settingsChildren`) ครอบคลุม
   8 sub-domain: `workSpaces` (ข้อมูลหอพัก), `rooms` (สร้างห้องพัก — ใช้ `roomBatchCreateAction` ที่ gate
   `'add_room'` ไว้แล้วจาก Rooms phase), และ 6 sub-domain ย่อยใน `server/billing` (billingConfig,
   utilitySetting, commonExpense, roomSubscription, specialCharge, adjustment) ที่ถูก**ยกไว้ตอน Billing phase
   โดยตั้งใจ** เพราะไม่ได้ผูกกับเมนู "ใบแจ้งหนี้"
3. **`/settings/plan` และ `/settings/profile`, `/settings/security` ไม่อยู่ใน scope นี้** — `plan` เข้าถึงผ่าน
   sidebar footer CTA แยก (ไม่ใช่ `Menu` table, มี known follow-up `canPurchasePlan` ค้างอยู่แล้วจาก
   permission-aware-ui phase) ส่วน `profile`/`security` เป็น personal account settings เข้าถึงผ่าน TopBar avatar
   dropdown (`app/(dashboard)/settings/(account)/`) ไม่เกี่ยวกับ "ตั้งค่าระบบ" เลยตามคอมเมนต์เดิมในโค้ด
4. **22 ใน 31 action ยังใช้ pattern เก่า** (`getRequestMeta()`+`cookies()`+`getSupabaseServer()`+
   `authorizedHelper()` แยกกัน) ต้อง migrate เป็น `getAuthorizedActionContext()` ไปพร้อมกับใส่
   `requiredPermission` (เหมือนที่ Rooms phase ทำกับ `roomList`/`roomCreate` แต่คราวนี้มากกว่ามาก) — อีก 9
   action ใช้ `getAuthorizedActionContext()` อยู่แล้ว (`paymentMethod*` ทั้ง 4, `roomSubscriptionGroup*` ทั้ง 2,
   `billingConfigDelete`, `commonExpenseDelete`, `roomBatchCreate` — ตัวหลังนี้ gate แล้วจาก Rooms phase ไม่ต้อง
   แตะซ้ำ) เหลือแค่เพิ่ม argument
5. **4 action เป็น dead code วันนี้** (ไม่มี UI caller เลย, grep ทั้ง repo แล้ว) — `billingConfigDeleteAction`,
   `roomSubscriptionCreateAction`, `roomSubscriptionUpdateAction`, `roomSubscriptionDeleteAction` (หน้า
   room-subscription จัดการผ่าน "group" actions เท่านั้น ไม่ใช่ individual CRUD) — gate ไว้ล่วงหน้าเหมือนที่ทำกับ
   `roomCreateAction` ใน Rooms phase
6. **`workSpaceProfileUpdateAction`** (`server/workSpaces`) ก็ยังใช้ pattern เก่าเหมือนกัน แม้จะคนละ domain กับ
   billing — อยู่ใน scope นี้เพราะเป็น action เดียวที่หน้า "ข้อมูลหอพัก" (`/settings/information`) เรียก
7. **`storageUploadAction`** (ใช้ใน `/settings/information` สำหรับอัปโหลดโลโก้) เป็น action กลางที่ใช้ร่วมกับหน้า
   plan-purchase และ billing slip upload ด้วย (`grep` ยืนยัน 3 จุดที่ import) — **ไม่ gate** เหตุผลเดียวกับ 3
   action ที่ยกเว้นใน Billing phase (shared action, gate จะกระทบหน้าอื่นที่ permission requirement หลวมกว่า)
8. **ไม่มี layout เดียวที่ครอบแค่ 9 หน้านี้พอดี** — `app/(dashboard)/settings/layout.tsx` ครอบทั้ง `/settings/*`
   รวม `plan`/`profile`/`security` ด้วย (ใช้แสดง `ForcedSetupChecklist` เท่านั้น ไม่ใช่ permission guard) จะ
   เพิ่ม `useRequirePermission('view_setting')` ที่นี่ไม่ได้เพราะจะไป gate หน้า personal account ที่ทุก role
   ควรเข้าได้เสมอ — **ต้องเรียก `useRequirePermission('view_setting')` แยกทีละหน้า (9 จุด)** เหมือน pattern เดิม
   ของ Rooms/Meter ไม่ใช่แบบ shared layout ของ Billing (Billing มีแค่ 3 หน้าที่เป็น sibling กันพอดีใน route
   group เดียว จึงทำ layout ได้ — Settings ไม่มี route group ที่ตรงกับ 9 หน้านี้พอดี การสร้าง route group ใหม่
   ต้องย้ายโฟลเดอร์ ซึ่งเสี่ยงเกินไปสำหรับ scope นี้)

### Role matrix — ใช้ default เดิมจาก Rooms/Meter/Billing โดยไม่ถามใหม่

`SUPER_ADMIN`/`OWNER`/`OPERATOR` ได้ทั้ง 4 permission, `USER` ไม่ได้เลย

### Permission mapping (31 actions → 4 permissions)

| Permission | Actions |
|---|---|
| `view_setting` | `billingConfigListAction`, `utilitySettingListAction`, `commonExpenseListAction`, `roomSubscriptionListAction`, `specialChargeListAction`, `adjustmentListAction`, `paymentMethodListAction` |
| `add_setting` | `billingConfigCreateAction`, `utilitySettingCreateAction`, `commonExpenseCreateAction`, `roomSubscriptionCreateAction`†, `roomSubscriptionGroupCreateAction`, `specialChargeCreateAction`, `adjustmentCreateAction`, `paymentMethodCreateAction` |
| `change_setting` | `billingConfigUpdateAction`, `utilitySettingUpdateAction`, `commonExpenseUpdateAction`, `roomSubscriptionUpdateAction`†, `roomSubscriptionGroupUpdateAction`, `specialChargeUpdateAction`, `adjustmentUpdateAction`, `paymentMethodUpdateAction`, `workSpaceProfileUpdateAction` |
| `delete_setting` | `billingConfigDeleteAction`†, `utilitySettingDeleteAction`, `commonExpenseDeleteAction`, `roomSubscriptionDeleteAction`†, `specialChargeDeleteAction`, `adjustmentDeleteAction`, `paymentMethodDeleteAction` |
| *(ไม่ gate)* | `storageUploadAction` — เหตุผลข้อ 7 ด้านบน |

† = ไม่มี UI caller วันนี้ (dead code, gate ไว้ล่วงหน้า)

`roomBatchCreateAction` (ใช้ในหน้า `/settings/rooms`) **ไม่อยู่ในตารางนี้** — gate แล้วด้วย `'add_room'` จาก
Rooms phase ไม่ต้องแก้เพิ่ม (permission ของ action คนละเรื่องกับ permission ของหน้า — ดูหัวข้อ 4 ในแนวทางแก้ไข)

## แนวทางแก้ไข

### 1. Seed data

- **ไม่ต้องแก้ `Feature`/`PlanFeature`** (มีอยู่แล้วครบ)
- Permission ใหม่ 4 ตัว (`view_setting`/`add_setting`/`change_setting`/`delete_setting`,
  `featureKey: 'setting_management'`), `RolePermission` ให้ `SUPER_ADMIN`/`OWNER`/`OPERATOR`
- `Menu`: 2 ขั้นตอนเหมือน Billing phase — สร้าง parent "ตั้งค่าระบบ" (`icon: 'settings'`, `number: 5` ต่อจาก
  Billing) ก่อน แล้ว `createMany` 9 children ด้วย `parentId` = id ของ parent, เรียง `number: 1-9` ตามลำดับเดิม
  ใน `settingsChildren` (title/url/icon ตรงกับของเดิมทุกตัว ไม่เปลี่ยน UX)
- `prisma/seed-settings-phase5.ts` (ใหม่ — idempotent, pattern เดิมจาก Billing phase สำหรับหา parent/children)

### 2. `components/dashboard/menuIcons.ts`

- เพิ่ม `'bed-double': BedDouble`, `'zap': Zap`, `'dollar-sign': DollarSign`,
  `'calendar-days': CalendarDays`, `'credit-card': CreditCard`, `'badge-percent': BadgePercent`,
  `'qr-code': QrCode`, `'settings': SettingsIcon` (parent icon, ตั้งชื่อ import แยกจาก `resolveMenuIcon`'s
  `Settings` ที่มีอยู่แล้วใน `sidebar.tsx` เพื่อไม่ชนกัน) — `DoorOpen`/`Receipt` มีอยู่แล้ว

### 3. `components/dashboard/sidebar.tsx`

- ตัด `settingsChildren` และรายการ "ตั้งค่าระบบ" ออกจาก `staticNavigation` ทั้งก้อน — มาจาก `Menu` table แทน
  (parent + 9 children ผ่าน `toNavItem()`) — **`staticNavigation` เหลือแค่ "คู่มือการใช้งาน" อย่างเดียว** หลัง
  phase นี้ (ทุกเมนูอื่น migrate ครบตาม roadmap แล้ว ยกเว้น Staff ที่ยัง comment ไว้)

### 4. `server/billing`, `server/workSpaces` — migrate + wire `requiredPermission`

- 22 action ที่ยังใช้ pattern เก่า: แก้ import (`getRequestMeta`/`cookies`/`getSupabaseServer`/
  `authorizedHelper` → `getAuthorizedActionContext`) และรวม 4 บรรทัดเป็น 1 บรรทัดพร้อมใส่ permission ตาม
  ตาราง mapping ข้างบน (เหมือน `roomList.action.ts`/`roomCreate.action.ts` ใน Rooms phase)
- 9 action ที่ใช้ `getAuthorizedActionContext()` อยู่แล้ว: เพิ่ม argument ที่สองตามตาราง

### 5. Route guard — `app/(dashboard)/settings/<page>/page.tsx` × 9 หน้า

เพิ่ม `useRequirePermission('view_setting')` ที่ต้นฟังก์ชันของแต่ละหน้า (`information`, `rooms`,
`billing-config`, `utility-rates`, `common-expenses`, `room-subscription`, `special-charge`, `adjustment`,
`payment-methods`) — **ไม่ทำที่ layout** ตามเหตุผลข้อ 8 ด้านบน

**นอกขอบเขตแผนนี้โดยตั้งใจ**: button-level permission-aware UI (ซ่อน/disable ปุ่มเพิ่ม/แก้ไข/ลบใน 9 หน้านี้) —
ตามด้วย follow-up แยกเหมือน Rooms/Billing

## Tests

Mechanism เดิมมี test คลุมอยู่แล้ว (generic) — ไม่มี business logic ใหม่ให้ unit test เพิ่ม

### Wiring/plumbing verification

- Code review ยืนยัน permission key ที่ส่งเข้า `getAuthorizedActionContext` ของแต่ละ action ตรงกับตารางข้อ 4
- **9 หน้า** เพิ่มเคสใน `page.spec.tsx` ที่มีอยู่แล้ว (หรือสร้างใหม่ถ้ายังไม่มี) ตาม pattern
  `useRequirePermission.spec.tsx`:
    - `it('redirects to /access-denied when the actor lacks view_setting')`
- **`components/dashboard/sidebar.spec.tsx`** — เพิ่มเคสยืนยันว่า parent "ตั้งค่าระบบ" + 9 children render
  ถูกต้องผ่าน `MenuTreeNode` (แทนที่ hardcode `settingsChildren` เดิมที่ spec ใช้ทดสอบ auto-expand)

## Verification

1. `pnpm lint`
2. `pnpm build`
3. `pnpm test`
4. รัน `pnpm exec tsx prisma/seed-settings-phase5.ts`
5. Manual: เมนู "ตั้งค่าระบบ" โผล่พร้อม 9 children เรียงลำดับเดิมสำหรับ `OWNER`/`OPERATOR` — role `USER` พิมพ์
   URL ทั้ง 9 หน้าตรงๆ ต้องเด้งไป `/access-denied` — เช็คว่าหน้า `/settings/plan`, `/settings/profile`,
   `/settings/security` ยังเข้าได้ปกติทุก role (ยืนยันว่าไม่ได้ gate เกินขอบเขต)
