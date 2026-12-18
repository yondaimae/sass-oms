# Feature: Workspace Management (จัดการ Workspace ของ Tenant)

> **สถานะ:** ✅ **Implemented** — โค้ดทุก layer ตามแผนนี้ถูก implement แล้วด้วย TDD (spec ก่อน confirm red
> แล้วค่อยเขียน implementation ให้ผ่านทีละไฟล์) `pnpm lint` (0 errors, warning เท่าเดิมกับ baseline),
> `pnpm test` (1166 tests ผ่านทั้งหมด), `tsc --noEmit` (ไม่มี type error ใหม่จากงานนี้เลย — error ที่เหลือ
> ทั้งหมดเป็น baseline เดิมของ repo ที่ไม่เกี่ยวข้อง) และ `pnpm build` (Next.js build ผ่าน, `/workspaces`
> ขึ้นเป็น route แยกต่างหากจริงตามที่ตั้งใจ) ผ่านหมด ยืนยันด้วย `curl` แล้วว่า `/workspaces` ที่ยังไม่ login
> โดน middleware redirect ไป `/signin` จริง (ข้อ 9.1) — **ยังไม่ได้ทดสอบผ่าน browser จริงแบบ login เป็น
> OWNER** (ไม่มี browser tool ในสภาพแวดล้อมนี้) ผู้ใช้ควรทำตามหัวข้อ Verification ข้อ 6 (Manual verification)
> เองก่อนถือว่าเสร็จสมบูรณ์ ยังเหลือ `pnpm exec tsx prisma/seed-workspace-management-phase.ts` ที่
> **user ต้องรันเอง** กับ DB dev ก่อน feature นี้จะใช้งานได้จริง (ดูหัวข้อ Verification)

## บริบท/ปัญหา

โจทย์จาก user:

- แผน Free จำกัด 1 workspace ต่อ tenant
- แผน Reference ไม่จำกัด (unlimited)
- Role `OWNER` (ของ tenant) จัดการ CRUD workspace ได้
- Role `OPERATOR` ทำอะไรกับ workspace ไม่ได้เลย

Trace โค้ดจริงพบสิ่งสำคัญที่กระทบขอบเขตของงานนี้โดยตรง:

1. **ไม่มีกลไก "สลับ workspace" อยู่ในระบบเลย** — `AuthorizeOrchestrator.execute()`
   (`server/auth/applications/authorize/authorize.orchestrator.ts:22`) resolve workspace ที่ใช้งานอยู่ด้วย
   `memberShipRepository.findFirst(profileId)` เท่านั้น (ไม่มี `orderBy`, ไม่มีพารามิเตอร์ให้เลือก workspace)
   ทุก request ในระบบ (rooms/billing/meter/settings ทั้งหมด) จึงผูกกับ "workspace แรกที่เจอ" ของ user คนนั้น
   ตลอดมา ไม่เคยรองรับ 1 tenant หลาย workspace มาก่อนแม้แต่ตอนเดียว
2. **[ยืนยันกับ user แล้ว]** รอบนี้ทำเฉพาะ CRUD + plan limit + permission ของหน้า "จัดการ workspace" เท่านั้น
   — เรื่อง "สลับ workspace ให้ใช้งานจริงข้ามหน้ารูม/บิล/มิเตอร์" เป็นคนละเรื่อง แยกทำเป็น follow-up doc
   ทีหลัง (ดู `Non-goals` และ Follow-up ท้ายไฟล์) — เพราะแตะ session/auth resolution ที่ทุก request ใช้ร่วมกัน
   ไม่ใช่แค่หน้าจอปิดตัวเองแบบ CRUD ทั่วไป
3. **[ยืนยันกับ user แล้ว]** แผน Basic/Starter ก็จำกัดที่ 1 workspace เหมือน Free (ไม่ได้ขอ allowance พิเศษ) —
   multi-workspace เป็นความสามารถเฉพาะแผน Reference เท่านั้นในเฟสนี้ สอดคล้องกับการที่ยังไม่มี switcher
   ในเฟสนี้ (ไม่มีประโยชน์ที่จะขายความสามารถที่ใช้ต่อไม่ได้จริง)
4. `WorkSpaces` model มี `deletedAt DateTime?` อยู่แล้ว (`prisma/schema/workspaces.prisma:14`) — **ไม่ต้องแก้ Prisma
   schema/migration เลยรอบนี้** ต่างจาก user-management ที่ต้องเพิ่ม column ใหม่
5. `IWorkSpaceRepository.findById`/`findByTenantId` (`server/workSpaces/infrastructure/prisma/workSpace.prisma.repository.ts:26,33`)
   **ไม่กรอง `deletedAt: null`** เลยสักจุด — วันนี้ไม่มีผลอะไรเพราะไม่มีใครเรียก `markAsDeleted()`/set `deletedAt`
   จริง แต่พอรอบนี้เพิ่ม soft-delete จริง ถ้าไม่แก้ query จะเกิดปัญหาแบบเดียวกับ Rule K ของ
   `docs/feature/users/user-management.md` (workspace ที่ "ลบ" ไปแล้วยังถูก resolve เป็นของจริงได้อยู่) —
   ต้องแก้ไปพร้อมกัน (ดูข้อ 3 ในแนวทางแก้ไข)
6. Pattern การเช็ค plan limit ("global ต่อ tenant") มี `TenantLimitEvaluationService` +
   `findFeatureLimitContextByWorkSpaceId(workSpaceId, featureKey)` ที่ generalize ไว้แล้วตั้งแต่ user_management
   เป็น consumer ตัวที่ 2 (`docs/feature/users/user-management.md` ข้อ 3) — งานนี้เป็น **consumer ตัวที่ 3**
   (room/user/workspace) เพิ่ม `TenantWorkspaceLimitCheckOrchestrator`/`UseCase` มิเรอร์ของเดิมได้เลย ไม่ต้อง
   generalize อะไรเพิ่ม
7. workspace ใหม่ที่สร้างจะใช้งานไม่ได้เลยถ้าไม่มี `Membership` ผูกกับมัน (ทุกหน้าที่ resolve workspace context
   อาศัย `findFirst(profileId)` ผ่าน Membership) — ต้อง auto-assign ผู้สร้างเป็น `OWNER` ของ workspace ใหม่ทันที
   ตอนสร้างสำเร็จ (เหมือน `signupEmail.orchestrator.ts:58` ที่ assign OWNER ให้ workspace แรกตอน signup) —
   ไม่งั้นข้อมูล workspace ที่สร้างจะเป็น orphan ที่ใครเข้าไม่ได้เลย
8. `server/workSpaces` ยังไม่มี contract ข้าม domain ใดๆ เลย (ไม่มี `domain/contracts/`) — ต้องสร้างใหม่ 2 ตัวตาม
   Cross-Domain DI pattern: (a) เช็ค plan limit จาก `tenant` domain (b) assign membership OWNER จาก `users`
   domain

## ขอบเขต (ยืนยันกับ user แล้ว)

1. **Reference plan unlimited, Free/Basic/Starter จำกัด 1 workspace ต่อ tenant** (ตามข้อ 3 ด้านบน)
2. **รอบนี้ไม่ทำ workspace switcher** — หน้า "จัดการ workspace" ใหม่ (`/workspaces`) ทำได้แค่ list/create/rename
   (name+description)/soft-delete เท่านั้น ไม่ใช่ช่องทางเปลี่ยน workspace ที่ใช้งานอยู่ (ดู Non-goals)
3. **แก้ไข (update) จำกัดแค่ name/description** — ไม่แตะ logo/address/mobile/phone (field พวกนั้นยังแก้ผ่าน
   `/settings/information` เดิม ที่แก้ได้แค่ "workspace ที่ active อยู่ตอนนี้" เท่านั้น) เพื่อไม่ให้ 2 หน้าซ้อนกัน
   แก้ข้อมูลชุดเดียวกันจนสับสนว่าที่ไหนคือ source of truth
4. **ลบ = soft delete** (ตั้ง `deletedAt`) — ตรงกับ convention เดิมของ Room/Membership ทั้งคู่
5. **ห้ามลบ workspace ที่ actor กำลัง active อยู่ตอนนี้** (ดูเหตุผลเต็มในแนวทางแก้ไข ข้อ 5.3) — เป็นทางออกที่ง่าย
   และปลอดภัยที่สุดสำหรับเฟสที่ยังไม่มี switcher (กันไม่ให้ตัวเองล็อกตัวเองออกจากระบบโดยไม่ได้ตั้งใจ) ผลข้างเคียง
   ที่ยอมรับได้: tenant ที่มี workspace เดียว จะลบ workspace นั้นไม่ได้เลยผ่านหน้านี้ (ถูกต้องแล้ว เพราะ tenant
   ต้องมี ≥1 workspace เสมอ และเราไม่มี flow ให้สร้าง+สลับไป workspace ใหม่ก่อนลบของเดิม)
7. **[ยืนยันกับ user แล้ว]** หน้า `/workspaces` เป็น **full takeover แยกจาก dashboard chrome ทั้งหมด** (ไม่มี
   Sidebar/TopBar) สไตล์เดียวกับ workspace switcher ของ Slack — ไม่ใช่แค่หน้าเมนูอีกอันใต้ Settings/`(protected)`
   เดิม ให้ความรู้สึกว่า "ออกมา" จัดการ workspace เป็นเรื่องสำคัญแยกต่างหาก ไม่ใช่ setting ปลีกย่อย (ดูรายละเอียด
   สถาปัตยกรรมเต็มในแนวทางแก้ไข ข้อ 9)
6. **`SUPER_ADMIN` ไม่ได้รับ permission ของ `workspace_management` เลย** (เสนอโดย Claude, อ้างอิง precedent
   `purchase_plan` ใน `docs/fix/tenant/purchase-plan-owner-only.md` — ที่ตัด `SUPER_ADMIN` ออกด้วยเหตุผลว่าเป็น
   platform-level account ไม่ใช่สมาชิกของ tenant ใดเป็นการเฉพาะ, งานจัดการ workspace ของ tenant ก็เป็น
   self-service ระดับ tenant เหมือนกัน) — **ถ้า user ต้องการให้ `SUPER_ADMIN` มีสิทธิ์นี้ด้วย แจ้งได้ก่อน
   implement** เพราะเป็นแค่ data row ใน `RolePermission` แก้ทีหลังง่าย ไม่กระทบโครงโค้ด

### Non-goals (ไม่ทำรอบนี้)

- Workspace switcher (เปลี่ยน workspace ที่ใช้งานอยู่ข้ามหน้ารูม/บิล/มิเตอร์/settings) — บันทึกเป็น follow-up
  doc แยกต่างหาก (ดูท้ายไฟล์) เพราะแตะ `AuthorizeOrchestrator`/`getAuthorizedActionContext` ที่ทุก request ใช้
- แก้ไข logo/address/mobile/phone ของ workspace อื่นที่ไม่ใช่ workspace ที่ active อยู่ — ต้องมี switcher ก่อน
  ถึงจะทำเรื่องนี้ได้อย่างมีความหมาย
- Invite สมาชิกเข้า workspace ที่เพิ่งสร้าง (นอกจากผู้สร้างที่ auto-assign เป็น OWNER) — ใช้หน้า `/users` เดิมได้
  อยู่แล้วหลังสร้าง workspace เสร็จ (แต่ต้องมี switcher ก่อนถึงจะ invite เข้า workspace ที่ไม่ใช่ตัว active ได้จริง
  — ข้อจำกัดเดียวกับข้อบนนี้)
- Hard delete / กู้คืน (`reactivate`) workspace ที่ถูก soft-delete แล้ว

## แนวทางแก้ไข

### 1. Prisma Schema

**ไม่ต้องแก้เลย** — `WorkSpaces.deletedAt` มีอยู่แล้ว (ดูบริบทข้อ 4)

### 2. Seed Data (`prisma/seed.ts`, fresh-seed path)

- `featureData`: เพิ่ม `{key: 'workspace_management', name: 'Workspace Management', description: 'Can manage workspaces'}`
- `planFeatureData`: เพิ่ม `{planId: 'FreeTrial'|'Basic'|'Starter'|'Reference', featureKey: 'workspace_management'}`
  ครบทั้ง 4 แผน (core operation ไม่ใช่ tier-gated — ทุกแผนต้องเห็นเมนูนี้ได้ แค่ limit ต่างกัน)
- `featureLimitData`: เพิ่ม `{featureKey:'workspace_management', value:1, planId:'FreeTrial', unit:'workspace'}`,
  เหมือนกันสำหรับ `Basic`/`Starter` — **ไม่เพิ่ม row ให้ `Reference`** (ไม่มี row = unlimited ตาม pattern เดิมของ
  `room_management`)
- `permissionsData`: เพิ่ม `view_workspace`/`add_workspace`/`change_workspace`/`delete_workspace` ทุกตัวผูก
  `featureKey: 'workspace_management'`
- `rolePermissionData`: เพิ่มเฉพาะ `EnumRole.OWNER` ครบ 4 permission (`view_workspace`/`add_workspace`/
  `change_workspace`/`delete_workspace`) — **ไม่เพิ่มให้ `SUPER_ADMIN`/`OPERATOR`/`USER` เลย** (ตรงตามขอบเขตข้อ
  6 และโจทย์ user ข้อ 4)
- `menuData`: เพิ่ม `{title: 'พื้นที่ทำงาน', icon: 'building-2', url: '/workspaces', featureKey:
  'workspace_management', number: 7}` (ต่อจาก `เจ้าหน้าที่` ที่ number 6)

**Idempotent script สำหรับ DB ที่ seed ไปแล้ว** — `prisma/seed-workspace-management-phase.ts` ใหม่ (user รันเอง
ตาม [[feedback_prisma_migration_commands]]): `upsert` Feature/PlanFeature (4 แผน)/FeatureLimit (3 แผน ไม่รวม
Reference)/Permission (4 ตัว)/RolePermission (OWNER 4 แถว) + `findFirst`/`create` Menu row ถ้ายังไม่มี (pattern
เดียวกับ `seed-user-management-phase.ts`)

### 3. Workspaces Domain — แก้ query เดิมให้กรอง `deletedAt` (ผลกระทบจากการเพิ่ม soft-delete จริง)

`server/workSpaces/infrastructure/prisma/workSpace.prisma.repository.ts`:

- `findById(id)` — เพิ่ม `deletedAt: null` เข้า `where` (ใช้โดย `workspace-profile-read`/`-update`/
  `-setup-complete`/`-tour-complete` เดิมทุกตัว — ถ้าไม่กรอง workspace ที่ถูกลบไปแล้วจะยังถูกอ่าน/แก้ไขได้ต่อ)
- `findByTenantId(id)` — เพิ่ม `deletedAt: null` เช่นกัน (แม้วันนี้ไม่มีใครเรียกใช้จริงก็ตาม เพื่อความถูกต้อง
  สม่ำเสมอ)
- เพิ่มใหม่ `listByTenantId(tenantId): Promise<WorkSpaceEntity[]>` — `findMany({where:{tenantId, deletedAt:
  null}, orderBy:{createdAt:'asc'}})` ใช้โดยหน้า `/workspaces`
- เพิ่มใหม่ `countByTenantId(tenantId): Promise<number>` — `count({where:{tenantId, deletedAt:null}})` ใช้เช็ค
  plan limit ตอนสร้าง (ไม่ loop, query เดียว)
- เพิ่มใหม่ `softDelete(id): Promise<void>` — `update({where:{id}, data:{deletedAt:new Date()}})`

`IWorkSpaceRepository` (`domain/repositories/workSpace.repository.ts`) ประกาศ method ใหม่ 3 ตัวข้างบนเพิ่ม

### 4. Cross-Domain Contracts ใหม่ (ฝั่ง workspaces = ผู้เรียก)

**4.1** เช็ค plan limit จาก `tenant` domain:

```ts
// server/workSpaces/domain/contracts/tenantLimit.repository.ts
export interface ITenantLimitRepository {
    checkCanCreateWorkspace(params: { workSpaceId: string; currentCount: number; requestedCount: number })
        : Promise<{ allowed: boolean; reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED' }>;
}
```

**4.2** Assign membership OWNER จาก `users` domain (ให้ workspace ใหม่ใช้งานได้จริง — ดูบริบทข้อ 7):

```ts
// server/workSpaces/domain/contracts/membership.repository.ts
export interface IMembershipRepository {
    assignOwner(params: { profileId: string; workspaceId: string }): Promise<void>;
}
```

### 5. `tenant` Domain — consumer ตัวที่ 3 ของ `TenantLimitEvaluationService` (มิเรอร์ room/user)

**5.1** ใหม่: `server/tenant/applications/tenant-workspace-limit-check/tenantWorkspaceLimitCheck.orchestrator.ts`
+ `.usecase.ts` — เหมือน `TenantRoomLimitCheckOrchestrator`/`TenantUserLimitCheckOrchestrator` ทุกอย่างแต่
featureKey = `'workspace_management'`

**5.2** `server/tenant/infrastructure/services/tenantLimitPublic.service.ts`: implement เพิ่มอีก 1 interface
(`ITenantLimitRepository.checkCanCreateWorkspace` ของฝั่ง workspaces) คู่กับของเดิม (`checkCanCreateRoom`,
`checkCanCreateUser`) — ผ่าน usecase ใหม่ตามกฎ "ทุก method ต้องผ่าน UseCase"

**5.3** `server/tenant/di/tenantLimitPublic.container.ts`: wire usecase ใหม่เพิ่ม

### 6. `users` Domain — Public Service ใหม่สำหรับ assign OWNER membership

**6.1** ใหม่: `server/users/applications/membership-assign-owner/membershipAssignOwner.orchestrator.ts` +
`.usecase.ts` — orchestrator สั้นๆ (ไม่มี business rule พิเศษ ตามกฎ Public Service ที่ต้องมี UseCase ครบแม้เป็น
pure passthrough):

```ts
export class MembershipAssignOwnerOrchestrator {
    constructor(private readonly profileRepository: IProfileRepository) {
    }

    async execute(command: { profileId: string; workspaceId: string }): Promise<void> {
        await this.profileRepository.assignToMemberShip(command.profileId, command.workspaceId, 'OWNER');
    }
}
```

**6.2** `server/users/infrastructure/services/profilePublic.service.ts`: ขยายให้ implement เพิ่ม
`IMembershipRepository` (ของฝั่ง workspaces) นอกจาก `IProfileNameRepository` (ของ billing) เดิม — เพิ่ม
constructor param `membershipAssignOwnerUseCase` + method `assignOwner(params)`

**6.3** `server/users/di/profilePublic.container.ts`: wire usecase ใหม่เพิ่ม

### 7. Workspaces Domain — ตัวฟีเจอร์จริง (list / create / update / delete)

**7.1** Errors ใหม่ (`server/workSpaces/domain/errors/workSpace.error.ts`, เก็บของเดิมไว้ทั้งหมด):

```ts
export class WorkSpaceLimitExceededError extends DomainError { /* code: 'error.workSpace.limitExceeded', 400 */ }
export class WorkSpacePlanExpiredError extends DomainError { /* code: 'error.workSpace.planExpired', 402 */ }
export class WorkSpaceCannotDeleteActiveError extends DomainError { /* code: 'error.workSpace.cannotDeleteActive', 400 */ }
```

`WorkSpaceNotFoundError` เดิมใช้ซ้ำสำหรับ scope guard (id ไม่เจอ หรือเจอแต่เป็นของ tenant อื่น — ไม่แยก error
เพื่อไม่ leak ว่า id นั้นมีอยู่จริงในระบบแต่เป็นของ tenant อื่น เหมือน Rule J ของ user-management)

**7.2** DTO ใหม่ (`server/workSpaces/applications/dto/workSpaceManage.dto.ts`, แยกไฟล์จาก `workSpace.dto.ts`
เดิมที่เป็นของ profile-read/update/setup/tour):

```ts
export const WorkSpaceManageCreateSchema = z.object({
    name: z.string().min(3, MessageKeyMap.validate.required),
    description: z.string().optional().nullable(),
    workSpaceId: z.string().optional(), // workspace ปัจจุบันของ actor — ใช้ resolve tenantId, เติมจาก action
    actorId: z.string().optional(),     // เติมจาก action — ใช้ assign เป็น OWNER ของ workspace ใหม่
});

export const WorkSpaceManageUpdateSchema = z.object({
    id: z.string().min(1, MessageKeyMap.validate.required), // workspace เป้าหมายที่จะแก้
    name: z.string().min(3, MessageKeyMap.validate.required),
    description: z.string().optional().nullable(),
    workSpaceId: z.string().optional(), // workspace ปัจจุบันของ actor — ใช้ resolve tenantId สำหรับ scope guard
});

export const WorkSpaceManageDeleteSchema = z.object({
    id: z.string().min(1, MessageKeyMap.validate.required),
    workSpaceId: z.string().optional(), // ใช้ทั้ง resolve tenantId (scope guard) และเช็ค "ไม่ใช่ workspace ที่ active อยู่"
});
```

Response ของ list — `IResponseWorkSpaceListItem { id: string; name: string; description?: string | null;
createdAt: Date }` (ตั้งใจไม่ export field อื่นของ entity ออกไป เหมือน `IResponseWorkSpaceProfile` เดิม)

**7.3** Use-cases ใหม่ (แต่ละอันมี orchestrator + usecase ตาม pattern มาตรฐาน):

- `applications/workspace-list/` — resolve `tenantId` จาก `workSpaceRepository.findById(workSpaceId)` แล้ว
  `listByTenantId(tenantId)`
- `applications/workspace-create/` — ลำดับ:
  1. `currentWorkspace = workSpaceRepository.findById(workSpaceId)` → ไม่เจอ throw `WorkSpaceNotFoundError`
  2. `currentCount = workSpaceRepository.countByTenantId(currentWorkspace.tenantId)`
  3. `tenantLimitRepository.checkCanCreateWorkspace({workSpaceId, currentCount, requestedCount:1})` → ไม่ผ่าน
     throw `WorkSpacePlanExpiredError`/`WorkSpaceLimitExceededError`
  4. `workSpaceRepository.create({name, description, tenantId: currentWorkspace.tenantId})` → ไม่สำเร็จ throw
     `CreateWorkSpaceError` (เดิม)
  5. `membershipRepository.assignOwner({profileId: actorId, workspaceId: newWorkspace.id})` (ดูบริบทข้อ 7 —
     ขาดขั้นตอนนี้ = workspace ใหม่เป็น orphan ที่ไม่มีใครเข้าได้เลย)
- `applications/workspace-update/` — ลำดับ:
  1. `target = workSpaceRepository.findById(command.id)` → ไม่เจอ throw `WorkSpaceNotFoundError`
  2. `current = workSpaceRepository.findById(command.workSpaceId)` → resolve tenant ของ actor
  3. `target.tenantId !== current.tenantId` → throw `WorkSpaceNotFoundError` (scope guard, ข้อ 7.1)
  4. **`target.updateName(command.name)` + `target.updateDescription(command.description ?? null)`
     แยกกัน 2 เมธอด — ห้ามเรียก `target.updateProfile(...)` เด็ดขาด** เพราะ `updateProfile` เซ็ต
     `logoUrl`/`address`/`mobile`/`phone` เป็น `null` ทั้งหมดถ้าไม่ส่งมา (ดู
     `server/workSpaces/domain/entities/workSpace.entity.ts:138-158`) จะเป็นการล้างข้อมูล profile ของ
     workspace อื่นทิ้งโดยไม่ตั้งใจทุกครั้งที่แก้ชื่อจากหน้านี้ (ดู Rule J ในหัวข้อ Tests)
  5. `workSpaceRepository.update(target)`
- `applications/workspace-delete/` — ลำดับ:
  1. `target = workSpaceRepository.findById(command.id)` → ไม่เจอ throw `WorkSpaceNotFoundError`
  2. `current = workSpaceRepository.findById(command.workSpaceId)` → resolve tenant ของ actor
  3. `target.tenantId !== current.tenantId` → throw `WorkSpaceNotFoundError` (scope guard เดียวกับ update)
  4. `command.id === command.workSpaceId` → throw `WorkSpaceCannotDeleteActiveError` (ขอบเขตข้อ 5)
  5. `workSpaceRepository.softDelete(command.id)`

**7.4** `server/workSpaces/di/workSpace.container.ts` — เพิ่ม wiring ของ 4 usecase ใหม่, import
`tenantLimitPublicService()` จาก `server/tenant/di/tenantLimitPublic.container` และ `profilePublicService()`
จาก `server/users/di/profilePublic.container` (Public Service เท่านั้น ไม่ import Prisma repo ข้ามโดเมนตรงๆ)

### 8. Server Actions (`server/workSpaces/infrastructure/actions/`)

| Action | requiredPermission | หลังสำเร็จ |
|---|---|---|
| `workspaceList.action.ts` | `view_workspace` | - |
| `workspaceCreate.action.ts` | `add_workspace` | `revalidatePath('/workspaces')` |
| `workspaceUpdate.action.ts` | `change_workspace` | `revalidatePath('/workspaces')` |
| `workspaceDelete.action.ts` | `delete_workspace` | `revalidatePath('/workspaces')` |

`workspaceCreateAction`/`workspaceDeleteAction` ต้องส่ง `actorId`/`workSpaceId` เข้า command ด้วย (จาก
`getAuthorizedActionContext`) เพราะ orchestrator ต้องใช้จริง (ไม่ใช่แค่ audit log)

### 9. Frontend — Full-takeover route แยกจาก dashboard chrome (Slack-style switcher)

**[อัปเดตหลัง discuss กับ user]** เดิมแผนวางหน้านี้ไว้ที่ `app/(dashboard)/(protected)/workspaces/` (ใช้ Sidebar/
TopBar เดิมเหมือน `/users`/`/rooms`) — user ขอให้แยกออกมาเป็น full takeover แบบ workspace switcher ของ Slack
แทน เพราะอยากให้ผู้ใช้รู้สึกว่ากำลัง "ก้าวเข้าไป" จัดการพื้นที่ทำงานจริงๆ ไม่ใช่แค่กด setting อีกเมนูหนึ่ง

**9.1 ทำไมย้ายออกมาเป็น route นอก `(dashboard)` ได้โดยไม่เสีย auth guard** — เทรซ `proxy.ts` +
`server/share/libs/supabase/proxy.ts:44-63` พบว่า middleware เป็น **default-deny ทั้งเว็บ**: ทุก path ที่ไม่ใช่
`/signin`/`/signup`/`/forgot-password`/`/reset-password`/`/privacy`/`/terms` ต้องมี Supabase user ที่ login แล้ว
เสมอ ไม่ว่าจะอยู่ใน route group ไหน — ดังนั้นวาง `/workspaces` เป็น **top-level route** (sibling ของ
`app/(dashboard)/`, เหมือน `app/signin/`) ยังคงถูก auth guard อยู่เหมือนเดิมทุกประการ ไม่ต้องพึ่ง
`app/(dashboard)/(protected)/layout.tsx`

**9.2 ผลที่ตามมา — ต้องทำ permission check เอง (และ *ไม่* ทำ onboarding gate)**:

- **~~Onboarding-complete gate~~ — ตัดออกแล้ว [อัปเดตหลังเจอ gap ตอนมี switcher]** — แผนแรกคัดลอก gate ของ
  `(protected)/layout.tsx` (redirect ไป `/settings` ถ้า setup ยังไม่ครบ) มาใส่ใน page นี้ด้วย แต่พอมี workspace
  switcher (`docs/feature/workspaces/workspace-switcher.md`) มันกลายเป็นช่องโหว่เชิง UX: สร้าง/สลับเข้า workspace
  ใหม่ที่ยังตั้งค่าไม่ครบ → กดไป `/workspaces` แล้วโดนเด้งกลับ `/settings` ติดอยู่ใน workspace นั้นสลับออกไม่ได้
  หน้านี้เป็น "ทางออก" ของ workspace จึงต้องเข้าได้เสมอไม่ว่า workspace ปัจจุบันจะตั้งค่าครบหรือไม่
- **Permission check (`view_workspace`)** — เดิมทำผ่าน `useRequirePermission()` (client hook ที่อ่านจาก
  `useDashboardProfile()` context ซึ่ง provider มาจาก `DashboardShell`/`OnboardingShell` เท่านั้น — หน้านี้ไม่มี
  provider นั้นเพราะไม่ได้อยู่ใต้ `app/(dashboard)/layout.tsx`) — ทำเป็น **server-side check แทน**: เรียก
  `permissionListAction()` ใน page (Server Component) แล้ว `redirect('/access-denied')` ถ้าไม่มี
  `'view_workspace'` ก่อน render อะไรทั้งนั้น (ผลลัพธ์ด้าน UX เหมือนเดิมทุกประการ แค่ทำฝั่ง server ล้วนแทน client
  hook)

**9.3 หน้าตา — ไม่มี `DashboardProfileProvider`/`useDashboardProfile()` ในหน้านี้เลย** ปุ่ม "เพิ่ม/แก้ไข/ลบ" ที่
ต้อง permission-aware ต้องรับ flag (`canCreate`/`canChange`/`canDelete`) เป็น **prop ที่คำนวณจาก server** (จาก
`permissionListAction()` ตัวเดียวกับข้อ 9.2) ส่งเข้า Client Component ตรงๆ แทนการอ่านจาก context

- **`app/workspaces/page.tsx`** (ใหม่, top-level, async Server Component) — ลำดับ:
  1. `permissions = await permissionListAction()` → ไม่มี `'view_workspace'` → `redirect('/access-denied')`
  2. `workspaceListAction()` (คืน `{items, canCreateMore}`)
  3. render `<WorkspacesPortal initialWorkspaces canCreate canCreateMore canChange canDelete />`
- **`app/workspaces/workspaces-portal.tsx`** (ใหม่, `"use client"`) — เนื้อหาหลัก:
  - Header เฉพาะของหน้านี้เอง (ไม่ใช่ `TopBar`/`Sidebar` เดิม): โลโก้/ชื่อแอปเล็กๆ มุมซ้าย, ปุ่ม "กลับสู่แดชบอร์ด"
    (ลูกศรย้อนกลับ ไปที่ `/`) มุมขวา + ปุ่มออกจากระบบ — สื่อว่านี่คือพื้นที่แยกที่ "เข้ามา" แล้ว "กลับออกไป" ได้
    (เทียบกับ `OnboardingShell` ที่ทำ full-takeover แบบเดียวกันมาก่อนแล้วสำหรับ setup wizard —
    `components/settings/onboarding-shell.tsx`)
  - Layout เป็น **card gallery กลางจอ** (พื้นหลัง gradient เบาๆ แบบเดียวกับ `OnboardingShell`): การ์ดใหญ่ต่อ 1
    workspace (โลโก้/initial avatar, ชื่อ, description, วันที่สร้าง) + การ์ด "+ สร้างพื้นที่ทำงานใหม่" ปิดท้าย
    กริด (ปุ่มนี้ผูก `canCreate`)
  - การ์ดของ workspace ที่ **active อยู่ตอนนี้** (เทียบ `workSpaceId` จาก `profile`) เด่นกว่าใบอื่นชัดเจน (accent
    border/badge "✓ กำลังใช้งาน") — สื่อความรู้สึก "คุณอยู่ตรงนี้แล้ว" แบบเดียวกับ Slack ที่ติ๊กถูก workspace
    ปัจจุบันใน switcher
  - การ์ดที่ไม่ใช่ active — ปุ่ม "เข้าใช้งาน" ใส่ไว้แต่ **disable พร้อม tooltip "เร็วๆ นี้"** (ตรงไปตรงมาว่า
    switcher จริงยังไม่มีในเฟสนี้ ตาม Non-goals — ไม่ทำเป็นปุ่มที่กดแล้วไม่มีอะไรเกิดขึ้นเงียบๆ เพราะจะดูเหมือน
    bug) ส่วนปุ่ม "แก้ไข"/"ลบ" ยังกดใช้งานได้จริงตาม `canChange`/`canDelete` (ไม่เกี่ยวกับว่า active อยู่ไหม
    ยกเว้นปุ่ม "ลบ" ของการ์ด active ที่ disable เสมอ ตามขอบเขตข้อ 5)
  - ฟอร์ม create/update (dialog ลอยเหนือ card gallery) มีแค่ `name`/`description` (ตามขอบเขตข้อ 3)
  - หลัง create/update/delete สำเร็จ → `router.refresh()` (Server Component ข้อ 9.3 re-run ดึงข้อมูลใหม่)
- `components/dashboard/menuIcons.ts`: เพิ่ม `import {Building2} from "lucide-react"` และ
  `'building-2': Building2` — sidebar เดิม (`DashboardShell`) ยังคงมีเมนู "พื้นที่ทำงาน" ลิงก์ไปที่ `/workspaces`
  ตามปกติ (คลิกแล้ว "ออกจาก" dashboard chrome ไปสู่ portal นี้ ตรงตามความรู้สึกที่ต้องการ)

### 10. Feature/Menu/Permission Checklist (ตาม CLAUDE.md)

1. Feature — ใหม่ (`workspace_management`) — ข้อ 2
2. PlanFeature — ใหม่ครบ 4 แผน — ข้อ 2
3. Permission — ใหม่ 4 ตัว — ข้อ 2
4. RolePermission — ใหม่ เฉพาะ OWNER (ตามขอบเขตข้อ 6) — ข้อ 2
5. Menu — ใหม่ — ข้อ 2
6. Server actions — ใหม่ทั้งหมด พร้อม `requiredPermission` — ข้อ 8
7. Route guard — ใหม่, **server-side** ใน `app/workspaces/page.tsx` แทน `useRequirePermission()` (เพราะเป็น
   route นอก `(dashboard)`, ไม่มี `DashboardProfileProvider` ให้ hook เดิมใช้ — ดูเหตุผลเต็มข้อ 9.2)
8. Seed script สำหรับ DB ที่ seed ไปแล้ว — ใหม่, `prisma/seed-workspace-management-phase.ts` — ข้อ 2
9. Permission-aware UI — ทำพร้อมกันในรอบนี้เลยเพราะหน้าเขียนใหม่ทั้งหมด, ผ่าน prop จาก server แทน context
   (ข้อ 9.3)

## Tests

### Business rule tests (ออกแบบก่อน)

- **Rule A** — `TenantWorkspaceLimitCheckOrchestrator` บล็อกการสร้าง workspace ที่ 2 เมื่อ plan limit = 1
  (FreeTrial/Basic/Starter) → `it('blocks creating a 2nd workspace when the plan limit is 1')`
  → `it('allows creating the 1st workspace when currentCount is 0')` (boundary)
- **Rule B** — plan `Reference` (ไม่มี `FeatureLimit` row) ไม่จำกัดจำนวน workspace
  → `it('allows creating workspaces without limit when the plan has no FeatureLimit row (Reference)')`
- **Rule C** (regression ผ่าน `TenantLimitEvaluationService` ที่ generalize ไว้แล้ว) — บล็อกการสร้าง workspace
  ทั้งหมดเมื่อ tenant status เป็น `EXPIRED`/`CANCELED` ไม่ว่าจะเหลือ slot อยู่หรือไม่
  → `it('blocks creating a workspace when tenant status is EXPIRED regardless of remaining slots')`
- **Rule D** — `TenantFeatureOverride` ของ `workspace_management` ต้องมีสิทธิ์เหนือกว่า `FeatureLimit` ของแผนเสมอ
  → `it('uses the TenantFeatureOverride value instead of the plan FeatureLimit when an override exists')`
- **Rule E** — สร้าง workspace สำเร็จต้อง assign ผู้สร้างเป็น `OWNER` ของ workspace ใหม่ทันที (ไม่งั้นเป็น orphan
  เข้าไม่ได้เลย) → `it('assigns the creator as OWNER of the newly created workspace')`
  → `it('does not call assignOwner when workspace creation fails')`
- **Rule F** — `WorkSpaceUpdateOrchestrator`/`WorkSpaceDeleteOrchestrator` reject การแก้/ลบ workspace id ที่เป็น
  ของ tenant อื่น (คนละ tenant กับ actor) ด้วย `WorkSpaceNotFoundError`
  → `it('rejects updating a workspace that belongs to a different tenant')`
  → `it('rejects deleting a workspace that belongs to a different tenant')`
- **Rule G** — `WorkSpaceDeleteOrchestrator` บล็อกการลบ workspace ที่ actor กำลัง active อยู่ตอนนี้ด้วย
  `WorkSpaceCannotDeleteActiveError` → `it('blocks deleting the workspace the actor is currently active in')`
  → `it('allows deleting a different, non-active workspace under the same tenant')`
- **Rule H** (regression, ตรงตามโจทย์ user) — role `OPERATOR` ต้องไม่มี permission
  `view_workspace`/`add_workspace`/`change_workspace`/`delete_workspace` เลยสักตัว, role `OWNER` ต้องมีครบ 4
  → `it('grants OWNER all workspace_management permissions and OPERATOR none of them')`
- **Rule I** — แก้ชื่อ/คำอธิบาย workspace ผ่านหน้านี้ **ต้องไม่ล้างค่า** `logoUrl`/`address`/`mobile`/`phone` ที่มี
  อยู่เดิมของ workspace นั้นทิ้ง (ป้องกัน bug จากการเผลอเรียก `updateProfile()` แทน `updateName`+
  `updateDescription`) → `it('preserves logoUrl/address/mobile/phone when renaming a workspace')`

### Wiring/plumbing tests

- `WorkSpaceCreateOrchestrator` เรียก `countByTenantId` + `checkCanCreateWorkspace` **ก่อน** `create` เสมอ,
  และเรียก `assignOwner` **หลัง** `create` สำเร็จเท่านั้น
- `TenantWorkspaceLimitCheckOrchestrator` เรียก `findFeatureLimitContextByWorkSpaceId(workSpaceId,
  'workspace_management')` ครั้งเดียว (ไม่ query แยกหลายครั้ง)
- `TenantRoomLimitCheckOrchestrator`/`TenantUserLimitCheckOrchestrator` (regression หลังเพิ่ม consumer ตัวที่ 3)
  ยังทำงานถูกต้องเหมือนเดิมทุกกรณี (ไม่ต้องแก้ logic ของ 2 ตัวนี้เลย เพราะ `TenantLimitEvaluationService` เดิม
  generic อยู่แล้ว)
- `TenantLimitPublicService.checkCanCreateWorkspace` เรียกผ่าน UseCase ของตัวเอง (มี audit log) ไม่ใช่เรียก
  orchestrator ตรงๆ — เหมือน `checkCanCreateRoom`/`checkCanCreateUser` เดิม
- `ProfilePublicService.assignOwner` เรียกผ่าน `MembershipAssignOwnerUseCase` (มี audit log) อ่าน
  `traceId`/`audit` จาก `getAuditContext()`
- `WorkSpacePrismaRepository.findById`/`findByTenantId` กรอง `deletedAt: null` (regression: workspace ที่ถูก
  soft-delete แล้วต้องหาไม่เจอผ่าน method นี้อีกต่อไป)
- `server/workSpaces/di/workSpace.container.ts` inject `tenantLimitPublicService()`/`profilePublicService()`
  (Public Service) ไม่ใช่ Prisma repo ตรงๆ — ตรวจผ่าน `pnpm lint` (`ddd-boundaries/no-cross-domain-import`)
- ทุก action ส่ง `requiredPermission` ตรงตามตาราง (ข้อ 8) เข้า `getAuthorizedActionContext`
- `app/workspaces/page.tsx` เรียก `redirect('/access-denied')` เมื่อไม่มี `'view_workspace'` **ก่อน**เรียก
  `workspaceListAction()`/render `WorkspacesPortal` (ต้อง short-circuit ก่อน fetch/render เนื้อหาเสมอ ตาม
  `docs/feature/users/route-permission-guard.md` เพื่อไม่ให้ "แวบเห็นเนื้อหาก่อนโดนเด้ง") และ **ไม่** redirect
  ตามสถานะ onboarding (ดูข้อ 9.2)

## Verification

1. **ไม่มี migration ต้องรัน** (schema ไม่เปลี่ยน — ดูบริบทข้อ 4) — ยังต้องรัน `make prisma-generate` ถ้า type
   ฝั่ง Prisma client cache เก่าอยู่ (ปกติไม่จำเป็นเพราะไม่แก้ schema แต่เผื่อไว้)
2. `pnpm exec tsx prisma/seed-workspace-management-phase.ts` กับ DB dev ที่ seed ไปแล้ว (**user รันเอง**)
3. `pnpm lint` ต้องผ่านไม่มี error ใหม่ (โดยเฉพาะ ddd-boundaries)
4. `pnpm build` / `tsc --noEmit` ต้องผ่าน
5. `pnpm test` ต้องผ่านทุก spec ใหม่ + spec เดิมของ `TenantRoomLimitCheckOrchestrator`/
   `TenantUserLimitCheckOrchestrator` (regression, ไม่ควรพังเลยเพราะไม่แก้ logic ของ 2 ตัวนี้)
6. Manual verification (DB dev เท่านั้น ตาม [[project_dev_supabase_no_real_data]]):
   - เข้าเว็บด้วย OWNER (plan FreeTrial) → คลิกเมนู "พื้นที่ทำงาน" ใน sidebar → ต้องหลุดออกจาก dashboard chrome
     ทั้งหมด (ไม่มี Sidebar/TopBar เดิม) เข้าสู่หน้า `/workspaces` แบบ full-screen → เห็นการ์ด workspace เดิม 1
     ใบพร้อม badge "✓ กำลังใช้งาน" และปุ่ม "ลบ" ของการ์ดนั้น disable, มีปุ่ม "กลับสู่แดชบอร์ด" ที่พาออกจากหน้านี้
   - กด "+ สร้างพื้นที่ทำงานใหม่" → กรอกชื่อ → สำเร็จ → เห็นการ์ดใหม่ในกริด (ไม่ active, ปุ่ม "เข้าใช้งาน" ของการ์ด
     นี้ disable พร้อม tooltip "เร็วๆ นี้")
   - กด "+ สร้างพื้นที่ทำงานใหม่" อีกครั้ง (workspace ที่ 3) → ต้องโดน `error.workSpace.limitExceeded` (เพราะ
     FreeTrial limit = 1 — รวม workspace เดิม + ที่เพิ่งสร้างไปแล้ว = 2 ครบ limit พอดี ต้องคำนวณจาก currentCount
     จริงใน DB ตอนนั้น ไม่ใช่ hardcode)
   - ลอง "ลบ" การ์ด workspace ใหม่ที่สร้าง (ไม่ใช่ตัว active) → สำเร็จ, หายจากกริด
   - ลองแก้ชื่อ workspace ที่ active อยู่ → ชื่อเปลี่ยนในการ์ดนี้ **และ** หน้า `/settings/information` (คนละหน้า
     แต่ record เดียวกัน) → ตรวจว่า logo/address/phone ของ workspace นั้น (ถ้าตั้งไว้ก่อนหน้า) ยังอยู่ครบ ไม่หาย
   - login ด้วย OPERATOR → ต้อง**ไม่เห็น**เมนู "พื้นที่ทำงาน" ใน sidebar และเข้า `/workspaces` ตรงๆ ทาง URL ต้อง
     เด้ง `/access-denied` ทันที (ไม่แวบเห็น card gallery ก่อนโดนเด้ง)
   - ล็อกเอาต์แล้วลองเข้า `/workspaces` ตรงๆ โดยไม่ login → ต้องเด้ง `/signin` (ยืนยันว่า route นอก
     `(dashboard)` ยัง auth-gate อยู่จริงตามข้อ 9.1 ไม่ใช่แค่ทฤษฎี)
   - เปลี่ยน tenant status เป็น `EXPIRED` (ผ่าน DB ตรงๆ หรือ dev helper ที่มีอยู่) → ต้องสร้าง workspace ใหม่
     ไม่ได้เลย โดน `error.workSpace.planExpired`

---

## Follow-up docs (ไม่รวมรอบนี้)

- ~~**Workspace switcher**~~ — ✅ ทำแล้ว ดู `docs/feature/workspaces/workspace-switcher.md` (cookie
  `active_workspace_id` + `AuthorizeOrchestrator` รองรับ workspace ที่เลือกแทน `findFirst` เฉยๆ) — ปุ่ม
  "เข้าใช้งาน" ในหน้านี้ที่เคย disable พร้อม tooltip "เร็วๆ นี้" ตอนนี้เป็นปุ่มสลับจริงแล้ว
- Invite สมาชิกเข้า workspace อื่นที่ไม่ใช่ตัวที่ active อยู่ — ตอนนี้ทำได้จริงในทางเทคนิคแล้ว (สลับไป workspace
  นั้นก่อนแล้วค่อย invite จากหน้า `/users` ตามปกติ) ยังไม่ทำ UI ที่ invite ข้าม workspace โดยไม่ต้องสลับก่อน
