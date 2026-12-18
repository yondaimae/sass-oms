# Feature: Dynamic Menu by Feature + Feature↔Permission Relation (Phase 1: Dashboard)

> สถานะ: ✅ Implemented (2026-09-10) — Phase 1 (Dashboard) เสร็จแล้ว ผ่าน `pnpm lint`/`pnpm build`/`pnpm test`
> ครบ — `Permission.featureKey` เป็น soft reference (ไม่มี Prisma `@relation` ข้าม schema ตามที่คุยแก้ระหว่างทาง
> ดูหัวข้อ 1) — เมนู "บุคลากร" ตั้งใจไม่ seed รอบนี้ (deferred ไปพร้อม Staff phase ดูหัวข้อ 2)

## บริบท/ปัญหา

### สิ่งที่มีอยู่แล้วในโค้ด (trace แล้ว)

- Schema มีอยู่แล้วแต่ไม่ได้ใช้งานจริง: `Feature`, `Menu` (`prisma/schema/tenant.prisma`) และ `Role`/`Permission`/
  `RolePermission`
  (`prisma/schema/users.prisma`) ถูก seed ไว้แล้ว (`prisma/seed.ts`) แต่ **ไม่มี use-case ไหนใน `server/tenant`
  อ่านตาราง `Menu` เลย** และ `components/dashboard/sidebar.tsx:63-71` เป็น static array (`navigation`) ล้วนๆ
  ไม่เกี่ยวกับ `Feature`/`Menu` เลย
- กลไกเช็ค permission มีอยู่แล้วและทำงานจริง: `getAuthorizedActionContext(traceId, requiredPermission)`
  (`server/share/libs/actionContext.ts:10-18`) → `authorizedHelper` (`server/auth/di/authorize.container.ts:23-26`)
  → `AuthorizeOrchestrator.execute(requiredPermission)`
  (`server/auth/applications/authorize/authorize.orchestrator.ts:14-34`)
  เช็คผ่าน `memberShipRepository.hasPermission(roleId, permissionKey)` แล้ว throw `PermissionDeniedError`
  แต่จาก grep ทั้งโปรเจกต์ (~48 actions) มีแค่ **`tenantPlanPurchase.action.ts:13`** ตัวเดียวที่ส่ง
  `requiredPermission` (`'purchase_plan'`) เข้าไปจริง — action อื่นทั้งหมดไม่ได้ gate อะไรเลยนอกจาก "เป็นสมาชิกของ
  workspace ใดก็ได้"
- `AuthorizeOrchestrator.execute()` return แค่ `{id, workSpaceId}` (บรรทัด 33) — ไม่คืน `roleId` ทั้งที่ resolve
  มาจาก `memberShip.roleId` อยู่แล้ว (บรรทัด 23-24) — ฟีเจอร์นี้ต้องใช้ `roleId` ต่อ จึงต้องขยาย return shape

### Gap ที่เจอระหว่าง trace (คุยกับ user แล้วตกลงวิธีแก้)

1. **Plan→Feature seed ผิดสำหรับแผนที่ขายจริง** — `planFeatureData` (`prisma/seed.ts:35-46`) ให้ `Basic`/`Starter`
   มีแค่ `room_management` เท่านั้น ไม่มี `dashboard_management`/`user_management`/`setting_management` เลย
   ถ้าเปิด feature-gated menu วันนี้ ลูกค้าที่จ่ายเงินแผน `Basic` จะเห็นแค่เมนู "ห้องพัก" เมนูเดียว
2. **`Menu`/`Feature` ยังไม่ครอบคลุม sidebar จริง** — seed มีแค่ 2 แถว (Dashboard, บุคลากร) ส่วน Rooms/Meter
   Record/Billing/Settings ไม่มี `Feature` รองรับเลย (`meter_management`, `billing_management` ยังไม่มีอยู่)
3. **`Feature` กับ `Permission` ไม่มีความสัมพันธ์กันในสคีมาเลย** — `Menu` ผูกกับ `Feature` (gate ระดับแผน) แต่ไม่มีอะไร
   เชื่อมกับ `Permission` (gate ระดับ role) — เมนูที่ role ไม่มีสิทธิ์ทำอะไรเลยในฟีเจอร์นั้นก็ยังโผล่ให้เห็นอยู่ดี

### การตัดสินใจที่ตกลงกันแล้ว (คุยรอบนี้)

1. เพิ่ม `Permission.featureKey` เป็น **optional FK** ไปยัง `Feature.key` (nullable) — permission ที่ผูกกับ
   feature area ชัดเจน (เช่น `view_room`) ใส่ค่า, permission ข้าม feature (`change_profile`, `purchase_plan`)
   เป็น `null`
2. กฎการแสดงเมนู: เมนูแสดงได้ก็ต่อเมื่อ **(ก)** tenant's plan มี feature นั้น (ผ่าน `PlanFeature`, override ได้ด้วย
   `TenantFeatureOverride`) **และ (ข)** role ของผู้ใช้มี `Permission` อย่างน้อย 1 ตัวที่ `featureKey` เดียวกัน (ไม่มี
   permission เลยในฟีเจอร์นั้น = มองไม่เห็นเมนู — "ดูไม่ได้ก็ไม่ควรทำอะไรได้ในฟีเจอร์นั้น")
3. `change_profile` ไม่ต้องเป็น permission-gate — จริงๆ แล้ว `profileUpdate.action.ts:12` ไม่เคยส่ง
   `requiredPermission` เข้าไปตั้งแต่แรก (grep ยืนยันแล้ว) จึงไม่มีโค้ดต้องแก้ในเลเยอร์นี้ — แค่ต้องตัดสินใจว่าจะเก็บ
   `Permission` row `change_profile` ที่ไม่ได้ใช้งานจริงไว้เฉยๆ (default ของแผนนี้) หรือลบทิ้งจาก seed
4. `purchase_plan` ยังคงเป็น permission แยก (`featureKey = null`) จำกัดเฉพาะ `OWNER`/`SUPER_ADMIN` เหมือนเดิม — กรณี
   "user เป็น OPERATOR ใน dorm หนึ่ง แต่สร้าง dorm ใหม่แล้วเป็น OWNER ของ dorm นั้น" (multi-membership ต่อ profile)
   เป็น **เรื่องที่ต้องระวังในอนาคต** แต่ **ไม่อยู่ในขอบเขตแผนนี้** เพราะ "Create New Dorm" ยังไม่มีอยู่จริงในระบบ —
   `signupEmail.orchestrator.ts:35-66` สร้าง 1 tenant + 1 workspace + 1 membership ต่อ profile เสมอ ดังนั้น
   `memberShipRepository.findFirst(profileId)` (`server/users/infrastructure/memberShip.prisma.repository.ts:22-30`)
   ยังถูกต้องอยู่ในสถานการณ์ปัจจุบัน — บันทึกเป็น known gap ที่ต้องแก้ตอนสร้างฟีเจอร์ "Create New Dorm" จริง (ต้องมี
   กลไก resolve workspace context ที่ user กำลังใช้งานอยู่ ซึ่งยังไม่มีอยู่เลยตอนนี้)
5. เมนู "คู่มือการใช้งาน" (Help) และปุ่ม CTA "จัดการแผนการใช้งาน" ใน sidebar footer ยังคง **hardcode ต่อไป** ไม่ต้องมา
   จากตาราง `Menu` (ไม่ใช่ feature ที่ต้อง gate ตามแผน/role)
6. **Rollout ทีละ domain เริ่มจาก Dashboard** (ง่ายสุด ไม่มี sub-menu) — แผนนี้ implement เฉพาะ Dashboard เท่านั้น
   ส่วน Rooms/Meter Record/Billing/Settings/Staff เป็น phase ถัดไป (คนละแผน/doc) โดยโค้ดที่เขียนในแผนนี้ต้อง generic
   พอที่จะรองรับ domain อื่นได้แค่เพิ่มข้อมูล (`Feature`/`Menu`/`Permission`/`RolePermission` rows) โดยไม่ต้องแก้โค้ดซ้ำ
   — รวมถึงรองรับ `parentId` nesting ตั้งแต่ตอนนี้ (แม้ Dashboard จะไม่มี children) เพราะ Settings phase ถัดไปต้องใช้
   แน่ๆ
7. Role matrix ของ `view_dashboard`: ให้ทั้ง 4 roles (`SUPER_ADMIN`/`OWNER`/`OPERATOR`/`USER`) เพราะ Dashboard เป็น
   หน้าภาพรวมที่ไม่มีเหตุผลต้องจำกัดตั้งแต่แรก — `RolePermission` เป็นแค่ data row แก้ทีหลังได้ง่ายถ้าต้องจำกัดจริง
   (ไม่ต้องแก้โค้ด)

### Roadmap หลัง Phase 1 (ไม่อยู่ในขอบเขตแผนนี้ บันทึกไว้เพื่อความชัดเจน)

ทำซ้ำ pattern เดียวกันทีละ domain: เพิ่ม `Feature` row → เพิ่ม `Permission` (+ `featureKey`) ที่จำเป็น → เพิ่ม
`RolePermission` ตาม role matrix ของ domain นั้น → เพิ่ม `Menu` row (s) → ย้ายรายการ static ใน `sidebar.tsx` ออกทีละ
กลุ่ม แทนที่ด้วยรายการที่ fetch มา ลำดับที่คุยกันคร่าวๆ: Rooms → Meter Record → Billing → Settings (ต้องใช้
`parentId` nesting จริง) → Staff (`user_management`, เมนูที่ comment ไว้อยู่แล้วที่ `sidebar.tsx:65`)

## แนวทางแก้ไข

### 1. Prisma Schema

```prisma
// prisma/schema/users.prisma — Permission model
model Permission {
  key             String           @id
  name            String
  description     String?
  featureKey      String? // ใหม่ — nullable, soft reference ไปยัง Feature.key (ไม่ join ข้าม domain)
  ...

  @@index([featureKey])
}
```

**แก้ไขหลังคุยกับ user (2026-09-10): ไม่ใช้ Prisma `@relation` ข้าม domain** — แม้โปรเจกต์จะมี precedent
cross-schema relation อยู่แล้ว (`Membership.workspace` ผูกข้าม schema `users` ↔ `workspaces`) แต่กรณีนี้ user
ตัดสินใจให้ `Permission.featureKey` ↔ `Feature.key` เป็นแค่ **soft reference ระดับ string เท่านั้น** ไม่ join กัน
จริงที่ชั้น Prisma/DB — `Feature` model ใน `tenant.prisma` จึงไม่มี back-relation `permissions Permission[]`
เพิ่มเข้ามา การจับคู่ featureKey ระหว่างสอง domain ทำที่ application layer ผ่าน `IRolePermissionRepository`/
`ITenantRepository` เท่านั้น (ดูหัวข้อ 3-4) — ไม่กระทบ business logic หรือ test ที่ออกแบบไว้ เพราะทุกจุดอ้างอิง
`featureKey` เป็น `string[]` อยู่แล้ว ไม่เคยพึ่ง Prisma relation object

Migration: เตรียมไฟล์ให้ด้วย `make migrate-create name=permission-feature-key` — **user เป็นคนรัน
migrate/generate/seed เองตามข้อตกลงเดิม** (Claude เตรียมไฟล์ schema/migration ให้เท่านั้น)

### 2. Seed data (`prisma/seed.ts`)

- แก้ Gap 1: เพิ่ม `dashboard_management`, `user_management`, `setting_management` เข้า `planFeatureData` ของ
  `Basic` และ `Starter`
- เพิ่ม permission ใหม่ `view_dashboard` (`featureKey: 'dashboard_management'`)
- กำหนด `featureKey` ให้ permission เดิม: `view_user`/`add_user`/`change_user`/`delete_user` →
  `'user_management'`; `change_profile`/`purchase_plan` → `null` (ไม่ต้องแก้ค่า เพราะ default เป็น null อยู่แล้ว)
- เพิ่ม `rolePermissionData`: `view_dashboard` ให้ทั้ง 4 roles (`SUPER_ADMIN`, `OWNER`, `OPERATOR`, `USER`)
- แก้ `menuData`: row "Dashboard" ปัจจุบัน `url: '/dashboard'` (`prisma/seed.ts:151`) ผิดจาก route จริงที่
  sidebar ใช้ (`/`) — แก้เป็น `url: '/'`, คงที่ `featureKey: 'dashboard_management'`, `number: 1`

### 3. `server/users` (เจ้าของ Role/Permission) — expose feature keys ที่ role มีสิทธิ์

- `domain/repositories/permission.repository.ts` (ใหม่) → `IPermissionRepository` มี
  `findFeatureKeysByRoleId(roleId: string): Promise<string[]>`
- `infrastructure/prisma/permission.prisma.repository.ts` (ใหม่) → `PermissionPrismaRepository` — query
  `rolePermission.findMany` join `permission` where `roleId`, `deletedAt: null` ทั้งสองฝั่ง, `permission.featureKey`
  ไม่ใช่ null แล้ว dedupe เป็น `string[]`
- Cross-domain contract ฝั่งผู้เรียก (`server/tenant`): `domain/contracts/rolePermission.repository.ts` (ใหม่) →
  `IRolePermissionRepository { findFeatureKeysByRoleId(roleId: string): Promise<string[]> }`
- `applications/role-permission-find-feature-keys/roleFeatureKeysFind.orchestrator.ts` +
  `.usecase.ts` (ใหม่) — thin wrapper รอบ `IPermissionRepository.findFeatureKeysByRoleId` พร้อม audit log (ตามกฎ "ทุก
  method บน Public Service ต้องผ่าน UseCase เสมอ")
- `infrastructure/services/rolePermissionPublic.service.ts` (ใหม่) →
  `RolePermissionPublicService implements IRolePermissionRepository` (ของ tenant), อ่าน `traceId`/`audit` จาก
  `getAuditContext()` ตาม pattern เดิม
- `di/rolePermissionPublic.container.ts` (ใหม่) → export `rolePermissionPublicService()`

### 4. `server/tenant` (เจ้าของ Feature/Menu) — use-case ใหม่ `menu-list`

- `domain/entities/menu.entity.ts` (ใหม่) → `MenuEntity` (id, title, url, parentId, number, icon, newTab,
  featureKey) ตาม pattern `private constructor` + `static create` + `toJSON`
- `domain/repositories/menu.repository.ts` (ใหม่) → `IMenuRepository { list(): Promise<MenuEntity[]> }` (ดึงทุก
  แถวที่ `deletedAt: null` เรียงตาม `number`)
- `infrastructure/prisma/menu.prisma.repository.ts` (ใหม่) → `MenuPrismaRepository`
- `domain/repositories/tenant.repository.ts` เพิ่ม method ใหม่ใน `ITenantRepository`:
  `findAllowedFeatureKeysByWorkSpaceId(workSpaceId: string): Promise<string[]>` — join
  `workspace → tenant → plan.planFeatures` ∪ `tenantFeatureOverrides(allowed=true)` ลบ
  `tenantFeatureOverrides(allowed=false)` (เหมือน pattern ที่ `findRoomLimitContextByWorkSpaceId` ใช้ override
  สำหรับ `room_management` limit อยู่แล้ว — ใช้แนวเดียวกันแต่เป็น feature access แบบ boolean ไม่ใช่ numeric limit)
- `infrastructure/repositories/tenant.prisma.repository.ts` implement method ข้างบน
- `domain/services/menuAccess.service.ts` (ใหม่) →
  `MenuAccessService.buildVisibleMenuTree(menus, allowedFeatureKeys, roleFeatureKeys): MenuTreeNode[]`
  — pure function ไม่มี dependency: กรอง menu ที่ `featureKey` อยู่ใน `allowedFeatureKeys ∩ roleFeatureKeys` แล้ว
  nest ตาม `parentId` และเรียงตาม `number` (unit test ได้ตรงๆ ไม่ต้อง mock repository)
- `applications/menu-list/menuList.orchestrator.ts` + `.usecase.ts` (ใหม่) —
  `execute({workSpaceId, roleId})`: เรียก `tenantRepository.findAllowedFeatureKeysByWorkSpaceId` +
  `rolePermissionRepository.findFeatureKeysByRoleId` + `menuRepository.list()` แล้วส่งเข้า
  `menuAccessService.buildVisibleMenuTree`
  **แก้ไขหลังคุยกับ user (2026-09-10): `MenuListUseCase` ไม่เขียน `logAuditSuccess` ตอนสำเร็จ** — ต่างจาก
  UseCase pattern มาตรฐาน (`สำเร็จ → logAuditSuccess`) เพราะ `menuList` ถูกเรียกทุกครั้งที่โหลดหน้า dashboard (ไม่ใช่
  mutation ที่ต้องมี audit trail) เขียน `AuditLog` ทุก request จะรกเกินไป — เขียน log เฉพาะตอน fail (`logAuditFail` +
  `logError`) เหมือนเดิม — ใช้ pattern เดียวกันนี้กับ `RolePermissionFindFeatureKeysUseCase`
  ด้วย (หัวข้อ 3) เพราะถูกเรียกทุกครั้งที่ `MenuListOrchestrator` ทำงานเช่นกัน (nested cross-domain read ความถี่
  เท่ากัน)
- `infrastructure/actions/menuList.action.ts` (ใหม่) — `'use server'`, ไม่มี input จาก client (ไม่ต้องมี zod
  schema) เรียก `getAuthorizedActionContext(traceId)` (ไม่ต้องมี `requiredPermission` — การกรองอยู่ใน business
  logic ตาม role อยู่แล้วภายใน orchestrator ไม่ใช่ allow/deny แบบ binary ที่ action layer)
- `di/tenant.container.ts` ต่อสาย `MenuListOrchestrator` ด้วย `MenuPrismaRepository` +
  `rolePermissionPublicService()` (cross-domain) + `TenantPrismaRepository`

### 5. `server/auth` — ขยาย `AuthorizeOrchestrator` ให้ return `roleId`

`menuList.action.ts` ต้องรู้ `roleId` ของ actor แต่ `getAuthorizedActionContext` ปัจจุบันคืนแค่
`{ip, userAgent, workSpaceId, actorId, supabaseServer}` — ต้องขยาย:

- `authorize.orchestrator.ts:33` แก้จาก `return {id: user.id, workSpaceId: memberShip.workspaceId}` เป็น
  `return {id: user.id, workSpaceId: memberShip.workspaceId, roleId: memberShip.roleId}`
- `server/share/libs/actionContext.ts:14-18` แก้ destructure เพิ่ม `roleId` แล้ว return ออกไปด้วย
- Action อื่นที่ destructure บางส่วนอยู่แล้ว (เช่น `{ip, userAgent, workSpaceId}`) ไม่กระทบ เพราะ
  destructuring เลือกเฉพาะ field ที่ใช้อยู่แล้วตาม convention เดิม

### 6. Frontend — `components/dashboard/sidebar.tsx`

**แก้ไขหลังคุยกับ user (2026-09-10, performance): เปลี่ยนจาก client-side fetch (`useEffect`) เป็น fetch ที่
`app/(dashboard)/layout.tsx` (server component) แล้วส่งผ่าน props ลงมา** — `layout.tsx` เป็น async server
component ที่ทำ `Promise.all([profileReadAction(), workSpaceProfileReadAction(), onboardingChecklistReadAction()])`
อยู่แล้วเพื่อส่ง props ให้ `DashboardShell`/`OnboardingShell` จึงเพิ่ม `menuListAction()` เข้าไปใน `Promise.all`
เดียวกันได้เลย (pattern ที่มีอยู่แล้วในโปรเจกต์) แทนที่จะให้ `Sidebar` (client component) ยิง fetch เองอีกรอบหลัง
mount — ตัดการกระพริบ/เมนูหายแวบตอนโหลดหน้าครั้งแรก และลด round-trip ที่ไม่จำเป็น:

- `app/(dashboard)/layout.tsx`: เพิ่ม `menuListAction()` เข้า `Promise.all` เดิม → ได้ `menuRes` คู่กับ `profileRes`/
  `workSpaceRes`/`checklistRes` — error จาก menu เป็นแค่ chrome การนำทาง ไม่ใช่ข้อมูลสำคัญ จึง **fail-open เป็น
  `[]`** เหมือน `checklist` (ไม่ทำให้ทั้งหน้า error เหมือนกรณี profile/workSpace)
- `components/dashboard/dashboard-shell.tsx`: รับ prop `menuItems: MenuTreeNode[]` เพิ่ม ส่งต่อให้ `<Sidebar>`
  ตรงๆ (`OnboardingShell` ไม่ต้องรับเพราะไม่ render `Sidebar` เลย — ตั้งใจไม่มีเมนูช่วง onboarding)
- `components/dashboard/sidebar.tsx`: รับ prop `menuItems: MenuTreeNode[]` แทนการมี `isFetch`/`useEffect`/
  เรียก `menuListAction()` เอง — แปลงเป็น `NavItem[]` ผ่าน `useMemo` (sync, ไม่ใช่ async) แล้ว prepend เข้ากับ
  `staticNavigation` (เดิมชื่อ `navigation`) ที่เหลือ (ห้องพัก, บันทึกมิเตอร์, ใบแจ้งหนี้, ตั้งค่าระบบ) ยังคง
  hardcode เหมือนเดิมจนกว่าจะถึง phase ของ domain นั้น — "คู่มือการใช้งาน" (Help) ยังคง hardcode ตลอดไปตามข้อตกลง
- เพิ่ม icon registry เล็กๆ (string → `LucideIcon`) ที่ `components/dashboard/menuIcons.ts` — map ชื่อ icon จาก
  `Menu.icon` (เช่น `'dashboard'`) ไปยัง component ที่ import อยู่แล้ว (`LayoutDashboard`) — ยังไม่มี registry แบบนี้
  ในโปรเจกต์ (grep แล้วไม่พบ) ต้องสร้างใหม่ (ไม่กระทบจากการเปลี่ยน fetch strategy ข้างบน)
- ถ้า `menuItems` เป็น list ว่างเปล่า (เช่น role ไม่มี permission เลยในฟีเจอร์นั้น หรือ action error/fail-open) →
  ไม่แสดงเมนู Dashboard เลย (fail-closed ตาม Business Rule B — คนละเรื่องกับ fail-open ที่ layout.tsx ซึ่งเป็นการ
  จัดการ error ของ action ไม่ใช่ business rule การแสดงเมนู)
- **นอกขอบเขตแผนนี้โดยตั้งใจ**: การป้องกันระดับ route/page (เช่น เข้า `/` ตรงๆ โดยไม่ผ่านเมนู) — แผนนี้ทำแค่การ
  แสดง/ซ่อนเมนู ไม่ใช่ route guard

## Tests

### Business rule tests

**`server/tenant/domain/services/menuAccess.service.spec.ts`** (pure function, ไม่ mock อะไร):

- Rule A: `it('shows a menu item only when its featureKey is in the tenant's allowed features')`
- Rule B:
  `it('hides a menu item when the role has zero permissions under that featureKey, even if the plan includes the feature')`
- Rule C: `it('excludes deleted menu rows (deletedAt set) from the visible tree')`
- Rule D: `it('nests child menu items under their parent via parentId and sorts by number')`

**`../../../server/tenant/infrastructure/prisma`** (integration, ใช้ test DB จริง):

- Rule E:
  `it('includes a feature granted only via TenantFeatureOverride(allowed=true) even when the plan does not include it')`
- Rule F: `it('excludes a feature the plan includes when TenantFeatureOverride(allowed=false) revokes it')`

**`server/users/infrastructure/prisma/permission.prisma.repository.spec.ts`** (integration):

- Rule G:
  `it('returns deduplicated featureKeys the role has at least one permission under, excluding permissions with a null featureKey')`

### Wiring/plumbing tests

- `server/tenant/applications/menu-list/menuList.orchestrator.spec.ts` — mock ทั้ง 3 repository ตรวจว่า
  orchestrator เรียกครบและส่งผลลัพธ์เข้า `menuAccessService.buildVisibleMenuTree` ถูกต้อง
- `server/tenant/applications/menu-list/menuList.usecase.spec.ts` — mock orchestrator ตรวจ propagate error
  ตาม pattern เดิม
- `server/auth/applications/authorize/authorize.orchestrator.spec.ts` — เพิ่มเคสตรวจว่า `execute()` คืน `roleId`
  มาด้วย
- `server/users/infrastructure/services/rolePermissionPublic.service.spec.ts` — mock usecase ตรวจว่า
  `findFeatureKeysByRoleId` เรียก usecase ถูกต้อง
- `components/dashboard/sidebar.spec.tsx` — รับ `menuItems` เป็น prop ตรงๆ (ไม่ mock action แล้วหลังเปลี่ยนเป็น
  server-fetch) ตรวจว่าแสดง/ไม่แสดงเมนูตาม `menuItems` ที่ส่งเข้ามาถูกต้อง
- `app/(dashboard)/layout.spec.tsx` — mock `menuListAction` เพิ่ม ตรวจว่า error จาก menu list fail-open (ยังคง render
  `DashboardShell` ปกติ ไม่ error ทั้งหน้า)

## Verification

1. `pnpm lint` — ต้องไม่มี error ใหม่ (รวม `ddd-boundaries/no-cross-domain-import` guard สำหรับ contract/Public
   Service ที่เพิ่มใหม่)
2. `pnpm build` (`tsc` strict mode)
3. `pnpm test` — ผ่านทุก spec ใหม่ + เดิม
4. Manual (หลัง user รัน migrate + seed เอง):
    - รัน `make migrate-dev name=permission-feature-key` (migrate + generate) — ทำไปแล้ว
    - รัน `pnpm exec tsx prisma/seed-dynamic-menu-phase1.ts` — seed แบบ idempotent เฉพาะส่วนที่ Phase 1 นี้เพิ่ม/แก้
      (upsert/update ทุกจุด ปลอดภัยที่จะรันบน DB ที่ `prisma/seed.ts` รันไปแล้วก่อนหน้านี้ โดยไม่ต้อง reset ทั้ง DB)
    - Sign up ผู้ใช้ใหม่ (ได้ role `OWNER` อัตโนมัติตาม `signupEmail.orchestrator.ts`) → เช็คว่าเมนู Dashboard
      โผล่ปกติที่ตำแหน่งแรกของ sidebar
    - แก้ `Membership.roleId` ของ user ทดสอบเป็น `OPERATOR`/`USER` ตรงใน DB → เช็คว่ายังเห็นเมนู Dashboard (ตาม seed
      ที่ให้ทั้ง 4 roles)
    - ลบ `RolePermission` แถว `view_dashboard` ของ role หนึ่งออกชั่วคราว → เช็คว่าเมนู Dashboard หายไปจริงสำหรับ
      role นั้น (ยืนยัน Rule B แบบ end-to-end ผ่าน UI)
    - เช็คว่าเมนูอื่น (ห้องพัก, บันทึกมิเตอร์, ใบแจ้งหนี้, ตั้งค่าระบบ, คู่มือการใช้งาน) ยังทำงานปกติเหมือนเดิม
      ไม่หายไประหว่าง migrate
