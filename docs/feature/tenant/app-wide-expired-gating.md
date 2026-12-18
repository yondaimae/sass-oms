# App-wide EXPIRED Gating

> **สถานะ:** ✅ Implemented (code เสร็จ, ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` ทั้งหมดแล้ว — รอ user review
> ก่อน commit)

> **Addendum K13 (11 ธ.ค. 2569):** ยกเว้น `delete_room`, `delete_workspace`, `delete_user` จาก gate นี้ (allowlist คงที่
> `EXPIRED_ALLOWED_REDUCTIONS` ใน `server/auth/applications/authorize/authorize.orchestrator.ts`) — tenant ที่หมดอายุและใช้เกินโควตาของแผนที่อยากซื้อ
> (พบบ่อยหลัง trial เพราะ FreeTrial ไม่จำกัดห้อง) ต้องลดการใช้งานได้ ไม่งั้นทางเดียวคือซื้อแผนใหญ่ (BR-37 บล็อกแผนที่เกินโควตา)
> ข้ามแค่ expired check: RBAC ยังบังคับ, guard ของแต่ละ action (เช่น ลบหอที่ active อยู่ไม่ได้) คงเดิม, `add_*`/`change_*`/`delete_*` อื่นยังถูก block
> banner `EXPIRED`/ผ่อนผัน (`components/tenant/tenant-notice.tsx`) บอกว่ายังลบห้อง หอ หรือผู้ใช้ได้ — ดู `docs/fix/tenant/k13-renew-over-quota.md`

## หมายเหตุ: จุดที่ implement ต่างจากแผนเดิมเล็กน้อย (ไม่กระทบ business rule/behavior ที่ออกแบบไว้)

- **ไม่เพิ่ม `findStatusByWorkSpaceId` ใหม่** — ใช้ `ITenantRepository.findSummaryByWorkSpaceId` ที่มีอยู่แล้วแทน
  (คืน `status`/`trialEndsAt` ครบอยู่แล้ว ไม่จำเป็นต้องเพิ่ม query ใหม่)
- **ไม่แก้ signature ของ `hasPermission`** (ยังคืน `Promise<boolean>` เหมือนเดิมทุกจุด) — เพราะพบว่า
  `hasPermission` ถูก mock/ใช้เป็น boolean ตรงๆ อยู่แล้วในหลาย spec ข้ามหลาย use-case
  (userInvite/userRemove/userRoleChange/userList) การเปลี่ยน return type จะกระทบวงกว้างเกินจำเป็น — เพิ่ม method
  ใหม่แยกต่างหากแทน คือ `findPermissionFeatureKey(permissionKey): Promise<string | null>` บน
  `IMemberShipRepository` (auth contract) ซึ่ง `AuthorizeOrchestrator` เรียกแยกหลัง `hasPermission` ผ่านแล้ว
  เท่านั้น — ผลลัพธ์/business rule เหมือนเดิมทุกประการ เปลี่ยนแค่ implementation detail

## บริบท/ปัญหา

`TenantLimitEvaluationService.evaluate()` (`server/tenant/domain/services/tenantLimitEvaluation.service.ts:12-33`)
เป็น single source of truth ของ "tenant นี้หมดอายุหรือยัง" (คำนวณแบบ lazy: `TRIALING` + `trialEndsAt` ผ่านไปแล้ว
→ ถือเป็น `EXPIRED` ทันทีโดยไม่ต้องมี cron flip field — ตาม non-goal ที่บันทึกไว้ใน
`docs/feature/tenant/plan-subscription-trial.md:58-59`) แต่ถูกเรียกใช้แค่ 3 จุดเท่านั้น ผ่าน orchestrator
เฉพาะทาง 3 ตัวที่ทำหน้าที่ทั้งเช็ค "หมดอายุไหม" และ "เกิน limit ไหม" ปนกัน:

- `server/tenant/applications/tenant-room-limit-check/` → เรียกจาก `RoomCreateOrchestrator`
  (`server/rooms/applications/room-create/roomCreate.orchestrator.ts:20-27`) และ
  `RoomBatchCreateOrchestrator` (`server/rooms/applications/room-batch-create/roomBatchCreate.orchestrator.ts:37-43`)
- `server/tenant/applications/tenant-user-limit-check/` → เรียกจาก `UserInviteOrchestrator`
  (`server/users/applications/user-invite/userInvite.orchestrator.ts:29-35`)
- `server/tenant/applications/tenant-workspace-limit-check/` → เรียกจาก `WorkSpaceCreateOrchestrator`
  (`server/workSpaces/applications/workspace-create/workSpaceCreate.orchestrator.ts:29-35`)

นอกจาก 3 จุดนี้ **ไม่มีที่ไหนในระบบเช็คสถานะ tenant เลย** (grep ยืนยันว่า `server/billing`, `server/meter`,
`server/auth` ไม่มีการอ้างอิง `tenantLimit`/`TENANT_EXPIRED` แม้แต่จุดเดียว) ผลคือ tenant ที่ปล่อยให้ trial
หมดอายุ (หรือ subscription ถูกยกเลิก) ยังคง:

- generate/publish billing cycle, invoice ได้ตามปกติ (`billingCycleGenerate.action.ts`, `invoicePublish.action.ts`,
  `billingCyclePublish.action.ts` และ mutation action อื่นทั้งหมดใน `server/billing/infrastructure/actions/`
  — เช็คแค่ permission RBAC เช่น `add_billing`/`change_billing` ไม่เช็คสถานะ tenant)
- บันทึกค่ามิเตอร์ (`server/meter/infrastructure/actions/meterRecordCreate.action.ts` ฯลฯ)
- แก้ไข/ลบห้อง, ผู้ใช้, workspace ที่มีอยู่แล้ว (เฉพาะ "สร้างใหม่" 3 อย่างที่ gate ไว้ข้างบนเท่านั้นที่ถูกบล็อก
  update/delete ไม่ถูกแตะเลย)

พูดง่ายๆ คือ tenant สมัคร trial ครั้งเดียว batch-create ห้องทั้งหมดที่ต้องการ (ตั้งแต่ 2026-09-09 ที่ FreeTrial
room limit เปลี่ยนเป็น unlimited ตาม `docs/feature/tenant/plan-subscription-trial.md:148-167`) แล้วปล่อยให้
trial หมดอายุ จะยังใช้ billing/meter/ฟีเจอร์อื่นๆ กับห้องที่มีอยู่ได้ฟรีตลอดไป — ตรงกับที่เอกสารเดิมระบุไว้แล้วว่า
เป็น follow-up ที่ priority สูงสุด (`docs/feature/tenant/plan-subscription-trial.md:411-424`,
`docs/feature/tenant/plan-purchase-self-service.md:63,499`)

**Root cause:** ไม่มี central enforcement point — การเช็คสถานะ tenant ถูกผูกไว้กับ "ธุรกิจ 3 อย่างที่บังเอิญมีคนไป
wire ไว้" แทนที่จะผูกกับ authorization flow ที่ทุก server action ผ่านอยู่แล้ว
(`getAuthorizedActionContext` → `authorizedHelper` → `AuthorizeOrchestrator.execute()` ที่
`server/auth/applications/authorize/authorize.orchestrator.ts:16-38` — ทุก action ทั้ง 8 domain เรียกผ่านจุดนี้
จุดเดียวอยู่แล้วเพื่อเช็ค permission RBAC)

## แนวทางแก้ไข

ย้าย enforcement จาก "เพิ่ม check ทีละ action" (ต้องแก้ ~40+ ไฟล์ action ข้าม 8 domain, เสี่ยงตกหล่น และขัดกับหลัก
"อย่าวน/อย่า duplicate logic" ของโปรเจกต์) ไปเป็น **central gate ใน `AuthorizeOrchestrator`** — จุดเดียวที่ทุก
action ผ่านอยู่แล้วเพื่อเช็ค RBAC permission ตำแหน่งเดียวกันนี้เหมาะสมที่สุดที่จะเช็ค "tenant status" เพิ่มด้วย
เพราะเป็น authorization concern เดียวกัน (ไม่ใช่ business action ปกติ)

### ขอบเขตของการ block (ตัดสินใจแล้ว — ไม่ใช่ full read-lock)

**Block เฉพาะ mutation ที่ผูกกับ Feature เท่านั้น ปล่อย read (`view_*`) และ self-service action
(`featureKey: null` เช่น `change_profile`, `purchase_plan`) ให้ทำงานได้ตามปกติ** เหตุผล:

1. Tenant ต้องเข้าหน้า `/settings/plan` และกด purchase ได้เสมอแม้ EXPIRED แล้ว — ถ้า block permission แบบเหมา
   จะกลายเป็น lockout ถาวร (ไม่มีทางจ่ายเงินเพื่อปลดล็อกตัวเองได้อีก)
2. หน้า list/detail ต้อง read data ได้เพื่อให้ user เห็นข้อมูลตัวเองและตัดสินใจอัปเกรด — full read-lock ต้องมี UI
   ใหม่ทั้งชุด (banner/redirect ทุกหน้า) ซึ่งไม่มีอยู่เลยตอนนี้ (ยืนยันจาก grep: ไม่มี banner/lock UI ที่ไหนในแอป
   นอกจาก status badge หน้า settings/plan) — เกิน scope ของ "ปิดช่องโหว่ enforcement" รอบนี้
3. Permission ทุกตัวในระบบใช้ prefix `view_`/`add_`/`change_`/`delete_` อยู่แล้วตาม convention ใน CLAUDE.md
   (ยืนยันจาก code จริง: `billingCycleGenerate.action.ts` ใช้ `add_billing`, `invoicePublish.action.ts` ใช้
   `change_billing` — verb ที่ไม่ตรง CRUD ถูก map ลง 4 คำนี้แบบ pragmatic ไว้แล้วทั้งหมด) และ `Permission.featureKey`
   (`prisma/schema/users.prisma:65`) เป็น signal ที่มีอยู่แล้วในข้อมูลจริงว่า permission นี้ผูกกับ Feature (จ่ายเงิน)
   หรือเป็น self-service ข้าม feature (ไม่ควร block) — ใช้ 2 สัญญาณนี้ร่วมกันแทนการเขียน allowlist ใหม่ซ้อนที่จะ
   drift จากข้อมูลจริงได้ (เคยเป็นปัญหาแบบเดียวกันมาก่อนที่ `docs/fix/users/menu-visibility-counted-non-view-permissions.md`)

**Gate logic (ยกเว้น 3 permission ลดการใช้งานตาม Addendum K13):** block ก็ต่อเมื่อ `requiredPermission` ขึ้นต้นด้วย `add_`/`change_`/`delete_` **และ**
`Permission.featureKey IS NOT NULL` — ถ้า `requiredPermission` ว่าง (action share ข้าม permission ตาม
CLAUDE.md ข้อ 6 ของ Dynamic Menu section) หรือขึ้นต้น `view_` หรือ featureKey เป็น null (`change_profile`,
`purchase_plan`) → ปล่อยผ่านเสมอไม่ว่า tenant จะ EXPIRED หรือไม่

| สถานะ tenant (effective, lazy-computed เหมือนเดิม) | ผลลัพธ์ |
|---|---|
| `ACTIVE` | ผ่านหมด (ไม่เปลี่ยนพฤติกรรม) |
| `TRIALING` (trialEndsAt ยังไม่ถึง) | ผ่านหมด |
| `TRIALING` (trialEndsAt ผ่านแล้ว → effective `EXPIRED`) | block mutation ที่ผูก feature (ยกเว้น `delete_room`/`delete_workspace`/`delete_user` — K13) |
| `EXPIRED` | block mutation ที่ผูก feature (ยกเว้น `delete_room`/`delete_workspace`/`delete_user` — K13) |
| `CANCELED` | block mutation ที่ผูก feature (ยกเว้น `delete_room`/`delete_workspace`/`delete_user` — K13) |
| `PAST_DUE` | ผ่านหมด (คงพฤติกรรมเดิม — grace period ระหว่างรอ retry payment, ไม่ใช่ scope รอบนี้) |

### Backend

**1. แยก effective-status calculation ออกเป็น shared pure function** (ลด duplication ระหว่าง
`TenantLimitEvaluationService` เดิมกับ check ใหม่ — root cause คือ logic นี้ต้องมีที่เดียว):

```ts
// server/tenant/domain/services/tenantStatusEvaluation.service.ts
export function evaluateTenantEffectiveStatus(ctx: { status: TenantStatus; trialEndsAt: Date | null }): TenantStatus {
    const isTrialExpired = ctx.status === 'TRIALING' && ctx.trialEndsAt !== null && ctx.trialEndsAt < new Date();
    return isTrialExpired ? 'EXPIRED' : ctx.status;
}
```

แก้ `TenantLimitEvaluationService.evaluate()` ให้เรียกฟังก์ชันนี้แทนการ inline คำนวณเอง (ไม่เปลี่ยนพฤติกรรม เป็น
refactor ล้วนๆ)

**2. Use-case ใหม่ฝั่ง tenant domain** — ตาม pattern ใน `server/tenant/applications/tenant-room-limit-check/`
ทุกประการ (Orchestrator + UseCase ที่มี audit log):

```
server/tenant/applications/tenant-expiry-check/
├── tenantExpiryCheck.orchestrator.ts   # execute({workSpaceId}) → {expired: boolean}
└── tenantExpiryCheck.usecase.ts        # audit log ผ่าน logAuditSuccess/Fail เหมือนของเดิม
```

เพิ่ม method เบาๆ ใน `ITenantRepository`/`TenantPrismaRepository`:
`findStatusByWorkSpaceId(workSpaceId): Promise<{status, trialEndsAt} | null>` (query เฉพาะ 2 field ที่ต้องใช้
ไม่ดึง feature-limit context เต็มแบบของเดิมเพราะไม่ต้องใช้)

**หมายเหตุเรื่อง audit log volume:** check นี้ถูกเรียกเฉพาะตอน `requiredPermission` เข้าเงื่อนไข gate (mutation +
featureKey ไม่ null) เท่านั้น ไม่ใช่ทุก request ในระบบ — request ที่เป็น read หรือ self-service จะไม่เรียกเลย
(ตัดสินใจไว้ใน gate logic ด้านบน) ดังนั้น audit log ที่เพิ่มขึ้นคือ "ความพยายาม mutate ตอน tenant หมดอายุ" ซึ่งเป็น
ข้อมูลที่มีประโยชน์จริงสำหรับ support/ops ไม่ใช่ noise

**3. Public Service (ตาม pattern Cross-Domain DI ที่ CLAUDE.md บังคับ — ทุก method ต้องผ่าน UseCase เสมอ)**

```ts
// server/auth/domain/contracts/tenantExpiry.repository.ts  ← contract ฝั่ง auth (ผู้เรียก)
export interface ITenantExpiryRepository {
    checkExpired(workSpaceId: string): Promise<{ expired: boolean }>;
}

// server/tenant/infrastructure/services/tenantExpiryPublic.service.ts
export class TenantExpiryPublicService implements IAuthTenantExpiryContract {
    constructor(private readonly tenantExpiryCheckUseCase: TenantExpiryCheckUseCase) {}
    checkExpired(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.tenantExpiryCheckUseCase.handle({workSpaceId}, traceId, audit);
    }
}

// server/tenant/di/tenantExpiryPublic.container.ts
export const tenantExpiryPublicService = () => { /* ประกอบ usecase เหมือน tenantLimitPublic.container.ts */ }
```

**4. แก้ `AuthorizeOrchestrator`** (`server/auth/applications/authorize/authorize.orchestrator.ts`) — inject
`ITenantExpiryRepository` เพิ่ม แล้วเช็คหลัง permission check ผ่าน:

```ts
export class AuthorizeOrchestrator {
    constructor(
        private readonly authRepository: IAuthRepository,
        private readonly profileRepository: IProfileRepository,
        private readonly memberShipRepository: IMemberShipRepository,
        private readonly tenantExpiryRepository: ITenantExpiryRepository, // ★ ใหม่
    ) {}

    async execute(requiredPermission?: string, activeWorkspaceId?: string) {
        // ...resolve user/profile/memberShip เหมือนเดิมทุกบรรทัด...
        if (requiredPermission) {
            const {allowed, featureKey} = await this.memberShipRepository.hasPermission(memberShip.roleId, requiredPermission);
            if (!allowed) throw new PermissionDeniedError();

            const isMutation = /^(add_|change_|delete_)/.test(requiredPermission);
            if (isMutation && featureKey !== null) {
                const {expired} = await this.tenantExpiryRepository.checkExpired(memberShip.workspaceId);
                if (expired) throw new TenantExpiredError();
            }
        }
        return {id: user.id, workSpaceId: memberShip.workspaceId, roleId: memberShip.roleId};
    }
}
```

`IMemberShipRepository.hasPermission` (`server/auth/domain/contracts/memberShip.repository.ts:6`) ต้องแก้ signature
จาก `Promise<boolean>` เป็น `Promise<{allowed: boolean; featureKey: string | null}>` (join กับ `Permission.featureKey`
ในคิวรีเดียวที่มีอยู่แล้วใน `MemberShipPrismaRepository.hasPermission` —
`server/users/infrastructure/memberShip.prisma.repository.ts:56` — ไม่ต้อง query แยกรอบสอง)

**5. Error ใหม่** — `server/auth/domain/errors/auth.error.ts` (อยู่โดเมนเดียวกับ orchestrator ที่ throw ตาม
convention ของไฟล์นี้เอง เช่น `PermissionDeniedError`, `MemberShipNotFound`):

```ts
export class TenantExpiredError extends DomainError {
    readonly code = 'error.auth.tenantExpired';
    constructor() { super('error.auth.tenantExpired', 402); } // 402 ตาม pattern เดิมของ RoomPlanExpiredError ฯลฯ
}
```

`mapErrorToResponse` แปลงให้อัตโนมัติอยู่แล้ว (ไม่ต้องแก้) — frontend ได้ `{code: 'error.auth.tenantExpired',
statusCode: 402}` กลับไปเหมือน error อื่นทุกจุดที่เรียก action ผ่าน `useFormAction`

**6. DI wiring** — `server/auth/di/authorize.container.ts` inject `tenantExpiryPublicService()` เข้า
`AuthorizeOrchestrator` (import ผ่าน Public Service factory ตาม ESLint allowlist ข้อ (2) ใน CLAUDE.md — ไม่ผิด
`ddd-boundaries/no-cross-domain-import`)

### ค้างเป็น open question (ให้ user ตัดสินใจก่อน implement)

1. **`TenantRoomLimitCheckOrchestrator`/`UserInviteOrchestrator`/`WorkSpaceCreateOrchestrator` ที่เช็ค
   `TENANT_EXPIRED` reason อยู่แล้วเดิม** (3 จุด) จะกลาย **unreachable code path** ทันทีที่ central gate ทำงาน
   (เพราะ `AuthorizeOrchestrator` throw `TenantExpiredError` ก่อนจะไปถึง action's orchestrator เสมอ ตราบใดที่
   permission ของ action นั้น (เช่น `add_room`) ผูกกับ featureKey ที่ไม่ null) — เสนอ 2 ทาง:
   - **(A) คงไว้เป็น defense-in-depth** — เผื่อ bug ที่ทำให้ central gate ถูกข้าม (เช่น action ลืมส่ง
     `requiredPermission`) เก็บ test เดิมไว้ทั้งหมด ไม่แตะโค้ดที่ shipped แล้ว
   - **(B) ตัดทิ้ง** `TENANT_EXPIRED` branch ออกจาก 3 จุดนี้ ให้เหลือแค่ `PLAN_LIMIT_EXCEEDED` เพราะ scenario
     "ถึง TenantLimitEvaluationService แต่ tenant ยัง EXPIRED" เป็นไปไม่ได้แล้วจริงๆ — ต้องแก้ test ที่มีอยู่
     (`docs/feature/tenant/plan-subscription-trial.md` ที่ mark ✅ Implemented แล้ว)

   **แนะนำ (A)** เพราะเสี่ยงน้อยกว่า ไม่แตะของที่ทำงานอยู่แล้ว และ cost ของโค้ดซ้ำนี้ต่ำมาก (ไม่ใช่ N+1 pattern ที่
   CLAUDE.md เตือนเรื่อง loop bound — เป็นแค่ double-check เดิม)

2. **`PAST_DUE`** ยังไม่ block ตาม non-goal เดิม — ถ้า user ต้องการ dunning/grace period ที่มี deadline (เช่น
   PAST_DUE เกิน N วัน → EXPIRED) เป็นงานคนละ scope ต้องแยกแผนใหม่ ไม่รวมในรอบนี้

3. **Frontend UX เมื่อโดน block** — รอบนี้ backend-enforcement เท่านั้น (toast error ทั่วไปจาก
   `useFormAction`/`handleActionResponse` ที่มีอยู่แล้วจะขึ้น error message ปกติจาก error code ใหม่) ยังไม่ทำ
   UI พิเศษ (เช่น dialog แยกที่ลิงก์ไปหน้า `/settings/plan` โดยตรงเมื่อเจอ `statusCode === 402`) — เสนอเป็น
   follow-up แยกทีหลังถ้า user เห็นว่า toast เฉยๆ ไม่พอ (เข้า pattern "phased rollout" — ปิดช่องโหว่ backend ก่อน
   ค่อยทำ UX polish)

## Tests

### Business rule tests

ไฟล์หลัก: `server/auth/applications/authorize/authorize.orchestrator.spec.ts` (mock
`ITenantExpiryRepository`/`IMemberShipRepository` แบบเดียวกับที่ spec นี้ทำอยู่แล้ว)

- **Rule A:** เมื่อ tenant มี effective status `EXPIRED` และ `requiredPermission` เป็น mutation ที่ผูก feature
  (เช่น `add_billing`, featureKey ไม่ null) → `execute()` throw `TenantExpiredError`
- **Rule B:** เมื่อ tenant เป็น `TRIALING` แต่ `trialEndsAt` ผ่านไปแล้ว (lazy-expired) → block เหมือน Rule A
  (regression ของ shared `evaluateTenantEffectiveStatus`)
- **Rule C:** เมื่อ tenant เป็น `PAST_DUE` → **ไม่** block แม้ permission เป็น mutation ที่ผูก feature (คง
  พฤติกรรมเดิม)
- **Rule D:** เมื่อ `requiredPermission` ขึ้นต้น `view_` → ไม่เรียก `tenantExpiryRepository.checkExpired` เลย
  ไม่ว่า tenant จะ status อะไร (ทั้งเพื่อความถูกต้องและเพื่อไม่ query เกินจำเป็น)
- **Rule E:** เมื่อ `requiredPermission` มี `featureKey: null` (เช่น `change_profile`, `purchase_plan`) แม้ prefix
  จะเป็น `change_`/`add_` ก็ **ไม่** block และไม่เรียก `checkExpired` — เคสนี้สำคัญที่สุดเพราะถ้าพลาดจะ lockout
  ถาวร (tenant จ่ายเงินไม่ได้)
- **Rule F:** เมื่อ `requiredPermission` เป็น `undefined` (action ที่ปล่อย permission ว่างตาม pattern ใน
  CLAUDE.md) → ไม่ block และไม่เรียก `checkExpired`
- **Rule G:** เมื่อ tenant เป็น `ACTIVE` → ไม่ block ไม่ว่า permission จะเป็นอะไร (baseline)

ไฟล์รอง: `server/tenant/domain/services/tenantStatusEvaluation.service.spec.ts` (pure function, ย้าย/รวม test
case ที่มีอยู่แล้วใน `tenantLimitEvaluation.service.spec.ts` เรื่อง lazy-expiry มาทดสอบตรงจุดเดียว) +
`server/tenant/applications/tenant-expiry-check/tenantExpiryCheck.orchestrator.spec.ts` (mock
`ITenantRepository`, ตรวจ `{expired: true/false}` ตาม status ต่างๆ)

### Wiring/plumbing tests

- `authorize.orchestrator.spec.ts`: ตรวจว่า `tenantExpiryRepository.checkExpired` ถูกเรียกด้วย
  `memberShip.workspaceId` ที่ถูกต้อง เฉพาะตอนเข้าเงื่อนไข gate เท่านั้น (ไม่ถูกเรียกเกินจำเป็นตาม Rule D/E/F)
- `tenantExpiryPublic.service.spec.ts` (หรือรวมใน orchestrator/usecase spec): `TenantExpiryPublicService`
  delegate ไปที่ `TenantExpiryCheckUseCase.handle` พร้อม `traceId`/`audit` จาก `getAuditContext()` ถูกต้อง
- `tenantExpiryCheck.usecase.spec.ts`: audit log success/fail ตาม pattern `tenantRoomLimitCheck.usecase.spec.ts`
  เดิม
- Integration/manual: `mapErrorToResponse(new TenantExpiredError(), traceId)` คืน
  `{code: 'error.auth.tenantExpired', statusCode: 402}` ถูกต้อง

## Verification

1. `pnpm lint` — ผ่านไม่มี error ใหม่ (รวม `ddd-boundaries/no-cross-domain-import` กับ contract/Public Service
   ใหม่)
2. `pnpm build` (หรือ `tsc --noEmit`) — ตรวจ signature ใหม่ของ `hasPermission` ไม่ทำให้ที่อื่นพังจาก
   `Promise<boolean>` → `Promise<{allowed, featureKey}>` (ต้องแก้ caller ทุกจุดที่อ่านค่าตรงๆ)
3. `pnpm test` — ผ่านทุก spec รวม business rule tests ด้านบน
4. Manual verification (ผู้ใช้รันเอง — DB-mutating steps ตาม convention เดิม):
   - flip tenant ใน dev DB เป็น `status: EXPIRED` (หรือปรับ `trialEndsAt` ให้ผ่านมาแล้ว)
   - ยืนยันว่า generate/publish billing cycle, invoice, บันทึกมิเตอร์ ถูก block ด้วย toast error ใหม่
   - ยืนยันว่าหน้า `/settings/plan` เปิดได้ และกด purchase plan ได้ปกติ (ไม่ถูก block)
   - ยืนยันว่าหน้า list/read (rooms, billing, meter) ยังโหลดข้อมูลได้ปกติ ไม่ถูก block
   - flip กลับเป็น `ACTIVE` แล้วยืนยันว่า mutation กลับมาทำงานได้ปกติทั้งหมด

## Follow-up (นอก scope รอบนี้)

- ปิด item "App-wide gating เมื่อ tenant EXPIRED" ใน follow-up list ของ
  `docs/feature/tenant/plan-subscription-trial.md:411-424` และ
  `docs/feature/tenant/plan-purchase-self-service.md:63,499` หลัง implement เสร็จ
- Frontend UX เฉพาะทาง (banner/dialog เมื่อโดน block) — ดู open question ข้อ 3
- Dunning/grace period สำหรับ `PAST_DUE` — ดู open question ข้อ 2
