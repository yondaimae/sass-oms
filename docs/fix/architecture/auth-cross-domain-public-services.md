# Fix: auth container import Prisma repository ของ domain อื่นตรงๆ (C2)

> **สถานะ:** ✅ Implemented (2026-10-01, branch `fix/architecture/auth-cross-domain-public-services`) — ยังไม่ commit,
> รอ code review + manual verification — ดู "ผลการ implement" ท้ายไฟล์
>
> ที่มา: `docs/fix/security/tenant-and-cross-domain-leak-audit.md` ข้อ C2 (🟡 กลาง) — ข้อสุดท้ายที่ยังเปิดอยู่ของ audit
> และเป็นเหตุผลเดียวที่ `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS` ใน `eslint-rules/ddd-boundaries.mjs` ยังมีอยู่

## บริบท/ปัญหา

### จุดที่ import ข้าม domain

| Container | import ตรง | ใช้โดย | method ที่เรียกจริง |
|---|---|---|---|
| `server/auth/di/authorize.container.ts:3,20` | `users/infrastructure/prisma/profile.prisma.repository` | `AuthorizeOrchestrator` | `findById` |
| `server/auth/di/authorize.container.ts:9,21,39` | `users/infrastructure/memberShip.prisma.repository` | `AuthorizeOrchestrator`, `WorkspaceSwitchOrchestrator` | `findByProfileAndWorkspace`, `findFirst`, `hasPermission`, `findPermissionFeatureKey` |
| `server/auth/di/auth.container.ts:7,47` | `tenant/infrastructure/prisma/tenant.prisma.repository` (ผูก `tx`) | `SignupEmailOrchestrator` | `create` |
| `server/auth/di/auth.container.ts:9,48` | `workSpaces/infrastructure/prisma/workSpace.prisma.repository` (ผูก `tx`) | `SignupEmailOrchestrator` | `create` |
| `server/auth/di/auth.container.ts:8,49` | `users/infrastructure/prisma/profile.prisma.repository` (ผูก `tx`) | `SignupEmailOrchestrator` | `findByEmail`, `create`, `assignToMemberShip` |

**contract ฝั่ง auth มีครบอยู่แล้ว** (`server/auth/domain/contracts/{memberShip,profile,tenant,workSpace}.repository.ts`) —
orchestrator ทุกตัวขึ้นกับ interface แล้ว ปัญหาอยู่ที่ composition root เท่านั้น: inject Prisma repository ของ domain
เจ้าของตรงๆ แทน Public Service — ทั้งสองไฟล์จึงอยู่ใน legacy allowlist ของ lint rule (`ddd-boundaries.mjs:22-25,98,130`)

**ผลที่ตามมา:**
1. ทุก call ข้าม domain จาก auth **ไม่ผ่าน UseCase ของเจ้าของ** — ขัดกฎ Public Service Layer ใน `CLAUDE.md`
   (ไม่มี audit trail ของ provisioning ตอน signup, เจ้าของ domain ไม่ได้ "ประกาศ" ว่าเป็น public surface)
2. lint rule ต้องเว้น 2 ไฟล์นี้ทั้งไฟล์ — import ข้าม domain ใหม่ใดๆ ใน 2 ไฟล์นี้จะไม่โดนจับ
3. `IMemberShipRepository.findByWorkSpaceName` อยู่ใน contract ของ auth แต่ auth ไม่ได้เรียกเลย (มีแค่ใน mock ของ spec) —
   ขัดหลัก "contract ระบุเฉพาะ method ที่ผู้เรียกใช้จริง"

### ข้อจำกัดที่ต้องรักษา

1. **Transaction ของ signup** — `SignupEmailUseCase` รัน orchestrator ใน `unitOfWork.runInTransaction(tx)`
   (`signupEmail.usecase.ts:19-21`) และ `auth.container.ts:46-51` สร้าง repository ของ tenant/workspace/profile ด้วย `tx`
   เดียวกัน — tenant + workspace + profile + membership ต้อง atomic, ส่วน `authAttemptRepository` ต้องผูก top-level
   `prisma` (ไม่ rollback ตาม signup ที่ล้ม — Rule I ของ rate limit)
2. **Authorization เป็น hot path** — `AuthorizeOrchestrator` รันในทุก server action (ผ่าน `getAuthorizedActionContext()`)
   — layout ของ dashboard อย่างเดียวเรียก 6 action ต่อการโหลดหน้า (`app/(dashboard)/layout.tsx:17-22`) และ
   **`AuthorizeUseCase` วันนี้ไม่เขียน `AuditLog` เลย** ขณะที่ `WinstonLogger` มี `PrismaTransport` ระดับ `info`
   (`server/logger/infrastructure/winston/winston.logger.ts`) → ทุก `logAuditSuccess` = 1 insert ลง `AuditLog`
   - ถ้าทำตามกฎ Public Service เคร่งครัด read 4-5 ตัวของ authorization จะกลายเป็น ~3-5 insert ต่อ action
     (~20-40 ต่อการโหลดหน้า dashboard) จากเดิม 0
   - **ตัดสินใจกับผู้ใช้แล้ว (2026-10-01):** read ของ authorization ผ่าน Public Service + UseCase ตามกฎ แต่ log กรณี
     **สำเร็จที่ระดับ `debug`** (ไม่ลง `AuditLog`) และ log กรณี**ล้มเหลวลง `AuditLog` ตามปกติ** — บันทึกเป็นข้อยกเว้น
     แคบๆ ใน `CLAUDE.md`
3. **Audit context ตอน signup** — Public Service อ่าน `traceId`/`audit` จาก ALS (`getAuditContext()`,
   `server/share/libs/withTrace.ts:47-53`) แต่ `signupEmailAction` ไม่ได้เรียก `getAuthorizedActionContext()` (ยังไม่
   login) จึงไม่มี `ip`/`userAgent` ใน ALS → audit row ของ provisioning จะไม่มีข้อมูลผู้เรียก

## แนวทางแก้ไข

### Backend — logger: helper สำหรับ read บน hot path

`server/logger/logging.helper.ts` — เพิ่ม helper คู่กับ `logAuditSuccess`:

```ts
// read บน hot path ของ authorization (ทุก server action) — log สำเร็จที่ระดับ debug ไม่ลง AuditLog (PrismaTransport
// ระดับ info) กรณีล้มเหลวยังใช้ logAuditFail ตามปกติ ดู docs/fix/architecture/auth-cross-domain-public-services.md
export const logHotPathReadSuccess = (logger: ILogger, message: string, params: AuditLogParams): void => {
    logger.debug(message, buildAuditPayload(params));
};
```

### Backend — users (เจ้าของ profile/membership/permission)

**1. Membership access reads (hot path) — Public Service ใหม่ `MembershipAccessPublicService`**

- `server/users/infrastructure/services/membershipAccessPublic.service.ts` implements `IMemberShipRepository` ของ auth
- `server/users/di/membershipAccessPublic.container.ts` → `membershipAccessPublicService()`
- UseCase/Orchestrator ใหม่ 4 ชุด (สั้นๆ ไม่มี business rule) ใช้ `logHotPathReadSuccess`:

| method | use-case folder | repository ภายใน |
|---|---|---|
| `findByProfileAndWorkspace` | `membership-find-by-profile-and-workspace/` | `MemberShipPrismaRepository` |
| `findFirst` | `membership-find-first/` | `MemberShipPrismaRepository` (มี T3 filter อยู่แล้ว) |
| `hasPermission` | `role-permission-check/` | `MemberShipPrismaRepository` |
| `findPermissionFeatureKey` | `permission-find-feature-key/` | `MemberShipPrismaRepository` |

**2. Profile — ขยาย `ProfilePublicService` เดิม** ให้ implements `IProfileRepository` ของ auth ด้วย

- `findById` (authorize, hot path) → UseCase ใหม่ `profile-find-by-id/` ใช้ `logHotPathReadSuccess`
- `findByEmail`, `create` (signup) → UseCase ใหม่ `profile-find-by-email/`, `profile-create/` ใช้ `logAuditSuccess` ปกติ
- `assignToMemberShip(profileId, workspaceId, roleId)` → **เปลี่ยน contract ของ auth เป็น `assignOwner({profileId,
  workspaceId})`** แล้วใช้ `MembershipAssignOwnerUseCase` ที่มีอยู่แล้ว (workSpaces ใช้อยู่) — signup ส่ง `'OWNER'` เสมอ
  (`signupEmail.orchestrator.ts:83`) จึงไม่ต้องรับ roleId และไม่ต้องสร้าง UseCase ซ้ำ
- `profilePublicService(client = prisma)` — รับ client เพื่อให้ signup ส่ง `tx` เข้ามาได้ (pattern "Mutation ที่ต้องผูกกับ
  transaction ของผู้เรียก" ใน `CLAUDE.md`) ผู้เรียกเดิมทุกตัวไม่ส่ง arg → ใช้ top-level `prisma` เหมือนเดิม

### Backend — tenant

- Public Service ใหม่ `TenantProvisionPublicService` (`server/tenant/infrastructure/services/tenantProvisionPublic.service.ts`)
  implements `ITenantRepository` ของ auth — `create` → UseCase ใหม่ `tenant-create/` (`logAuditSuccess`)
- `server/tenant/di/tenantProvisionPublic.container.ts` → `tenantProvisionPublicService(client = prisma)`

### Backend — workSpaces

- ขยาย `WorkSpacePublicService` ให้ implements `IWorkSpaceRepository` ของ auth — `create` → UseCase ใหม่
  `workspace-create-default/` (`logAuditSuccess`)
- `workSpacePublicService(client = prisma)` — เพิ่ม parameter (ผู้เรียกเดิมไม่ส่ง → เหมือนเดิม)

### Backend — auth

- `authorize.container.ts` — `profilePublicService()` + `membershipAccessPublicService()` แทน Prisma repo ทั้ง
  `authorizedContainer` และ `workspaceSwitchContainer`
- `auth.container.ts` — `transactionFactory(tx)` สร้าง `tenantProvisionPublicService(tx)`, `workSpacePublicService(tx)`,
  `profilePublicService(tx)` แทน Prisma repo (`authAttemptRepository` ยังผูก `prisma` ตามเดิม)
- `domain/contracts/memberShip.repository.ts` — ลบ `findByWorkSpaceName` (auth ไม่ได้ใช้)
- `domain/contracts/profile.repository.ts` — `assignToMemberShip(...)` → `assignOwner({profileId, workspaceId})`;
  แก้ `signupEmail.orchestrator.ts:83` ตาม
- `infrastructure/actions/signupEmail.action.ts` — เรียก `setAuditContext({ip, userAgent})` หลัง `getRequestMeta()` ให้
  audit row ของ provisioning มีข้อมูลผู้เรียก (ยังไม่มี `actorId` เพราะ user ยังไม่ถูกสร้าง)

### Lint rule + เอกสาร

- `eslint-rules/ddd-boundaries.mjs` — ลบ `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS` และ `isLegacyInfraImportFile` ทั้งหมด
- `eslint-rules/ddd-boundaries.spec.ts:34-35` — test "legacy auth container is still allowed…" กลับด้านเป็น error
- `CLAUDE.md` — ลบประโยค legacy allowlist (บรรทัด ~283) และเพิ่มข้อยกเว้น hot-path debug log ใต้ "Public Service Layer"
- `docs/fix/security/tenant-and-cross-domain-leak-audit.md` — C2 ✅

### หมายเหตุ

- **Audit row ของ signup ที่ rollback** — `AuditLog` เขียนนอก transaction (Winston → `PrismaTransport`) signup ที่ล้มหลัง
  สร้าง tenant แล้วจะเหลือ audit row "สร้าง tenant" ทั้งที่ข้อมูลถูก rollback — เป็นพฤติกรรมที่ `CLAUDE.md` ยอมรับไว้แล้ว
  (audit เป็น best-effort ไม่ใช่ source of truth)
- **ไม่แตะ `AuthorizeOrchestrator`/`SignupEmailOrchestrator` logic** — นอกจากเปลี่ยนชื่อ `assignOwner` ข้อเดียว

## Tests

### Business rule tests

**Rule A — auth ห้าม import infrastructure ของ domain อื่นอีกต่อไป (ไม่มีข้อยกเว้น)**
- `eslint-rules/ddd-boundaries.spec.ts`
  - `it('Rule A: auth DI container importing another domain prisma repository is an error')` — แทน test legacy เดิม
  - `it('Rule A: auth DI container importing another domain *Public.container is allowed')`

**Rule B — read ของ authorization ไม่เพิ่ม `AuditLog` ตอนสำเร็จ แต่ยังบันทึกตอนล้มเหลว**
- spec ของ UseCase hot path ทั้ง 5 ตัว (`profileFindById`, `membershipFindByProfileAndWorkspace`, `membershipFindFirst`,
  `rolePermissionCheck`, `permissionFindFeatureKey`)
  - `it('Rule B: logs success at debug level only so authorization adds no AuditLog row')` — `logger.debug` ถูกเรียก,
    `logger.info` ไม่ถูกเรียก
  - `it('Rule B: logs a failure to AuditLog and re-throws')` — `logger.info` (`logAuditFail`) ถูกเรียก + rethrow

**Rule C — provisioning ตอน signup ยัง atomic ใน transaction เดียว**
- spec ของ container `tenantProvisionPublicService(tx)`, `workSpacePublicService(tx)`, `profilePublicService(tx)`
  - `it('Rule C: writes through the caller transaction client, not the top-level prisma')` — ส่ง mock `tx` แล้วเรียก
    `create`/`assignOwner` → `tx.<model>.create` ถูกเรียก
- `signupEmail.orchestrator.spec.ts` (เดิม) — rollback `deleteUser` เมื่อ tenant/workspace/profile สร้างไม่สำเร็จยังผ่าน

**Rule D — provisioning ตอน signup มี audit trail พร้อมข้อมูลผู้เรียก**
- spec ของ UseCase `tenantCreate`, `workSpaceCreateDefault`, `profileCreate`, `profileFindByEmail`
  - `it('Rule D: writes an AuditLog entry on success')` — `logAuditSuccess` (`logger.info`) ถูกเรียก
- `server/auth/infrastructure/actions/signupEmail.action.spec.ts` (ใหม่)
  - `it('Rule D: puts ip and user agent into the audit context before provisioning')` — `setAuditContext` ถูกเรียกด้วย
    `{ip, userAgent}` ก่อน `signupEmailUseCase.handle`

### Wiring/plumbing tests

- spec ของ `MembershipAccessPublicService`, `ProfilePublicService` (method ใหม่), `TenantProvisionPublicService`,
  `WorkSpacePublicService` (`create`) — แต่ละ method เรียก UseCase ที่ถูกต้องด้วย `traceId`/`audit` จาก `getAuditContext()`
  (pattern เดียวกับ `profilePublic.service.spec.ts` ที่มีอยู่)
- spec ของ orchestrator ใหม่แต่ละตัว — ส่งต่อ argument ให้ repository และคืนผลตรงตัว
- `authorize.orchestrator.spec.ts`, `workspaceSwitch.orchestrator.spec.ts` — ลบ `findByWorkSpaceName` ออกจาก mock (ตาม
  contract) ที่เหลือผ่านเหมือนเดิม
- `signupEmail.orchestrator.spec.ts` — `assignToMemberShip` → `assignOwner`

## Verification

- `pnpm lint` — 0 error และไม่มี `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS` เหลือใน repo
- `tsc --noEmit` — ผ่าน (TypeScript ตรวจว่า Public Service implements contract ของ auth ครบ)
- `pnpm test` — ผ่านทั้งหมด
- `pnpm test:e2e` — ผ่าน (global-setup login + ทุกหน้าที่ authorize ผ่าน path ใหม่)

**Manual:**
1. Login → เปิด dashboard → ใน `AuditLog` **ไม่มี** row ใหม่จาก use-case ของ authorization (Rule B)
2. สลับ workspace จาก workspace switcher → ยังทำงานและได้ audit row ของ `WorkspaceSwitch` ตามเดิม
3. **ผู้ใช้รัน** signup บัญชีใหม่บน dev → สร้าง tenant/workspace/profile/membership ครบ และมี audit row ของ provisioning
   พร้อม `ip`/`userAgent` (Rule D) — สร้าง Supabase user จริง จึงให้ผู้ใช้เป็นคนทำ

## ผลการ implement

ทำตามแผนทุกข้อ ไม่มีดีไซน์เปลี่ยน — ส่วนที่เพิ่มจากแผน:

- **`IMemberShipRepository` ของ users** — เพิ่ม `findByProfileAndWorkspace`/`findPermissionFeatureKey` (มี implementation
  ใน `MemberShipPrismaRepository` อยู่แล้ว แต่ไม่อยู่ใน interface ของ users เอง) ให้ orchestrator ใหม่ของ users ใช้ได้ —
  spec เดิม 4 ไฟล์ (`user-invite`/`user-list`/`user-remove`/`user-role-change`) ต้องเติม 2 method นี้ใน mock
- **`profileCreate` ไม่ log ชื่อ** — input ที่ลง `AuditLog` เป็น `{id, email}` และไม่ log `result` (มี `fullName`) — มี
  test คุ้มครอง (ชื่อใน `Profile` เข้ารหัสไว้ ห้ามหลุดเป็น plaintext ใน log)
- **CLAUDE.md** — แก้ข้อความ legacy allowlist และเพิ่มข้อยกเว้น `logHotPathReadSuccess` ใต้กฎ Public Service

**TDD:** red ก่อนแก้ — 28 spec file fail (module ใหม่ยังไม่มี, signup ยังเรียก `assignToMemberShip`, lint rule ยังยกเว้น
container ของ auth, container ยังไม่รับ `tx`, action ยังไม่ `setAuditContext`) — spec ของ Rule C (container × 3) ตอน red
ครั้งแรกล้มด้วย bug ของ mock `WinstonLogger` (arrow function ใช้ `new` ไม่ได้) จึงพิสูจน์ red ใหม่: แก้ container ของ
profile ให้ใช้ `prisma` แทน `client` ชั่วคราว → test fail (เขียนลง DB จริง `PrismaClientKnownRequestError`) → คืนค่า → ผ่าน

**ผล:** `pnpm lint` 0 error (34 warning เท่ากับ `develop`) และไม่มี legacy allowlist ในโค้ดแล้ว, `tsc --noEmit` ผ่าน,
`pnpm test` 347 files / 1913 tests ผ่าน

**E2E:** 10 passed / **4 failed** — ทั้ง 4 ข้อเป็น test ของ meter (save button/progress/prev > curr/bulk save) และ
**ล้มเหมือนกันบน `develop` ที่ไม่มีการแก้ของ C2** (รันเทียบด้วย `git stash`) จึงไม่เกี่ยวกับ C2 — สาเหตุคือวันที่ขึ้นรอบใหม่
(2026-10-01): spec กรอกแค่ input ตัวสุดท้ายของแถว (ไฟปัจจุบัน) แต่แถวนับว่า "กรอกครบ" เมื่อมีทั้งน้ำและไฟ — เมื่อวาน (รอบ
กันยายน) มีค่าน้ำจากรอบเดิมอยู่แล้วจึงผ่าน รอบตุลาคมเริ่มว่างจึงไม่ครบ → แยกแก้เป็นงานของ E2E ต่างหาก — ส่วน login,
global-setup และทุกหน้าที่ authorize ผ่าน path ใหม่ผ่านหมด

**ยังเหลือ:** manual verification 3 ข้อในหัวข้อ Verification (ข้อ 3 ผู้ใช้รันเอง)
