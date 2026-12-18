# Feature: Permission-Aware UI — ซ่อน/แสดงปุ่มตาม Permission ของ role (เริ่มที่ Rooms)

> สถานะ: ✅ Implemented (2026-09-11) — ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` ครบ (1053 tests) — เพิ่ม
> `hasPermission()` helper เข้า context ตั้งแต่รอบนี้เลยตามที่คุยกัน (ดูหัวข้อ 3) เพราะ `user_management`/
> `meter_management` ฯลฯ จะใช้ pattern เดียวกันต่อ — พบว่า `OnboardingShell` ก็ใช้
> `DashboardProfileProvider` ด้วย (ไม่ได้ระบุไว้ในแผนเดิม) เลย thread `permissions` ผ่านไปด้วยเช่นกัน

## บริบท/ปัญหา

จนถึงตอนนี้ role-permission ถูกใช้แค่ 2 ที่: (1) gate ที่ menu visibility (`MenuAccessService`, ดู
`docs/feature/tenant/dynamic-menu-by-feature.md`) และ (2) gate ที่ server action layer ตรงๆ ผ่าน
`getAuthorizedActionContext(traceId, requiredPermission)` (ดู `docs/feature/rooms/dynamic-menu-and-permission.md`
ที่เพิ่งทำ `add_room`/`change_room`/`delete_room`/`view_room` ไป) — **ทั้งสองที่นี้ enforcement จริงอยู่แล้ว**

สิ่งที่ยังไม่มี: **UI ไม่รู้เลยว่า actor ปัจจุบันมี permission อะไรบ้าง** — ปุ่ม "เพิ่มห้องใหม่"
(`app/(dashboard)/(protected)/rooms/page.tsx:276-283`) โผล่ให้ทุกคนที่เข้าหน้า `/rooms` ได้เห็นเสมอ (ทั้งที่
วันนี้ role ที่เข้าหน้านี้ได้มีแค่ `OWNER`/`OPERATOR`/`SUPER_ADMIN` ซึ่งมี `add_room` เท่ากันหมดอยู่แล้ว แต่ถ้า
role matrix เปลี่ยนในอนาคต — เช่น `OPERATOR` ดูได้แต่แก้ไม่ได้ — ปุ่มจะไม่ sync กับสิทธิ์จริงเลยจนกว่าจะมีกลไกนี้)

**ย้ำ: นี่คือ UX polish ไม่ใช่ security boundary ใหม่** — การซ่อนปุ่มไม่ได้แทนที่ `requiredPermission` ที่
server action layer เลย (ยังคง enforce จริงเหมือนเดิม ต่อให้ user เปิด dev tools ยิง action ตรงๆ ก็โดนบล็อกอยู่ดี)
เป้าหมายแค่ไม่ให้ UI โชว์ปุ่มที่กดไปแล้วจะโดน `PermissionDeniedError` เท่านั้น

### สิ่งที่มีอยู่แล้วและนำมาต่อยอดได้

- `IPermissionRepository.findFeatureKeysByRoleId(roleId)` (`server/users/domain/repositories/permission.repository.ts`)
  มีอยู่แล้ว แต่คืนแค่ **featureKey ที่ dedupe แล้ว** (ใช้สำหรับ menu visibility เท่านั้น) ไม่ใช่ permission key ดิบ
  ที่ UI ต้องการ (เช่น `add_room` ตรงๆ)
- `getAuthorizedActionContext()` resolve `roleId` ของ actor ให้แล้วตั้งแต่ Dashboard phase
  (`server/share/libs/actionContext.ts`) — ใช้ต่อได้เลยไม่ต้อง resolve membership ซ้ำ
- `app/(dashboard)/layout.tsx` เป็น async server component ที่ทำ
  `Promise.all([profileReadAction, workSpaceProfileReadAction, onboardingChecklistReadAction, menuListAction])`
  อยู่แล้ว แล้วส่งผ่าน props ให้ `DashboardShell` — เพิ่ม action ที่ 5 เข้าไปในชุดเดียวกันได้เลย (pattern เดียวกับ
  ที่ user แนะนำ)
- `DashboardProfileProvider`/`useDashboardProfile()` (`components/dashboard/dashboard-profile-context.tsx`) เป็น
  context ที่ broadcast `profile`/`workSpace`/`checklist` ให้ทุกหน้าใต้ `app/(dashboard)/` อยู่แล้ว — จุดที่ถูกที่สุด
  ที่จะเพิ่ม `permissions` เข้าไปด้วย แทนที่จะสร้าง context ใหม่แยกต่างหาก

## แนวทางแก้ไข

### 1. `server/users` — เพิ่ม read path สำหรับ permission key ดิบของ role

- `domain/repositories/permission.repository.ts`: เพิ่ม method ใหม่ใน `IPermissionRepository`:
  `findKeysByRoleId(roleId: string): Promise<string[]>` (คนละ method กับ `findFeatureKeysByRoleId` ที่มีอยู่แล้ว
  — ตัวนี้คืน permission key ดิบทุกตัวที่ role มี ไม่ dedupe ตาม feature)
- `infrastructure/prisma/permission.prisma.repository.ts`: implement — query `rolePermission.findMany` ตรงๆ
  (`where: {roleId, deletedAt: null, permission: {deletedAt: null}}`, `select: {permissionKey: true}`) แล้ว
  map เป็น `string[]`
- `applications/permission-list/permissionList.orchestrator.ts` + `.usecase.ts` (ใหม่) — thin wrapper รอบ
  `IPermissionRepository.findKeysByRoleId` — **ไม่เขียน `logAuditSuccess`** เหมือน `menuList`/
  `rolePermissionFindFeatureKeys` (ถูกเรียกทุกครั้งที่โหลดหน้า ไม่ใช่ mutation) เขียนเฉพาะตอน fail
- `infrastructure/actions/permissionList.action.ts` (ใหม่) — `'use server'`, `getAuthorizedActionContext(traceId)`
  (ไม่มี `requiredPermission` — actor ดู permission ของตัวเองได้เสมอ ไม่ใช่ capability ที่ต้อง gate)
- `di/user.container.ts`: ต่อสาย `permissionListUseCase` ด้วย `PermissionPrismaRepository` ตรงๆ (ไม่ใช่
  cross-domain เพราะผู้เรียกคือ `app/(dashboard)/layout.tsx` ไม่ใช่ orchestrator ของ domain อื่น — ไม่ต้องผ่าน
  Public Service pattern)

### 2. `app/(dashboard)/layout.tsx`

- เพิ่ม `permissionListAction()` เข้า `Promise.all` เดิม (คู่กับ `menuListAction()`)
- Error → fail-open เป็น `[]` เหมือน `checklist`/`menuItems` (permission list พังไม่ควรทำทั้งหน้า error —
  ผลคือปุ่มที่ gate ไว้จะถูกซ่อนหมดชั่วคราว ซึ่งเป็นค่า default ที่ปลอดภัยอยู่แล้ว)
- ส่ง `permissions` เข้า `DashboardShell` เป็น prop ใหม่

### 3. `components/dashboard/dashboard-profile-context.tsx`

**แก้ไขหลังคุยกับ user (2026-09-11): เพิ่ม helper `hasPermission()` เข้า context เลยตั้งแต่รอบนี้** — เดิมตั้งใจ
ไม่ทำเพราะมีจุดใช้แค่ที่เดียว (กัน premature abstraction) แต่ user ยืนยันว่า phase ถัดไป (`user_management`,
`meter_management`, ฯลฯ) จะใช้ pattern เดียวกันแน่ๆ จึงคุ้มที่จะทำ helper ให้เรียบร้อยตั้งแต่ตอนนี้ ทุกหน้าถัดไป
เรียก `hasPermission('add_room')` แทนการเขียน `permissions.includes(...)` กระจายเอง:

- เพิ่ม `permissions: string[]` และ `hasPermission: (key: string) => boolean` เข้า
  `DashboardProfileContextValue`, `DashboardProfileProviderProps`
- `DashboardProfileProvider`: `hasPermission` สร้างจาก `permissions.includes(key)` ภายใน `useMemo` เดียวกัน
  (deps ยังคงเป็น `[profile, workSpace, checklist, permissions]` — `hasPermission` เป็น pure function ของ
  `permissions` เท่านั้น ไม่ต้องเพิ่ม dep ใหม่)

### 4. `components/dashboard/dashboard-shell.tsx` และ `components/settings/onboarding-shell.tsx`

**พบระหว่าง implement: `OnboardingShell` ก็ใช้ `DashboardProfileProvider` ด้วย** (ไม่ได้ trace ไว้ในแผนเดิม —
คอมเมนต์ในโค้ดบอกว่าหน้า settings ที่ไม่ required เช่น `/settings/information` ยังเรียก `useDashboardProfile()`
ระหว่างช่วง onboarding) — ต้อง thread `permissions` prop ผ่านทั้งสอง shell ไม่ใช่แค่ `DashboardShell`:

- `dashboard-shell.tsx` และ `onboarding-shell.tsx` — รับ prop `permissions: string[]` เพิ่ม ส่งต่อให้
  `DashboardProfileProvider` ทั้งคู่
- `app/(dashboard)/layout.tsx` — ส่ง `permissions` ให้ทั้ง `<DashboardShell>` และ `<OnboardingShell>`

### 5. `app/(dashboard)/(protected)/rooms/page.tsx`

- `const {hasPermission} = useDashboardProfile()`
- ปุ่ม "เพิ่มห้องใหม่" (บรรทัด 276-283) — แสดงเมื่อ `hasPermission('add_room')` เท่านั้น
- `DropdownMenuItem` "แก้ไข" (ทั้ง `RoomCard` มือถือ บรรทัด 163-166 และตาราง desktop บรรทัด 454-459) — แสดงเมื่อ
  `hasPermission('change_room')`
- `DropdownMenuItem` "ลบ" (ทั้งสองที่ บรรทัด 168-174 และ 464-473) — แสดงเมื่อ `hasPermission('delete_room')`
- ถ้าไม่มีทั้ง `change_room` และ `delete_room` เลย → ไม่ต้อง render ปุ่ม `DropdownMenu` "การจัดการ" ทั้งก้อนเลย
  (กันมี dropdown เปล่าๆ ที่กดแล้วไม่มีอะไรให้ทำ)

**แก้ไขหลังคุยกับ user (2026-09-11): gap ที่ user เจอ — ตาราง desktop ซ่อนแค่ dropdown ใน `TableCell` แต่
คอลัมน์ header "การจัดการ" (`TableHead`) ยัง render อยู่เสมอ** ทำให้เห็นหัวคอลัมน์ว่างเปล่าเมื่อ `!canManage` —
แก้โดย wrap ทั้ง `TableHead` "การจัดการ" และ `TableCell` ทั้งก้อน (ไม่ใช่แค่ `DropdownMenu` ข้างใน) ด้วย
`{canManage && (...)}` พร้อมปรับ `colSpan` ของแถว "ไม่พบห้องพัก" ให้เป็น `canManage ? 5 : 4` ตาม — mobile
`RoomCard` ไม่มีปัญหานี้ตั้งแต่แรกเพราะไม่มี column header ให้ค้าง

## Tests

### Business rule tests

**`server/users/infrastructure/prisma/permission.prisma.repository.spec.ts`** (เพิ่มเข้าไฟล์เดิม, mock Prisma
client ตาม convention):

- `it('returns all permission keys the role has, not deduplicated by feature')`
- `it('excludes permissions whose own Permission row is soft-deleted')`

**`app/(dashboard)/(protected)/rooms/page.spec.tsx`** (ใหม่ — component test, mount `RoomsPage` ห่อด้วย
`DashboardProfileProvider` ที่ปรับ `permissions` ต่างกัน, mock `roomListAction` ให้คืน room ว่างพอ render ได้):

- `it('shows "เพิ่มห้องใหม่" button when the actor has add_room')`
- `it('hides "เพิ่มห้องใหม่" button when the actor lacks add_room')`
- `it('hides the "จัดการ" dropdown entirely when the actor has neither change_room nor delete_room')`

### Wiring/plumbing tests

- `server/users/applications/permission-list/permissionList.orchestrator.spec.ts` — mock `IPermissionRepository`
  ตรวจว่าเรียก `findKeysByRoleId(roleId)` แล้วคืนผลตรงๆ
- `server/users/applications/permission-list/permissionList.usecase.spec.ts` — mock orchestrator ตรวจ
  ไม่เขียน audit log ตอนสำเร็จ, เขียน `logAuditFail`+`logError` ตอน fail (ตาม pattern `menuList`/
  `rolePermissionFindFeatureKeys`)
- `app/(dashboard)/layout.spec.tsx` — เพิ่ม mock `permissionListAction`, เพิ่มเคส fail-open เมื่อ error
  (เหมือนเคส menu list ที่มีอยู่แล้ว)

## Verification

1. `pnpm lint`
2. `pnpm build`
3. `pnpm test`
4. Manual: login เป็น `OWNER`/`OPERATOR` → เห็นปุ่ม "เพิ่มห้องใหม่" + dropdown แก้ไข/ลบปกติ — ลบ
   `RolePermission` แถว `add_room` ของ role หนึ่งออกชั่วคราวใน DB → ปุ่ม "เพิ่มห้องใหม่" หายไปสำหรับ role นั้น
   โดยที่ยังกด "แก้ไข"/"ลบ" ได้ปกติ (ยืนยันว่า gate แยกกันทีละปุ่มจริง ไม่ใช่ all-or-nothing)
