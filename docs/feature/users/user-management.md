# Feature: User Management (จัดการผู้ใช้งานในหอพัก)

> **สถานะ:** ✅ **Implemented** — โค้ดทุก layer ตามแผนนี้ถูก implement แล้วด้วย TDD (spec ก่อน confirm red
> แล้วค่อยเขียน implementation ให้ผ่าน) `pnpm lint` (0 errors), `pnpm test` (1128 tests) ผ่านทั้งหมด, และ
> `tsc --noEmit` ไม่มี type error ใหม่จากงานนี้เลย (error ที่เหลือทั้งหมดเป็น baseline เดิมของ repo ที่ไม่
> เกี่ยวข้อง ยกเว้น `server/users/infrastructure/memberShip.prisma.repository.ts` ที่จะหายไปเองหลัง
> `make prisma-generate`) ยังเหลือ migration + seed script ที่ **user ต้องรันเอง** ก่อน `pnpm build` จะผ่าน
> (ดูหัวข้อ Verification)

## บริบท/ปัญหา

โจทย์จาก user:

- Role `OWNER` ใช้ `view_user`/`add_user`/`change_user`/`delete_user` ได้
- Role `OPERATOR` ทำอะไรกับ user management ไม่ได้เลย
- ทุกแผน (`FreeTrial`/`Basic`/`Starter`/`Reference`) จำกัดจำนวนสมาชิกไว้ที่ 3 คน — **นับรวมทุก workspace ของ
  tenant เดียวกัน (global ต่อ tenant)** ไม่ใช่แยกนับต่อ workspace (ดูรายละเอียด/เหตุผลในหัวข้อ "ขอบเขต" ข้อ 4
  ด้านล่าง) แล้วให้ Tenant Owner เป็นคนตัดสินใจเองว่าจะ allocate โควตานี้ไปที่ workspace ไหนบ้าง (รองรับ tenant
  ที่มีหลาย workspace ในอนาคต แม้วันนี้ 1 tenant จะมีแค่ 1 workspace เสมอก็ตาม)

Trace โค้ดจริงพบว่า **โครงกระดูกของฟีเจอร์นี้มีอยู่แล้วเกือบหมด แต่ไม่มี business logic จริงสักจุด**:

- `Feature` key `user_management`, `PlanFeature` (ครบทั้ง 4 แผน), `Permission`
  (`view_user`/`add_user`/`change_user`/`delete_user`, ทุกตัวผูก `featureKey: 'user_management'`) และ
  `RolePermission` (`prisma/seed.ts:244-273`) **seed ไว้ครบและถูกต้องอยู่แล้วตั้งแต่ Phase 1** — `SUPER_ADMIN`
  กับ `OWNER` มีครบ 4 permission, `OPERATOR`/`USER` ไม่มีเลยสักตัว → ตรงกับโจทย์ user เป๊ะ **ไม่ต้องแก้
  RolePermission**
- `FeatureLimit` มี row เดียวคือ `{featureKey:'user_management', value:2, planId:'FreeTrial', unit:'user'}`
  (`prisma/seed.ts:76`) — `Basic`/`Starter`/`Reference` ยังไม่มี limit เลย (unlimited) ต้องเพิ่มให้ครบทุกแผน
  ที่ค่า **3** (ตัวเลขสุดท้ายหลัง discuss กับ user — ดูขอบเขตข้อ 5)
- `Menu` **ไม่มี row สำหรับหน้านี้** — ตั้งใจ comment ค้างไว้ตั้งแต่ Phase 1 (`prisma/seed.ts:366-369`: "เมนู Staff
  ตั้งใจไม่ seed รอบนี้... ใส่กลับตอนถึง Staff phase") วันนี้คือ phase
  นั้นแล้ว
- `app/(dashboard)/(protected)/users/page.tsx` มีอยู่แล้วแต่เป็น **mock ล้วนๆ** — hardcode `initialUsers`
  6 คน, form บันทึกลง `useState` เฉยๆ ไม่เรียก server action ไหนเลย, มี `role: "admin"|"manager"|"staff"` และ
  `status: "active"|"inactive"` ที่ไม่มีอยู่จริงใน schema, และถูก gate ไว้ด้วย `const USERS_PAGE_ENABLED = false`
  (`notFound()` ทันทีถ้าเข้า route) — ต้องเขียนใหม่ทั้งหน้าให้ต่อกับ backend จริง
- `server/users/` มี `ProfileEntity`/`MembershipEntity`/repository พร้อม แต่ **ไม่มี use-case ไหนเลยที่
  list/add/change-role/remove สมาชิกใน 1 workspace** — มีแค่ profile ของตัวเอง (`profile-read`/`profile-update`) กับ
  `permission-list`/`role-permission-find-feature-keys`
- `Membership` model (`prisma/schema/users.prisma:22-35`) **ไม่มี `createdAt`/`deletedAt`** — ไม่มีทางเรียง
  ลำดับ "สมัครเมื่อไหร่" หรือ soft-delete ได้เลยถ้าไม่เพิ่ม column
- Pattern การเช็ค plan limit มีแบบอย่างพร้อมแล้วจาก Room limit (`docs/feature/tenant/plan-subscription-trial.md`) แต่
  **hardcode เฉพาะ `room_management`** ทั้งชื่อ method (`findRoomLimitContextByWorkSpaceId`) และ contract
  (`checkCanCreateRoom`) — ตอนนี้มี consumer ตัวที่ 2 (user limit) แล้ว ตาม [[feedback_phased_rollout_reuse_early]] ควร
  generalize เป็น shared mechanism แทนการ
  copy-paste
- Auth domain มี infra ครบสำหรับ "สร้าง account + ส่งอีเมลให้ตั้งรหัสผ่านเอง" อยู่แล้ว (ใช้ใน forgot-password):
  `IAuthRepository.signUpWithEmail`, `PasswordResetTokenService` + `IPasswordResetTokenRepository`,
  `IEmailServiceRepository`/`IEmailRepository`, หน้า `/reset-password/[token]` ที่ใช้ token เดียวกันได้เลย — ใช้
  ซ้ำได้ทั้งชุดสำหรับ "เชิญสมาชิกใหม่" โดยไม่ต้องสร้าง infra ใหม่

## ขอบเขต (ยืนยันกับ user แล้ว)

1. **Reference plan ก็ถูก cap เหมือนแผนอื่น** (ตีความ "ทุกแผน" ตรงตัว แม้ปกติ Reference จะ unlimited
   ทุกฟีเจอร์ก็ตาม)
2. **"ลบผู้ใช้" = เอาออกจาก workspace เท่านั้น** (ลบแค่ `Membership` row) — ไม่ลบ Supabase auth account/Profile
   ทิ้ง (เผื่อกรณีในอนาคตที่ 1 คนอยู่ได้หลาย workspace)
3. **"เพิ่มผู้ใช้" = ส่งอีเมลให้ตั้งรหัสผ่านเอง** — Owner กรอกแค่ email/ชื่อ/role, ระบบสร้าง account +
   membership ทันที (นับเข้า limit ทันที) แล้วอีเมลลิงก์ตั้งรหัสผ่านไปให้ (reuse token/route เดิมของ
   forgot-password) — Owner ไม่เห็นรหัสผ่านใครเลย
4. **[อัปเดต 2026-09-13 หลัง discuss]** limit นับ **รวมทุก workspace ของ tenant เดียวกัน (global ต่อ tenant)**
   ไม่ใช่แยกนับต่อ workspace แบบที่ร่างแรกวางไว้ — เหตุผล: (1) ง่ายกว่าและ "ถูกต้องกว่า" เพราะ
   `TenantFeatureOverride` ที่ override limit อยู่แล้วก็ผูกกับ `tenantId` ไม่ใช่ `workSpaceId` เหมือนกัน การนับ
   แบบ per-workspace จะขัดกับ override ทันทีที่ tenant มี 2 workspace (2) วันนี้ 1 tenant มีแค่ 1 workspace
   เสมอ (signup สร้าง `'Default'` workspace เดียว ไม่มี UI สร้างเพิ่ม) เปลี่ยนตอนนี้จึงไม่กระทบ behavior ที่มีอยู่
   เลย แค่ทำให้ code พร้อมรองรับ multi-workspace tenant ในอนาคต (3) **ไม่แตะ room limit** เดิม (ยังนับแบบ
   per-workspace ต่อไป) เพราะ 1:1 กับ workspace วันนี้อยู่แล้วไม่มีผลต่างกัน และ user ไม่ได้ขอให้แก้
5. **[อัปเดต 2026-09-13]** ตัวเลข cap เปลี่ยนจาก 2 → **3** คนต่อ tenant สำหรับทุกแผน
6. **[อัปเดต 2026-09-13]** "ลบผู้ใช้" เปลี่ยนจาก hard delete → **soft delete** (`Membership.deletedAt`) ตามที่
   user ยืนยัน — ดูรายละเอียด/ผลกระทบเต็มในหัวข้อ "แนวทางแก้ไข" ข้อ 1 และ 5.2b

### Non-goals (ไม่ทำรอบนี้)

- ไม่ทำ "เชิญแล้วยังไม่ตั้งรหัสผ่าน" เป็นสถานะพิเศษ (เช่น badge "Pending") — นับเป็นสมาชิกเต็มตัวทันทีที่เพิ่ม
  (ตรงกับที่ Room limit นับห้องทันทีตอนสร้างเหมือนกัน ไม่ต้องรอ "ใช้งานจริง")
- ไม่ทำ "ลาออกเอง" (self-leave workspace) — เป็นฟีเจอร์คนละเรื่อง ถ้าต้องการทำแยก doc ใหม่
- ไม่ทำ resend-invite / revoke-invite แยกต่างหาก — ถ้าลิงก์หมดอายุ (1 ชม. เท่าเดิมกับ reset-password)
  ให้ใช้ flow "ลืมรหัสผ่าน" เดิมได้เลยเพราะ account มีอยู่จริงแล้ว
- ไม่ทำ "reactivate" สมาชิกที่ถูก soft-delete ไปแล้ว — เชิญอีเมลเดิมกลับเข้ามาใหม่จะยังโดน
  `EmailAlreadyExistsError` เหมือนเดิม (เช็คที่ `Profile` ไม่ใช่ `Membership`) แม้ membership เดิมจะถูกลบไปแล้ว
  ก็ตาม (ดู Rule L) — เป็น known limitation ที่บันทึกไว้ชัดเจน ไม่ใช่ scope ของรอบนี้
  > **แทนที่แล้ว (2026-10-03):** ภายใน tenant เดียวกัน เพิ่มสมาชิกเดิม/อดีตสมาชิกเข้า workspace ได้แล้ว — ดู
  > `docs/feature/users/add-existing-member-to-workspace.md` (อีเมลของคนนอก tenant ยังถูกปฏิเสธเหมือนเดิม)
- ไม่แก้ auth.container.ts's legacy direct cross-domain import (`ProfilePrismaRepository`/
  `TenantPrismaRepository` ใน signup) — คงไว้ตาม `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS` เดิม ไม่เพิ่ม entry ใหม่

## แนวทางแก้ไข

### 1. Prisma Schema

`prisma/schema/users.prisma` — เพิ่ม `createdAt`/`updatedAt`/`deletedAt` ให้ `Membership`
**[อัปเดต 2026-09-13: เปลี่ยนเป็น soft delete ตามที่ user ยืนยัน]** — "ลบผู้ใช้" จะเป็นการตั้ง
`deletedAt = now()` แทนการลบแถวจริง:

```prisma
model Membership {
  id          String    @id @default(cuid())
  profileId   String    @db.Uuid
  workspaceId String
  roleId      String
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  deletedAt   DateTime?

  profile   Profile    @relation(fields: [profileId], references: [id], onDelete: Cascade)
  workspace WorkSpaces @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  role      Role       @relation(fields: [roleId], references: [id], onDelete: Cascade)

  @@unique([profileId, workspaceId, roleId])
  @@schema("users")
}
```

**สิ่งที่ต้องระวัง (ทำไมนี่ไม่ใช่แค่เพิ่ม column เฉยๆ)** — เพิ่ม `deletedAt` แล้วต้องไล่เพิ่ม
`where: {deletedAt: null}` ให้ครบทุก query ที่อ่าน `Membership` ไม่งั้น membership ที่ "ลบ" ไปแล้วจะยังใช้งาน
ได้อยู่จริง (ดูรายการที่ต้องแก้ในข้อ 5.2/5.2b ด้านล่าง) โดยเฉพาะ `MemberShipPrismaRepository.findFirst()` ที่
`getAuthorizedActionContext()` เรียกใช้ resolve `workSpaceId`/`roleId` ของผู้ใช้ปัจจุบันทุก request — ถ้าไม่
กรอง `deletedAt: null` ตรงนี้ **คนที่ถูกลบออกจาก workspace แล้วจะยัง login เข้าใช้งานต่อได้เหมือนเดิม** (ช่อง
โหว่ตรงจุด ไม่ใช่แค่ edge case) — ถือเป็น business rule ของฟีเจอร์นี้เลย ไม่ใช่แค่ query hygiene (ดู Rule K ใน
หัวข้อ Tests)

### 2. Seed Data

`prisma/seed.ts` (fresh-seed path):

- แก้ row เดิม `{featureKey:'user_management', value:2, planId:'FreeTrial', unit:'user'}` → `value:3`
- เพิ่ม `featureLimitData`: `{featureKey:'user_management', value:3, planId:'Basic', unit:'user'}`,
  `{...planId:'Starter'}`, `{...planId:'Reference'}`
- เพิ่ม Menu row: `{title:'เจ้าหน้าที่', icon:'user-cog', url:'/users', featureKey:'user_management', number:6}`
  (ตรงกับ comment ที่ค้างไว้ใน `sidebar.tsx:65` — ใช้ title/icon เดิมที่ comment ไว้)

**Idempotent script สำหรับ DB ที่ seed ไปแล้ว** — `prisma/seed-user-management-phase.ts` ใหม่ (user รันเอง
ตาม [[feedback_prisma_migration_commands]]): `upsert` FeatureLimit ทั้ง 4 planId (`FreeTrial` update
value 2→3, `Basic`/`Starter`/`Reference` insert ใหม่ที่ value 3) + `findFirst`/`create` Menu row ถ้ายังไม่มี (pattern
เดียวกับ `seed-dynamic-menu-phase1.ts`)

### 3. Tenant Domain — generalize feature-limit check (2nd consumer, reuse early)

**3.1** `server/tenant/domain/repositories/tenant.repository.ts`: เปลี่ยน
`findRoomLimitContextByWorkSpaceId(workSpaceId)` → `findFeatureLimitContextByWorkSpaceId(workSpaceId, featureKey)`
(generic, shape ผลลัพธ์เดิมทุกอย่าง)

**3.2** `../../../server/tenant/infrastructure/prisma`: implement โดยรับ `featureKey`
เป็นพารามิเตอร์แทนการ hardcode `ROOM_FEATURE_KEY` — query เดิมทุกอย่าง

**3.3** ใหม่: `server/tenant/domain/services/tenantLimitEvaluation.service.ts` — ดึง logic คำนวณ (`effectiveStatus`/
`overrideAllowed`/`limit`) ออกจาก `TenantRoomLimitCheckOrchestrator` เดิมมาเป็น pure function:

```ts
export class TenantLimitEvaluationService {
    evaluate(ctx: TenantFeatureLimitContext, currentCount: number, requestedCount: number)
        : { allowed: boolean; reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED' } { /* logic เดิม */ }
}
```

**3.4** `TenantRoomLimitCheckOrchestrator` แก้ให้เรียก `findFeatureLimitContextByWorkSpaceId(workSpaceId,
'room_management')` + `tenantLimitEvaluationService.evaluate(...)` แทน logic inline เดิม (ผลลัพธ์เหมือนเดิมทุก
ประการ — Rule D/F/H เดิมต้องผ่านต่อโดยไม่ต้องแก้ expectation)

**3.5** ใหม่ทั้งชุด (มิเรอร์ของ room):
`server/tenant/applications/tenant-user-limit-check/tenantUserLimitCheck.orchestrator.ts` + `.usecase.ts` —
เหมือน room ทุกอย่างแต่ featureKey = `'user_management'`

**3.6** `server/tenant/infrastructure/services/tenantLimitPublic.service.ts`: implement เพิ่มอีก 1 interface
(`ITenantLimitRepository.checkCanCreateUser` ของฝั่ง users domain) คู่กับของเดิม (`checkCanCreateRoom` ของฝั่ง
rooms) — ผ่าน usecase ใหม่ตามกฎ "ทุก method ต้องผ่าน UseCase"

**3.7** `server/tenant/di/tenantLimitPublic.container.ts`: wire usecase ใหม่เพิ่ม

### 4. Auth Domain — Public Service ใหม่สำหรับ "provision account + เชิญตั้งรหัสผ่าน"

**4.1** Email template ใหม่ — `server/share/email/domain/repositories/email.service.repository.ts` เพิ่ม
`getEmailUserInvite(template, to, token): EmailEntity`; implement ใน
`server/share/email/domain/services/email.service.ts` (ข้อความ Thai, ลิงก์
`${baseUrl}/reset-password/${token}` — ใช้หน้าเดิมกับ forgot-password ได้เลยเพราะกลไก token เหมือนกันทุก
ประการ)

**4.2** Use-cases ใหม่ในโดเมน auth (แต่ละอันมี orchestrator+usecase ตาม pattern เดิม):

- `applications/account-create/` — wrap `authRepository.signUpWithEmail(email, crypto.randomUUID())` (throwaway
  password เหมือนที่ `forgotPassword.orchestrator.ts:38` ใช้กับ `generateLink`)
- `applications/account-delete/` — wrap `authRepository.deleteUser(id, false)` (ใช้ rollback)
- `applications/account-invite-email/` — generate password-reset token ด้วย `PasswordResetTokenService` +
  บันทึกผ่าน `IPasswordResetTokenRepository.create` (ของเดิม ไม่ต้องสร้างใหม่) แล้วส่งอีเมลด้วย
  `getEmailUserInvite`

**4.3** `server/auth/infrastructure/services/authAccountPublic.service.ts` (ใหม่) — implements
`IAuthAccountRepository` (contract ของฝั่ง users, ดูข้อ 5.1):

```ts
export class AuthAccountPublicService implements IAuthAccountRepository {
    createAccount(email: string) { /* ผ่าน AccountCreateUseCase */ }
    deleteAccount(id: string) { /* ผ่าน AccountDeleteUseCase */ }
    sendInviteEmail(userId: string, email: string) { /* ผ่าน AccountInviteEmailUseCase */ }
}
```

**4.4** `server/auth/di/authAccountPublic.container.ts` (ใหม่) — composition root, export
`authAccountPublicService()`

### 5. Users Domain — ตัวฟีเจอร์จริง (list / invite / change-role / remove)

**5.1** Contracts ใหม่ (ฝั่งผู้เรียก = users):

```ts
// server/users/domain/contracts/tenantLimit.repository.ts
export interface ITenantLimitRepository {
    checkCanCreateUser(params: { workSpaceId: string; currentCount: number; requestedCount: number })
        : Promise<{ allowed: boolean; reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED' }>;
}

// server/users/domain/contracts/authAccount.repository.ts
export interface IAuthAccountRepository {
    createAccount(email: string): Promise<{ id: string } | null>;
    deleteAccount(id: string): Promise<void>;
    sendInviteEmail(userId: string, email: string): Promise<void>;
}
```

**5.2** `IMemberShipRepository` (`domain/repositories/memberShip.repository.ts`) เพิ่ม (ทุก query ในกลุ่มนี้
กรอง `deletedAt: null` เสมอ):

```ts
// นับสมาชิกรวมทุก workspace ของ tenant เดียวกัน (join Membership -> WorkSpaces -> tenantId) — ใช้เฉพาะตอน
// เช็ค plan limit ("global ต่อ tenant" ตามที่ user ยืนยัน) ไม่ใช่ "จำนวนสมาชิกใน workspace นี้"
countByTenantOfWorkSpaceId(workSpaceId: string): Promise<number>;
countOwnersByWorkSpaceId(workSpaceId: string, excludeMembershipId?: string): Promise<number>;
// list สำหรับหน้า /users — ยังคง scope แค่ workspace ปัจจุบัน (สิ่งที่ user ควรเห็นในหน้า ต่างจาก limit ที่นับ
// ข้าม workspace) เพราะวันนี้ 1 tenant มีแค่ 1 workspace ผลลัพธ์จึงเหมือนกันอยู่ดี
listByWorkSpaceId(workSpaceId: string): Promise<MembershipWithProfile[]>;
findById(membershipId: string, workSpaceId: string): Promise<{ id: string; profileId: string; roleId: string } | null>;
updateRole(membershipId: string, roleId: string): Promise<void>;
// soft delete — ตั้ง deletedAt = now() ไม่ลบแถวจริง (ตามที่ user ยืนยัน) ตั้งชื่อ softDelete ให้ตรง
// convention เดิมของโปรเจกต์ (ดู CLAUDE.md หัวข้อ Batch Writes ที่พูดถึง softDelete ของ domain อื่น)
softDelete(membershipId: string): Promise<void>;
```

`countByTenantOfWorkSpaceId` implement เป็น 2 query (ไม่ loop): หา `tenantId` จาก
`client.workSpaces.findUnique({where:{id: workSpaceId}, select:{tenantId:true}})` แล้ว
`client.membership.count({where: {workspace: {tenantId}, deletedAt: null}})` — อ่านตาราง `workSpaces` ตรงๆ
ผ่าน Prisma nested relation filter (ไม่ import type/interface ข้ามโดเมน) ตรงกับ pattern ที่
`MemberShipPrismaRepository` (`findByWorkSpaceName`) และ `TenantPrismaRepository`
(`findFeatureLimitContextByWorkSpaceId`) ทำอยู่แล้ว จึงไม่โดน `ddd-boundaries/no-cross-domain-import`

implement ที่เหลือทั้งหมดใน `MemberShipPrismaRepository` (aggregate `count`/`groupBy` ตรงๆ ไม่ loop — เข้าเกณฑ์
batch write/read ตาม CLAUDE.md เพราะ loop bound คือ "จำนวนสมาชิกในแผน" ซึ่งมี cap ต่ำ (3) แต่ยังใช้ query เดียว
เพื่อความถูกต้องเชิง concurrency ไม่ใช่เพื่อ perf)

**5.2b — ผลกระทบต่อ method เดิมที่มีอยู่แล้ว (สำคัญ ไม่ใช่แค่เพิ่มของใหม่)** — `MemberShipPrismaRepository`
มี 3 method เดิมที่อ่าน `Membership` แต่ยังไม่กรอง `deletedAt` (เพราะ column ยังไม่เคยมีมาก่อน) ต้องแก้ไปพร้อมกัน
รอบนี้ ไม่งั้น soft-delete ที่เพิ่งเพิ่มจะไม่มีผลจริง:

- `findFirst(profileId)` — เพิ่ม `deletedAt: null` เข้า `where` **จุดสำคัญที่สุด**: `getAuthorizedActionContext()`
  (`server/share/libs/actionContext.ts`) เรียก method นี้ทุก request เพื่อ resolve `workSpaceId`/roleId ของผู้
  ใช้ปัจจุบัน — ถ้าไม่กรอง คนที่ถูกลบออกจาก workspace แล้วจะยังใช้งานระบบต่อได้เหมือนเดิม (ดู Rule K)
- `findByWorkSpaceName(profileId, workSpaceName)` — เพิ่ม `deletedAt: null` เช่นกัน (ใช้ resolve workspace
  ระหว่าง sign-in)
- `hasPermission(roleId, permissionKey)` — **ไม่ต้องแก้** เพราะ query ไปที่ตาราง `RolePermission` โดยตรงด้วย
  `roleId` ไม่ได้ join ผ่าน `Membership` เลย (เช็คสิทธิ์ของ "role" ไม่ใช่ของ "membership")

**5.3** Errors ใหม่ (`domain/errors/user.error.ts`) — เก็บ `EmailAlreadyExistsError` เดิมไว้ใช้ซ้ำตอน invite
ซ้ำอีเมล:

```ts
export class UserLimitExceededError extends DomainError { code = 'error.users.limitExceeded'; /* 400 */ }
export class UserPlanExpiredError extends DomainError { code = 'error.users.planExpired'; /* 402 */ }
export class LastOwnerError extends DomainError { code = 'error.users.lastOwner'; /* 400 */ }
export class CannotRemoveSelfError extends DomainError { code = 'error.users.cannotRemoveSelf'; /* 400 */ }
export class MembershipNotFoundError extends DomainError { code = 'error.users.membershipNotFound'; /* 404 */ }
```

**5.4** DTO ใหม่ (`applications/dto/userManagement.dto.ts`) — `roleId` จำกัดแค่ `['OWNER','OPERATOR','USER']`
(ไม่รวม `SUPER_ADMIN` เพราะเป็น platform-level role ไม่ควรตั้งจาก UI ของ tenant)

**5.5** Use-cases ใหม่ (แต่ละอันมี orchestrator + usecase ตาม pattern มาตรฐาน):

- `applications/user-list/` — `memberShipRepository.listByWorkSpaceId(workSpaceId)`
- `applications/user-invite/` — ลำดับ:
    1. `currentCount = memberShipRepository.countByTenantOfWorkSpaceId(workSpaceId)` (นับรวมทุก workspace ของ
       tenant เดียวกัน ไม่ใช่แค่ workspace ที่กำลังเพิ่มเข้าไป)
    2. `tenantLimitRepository.checkCanCreateUser({workSpaceId, currentCount, requestedCount:1})` → ไม่ผ่าน throw
       `UserPlanExpiredError`/`UserLimitExceededError`
    3. `profileRepository.findByEmail(email)` มีอยู่แล้ว → throw `EmailAlreadyExistsError`
    4. `authAccountRepository.createAccount(email)` → ไม่สำเร็จ throw error
    5. `profileRepository.create({id: account.id, email, firstName, lastName})` → ไม่สำเร็จ
       `authAccountRepository.deleteAccount(account.id)` แล้ว throw (rollback แบบเดียวกับ
       `signupEmail.orchestrator.ts`)
    6. `profileRepository.assignToMemberShip(profile.id, workSpaceId, roleId)`
    7. `authAccountRepository.sendInviteEmail(account.id, email)`
- `applications/user-role-change/` — หา membership ด้วย `findById(membershipId, workSpaceId)` (ไม่เจอ →
  `MembershipNotFoundError`, กัน mutate ข้าม workspace) → ถ้า role เดิมคือ `OWNER` และ roleId ใหม่ไม่ใช่
  `OWNER` ต้องเช็ค `countOwnersByWorkSpaceId(workSpaceId, membershipId) === 0` ก่อน (ไม่นับตัวเอง) → ถ้าใช่ throw
  `LastOwnerError` → ไม่งั้น `memberShipRepository.updateRole(membershipId, roleId)`
- `applications/user-remove/` — หา membership ด้วย `findById` เหมือนกัน → ถ้า `membership.profileId ===
  actorId` throw `CannotRemoveSelfError` → ถ้า role เดิมคือ `OWNER` เช็ค last-owner เหมือนข้างบน → throw
  `LastOwnerError` ถ้าใช่ → ไม่งั้น `memberShipRepository.softDelete(membershipId)`

**5.6** `server/users/di/user.container.ts` — เพิ่ม wiring, import `tenantLimitPublicService()` จาก
`server/tenant/di/tenantLimitPublic.container.ts` และ `authAccountPublicService()` จาก
`server/auth/di/authAccountPublic.container.ts` (Public Service เท่านั้น ไม่ import Prisma repo ข้ามโดเมนตรงๆ)

### 6. Server Actions (`server/users/infrastructure/actions/`)

| Action                     | requiredPermission | หลังสำเร็จ                    |
|----------------------------|--------------------|----------------------------|
| `userList.action.ts`       | `view_user`        | -                          |
| `userInvite.action.ts`     | `add_user`         | `revalidatePath('/users')` |
| `userRoleChange.action.ts` | `change_user`      | `revalidatePath('/users')` |
| `userRemove.action.ts`     | `delete_user`      | `revalidatePath('/users')` |

ทุก action ใช้ `getAuthorizedActionContext(traceId, '<permission>')` ตาม pattern มาตรฐาน — `userRemove`/
`userRoleChange` ต้องส่ง `actorId` เข้า orchestrator ด้วย (ใช้เช็ค self-removal ที่ Rule H)

### 7. Frontend — SSR-first (มาตรฐานใหม่ ดู CLAUDE.md "Frontend: State & Data Fetching Pattern")

**[อัปเดต 2026-09-13 หลัง discuss]** หน้านี้เป็นหน้าแรกที่ใช้ SSR-first pattern แทน fetch-on-flag +
`useEffect` เดิม (user ยืนยันให้ตั้งเป็นมาตรฐานใหม่ของโปรเจกต์ไปเลย ไม่ใช่แค่หน้านี้หน้าเดียว — แก้ CLAUDE.md
แล้ว หน้าอื่นที่มีอยู่แล้วไม่ต้อง migrate ตอนนี้)

- **`app/(dashboard)/(protected)/users/page.tsx`** — เขียนใหม่เป็น **async Server Component** (ไม่มี
  `"use client"`): เรียก `userListAction()` ตรงๆ ฝั่ง server (RSC เรียก `'use server'` function ได้ตรงๆ) ได้
  initial data มาแล้วส่งเป็น prop เข้า `UsersPageClient` — ลบ `USERS_PAGE_ENABLED`/mock data ทิ้งทั้งหมด
- **`app/(dashboard)/(protected)/users/users-page-client.tsx`** (ใหม่) — `"use client"`, รับ
  `initialUsers: UserRow[]` เป็น prop (ไม่ fetch เองตอน mount), เรียก `useRequirePermission('view_user')` ที่
  ต้นฟังก์ชัน (ยังเป็น client hook เหมือนเดิมทุกหน้า — ไม่ย้ายไปเช็คใน Server Component)
    - Role ที่เลือกได้ในฟอร์ม: `OWNER`/`OPERATOR`/`USER` (label ไทย เช่น "เจ้าของ"/"ผู้ดูแล"/"พนักงาน")
    - Dialog "แก้ไข" เปลี่ยนได้แค่ role (ไม่แก้ email/ชื่อ เพราะผูกกับ Supabase account ไปแล้ว) → เรียก
      `userRoleChangeAction`
    - หลัง add/change-role/remove สำเร็จ (action `revalidatePath('/users')` แล้ว) → เรียก `router.refresh()`
      (จาก `next/navigation`) แทน `setIsFetch(true)` เดิม เพื่อสั่งให้ Server Component ด้านบน re-run ดึงข้อมูล
      ใหม่
    - ปุ่ม "แก้ไข"/"ลบ" ของแถวตัวเอง (`profileId === currentUserId` จาก `useDashboardProfile()`) disable ไว้เลย
      ฝั่ง UI (server ก็ยัง enforce `CannotRemoveSelfError` อยู่แล้วเป็น safety net จริง)
    - แสดง badge "จำนวนสมาชิก x/3" จาก limit ที่ได้จาก tenant summary (ใช้ของเดิมที่มีอยู่แล้วถ้ามี หรือคำนวณจาก
      จำนวนแถวที่ list กลับมา) แทน stat card "Active/Inactive" เดิมที่เป็นข้อมูลปลอม
- `components/dashboard/menuIcons.ts`: เพิ่ม `'user-cog': UserCog`
- `components/dashboard/sidebar.tsx`: ลบ comment `// {name: "เจ้าหน้าที่", href: "/users", icon: UserCog},`
  ทิ้ง (dead code, เมนูมาจาก DB แล้ว)

### 8. Feature/Menu/Permission Checklist (ตาม CLAUDE.md)

1. Feature — มีอยู่แล้ว ✅ no-op
2. PlanFeature — มีอยู่แล้วครบ 4 แผน ✅ no-op
3. Permission — มีอยู่แล้วครบ ✅ no-op
4. RolePermission — มีอยู่แล้วตรงกับโจทย์เป๊ะ (OWNER ครบ 4, OPERATOR ไม่มีเลย) ✅ no-op แค่ verify ด้วย test
   regression (Rule I)
5. Menu — **เพิ่มใหม่รอบนี้** (ข้อ 2)
6. Server actions — **ใหม่ทั้งหมด** พร้อม `requiredPermission` (ข้อ 6)
7. Route guard — **ใหม่**, `useRequirePermission('view_user')` (ข้อ 7)
8. Seed script สำหรับ DB ที่ seed ไปแล้ว — **ใหม่**, `prisma/seed-user-management-phase.ts` (ข้อ 2)
9. Permission-aware UI — ทำพร้อมกันในรอบนี้เลยเพราะหน้าเขียนใหม่ทั้งหมดอยู่แล้ว (ปุ่ม add/edit/delete ผูก
   `hasPermission('add_user'|'change_user'|'delete_user')`)

## Tests

### Business rule tests (ออกแบบก่อน)

- **Rule A** — `TenantUserLimitCheckOrchestrator` บล็อกการเพิ่มสมาชิกคนที่ 4 เมื่อ plan limit = 3
  → `it('blocks adding a 4th member when the plan limit is 3')`
  → `it('allows adding up to exactly the plan limit')` (boundary: คนที่ 3 ต้องผ่าน)
- **Rule A2** — `currentCount` ที่ใช้เช็ค limit ต้องนับสมาชิกรวมทุก workspace ของ tenant เดียวกัน ไม่ใช่แค่
  workspace ที่กำลังเพิ่มสมาชิกเข้าไป (`memberShipRepository.countByTenantOfWorkSpaceId`)
  → `it('counts members across every workspace under the same tenant, not just the target workspace')`
- **Rule B** — บล็อกการเพิ่มสมาชิกทั้งหมดเมื่อ tenant status เป็น `EXPIRED`/`CANCELED` ไม่ว่าจะเหลือ slot อยู่
  หรือไม่ → `it('blocks adding a member when tenant status is EXPIRED regardless of remaining slots')`
- **Rule C** — `TenantFeatureOverride` ของ `user_management` ต้องมีสิทธิ์เหนือกว่า `FeatureLimit` ของแผนเสมอ (ทั้ง allow
  เกิน 3 คน และ block แม้ยังไม่ถึง 3)
  → `it('uses the TenantFeatureOverride value instead of the 3-user plan limit when an override exists')`
- **Rule D** — เพิ่มผู้ใช้ด้วยอีเมลที่มี Profile อยู่แล้วต้อง throw `EmailAlreadyExistsError`
  **โดยไม่เรียก** `authAccountRepository.createAccount` เลย (กัน orphan Supabase account)
  → `it('rejects inviting a duplicate email without creating a new auth account')`
- **Rule E** — เพิ่มผู้ใช้สำเร็จต้องสร้าง auth account + Profile + Membership (ด้วย roleId ที่เลือก) และส่ง
  invite email ครบ 1 รอบพอดี, และถ้า Profile creation ล้มเหลวต้อง rollback ลบ auth account ที่เพิ่งสร้างทันที
  → `it('creates account, profile, membership and sends exactly one invite email on success')`
  → `it('rolls back the newly created auth account when profile creation fails')`
- **Rule F** — เปลี่ยน role ของสมาชิกที่เป็น `OWNER` คนเดียวของ workspace ออกจาก `OWNER` ต้องถูกบล็อกด้วย
  `LastOwnerError` → `it('blocks changing the sole OWNER to a non-OWNER role')`
  → `it('allows changing an OWNER role when another OWNER still exists in the workspace')`
- **Rule G** — ลบสมาชิกที่เป็น `OWNER` คนเดียวของ workspace ต้องถูกบล็อกด้วย `LastOwnerError`
  → `it('blocks removing the sole OWNER of a workspace')`
- **Rule H** — ผู้ใช้ลบ membership ของตัวเองไม่ได้ ไม่ว่าจะเป็น role ไหน
  → `it('blocks a user from removing their own membership')`
- **Rule I** (regression, ตรงตามโจทย์ user) — role `OPERATOR` ต้องไม่มี permission
  `view_user`/`add_user`/`change_user`/`delete_user` เลยสักตัว
  → `it('grants OPERATOR none of the user_management permissions')`
- **Rule J** — list/เปลี่ยน role/ลบ ต้อง scope ด้วย `workSpaceId` ของผู้เรียกเสมอ — `membershipId` ของ
  workspace อื่นต้องหาไม่เจอ (`MembershipNotFoundError`) ไม่ใช่แก้ข้ามไปได้
  → `it('rejects role-change/remove for a membershipId belonging to a different workspace')`
- **Rule K** (สำคัญที่สุดของการเปลี่ยนเป็น soft delete) — หลัง `softDelete` สมาชิกคนหนึ่งแล้ว
  `MemberShipPrismaRepository.findFirst(profileId)`/`findByWorkSpaceName` ต้อง **ไม่คืน membership ที่ถูกลบ
  แล้ว** อีกต่อไป กล่าวคือคนที่ถูกลบต้องเสียสิทธิ์เข้าถึง workspace นั้นทันทีในการ request ถัดไป (ไม่ใช่แค่
  หายจากหน้า list) → `it('excludes a soft-deleted membership from findFirst so a removed member loses
  workspace access immediately')`
  → `it('excludes a soft-deleted membership from listByWorkSpaceId, countByTenantOfWorkSpaceId, and
  countOwnersByWorkSpaceId')`
- **Rule L** — เชิญอีเมลที่เคยเป็นสมาชิกแล้วถูกลบ (soft-deleted) ออกจาก workspace เดิมกลับเข้ามาใหม่ ยังคงถูก
  บล็อกด้วย `EmailAlreadyExistsError` เหมือนเดิม (เพราะเช็คที่ระดับ `Profile`, ไม่เกี่ยวกับ `Membership`) —
  ระบุไว้ชัดเจนว่าเป็น **ข้อจำกัดที่รู้อยู่แล้ว ไม่ใช่บั๊ก** ของรอบนี้ (ดู Non-goals: ไม่ทำ reactivate flow)
  — **แทนที่แล้ว (2026-10-03)** ภายใน tenant เดียวกันโดย `docs/feature/users/add-existing-member-to-workspace.md` (Rule D ของ doc นั้น)
  → `it('still rejects re-inviting a former member by email even after their membership was removed')`

### Wiring/plumbing tests

- `UserInviteOrchestrator` เรียก `countByTenantOfWorkSpaceId` + `checkCanCreateUser` **ก่อน** `findByEmail`/
  `createAccount` เสมอ
- `TenantUserLimitCheckOrchestrator` เรียก `findFeatureLimitContextByWorkSpaceId(workSpaceId,
  'user_management')` ครั้งเดียว (ไม่ query แยกหลายครั้ง)
- `TenantRoomLimitCheckOrchestrator` (regression หลัง refactor) ยังเรียก
  `findFeatureLimitContextByWorkSpaceId(workSpaceId, 'room_management')` ถูกต้อง และผลลัพธ์ Rule D/F/H เดิมของ
  room ยังผ่านเหมือนเดิมทุกกรณี
- `TenantLimitPublicService.checkCanCreateUser`/`checkCanCreateRoom` เรียกผ่าน UseCase ของตัวเอง (มี audit
  log) ไม่ใช่เรียก orchestrator ตรงๆ
- `AuthAccountPublicService` ทั้ง 3 method เรียกผ่าน UseCase ของตัวเอง อ่าน `traceId`/`audit` จาก
  `getAuditContext()`
- `server/users/di/user.container.ts` inject `tenantLimitPublicService()`/`authAccountPublicService()` จริง (ไม่ใช่
  Prisma repo ตรงๆ) — ตรวจผ่าน `pnpm lint` (`ddd-boundaries/no-cross-domain-import`)
- ทุก action ส่ง `requiredPermission` ตรงตามตาราง (ข้อ 6) เข้า `getAuthorizedActionContext`

## Verification

1. `make prisma-generate` + migration สำหรับ `Membership.createdAt`/`updatedAt`/`deletedAt` (**user รันเอง**)
2. `pnpm exec tsx prisma/seed-user-management-phase.ts` กับ DB dev ที่ seed ไปแล้ว (**user รันเอง**)
3. `pnpm lint` ต้องผ่านไม่มี error ใหม่ (โดยเฉพาะ ddd-boundaries)
4. `pnpm build` / `tsc --noEmit` ต้องผ่าน
5. `pnpm test` ต้องผ่านทุก spec ใหม่ + spec เดิมของ `TenantRoomLimitCheckOrchestrator` ที่ต้องอัปเดตตามการ
   generalize ในข้อ 3
6. Manual verification:
    - เข้าเว็บด้วย OWNER → เห็นเมนู "เจ้าหน้าที่" → เพิ่มสมาชิกคนที่ 2 และ 3 (role `OPERATOR`) → ต้องได้อีเมล
      ลิงก์ตั้งรหัสผ่านที่ `/reset-password/[token]` ทุกครั้ง
    - ตั้งรหัสผ่านสำเร็จ → login ด้วย OPERATOR → ต้อง **ไม่เห็น**เมนู "เจ้าหน้าที่" และเข้า `/users` ตรงๆ ต้องเด้ง
      `/access-denied`
    - กลับมาเป็น OWNER → เพิ่มสมาชิกคนที่ 4 → ต้องโดน `error.users.limitExceeded`
    - ลองลบแถวของตัวเอง (OWNER) → ต้องโดน `error.users.cannotRemoveSelf`
    - เปลี่ยน role ของ OPERATOR เป็น OWNER → ลบ OWNER คนเดิมออก → ต้องผ่าน (ไม่ใช่ last owner แล้ว)
    - **[ใหม่ตาม soft delete]** ลบ (soft-delete) สมาชิกคนหนึ่งแล้ว ให้คนนั้น login/เรียก server action ใดๆ ต่อ
      ทันที (เช่น refresh หน้า) → ต้องเจอพฤติกรรมเหมือนไม่มี workspace แล้ว (resolve `workSpaceId` ไม่ได้) ไม่ใช่
      ใช้งานต่อได้เหมือนไม่มีอะไรเกิดขึ้น — เช็คตรงนี้เป็นหลักฐานว่า `findFirst`/`findByWorkSpaceName` กรอง
      `deletedAt: null` ได้ผลจริง ไม่ใช่แค่หายจากหน้า list
    - เชิญอีเมลเดิมของคนที่เพิ่งถูกลบกลับเข้า workspace เดิมอีกครั้ง → ต้องโดน `error.users.emailAlreadyExists`
      (known limitation ตาม Rule L ไม่ใช่บั๊ก)

---

## Follow-up docs (ไม่รวมรอบนี้)

- Resend-invite / revoke pending-invite UX ที่ชัดเจนกว่าการพึ่ง "ลืมรหัสผ่าน" เดิม
- App-wide EXPIRED gating (คนละเรื่องกับ user limit, บันทึกไว้แล้วใน
  `docs/feature/tenant/plan-subscription-trial.md`)
