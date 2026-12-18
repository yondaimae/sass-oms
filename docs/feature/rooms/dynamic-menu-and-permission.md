# Feature: Rooms — Dynamic Menu + Role-Permission Enforcement (Phase 2)

> สถานะ: ✅ Implemented (2026-09-10) — ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` ครบ — `SUPER_ADMIN` รวมอยู่ใน
> role matrix ด้วยตามที่คุยกัน (user ยืนยันว่าเป็นคนละ app ไม่ต้องกังวล ใช้ convention เดิม) — ยังไม่ได้รัน
> `prisma/seed-rooms-phase2.ts` จริงกับ DB (user รันเอง)

## บริบท/ปัญหา

Phase 2 ของ `docs/feature/tenant/dynamic-menu-by-feature.md` (roadmap หัวข้อสุดท้าย) — ทำ domain ถัดไปหลัง
Dashboard: **Rooms** ตามที่ user สั่ง (`เพิ่มเมนู Rooms`, `OWNER/Officer เข้าถึง management ได้ทั้งหมด`)

### สิ่งที่มีอยู่แล้ว (trace แล้ว)

- `Feature` row `room_management` มีอยู่แล้ว และรวมอยู่ใน `PlanFeature` ของ**ทุกแผนอยู่แล้ว**
  (`FreeTrial`/`Basic`/`Starter`/`Reference` — `prisma/seed.ts:35-46`) — ไม่มี gap แบบ Gap 1 ของ Dashboard phase
  ต้องแก้
- Rooms **ไม่มี `Permission` ใดๆ เลยในระบบตอนนี้** (`view_room`/`add_room`/ฯลฯ ไม่เคยถูก seed)
- 5 actions ใน `server/rooms/infrastructure/actions/`:
    - `roomList.action.ts` — ยังใช้ pattern เก่า (`getRequestMeta()` + `cookies()` + `getSupabaseServer()` +
      `authorizedHelper()` แยกกันเอง) ไม่ใช่ `getAuthorizedActionContext()`
    - `roomCreate.action.ts` — เช่นกัน ใช้ pattern เก่า **และเป็น dead code** (grep ทั้ง `app/` ไม่พบการเรียกใช้
      `roomCreateAction` เลย — ถูกแทนที่ด้วย `roomBatchCreate.action.ts` แล้ว)
    - `roomBatchCreate.action.ts`, `roomUpdate.action.ts`, `roomDelete.action.ts` — ใช้
      `getAuthorizedActionContext()` แล้ว (ตาม convention ปัจจุบัน) แต่ทั้ง 5 action **ไม่มีตัวไหนส่ง
      `requiredPermission` เข้าไปเลย** — role ไหนก็เรียกได้หมดตอนนี้ (เหมือนที่ trace ไว้ตั้งแต่ Dashboard phase)
- Sidebar เมนู "ห้องพัก" (`components/dashboard/sidebar.tsx` ใน `staticNavigation`) ยัง hardcode อยู่ ไม่มี `Menu`
  row ใน DB

### การตัดสินใจที่ตกลงกันแล้ว (คำสั่งจาก user)

1. เพิ่มเมนู "ห้องพัก" เข้า `Menu` table ตาม pattern เดียวกับ Dashboard phase — ย้ายออกจาก
   `staticNavigation` ใน `sidebar.tsx`
2. Role matrix: **`OWNER` และ `OPERATOR` (Officer) เข้าถึง room management ได้ทั้งหมด** (view/add/change/delete)
   — `USER` **ไม่ได้เลย** ทั้งเมนูและ action (ต่างจาก Dashboard ที่ให้ทุก role)

### ต้องถามก่อนเขียนโค้ด

1. **`SUPER_ADMIN` รวมอยู่ด้วยไหม?** — คำสั่งพูดถึงแค่ `OWNER`/`OPERATOR` แต่ RolePermission ที่ seed มาก่อนหน้านี้ทุกตัว
   (`view_user` ฯลฯ, `purchase_plan`, `view_dashboard`) ให้ `SUPER_ADMIN` คู่กับ `OWNER` เสมอ (platform admin) —
   แผนนี้จะ **รวม `SUPER_ADMIN` ด้วยโดย default** ตาม precedent เดิม ถ้าไม่ต้องการ บอกได้ก่อน implement
2. **ชุด permission**: ตาม convention เดิม (`view_user`/`add_user`/`change_user`/`delete_user`) จะใช้
   `view_room`/`add_room`/`change_room`/`delete_room` ทั้ง 4 ตัวผูก `featureKey: 'room_management'` — ตรงกับ
   "เข้าถึงได้ทั้งหมด" (full CRUD) ตามคำสั่ง

## แนวทางแก้ไข

### 1. Seed data (`prisma/seed-rooms-phase2.ts` — idempotent script ใหม่ ตาม pattern
`prisma/seed-dynamic-menu-phase1.ts`)

- เพิ่ม `Permission`: `view_room`, `add_room`, `change_room`, `delete_room` (`featureKey: 'room_management'`
  ทุกตัว)
- เพิ่ม `RolePermission`: ทั้ง 4 permission ให้ `SUPER_ADMIN`, `OWNER`, `OPERATOR` (ไม่รวม `USER`)
- เพิ่ม `Menu` row: `{title: 'ห้องพัก', url: '/rooms', icon: 'room', featureKey: 'room_management', number: 2}`
  (เลข 2 ต่อจาก Dashboard ที่เป็น 1)
- อัปเดต `prisma/seed.ts` (fresh-seed path) ให้ตรงกับข้างบนด้วย เหมือนที่ทำกับ Dashboard phase

### 2. `components/dashboard/menuIcons.ts`

- เพิ่ม mapping `'room': DoorOpen` (icon เดียวกับที่ `staticNavigation` ใช้อยู่ตอนนี้)

### 3. `components/dashboard/sidebar.tsx`

- ตัดรายการ "ห้องพัก" (`href: "/rooms"`) ออกจาก `staticNavigation` — จะมาจาก `Menu` table แทน (ต่อท้าย Dashboard
  ในลำดับที่ fetch มา เรียงตาม `number`)

### 4. `server/rooms/infrastructure/actions/` — wire `requiredPermission`

- `roomList.action.ts` — migrate มาใช้ `getAuthorizedActionContext(traceId, 'view_room')` แทน pattern เก่า
  (`getRequestMeta`+`cookies`+`getSupabaseServer`+`authorizedHelper` แยกกัน) — ลด duplication ไปในตัวตามที่
  CLAUDE.md แนะนำสำหรับ action อยู่แล้ว ไม่ใช่ scope เพิ่ม เพราะต้องแก้บรรทัดนี้อยู่แล้วเพื่อใส่
  `requiredPermission`
- `roomCreate.action.ts` — migrate เป็น `getAuthorizedActionContext(traceId, 'add_room')` เช่นกัน (แม้เป็น
  dead code วันนี้ ก็ใส่ guard ไว้กันเผื่อถูกเอากลับมาใช้ในอนาคตโดยไม่มี permission check ติดมาด้วย)
- `roomBatchCreate.action.ts` — เพิ่ม `'add_room'` เข้า `getAuthorizedActionContext(traceId, ...)`
- `roomUpdate.action.ts` — เพิ่ม `'change_room'`
- `roomDelete.action.ts` — เพิ่ม `'delete_room'`

**นอกขอบเขตแผนนี้โดยตั้งใจ**: route/page guard ที่ `/rooms` (เหมือน Dashboard phase) — gate อยู่ที่ระดับเมนู
(มองไม่เห็น) และ action (เรียกไม่ได้) เท่านั้น ไม่ทำ redirect ที่ระดับหน้า

## Tests

Mechanism หลัก (`MenuAccessService`, `AuthorizeOrchestrator.execute(requiredPermission)`,
`PermissionDeniedError`) เป็น generic และมี test คลุมอยู่แล้วจาก Dashboard phase — Rooms phase นี้เป็นแค่
**ข้อมูลใหม่** (Permission/RolePermission/Menu rows) + **wiring string** (`requiredPermission` ต่อ action) ไม่มี
business logic ใหม่ให้ unit test เพิ่ม (เหมือนที่ `purchase_plan` guard เดิมก็ไม่มี spec เฉพาะของตัวเอง — พึ่ง
`authorize.orchestrator.spec.ts` ที่มีอยู่แล้ว)

### Wiring/plumbing verification (แทน unit test เพราะโปรเจกต์นี้ไม่มี `.action.spec.ts` file convention)

- Code review ยืนยัน permission key ที่ส่งเข้า `getAuthorizedActionContext` ของแต่ละ action ตรงกับตารางข้อ 4
- Manual: สร้าง user role `USER` (แก้ `Membership.roleId` ตรงใน DB) → เรียก `roomListAction`/`roomBatchCreateAction`
  ตรงๆ (ไม่ผ่าน UI) → ต้องโดน `PermissionDeniedError` (`error.auth.forbidden`)
- Manual: role `OPERATOR` → เรียกทั้ง 4 action (list/create/update/delete) ได้ปกติ

## Verification

1. `pnpm lint`
2. `pnpm build`
3. `pnpm test`
4. รัน `pnpm exec tsx prisma/seed-rooms-phase2.ts` (idempotent, ปลอดภัยรันซ้ำ ไม่ต้อง reset DB)
5. Manual:
    - เช็คว่าเมนู "ห้องพัก" โผล่ต่อจาก Dashboard สำหรับ `OWNER`/`OPERATOR`/`SUPER_ADMIN`
    - เช็คว่า `USER` ไม่เห็นเมนู "ห้องพัก" เลย
    - เช็คว่า action ทั้ง 4 (list/create/update/delete) ยังทำงานปกติสำหรับ `OWNER`/`OPERATOR`
