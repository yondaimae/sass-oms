# Phase 2: `tenantId` ใน request context + ตัดการข้ามไป workspaces ของ rooms/users

> **สถานะ:** ✅ Implemented (2026-10-02) — migrate + generate แล้ว, Verification ขั้น 1-5 ผ่านครบ, commit แล้ว
> (`55624fa`, `e32fb70`, `aaf4a59`) — เหลือ manual verification (ขั้น 6)
>
> **ส่วนเพิ่ม A (นับ seat ผู้ใช้เป็นจำนวนคนไม่ซ้ำ):** ✅ Implemented (2026-10-02) — ยังไม่ commit (ดูหัวข้อท้ายไฟล์)
>
> ที่มา: `docs/fix/architecture/schema-boundary-separation.md` หัวข้อ 10 — **phase 2 เดิม ("`tenantId` ใน request context") ถูก
> นิยามใหม่หลังคุยกับผู้ใช้ (2026-10-02):** trace แล้วพบว่าหลัง phase 0 นอก tenant ไม่มีใครต้องการ `tenantId` จาก context ตรงๆ
> และ `tenantId` อย่างเดียวแก้การนับข้าม tenant ของ rooms/users ไม่ได้ (ตาราง `Room`/`Membership` ไม่มี `tenantId`) — จึงรวม
> phase 3 (rooms) และส่วน users ของ phase 4 เข้ามาในนี้ เหลือ meter (`MeterReading.workSpaceId`) ไว้ phase ถัดไป

## บริบท/ปัญหา

### การข้าม domain ที่เหลือนอก billing (จาก `architecture/schemaOwnership.baseline.ts`)

| Baseline entry | โค้ด | ต้องการอะไรจาก workspace จริงๆ |
|---|---|---|
| `model-access rooms -> WorkSpaces`, `join rooms -> workspace` (1 จาก 2) | `RoomPrismaRepository.countByTenantOfWorkSpaceId` (`room.prisma.repository.ts:149-158`) | **นับห้องทุก workspace ของ tenant เดียวกัน** (plan limit) |
| `model-access users -> WorkSpaces`, `join users -> workspace` (1 จาก 4) | `MemberShipPrismaRepository.countByTenantOfWorkSpaceId` (`memberShip.prisma.repository.ts:79-88`) | **นับสมาชิกทุก workspace ของ tenant** (plan limit) |
| `join users -> workspace` (2 จาก 4) | `findByProfileAndWorkspace` (`:36-38`), `findFirst` (`:52-54`) — `workspace: {deletedAt: null}` | **workspace ยังไม่ถูกลบ** (authorization ทุก request) |
| `join users -> workspace` (1 จาก 4) | `findByWorkSpaceName` (`:12-21`) — join ด้วยชื่อ workspace | **ไม่มีใครเรียก** (dead code — auth contract ตัดออกไปตั้งแต่ C2) |
| `join rooms -> workspace` (1 จาก 2) | `toPersistence` — `workspace: {connect: {id}}` (`room.prisma.repository.ts:187-189`) | แค่ scalar `workSpaceId` |
| `relation rooms.Room.workspace -> tenant`, `relation users.Membership.workspace -> tenant` | `prisma/schema/rooms.prisma:21`, `users.prisma:33` | — |

ผู้เรียกการนับข้าม tenant: `RoomCreateOrchestrator` (`roomCreate.orchestrator.ts:21`), `RoomBatchCreateOrchestrator`
(`roomBatchCreate.orchestrator.ts:37`), `UserInviteOrchestrator` (`userInvite.orchestrator.ts:29`) — แล้วส่ง `currentCount` ให้
`tenantLimitPublicService().checkCanCreateRoom/User(...)`

### การตัดสินใจกับผู้ใช้ (2026-10-02)

| ประเด็น | ตัดสิน |
|---|---|
| ข้อมูลระดับ request ของผู้ใช้ | **`tenantId` เข้า request context** (คู่กับ `workSpaceId`/`roleId` ที่มีอยู่) — resolve ครั้งเดียวตอน authorize ผ่าน Public Service ของ tenant และ cache ต่อ workspace (workspace ไม่เคยย้าย tenant → ค่าไม่เปลี่ยน) |
| สิทธิ์ (permission ทั้งชุด) | **ไม่ใส่** — authorization เช็ค permission ที่ action ต้องการอยู่แล้ว ชุดเต็มใน context = query เพิ่มทุก request + เสี่ยงค้าง (role ถูกถอน) |
| plan limit | **ไม่ใส่** — การประเมิน limit (override, trial/expired, grace) เป็นกติกาของ tenant คงการเรียก `tenantLimitPublicService` ตอนสร้าง (ไม่บ่อย) |
| วิธีส่งต่อ | action อ่าน `tenantId` จาก `getAuthorizedActionContext()` แล้ว**ใส่ใน command ตรงๆ** แบบเดียวกับ `workSpaceId` — orchestrator **ห้ามอ่านข้อมูลธุรกิจจาก AsyncLocalStorage** (ALS ใช้กับ plumbing อย่าง audit/trace เท่านั้น) |
| นับข้าม tenant | **denormalize `tenantId` ลง `Room` และ `Membership`** — นับแบบ local `where: {tenantId}` (pattern multi-tenant ปกติ, ตรงกติกา "ทุกตารางมีคอลัมน์ scope ของตัวเอง", รองรับ RLS ในอนาคต) |
| membership ของ workspace ที่ถูกลบ | **cascade ตอนลบ workspace** — soft-delete membership ใน transaction เดียวกับการลบ workspace + backfill ของเดิม แล้วตัด join `workspace.deletedAt` ทิ้ง (ไม่มีต้นทุนต่อ request) |

## แนวทางแก้ไข

### 1. Schema + migration (Claude เขียนเอง — ผู้ใช้รัน `make migrate`)

**Prisma schema**
- `rooms.prisma` — `Room`: ลบ `workspace WorkSpaces @relation(...)`, เพิ่ม `tenantId String` + `@@index([tenantId])`
- `users.prisma` — `Membership`: ลบ `workspace WorkSpaces @relation(...)`, เพิ่ม `tenantId String` + `@@index([tenantId])` +
  `@@index([workspaceId])` (unique เดิม `[profileId, workspaceId, roleId]` ใช้กับ query ด้วย `workspaceId` อย่างเดียวไม่ได้ —
  cascade และ `listByWorkSpaceId` ต้องใช้)
- `tenant.prisma` — `WorkSpaces`: ลบ back-relation `rooms Room[]` และ `memberships Membership[]`

**migration (เขียนเอง — ห้ามใช้ที่ Prisma generate ตรงๆ เพราะต้อง backfill ก่อน `SET NOT NULL`)**

```sql
-- 1. คอลัมน์ใหม่ (nullable ก่อน backfill)
ALTER TABLE "rooms"."Room" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "users"."Membership" ADD COLUMN "tenantId" TEXT;

-- 2. backfill tenantId จาก workspace (migration เป็นจุดเดียวที่ join ข้าม schema ได้ — ระดับ DB ครั้งเดียว ไม่ใช่โค้ดแอป)
UPDATE "rooms"."Room" r SET "tenantId" = w."tenantId" FROM "tenant"."WorkSpaces" w WHERE w."id" = r."workSpaceId";
UPDATE "users"."Membership" m SET "tenantId" = w."tenantId" FROM "tenant"."WorkSpaces" w WHERE w."id" = m."workspaceId";

-- 3. backfill ของ cascade: membership ของ workspace ที่ถูก soft-delete ไปแล้ว
UPDATE "users"."Membership" m SET "deletedAt" = w."deletedAt"
FROM "tenant"."WorkSpaces" w
WHERE w."id" = m."workspaceId" AND w."deletedAt" IS NOT NULL AND m."deletedAt" IS NULL;

-- 4. บังคับมีค่าเสมอ (ล้มถ้ายังมีแถวที่ workspace หาไม่เจอ — ต้องตรวจก่อน)
ALTER TABLE "rooms"."Room" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "users"."Membership" ALTER COLUMN "tenantId" SET NOT NULL;

-- 5. index
CREATE INDEX "Room_tenantId_idx" ON "rooms"."Room"("tenantId");
CREATE INDEX "Membership_tenantId_idx" ON "users"."Membership"("tenantId");
CREATE INDEX "Membership_workspaceId_idx" ON "users"."Membership"("workspaceId");

-- 6. ตัด FK ข้าม domain (relation ถูกลบจาก schema) — integrity ย้ายไปที่แอป (เขียนผ่าน workspace ที่ authorize แล้วเท่านั้น)
ALTER TABLE "rooms"."Room" DROP CONSTRAINT "Room_workSpaceId_fkey";
ALTER TABLE "users"."Membership" DROP CONSTRAINT "Membership_workspaceId_fkey";
```

- ก่อนรัน: query ตรวจว่าไม่มี `Room`/`Membership` ที่ `workSpaceId` ไม่ตรงกับ workspace ใดเลย (ข้อ 4 จะล้มถ้ามี)
- หลังรัน: `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference
- หมายเหตุ: `Membership_workspaceId_fkey` เดิมมี `ON DELETE CASCADE` (hard delete) — ระบบใช้ soft delete อย่างเดียว ไม่มีผลจริง
  และ cascade แบบ soft ของข้อ 4 ด้านล่างมาแทน

### 2. tenant — resolve `tenantId` ของ workspace (cache)

- `pnpm gen:usecase` → `workspace-find-tenant-id` (`--kind read`) — orchestrator เรียก
  `IWorkSpaceRepository.findTenantIdById(workSpaceId)`
- `WorkSpacePrismaRepository.findTenantIdById` ห่อ `unstable_cache` **ใน infrastructure** (key/tag
  `workspace-tenant:<id>`, `revalidate` ยาว — ค่าไม่เปลี่ยน) — ตามทิศทางของ phase 6 ที่ย้าย cache ออกจาก application layer
- `WorkSpacePublicService.findTenantIdByWorkSpaceId` → implements contract ใหม่ของ auth

### 3. auth — `tenantId` ใน context

- `server/auth/domain/contracts/workSpace.repository.ts` — เพิ่ม `findTenantIdByWorkSpaceId(workSpaceId): Promise<string | null>`
- `authorizedContainer` inject `workSpacePublicService()`
- `AuthorizeOrchestrator` — หลัง resolve membership แล้ว: `tenantId = await workSpaceRepository.findTenantIdByWorkSpaceId(...)`
  (ไม่เจอ → `MemberShipNotFound`) และคืน `{id, workSpaceId, roleId, tenantId}`
- `getAuthorizedActionContext()` — คืน `tenantId` และใส่ใน `setAuditContext` (เพิ่ม `tenantId` ใน `TraceContext` สำหรับ
  audit/trace เท่านั้น)

### 4. users — membership

- `IMemberShipRepository`/`MemberShipPrismaRepository`:
  - `countByTenantOfWorkSpaceId(workSpaceId)` → **`countByTenantId(tenantId)`** — `count({where: {tenantId, deletedAt: null}})`
  - `findByProfileAndWorkspace`/`findFirst` — ตัด `workspace: {deletedAt: null}` (ใช้ `deletedAt` ของ membership ที่ cascade แล้ว)
  - ลบ `findByWorkSpaceName` (dead code) + mock ใน spec
  - เพิ่ม `softDeleteByWorkspaceId(workspaceId)` — `updateMany` (cascade)
- `ProfilePrismaRepository.assignToMemberShip(profileId, workspaceId, roleId, tenantId)` — เขียน `tenantId` ด้วย
- `MembershipAssignOwner` command + contract ของผู้เรียก (`auth`'s `IProfileRepository.assignOwner`, `tenant`'s
  `IMembershipRepository.assignOwner`) → `{profileId, workspaceId, tenantId}` — signup ส่ง `tenant.id`, workspace create ส่ง
  `tenantId` ของ workspace ปัจจุบัน
- `UserInviteOrchestrator` — command มี `tenantId` (จาก action) ใช้ทั้งนับและสร้าง membership
- Public Service ใหม่ `softDeleteMembershipsOfWorkspace(workspaceId)` (`pnpm gen:usecase --kind mutation`) — ให้ tenant เรียก

### 5. tenant — cascade ตอนลบ workspace

- contract ของ tenant `IMembershipRepository` — เพิ่ม `softDeleteMembershipsOfWorkspace(workspaceId)`
- `WorkSpaceDeleteOrchestrator` — soft-delete workspace **และ** membership ใน `$transaction` เดียว: ใช้
  `PrismaUnitOfWorkFactory` (แบบ signup) ให้ `WorkSpacePrismaRepository(tx)` + `profilePublicService(tx)` ผูก `tx` เดียวกัน —
  พังครึ่งทางไม่ได้ (ถ้า membership ค้างอยู่ ผู้ใช้จะ resolve เข้า workspace ที่ลบแล้ว = bug T3 กลับมา)

### 6. rooms

- `RoomEntity` + DTO — เพิ่ม `tenantId`; `toPersistence` ใช้ scalar `workSpaceId` + `tenantId` (เลิก `connect`)
- `countByTenantOfWorkSpaceId(workSpaceId)` → **`countByTenantId(tenantId)`**
- `RoomCreate`/`RoomBatchCreate` orchestrator — ใช้ `command.tenantId` นับ และใส่ใน entity ที่สร้าง

### 7. actions

`roomCreate`, `roomBatchCreate`, `userInvite` — เติม `tenantId` จาก `getAuthorizedActionContext()` เข้า command (เหมือน
`workSpaceId`) — schema ของ command เพิ่ม `tenantId: z.string().optional()` (server เติมเสมอ ไม่รับจาก client)

### 8. อื่นๆ

- `prisma/seed-e2e-workspace.ts` — ห้องที่สร้างใส่ `tenantId` ของ workspace
- `architecture/schemaOwnership.baseline.ts` — ลบ 6 รายการ (rooms/users ทั้งหมด) → เหลือ meter + billing
- `CLAUDE.md` — หัวข้อ Server Action: context คืน `tenantId` ด้วย + กติกา "ห้ามอ่านข้อมูลธุรกิจจาก ALS ใน orchestrator"
- `schema-boundary-separation.md` — ปรับตาราง phase (phase 2 นิยามใหม่, phase 3 rooms รวมแล้ว)

### นอกขอบเขต

- **meter** (`MeterReading` ไม่มี `workSpaceId`, join `room.workSpaceId`) → phase ถัดไป
- **billing** (11 FK, 30 join) → phase 5
- `checkExpired(workSpaceId)` ของ tenant ยังรับ `workSpaceId` (ภายใน tenant resolve เอง) — ไม่เปลี่ยน signature ใน phase นี้

## Tests

### Business rule tests

**Rule A — plan limit นับข้ามทุก workspace ของ tenant เดียวกันเท่านั้น**
- `room.prisma.repository.spec` / `memberShip.prisma.repository.spec` — `it('Rule A: counts rooms|members of every workspace of the
  tenant and nothing from other tenants')` → `where` = `{tenantId, deletedAt: null}` ไม่มี workspace join
- `roomCreate`/`roomBatchCreate`/`userInvite.orchestrator.spec` — `it('Rule A: checks the plan limit against the tenant-wide count
  of the command tenant')`

**Rule B — ทุกห้อง/สมาชิกใหม่ต้องมี `tenantId` ของ workspace นั้น**
- `roomCreate`/`roomBatchCreate.orchestrator.spec`, `userInvite.orchestrator.spec`, `membershipAssignOwner.orchestrator.spec`,
  `signupEmail.orchestrator.spec`, `workSpaceCreate.orchestrator.spec` — `it('Rule B: stores the tenantId …')`
- `roomTenantScope.int-spec.ts` (ใหม่, dev DB) — `it('Rule B: the database rejects a room or membership without tenantId')`
  (NOT NULL) + `it('Rule B: every existing room and membership has the tenantId of its workspace')` (ผล backfill)

**Rule C — ลบ workspace แล้ว membership ถูกลบด้วยแบบ atomic**
- `workSpaceDelete.orchestrator.spec` — `it('Rule C: soft-deletes the memberships of the deleted workspace in the same
  transaction')` + `it('Rule C: keeps the workspace if the membership cascade fails')`
- int-spec — `it('Rule C: no live membership points to a deleted workspace')` (ผล backfill)

**Rule D — authorization ไม่พาเข้า workspace ที่ถูกลบ (หลังตัด join)**
- `memberShip.prisma.repository.spec` — `findFirst`/`findByProfileAndWorkspace` ไม่มี `workspace` ใน `where` (Rule D/E ของ T3
  เดิมเปลี่ยน assertion ตาม) — ความถูกต้องมาจาก Rule C

**Rule E — context มี `tenantId` ของ workspace ที่ active**
- `authorize.orchestrator.spec` — `it('Rule E: returns the tenantId of the resolved workspace')`,
  `it('Rule E: rejects when the workspace has no tenant')`
- `actionContext` — `tenantId` อยู่ในผลลัพธ์และ audit context

**Rule F — ไม่มีการข้าม domain ของ rooms/users เหลือ**
- `architecture/schemaOwnership.spec.ts` — baseline ลด 6 รายการ (ratchet บังคับให้ลบ)

### Wiring/plumbing tests

- action spec ของ `roomCreate`/`roomBatchCreate`/`userInvite` — `tenantId` จาก context เข้า command (client override ไม่ได้)
- `workSpacePublic.service.spec` — `findTenantIdByWorkSpaceId` ผ่าน UseCase + ALS
- `findTenantIdById` ห่อ cache ด้วย key/tag `workspace-tenant:<id>`
- `architecture/readUseCaseLogging.spec.ts` — เพิ่ม `WorkSpaceFindTenantIdUseCase` (read → debug)
- `tsc --noEmit`

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`
2. **ผู้ใช้:** query ตรวจก่อน migrate (แถวที่ workspace หาไม่เจอ = 0) → `make migrate` → `make prisma-generate`
3. `prisma migrate diff --exit-code` → No difference
4. `pnpm test:int` → Rule B/C ของ DB
5. `pnpm test:e2e`
6. Manual: สร้างห้อง/batch/เชิญสมาชิกจนเกิน limit (นับรวมทุก workspace ของ tenant) → ถูกปฏิเสธ — ลบ workspace ที่ไม่ได้ใช้
   → สมาชิกของ workspace นั้นหายจาก `/users` ของ workspace นั้น และ login ไม่หลุดเข้าไปอีก

## ผลการ implement (ส่วนของ Claude)

ทำครบทุกข้อตามแผน — ไฟล์หลัก:
- rooms: `RoomEntity.tenantId`, `countByTenantId`, `toPersistence` (scalar `workSpaceId` + `tenantId`) แยกจาก
  `toUpdatePersistence` (ไม่แตะ `tenantId`), orchestrator 2 ตัว + action 2 ตัว
- users: `countByTenantId`, `softDeleteByWorkspaceId`, ตัด join `workspace.deletedAt` 2 จุด, ลบ `findByWorkSpaceName`,
  `assignToMemberShip(…, tenantId)`, `MembershipAssignOwner` + invite, `ProfilePublicService.softDeleteMembershipsOfWorkspace`
- tenant: `findTenantIdById` (cache `workspace-tenant:<id>` ใน infrastructure), `WorkSpacePublicService.findTenantIdByWorkSpaceId`,
  contract `IMembershipRepository` (+`tenantId`, +cascade), `WorkSpaceDeleteUseCase` เปิด unit of work แบบ signup
- auth: `AuthorizeOrchestrator` คืน `tenantId`, `getAuthorizedActionContext()` คืน + ใส่ audit context, signup ส่ง `tenant.id`
- use case ใหม่ 2 ชุดสร้างด้วย `pnpm gen:usecase` (`WorkSpaceFindTenantId` read, `MembershipSoftDeleteByWorkspace` mutation)
- schema + migration `20261002120000_tenant_scope_on_rooms_and_memberships` (เขียนเอง — SQL ที่ Prisma generate จะ
  `ADD COLUMN … NOT NULL` ตรงๆ ซึ่งล้มกับแถวเดิม ตรวจด้วย `prisma migrate diff` แบบ offline แล้ว) — ชื่อ index/constraint ตรงกับที่
  Prisma คาด
- `prisma/seed-e2e-workspace.ts` — ใส่ `tenantId` และเลิก `include: {workspace}` (relation ถูกลบ)
- baseline ลด 6 รายการ (ratchet บังคับ: code 4 รายการกลายเป็น stale ทันทีที่แก้ repository)

**TDD:** spec ใหม่/ที่แก้ red 68 test ใน 20 ไฟล์ก่อนแก้ (รวม test เดิมที่ mock method ใหม่) → green — test เดิม 2 ข้อที่ assert การ
นับด้วย `'ws-1'` (กติกาเดิม "นับข้าม tenant" ผ่านกลไกเดิม) เปลี่ยนเป็น `'tenant-1'` — `roomTenantScope.int-spec.ts` red 3/4
ก่อน migrate (Rule C ผ่านอยู่แล้วเพราะตอนนี้ไม่มี membership ค้างของ workspace ที่ถูกลบ — เป็น guard ต่อจากนี้)

**ผล (ก่อนผู้ใช้ generate/migrate):** `pnpm lint` 0 error, `pnpm test` 360 files / 2034 tests ผ่าน — `tsc` เหลือ 6 error
ทั้งหมดเป็น "`tenantId` does not exist" ใน Prisma type ที่ยังไม่ generate ใหม่

**ผลหลังผู้ใช้ migrate + generate (2026-10-02):**
- `make migrate` ครั้งแรกล้มด้วย `P1013 scheme is not recognized` — สาเหตุมาจาก fix `d5d156a` (CLI อ่าน `DIRECT_URL`): `Makefile`
  ทำ `include .env` + `export` ซึ่ง make เก็บเครื่องหมาย `"` ของ `.env` ไว้ในค่า → Prisma ได้ `"postgresql://…"` — แก้ใน `Makefile`
  ให้ตัด `"` หัวท้ายของ `DIRECT_URL`/`DATABASE_URL` หลัง include (ก่อนหน้านี้ไม่เจอเพราะ config อ่านแค่ `DATABASE_URL` ที่ recipe
  ตั้งผ่าน shell ซึ่งตัด `"` ให้เอง)
- `tsc --noEmit` ผ่าน — หลัง generate เจอ test เดิมของ phase 0 (`workSpacesSchema.int-spec.ts`) ที่ assert ว่า FK `Room → WorkSpaces`
  ยังอยู่ ซึ่งขัดกับ phase 2 โดยตั้งใจ (ถ้ารันตอนนี้จะ insert แถวจริงแทนที่จะถูกปฏิเสธ) — ลบข้อนั้นออก แทนด้วย comment ชี้ไป Rule F
- `prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference detected
- `pnpm test:int` 4 files / 27 tests ผ่าน (`roomTenantScope.int-spec.ts` 4/4 green)
- `pnpm test` 360 files / 2034 tests ผ่าน, `pnpm lint` 0 error (34 warning เท่าเดิม)
- `pnpm test:e2e` 13 passed, 1 skipped (skip ตามเงื่อนไขข้อมูลใน spec เดิม)

**ยังเหลือ:** Verification ขั้น 6 (manual) — ผู้ใช้

---

## ส่วนเพิ่ม A: นับ seat ผู้ใช้เป็นจำนวนคนไม่ซ้ำ (ไม่ใช่จำนวน membership)

> **สถานะ:** ✅ Implemented (2026-10-02) — เหลือ manual verification + review ก่อน commit — ผู้ใช้พบ gap ระหว่าง manual
> verification ของ phase 2 และให้รวมเข้า phase 2 (branch เดียวกัน)

### บริบท/ปัญหา

- `MemberShipPrismaRepository.countByTenantId` (`server/users/infrastructure/memberShip.prisma.repository.ts:64`) นับ
  **แถว** `Membership` ของ tenant: `count({where: {tenantId, deletedAt: null}})`
- การสร้าง workspace (`WorkSpaceCreateOrchestrator` → `IMembershipRepository.assignOwner` → `ProfilePublicService` →
  `MembershipAssignOwner`) เพิ่ม membership ให้ owner คนเดิม 1 แถวต่อ workspace และ**ไม่ได้เช็ค user limit** — จึงผ่านไปเงียบๆ
- ผลคือ owner ที่มี 3 workspace กิน seat 3 ที่ และ `UserInviteOrchestrator` (`server/users/applications/user-invite/userInvite.orchestrator.ts:31`)
  ส่ง `currentCount` ที่เกินจริงให้ `TenantUserLimitCheckOrchestrator` → เชิญคนใหม่ไม่ได้ทั้งที่จำนวนคนจริงยังไม่ถึง limit ของแผน
- **ไม่ใช่ regression ของ phase 2** — `countByTenantOfWorkSpaceId` เดิมบน `develop` ก็นับแถวผ่าน `workspace: {tenantId}` แบบเดียวกัน
- ตอนนี้มีแค่ owner ที่มีหลาย membership ได้ (invite ปฏิเสธอีเมลที่มีอยู่แล้วด้วย `EmailAlreadyExistsError`) แต่ถ้าวันหน้าเพิ่ม
  "เพิ่มสมาชิกเดิมเข้า workspace อื่น" ปัญหาเดียวกันจะเกิดกับทุก role

### การตัดสินใจ

- **นับจำนวนคนไม่ซ้ำ (`profileId` distinct) ต่อ tenant** แทนกฎพิเศษ "OWNER นับ 1" — seat ของแผนหมายถึงจำนวนคน, ครอบคลุม owner
  โดยไม่ต้องมีเงื่อนไข role, ไม่พังเมื่อเปิดให้คนเดิมอยู่หลาย workspace, และไม่มีกรณีมุมแบบ workspace ที่มี OWNER 2 คน
- **ใช้ `groupBy` ของ Prisma ไม่ใช่ `$queryRaw` `COUNT(DISTINCT …)`** (เปลี่ยนจากที่เสนอตอนคุย) — `server/` ยังไม่มี raw SQL เลย และ raw SQL
  มองไม่เห็นโดย `architecture/schemaOwnership.spec.ts` (ตรวจ `client.<model>`) จะกลายเป็นช่องโหว่ของกติกา data ownership — จำนวนแถวที่
  `groupBy` คืนมา = จำนวนคนใน tenant ซึ่งถูกคุมด้วย limit ของแผนอยู่แล้ว (หลักสิบถึงหลักร้อย) จึงไม่มีปัญหาเรื่องขนาด
- ไม่แตะ schema/migration — `Membership.tenantId` + `@@index([tenantId])` จาก phase 2 ใช้ได้เลย

### แนวทางแก้ไข

**users — repository** (`memberShip.repository.ts` + `memberShip.prisma.repository.ts`): เปลี่ยนชื่อ `countByTenantId` →
`countDistinctProfilesByTenantId` ให้ชื่อบอกความหมาย (ผู้เรียกมีที่เดียว)

```ts
// นับ "คน" ไม่ใช่ membership — owner ที่มีหลาย workspace = 1 seat (ส่วนเพิ่ม A ของ phase 2)
public async countDistinctProfilesByTenantId(tenantId: string): Promise<number> {
    const rows = await this.client.membership.groupBy({
        by: ['profileId'],
        where: {tenantId, deletedAt: null},
    });
    return rows.length;
}
```

**users — orchestrator** (`userInvite.orchestrator.ts`): เรียก `countDistinctProfilesByTenantId(tenantId)` แทน — นอกนั้นเหมือนเดิม

**tenant / rooms / frontend:** ไม่เปลี่ยน (`TenantUserLimitCheckOrchestrator` รับ `currentCount` เหมือนเดิม — ความหมายของ count ถูกต้องขึ้นเท่านั้น)

### Tests

#### Business rule tests

- **Rule A — owner ที่มีหลาย workspace นับเป็น 1 seat**
  - `memberShip.prisma.repository.int-spec.ts` (ใหม่, DB จริงใน transaction ที่ rollback ทิ้งท้ายเสมอ — ไม่ทิ้งข้อมูล):
    `it('counts an owner of three workspaces as one seat')` — สร้าง profile 1 คน + membership 3 workspace ของ tenant เดียวกัน → `1`
  - `it('counts each distinct person once across workspaces')` — owner 3 membership + สมาชิกอีก 1 คน → `2`
- **Rule B — สมาชิกที่ถูกลบ (soft-delete) คืน seat** — `it('does not count a person whose memberships are all removed')`
  — คนที่ membership ทุกแถว `deletedAt` ไม่ null ไม่ถูกนับ, คนที่ยังเหลือ membership ที่ live อย่างน้อย 1 แถวยังถูกนับ 1
- **Rule C — ไม่นับคนของ tenant อื่น** — `it('ignores members of another tenant')`
- **Rule D — เชิญได้เมื่อจำนวนคนจริงยังไม่ถึง limit** — `userInvite.orchestrator.spec.ts`:
  `it('passes the distinct-person count to the user limit check')` — mock `countDistinctProfilesByTenantId` คืน `1` →
  `checkCanCreateUser` ได้ `currentCount: 1`

#### Wiring/plumbing tests

- `memberShip.prisma.repository.spec.ts` — แก้ test เดิมของ `countByTenantId`: `groupBy` ถูกเรียกด้วย
  `{by: ['profileId'], where: {tenantId: 'tenant-1', deletedAt: null}}` และคืนจำนวนแถว
- mock ของ `IMemberShipRepository` ใน spec อื่นๆ เปลี่ยนชื่อ method ตาม

### Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`
2. `pnpm test:int` — Rule A-C บน DB จริง (ไม่ต้อง migrate ใหม่)
3. `architecture/schemaOwnership.spec.ts` ยังผ่าน (ไม่มี baseline ใหม่)
4. Manual: owner ที่มีหลาย workspace บนแผนที่จำกัดผู้ใช้ → เชิญสมาชิกได้จนถึงจำนวนคนตามแผนจริง (owner นับ 1)

### ผลการ implement

ทำตามแผนทุกข้อ ไม่มีการเปลี่ยนดีไซน์ — `countByTenantId` → `countDistinctProfilesByTenantId` (`groupBy` by `profileId`) ใน interface +
Prisma repository, `UserInviteOrchestrator` เรียกชื่อใหม่, mock ใน spec ของ users 4 ไฟล์เปลี่ยนชื่อตาม — spec ใหม่
`server/users/infrastructure/memberShip.prisma.repository.int-spec.ts` เขียนข้อมูลใน `$transaction` แล้ว throw `Rollback` ท้ายทุกข้อ
(ตรวจหลังรันแล้ว: profile/membership `itest-*` ใน dev DB = 0)

**TDD:** red ก่อนแก้ — unit 8 test (repository Rule A + invite 7 ข้อที่ mock ชื่อใหม่) และ integration 4/4 (`countDistinct… is not a
function` หลัง seed สำเร็จ ยืนยันว่า seed + rollback ทำงาน) → green

**ผล:** `tsc --noEmit` ผ่าน, `pnpm lint` 0 error (34 warning เท่าเดิม), `pnpm test` 360 files / 2034 tests, `pnpm test:int` 5 files /
31 tests ผ่าน — ไม่มี schema/migration เปลี่ยน, baseline ของ `schemaOwnership` ไม่เพิ่ม

**ยังเหลือ:** Verification ขั้น 4 (manual) — ผู้ใช้

