# Feature: Plan/Subscription + Free Trial + Room Limit Enforcement

> **สถานะ:** ✅ **Implemented** — โค้ดทุก layer ตามแผนนี้ถูก implement แล้วด้วย TDD (spec ก่อน confirm red
> แล้วค่อยเขียน implementation ให้ผ่าน) `pnpm lint` และ `pnpm test` (993 tests) ผ่านทั้งหมด ยังเหลือ
> `make prisma-generate` + migration ที่ **user ต้องรันเอง** ก่อน `pnpm build`/`tsc --noEmit` จะผ่าน (ดู
> หัวข้อ Verification)

## บริบท/ปัญหา

ต้นทาง: ผู้ใช้อยากได้แผนสมัครสมาชิก (subscription plan) แบบนี้:

- **Free Trial** — ใช้ฟรี 30 วัน
- **Reference** — unlimited ทุกฟีเจอร์ (แผนอ้างอิง/พาร์ทเนอร์)
- **Basic** — 10 ห้อง, ฿100/เดือน
- **Starter** — 20 ห้อง, ฿200/เดือน

หลัง trace โค้ดจริงพบว่า **มี schema รองรับระบบ plan/feature-flag อยู่แล้วใน `prisma/schema/tenant.prisma`
แต่ไม่ถูกใช้งานจริงเลยสักจุด**:

- `Plan` (`tenant.prisma:2-13`) มีแค่ `id`, `name` — ไม่มีราคา ไม่มีรอบบิล
- `Feature` / `PlanFeature` / `FeatureLimit` (`tenant.prisma:15-61`) ออกแบบไว้ให้ผูก limit ตัวเลขกับ
  (plan, featureKey) ได้ แต่ `prisma/seed.ts:44-52` seed ไว้แค่ `user_management` limit 2 สำหรับ plan
  `Freemium` เท่านั้น — ไม่มี feature key สำหรับห้องเลย
- `Tenant` (`tenant.prisma:82-95`) มีแค่ `planId` — ไม่มี `status`, ไม่มี `trialEndsAt` ไม่มีทางรู้เลยว่า
  tenant คนนี้ trial หมดอายุหรือยัง
- `TenantFeatureOverride` (`tenant.prisma:97-114`) มีไว้ override ต่อ tenant แต่ไม่มี code ที่ไหนอ่านมันเลย
- `server/tenant/` มีแค่ `TenantEntity` + `TenantPrismaRepository.create()` — ไม่มี orchestrator/usecase อื่น
  ใดๆ, ไม่มี Public Service
- จุดที่ tenant ใหม่ถูกสร้างคือ `server/auth/applications/sigup-email/signupEmail.orchestrator.ts:32-35`
  — hardcode `planId: 'Freemium'` ตรงๆ ไม่มี trial, ไม่มี status
- `server/rooms` **ไม่มีจุดไหนเช็ค plan/limit เลย** — `RoomCreateOrchestrator.execute()`
  (`roomCreate.orchestrator.ts:10-23`) เช็คแค่ชื่อซ้ำ (`RoomNameExistError`) แล้วสร้างเลย,
  `RoomBatchCreateOrchestrator.execute()` (`roomBatchCreate.orchestrator.ts:21-29`) เช็คแค่ hard cap
  `ROOM_BATCH_LIMIT = 300` ต่อ 1 request เท่านั้น — ไม่เกี่ยวกับ plan ของ tenant

**สรุปช่องว่าง:** โครงกระดูก (schema) มีอยู่แล้วสำหรับระบบ plan ทั่วไป (generic feature-flag + limit) แต่ไม่มี
เนื้อหา (ราคา, trial, สถานะ) และไม่มี code จุดไหนบังคับใช้ (enforce) มันเลยแม้แต่จุดเดียว งานนี้คือ "เติมของ
ให้โครงที่มีอยู่แล้ว" ไม่ใช่สร้างระบบใหม่

## ขอบเขต (Scope) ของแผนนี้

จากตัวเลือกที่ user ยืนยันแล้ว:

1. **การเก็บเงินเป็นแบบ manual/offline** — แอดมิน mark ว่า tenant จ่ายเงินแล้วเอง ไม่มี payment gateway
2. **Unlimited = ไม่มี `FeatureLimit` row** สำหรับ (plan, featureKey) นั้น — ไม่ใช้ sentinel value

### ไม่ทำในรอบนี้ (Non-goals — ระบุไว้ชัดเจนกันขอบเขตบวม)

- **ไม่ทำ payment gateway** ใดๆ (Omise/2C2P/Stripe) — เป็น phase ถัดไปถ้าต้องการ
- **ไม่ทำ authorization gate ตาม role (`SUPER_ADMIN`) ใน action** — วันนี้ codebase ยังไม่มี pattern
  "action ที่จำกัดเฉพาะ role" อยู่เลยสักจุด (ตรวจแล้วด้วย `grep -rn "SUPER_ADMIN" server/` ไม่เจอที่ใช้งานจริง
  มีแต่ enum/seed) การสร้าง role-gate เป็น infra ใหม่ที่ควรมีแผน+approve แยกต่างหาก ไม่ผูกกับงานนี้ — รอบนี้จะ
  ทำแค่ **domain capability** (orchestrator/usecase) สำหรับสลับแผนของ tenant ให้พร้อมใช้ ส่วน server action
  + role-gate + หน้า UI แอดมินจะเป็น follow-up doc แยก
- **ไม่ block ฟีเจอร์อื่นทั้งแอปเมื่อ tenant EXPIRED** — รอบนี้ enforce แค่ "สร้างห้องใหม่" เท่านั้น (ตรงกับ
  โจทย์ตั้งต้นเรื่อง room limit) ส่วนการ gate billing/meter/ฯลฯ ทั้งหมดเมื่อหมดอายุเป็น scope คนละระดับ
  (ต้องคิดเรื่อง UX ว่าจะ read-only หรือ block สนิท) — deferred
- **ไม่ทำ cron job จริง** เพื่อ flip `TRIALING → EXPIRED` ใน DB — ใช้วิธีคำนวณ "effective status" แบบ lazy
  ตอนอ่านแทน (ดูหัวข้อ Rule B) เพื่อเลี่ยง infra ใหม่ (cron/queue) ที่ยังไม่จำเป็น
- **ไม่แก้ race condition แบบ concurrent double-submit ที่ขอบ limit พอดี** (เช่น 2 request สร้างห้องพร้อมกัน
  ตอนเหลือ slot สุดท้าย 1 slot) — ความเสี่ยงต่ำมากสำหรับ use case นี้ (แอดมินหอพักไม่ได้กดสร้างห้องพร้อมกัน
  หลาย tab ตอนเหลือห้องสุดท้ายพอดี) บันทึกไว้เป็น known limitation ไม่ใช่บั๊กที่ต้องแก้ตอนนี้

## แนวทางแก้ไข

### 1. Database Schema (`prisma/schema/tenant.prisma`)

```prisma
enum TenantStatus {
  TRIALING
  ACTIVE
  PAST_DUE
  EXPIRED
  CANCELED

  @@schema("tenant")
}

model Plan {
  id                String         @id
  name              String
  price             Decimal        @default(0) @db.Decimal(10, 2)
  billingPeriodDays Int            @default(30)
  createdAt         DateTime       @default(now())
  deletedAt         DateTime?
  updatedAt         DateTime       @updatedAt
  featureLimits     FeatureLimit[]
  planFeatures      PlanFeature[]
  Tenant            Tenant[]

  @@schema("tenant")
}

model Tenant {
  id               String       @id @default(cuid())
  name             String
  planId           String
  status           TenantStatus @default(TRIALING)
  trialEndsAt      DateTime?
  currentPeriodEnd DateTime?
  createdAt        DateTime     @default(now())
  deletedAt        DateTime?
  updatedAt        DateTime     @updatedAt

  workspaces             WorkSpaces[]
  plan                   Plan                    @relation(fields: [planId], references: [id])
  tenantFeatureOverrides TenantFeatureOverride[]

  @@schema("tenant")
}
```

`billingPeriodDays Int` แทนที่จะเป็น enum `MONTHLY/YEARLY` เพราะวันนี้มีแค่ค่าเดียว (30) — ใช้ int
ยืดหยุ่นพอสำหรับอนาคต (365 = รายปี) โดยไม่ต้อง migrate enum เพิ่มทีหลัง (ไม่ over-engineer ล่วงหน้า)

### 2. Seed data (`prisma/seed.ts`)

```ts
const planData: Prisma.PlanCreateManyInput[] = [
    {id: 'FreeTrial', name: 'Free Trial', price: 0, billingPeriodDays: 30},
    {id: 'Basic', name: 'Basic', price: 100, billingPeriodDays: 30},
    {id: 'Starter', name: 'Starter', price: 200, billingPeriodDays: 30},
    {id: 'Reference', name: 'Reference', price: 0, billingPeriodDays: 30},
]

// เพิ่ม feature key ใหม่สำหรับห้อง
featureData.push({
    key: 'room_management',
    name: 'Room Management',
    description: 'Can manage rooms',
})

// ทุกแผนมีฟีเจอร์ห้อง (ต่างกันแค่ limit)
planFeatureData.push(
    {planId: 'FreeTrial', featureKey: 'room_management'},
    {planId: 'Basic', featureKey: 'room_management'},
    {planId: 'Starter', featureKey: 'room_management'},
    {planId: 'Reference', featureKey: 'room_management'},
)

// จำกัดจำนวนห้อง — FreeTrial/Reference ไม่มี row = unlimited
featureLimitData.push(
    {planId: 'Basic', featureKey: 'room_management', value: 10, unit: 'room'},
    {planId: 'Starter', featureKey: 'room_management', value: 20, unit: 'room'},
)
```

> **[อัปเดตดีไซน์ 2026-09-09, รอบ 2]** FreeTrial limit ผ่านมา 2 รอบ: 10 → 0 → **unlimited (ไม่มี row)**
>
> - รอบแรก (10→0): ตั้งใจให้ Free Trial เป็น "นับถอยหลัง 30 วันก่อนต้องอัปเกรด" ไม่ใช่ trial ทดลองฟีเจอร์จริง
> - รอบสอง (0→unlimited): พบ conflict กับฟีเจอร์ batch-room-create ที่เพิ่ง implement — batch-create ออกแบบมาให้
>   สร้างห้องทีเดียวหลายสิบห้อง (ทั้งอาคาร) แบบ all-or-nothing ถ้า trial จำกัดที่ 0 หรือแม้แต่เลขน้อยๆ ผู้ใช้ใหม่ที่
>   batch-create อาคารทั้งหมดในการใช้งานครั้งแรกจะโดน block ทันทีทั้งก้อน ไม่เห็นคุณค่าอะไรจากสินค้าเลย ขัดกับ
>   เป้าหมาย marketing ของ trial user เลือก **unlimited ระหว่าง trial** (เหมือน Reference) เพื่อให้ทดลองใช้ฟีเจอร์
>   ได้เต็มรูปแบบ 30 วัน
> - **ความเสี่ยงที่ user รับทราบและยอมรับแล้ว:** (1) สมัคร trial ซ้ำหลายบัญชีเพื่อใช้ฟรีต่อเนื่อง — ข้อมูล `ip`/
>   `userAgent` ถูก log ไว้ใน `AuditLog` ทุกครั้งที่ signup อยู่แล้ว (`signupEmailAction` →
>   `getRequestMeta()` → `signupEmailUseCase.handle(..., {ip, userAgent})`) พร้อมให้ query ย้อนหลังตอนสร้างระบบ
>   block จริงในอนาคต (ยังไม่ implement ตอนนี้) (2) **ความเสี่ยงที่ใหญ่กว่า:** `EXPIRED` status ตอนนี้ block แค่
>   "สร้างห้องใหม่" เท่านั้น (ดู Non-goals) ไม่ block ฟีเจอร์อื่น — ผู้ใช้สมัคร trial ครั้งเดียว batch-create ห้อง
>   ทั้งหมดที่ต้องการภายใน 30 วัน แล้วปล่อยให้ trial หมดอายุ จะยังใช้ billing/meter/ทุกฟีเจอร์กับห้องที่มีอยู่ได้
>   ฟรีตลอดไปโดยไม่ต้องจ่ายเงินเลย (แค่ไม่สร้างห้องใหม่เพิ่ม) — **แก้ได้ด้วย "App-wide gating เมื่อ tenant
>   EXPIRED" ที่อยู่ใน Follow-up docs ท้ายเอกสารนี้อยู่แล้ว** ซึ่งตอนนี้ถูกยกระดับความสำคัญขึ้นเป็นลำดับถัดไปที่ควร
>   ทำก่อน IP-blocking (ปิดช่องโหว่ที่ใหญ่กว่าและใช้ผลกับบัญชีเดียวได้เลย ไม่ต้องรอสร้างหลายบัญชี) — ยังไม่ได้
>   implement ทั้งสองอย่างในรอบนี้ เป็นแค่ backlog ที่บันทึกไว้อย่างชัดเจน
> - ไม่กระทบ business logic ของ `TenantRoomLimitCheckOrchestrator` (Rule D/F/H ทดสอบด้วย mock `planLimitValue`
>   แบบ parameterized ไม่ผูกกับเลขของ FreeTrial โดยตรง จึงไม่ต้องแก้ test เมื่อเปลี่ยนตัวเลขนี้)

> เปลี่ยนจาก plan `Freemium` เดิม (ที่ signup hardcode ใช้อยู่) เป็น `FreeTrial` ไปเลย — DB dev เป็น Supabase
> Cloud disposable ไม่มีข้อมูลจริง รีเซ็ตได้อิสระ ([[project_dev_supabase_no_real_data]])

### 3. Tenant Domain (`server/tenant`) — เติม trial/status เข้า entity + repository

- `domain/entities/tenant.entity.ts`: เพิ่ม `status`, `trialEndsAt`, `currentPeriodEnd` เข้า `TenantProps` +
  getter + behavior `activate(planId, currentPeriodEnd)` (ใช้ตอน admin mark จ่ายเงินแล้ว)
- `domain/repositories/tenant.repository.ts` (internal, ใช้เฉพาะใน tenant domain): เพิ่ม
  ```ts
  export interface ITenantRepository {
      create(props: {
          name: string; planId: string; status?: TenantStatus; trialEndsAt?: Date | null;
      }): Promise<{ id: string } | null>;

      updatePlan(tenantId: string, props: {
          planId: string; status: TenantStatus; currentPeriodEnd: Date;
      }): Promise<{ id: string } | null>;

      // ใช้โดย TenantRoomLimitCheckOrchestrator — query เดียวจบ (join workSpaces -> tenant ->
      // tenantFeatureOverrides + plan.featureLimits กรอง featureKey='room_management')
      findRoomLimitContextByWorkSpaceId(workSpaceId: string): Promise<{
          status: TenantStatus;
          trialEndsAt: Date | null;
          overrideAllowed: boolean | null;
          overrideValue: number | null;
          planLimitValue: number | null;
      } | null>;
  }
  ```
- `server/auth/domain/contracts/tenant.repository.ts` (contract ฝั่งผู้เรียก — auth domain): เพิ่ม
  `status?`, `trialEndsAt?` เข้า `create()` param เท่านั้น (auth เรียก `create` ผ่าน
  `TenantPrismaRepository` ตรงๆ อยู่แล้วในรายการ `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS` ของ
  `eslint-rules/ddd-boundaries.mjs` — **ไม่เพิ่ม entry ใหม่ ใช้ path เดิม**)
- `infrastructure/repositories/tenant.prisma.repository.ts`: implement 2 method ใหม่ตาม interface ข้างบน

### 4. Auth Domain — signup ให้ tenant ใหม่ = Free Trial 30 วันเสมอ

`server/auth/applications/sigup-email/signupEmail.orchestrator.ts:31-35`:

```ts
const TRIAL_DAYS = 30;
const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
const tenant = await this.tenantRepository.create({
    name: 'Default',
    planId: 'FreeTrial',
    status: 'TRIALING',
    trialEndsAt,
});
```

### 5. Rooms Domain — เช็ค plan limit ก่อนสร้างห้อง (จุด enforce จริง)

Cross-Domain DI ตาม pattern ใน `CLAUDE.md` (rooms domain เป็นผู้เรียก, tenant domain เป็นเจ้าของ):

**5.1 Contract ฝั่ง rooms** — `server/rooms/domain/contracts/tenantLimit.repository.ts` (ใหม่):

```ts
export interface ITenantLimitRepository {
    checkCanCreateRoom(params: {
        workSpaceId: string; currentCount: number; requestedCount: number;
    }): Promise<{ allowed: boolean; reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED' }>;
}
```

**5.2 `IRoomRepository`** (`domain/repositories/room.repository.ts`): เพิ่ม
`countByWorkSpaceId(workSpaceId: string): Promise<number>` — implement ด้วย `prisma.room.count({where:
{workSpaceId, deletedAt: null}})` (aggregate query เดียว ไม่ loop)

**5.3 `RoomCreateOrchestrator`** (`roomCreate.orchestrator.ts`):

```ts
export class RoomCreateOrchestrator {
    constructor(
        private readonly roomRepository: IRoomRepository,
        private readonly tenantLimitRepository: ITenantLimitRepository,
    ) {}

    async execute(command: RoomCommand) {
        const workSpaceId = command.workSpaceId as string;
        const currentCount = await this.roomRepository.countByWorkSpaceId(workSpaceId);
        const {allowed, reason} = await this.tenantLimitRepository.checkCanCreateRoom({
            workSpaceId, currentCount, requestedCount: 1,
        });
        if (!allowed) {
            throw reason === 'TENANT_EXPIRED' ? new RoomPlanExpiredError() : new RoomLimitExceededError();
        }
        // ...เดิม (เช็คชื่อซ้ำ, create)
    }
}
```

**5.4 `RoomBatchCreateOrchestrator`** (`roomBatchCreate.orchestrator.ts:21-29`): เพิ่มเช็คเดียวกันทันทีหลัง
เช็ค `ROOM_BATCH_LIMIT` เดิม โดยใช้ `requestedCount: totalRequested` ที่คำนวณไว้แล้วบรรทัดถัดไป — เช็คนี้
สำคัญเพื่อกัน bypass limit ผ่าน batch create (ดู Rule G)

**5.5 Errors ใหม่** (`server/rooms/domain/errors/rooms.error.ts`):

```ts
export class RoomLimitExceededError extends DomainError {
    readonly code = 'error.room.limitExceeded';
    constructor() { super('error.room.limitExceeded', 400); }
}

export class RoomPlanExpiredError extends DomainError {
    readonly code = 'error.room.planExpired';
    constructor() { super('error.room.planExpired', 402); }
}
```

**5.6 Public Service ฝั่ง tenant** (เจ้าของ contract) — ใหม่ทั้งชุด:

```
server/tenant/
├── applications/tenant-room-limit-check/
│   ├── tenantRoomLimitCheck.orchestrator.ts
│   └── tenantRoomLimitCheck.usecase.ts
├── infrastructure/services/tenantLimitPublic.service.ts
└── di/tenantLimitPublic.container.ts
```

`TenantRoomLimitCheckOrchestrator.execute({workSpaceId, currentCount, requestedCount})`:

```ts
async execute(params: {workSpaceId: string; currentCount: number; requestedCount: number}) {
    const ctx = await this.tenantRepository.findRoomLimitContextByWorkSpaceId(params.workSpaceId);
    if (!ctx) throw new TenantNotFoundError();

    const isExpired = ctx.status === 'TRIALING' && ctx.trialEndsAt !== null && ctx.trialEndsAt < new Date();
    const effectiveStatus = isExpired ? 'EXPIRED' : ctx.status;
    if (effectiveStatus === 'EXPIRED' || effectiveStatus === 'CANCELED') {
        return {allowed: false, reason: 'TENANT_EXPIRED' as const};
    }

    if (ctx.overrideAllowed === false) return {allowed: false, reason: 'PLAN_LIMIT_EXCEEDED' as const};
    const limit = ctx.overrideValue ?? ctx.planLimitValue; // null = unlimited
    if (limit !== null && params.currentCount + params.requestedCount > limit) {
        return {allowed: false, reason: 'PLAN_LIMIT_EXCEEDED' as const};
    }
    return {allowed: true};
}
```

`TenantLimitPublicService implements ITenantLimitRepository` (ของ rooms) เรียกผ่าน
`TenantRoomLimitCheckUseCase` ตาม pattern "ทุก method บน Public Service ต้องผ่าน UseCase เสมอ" — อ่าน
`traceId`/`audit` จาก `getAuditContext()` เหมือน `RoomPublicService` ที่มีอยู่แล้ว

**5.7 DI wiring** — `server/rooms/di/room.container.ts`: import `tenantLimitPublicService` จาก
`server/tenant/di/tenantLimitPublic.container.ts` แล้ว inject เข้า `RoomCreateOrchestrator` และ
`RoomBatchCreateOrchestrator` แทน `new TenantPrismaRepository(prisma)` ตรงๆ (ตรงกับ eslint guard
`ddd-boundaries/no-cross-domain-import`)

### 6. Manual plan switch (domain capability เท่านั้น — action/UI เป็น follow-up)

`server/tenant/applications/tenant-plan-update/tenantPlanUpdate.orchestrator.ts` (ใหม่):

```ts
async execute(command: {tenantId: string; planId: string; periodDays?: number}) {
    const currentPeriodEnd = new Date(Date.now() + (command.periodDays ?? 30) * 24 * 60 * 60 * 1000);
    const tenant = await this.tenantRepository.updatePlan(command.tenantId, {
        planId: command.planId, status: 'ACTIVE', currentPeriodEnd,
    });
    if (!tenant) throw new TenantUpdatePlanError();
    return tenant.id;
}
```

ครอบด้วย `TenantPlanUpdateUseCase` (audit log) ตาม pattern เดิม — **ยังไม่เปิด Server Action/route ให้เรียก
จาก UI ในรอบนี้** (ดู Non-goals) แต่วางโครง orchestrator/usecase ให้พร้อมสำหรับตอนออกแบบ role-gate +
admin UI ในเอกสารถัดไป

## Tests

### Business rule tests (ออกแบบก่อน — นี่คือคุณค่าของ feature นี้)

- **Rule A** — สมัครสมาชิกใหม่ (signup) ต้องได้ tenant `planId: 'FreeTrial'`, `status: 'TRIALING'`, และ
  `trialEndsAt` = ตอนสร้าง + 30 วัน โดยอัตโนมัติ ไม่ต้องเลือกเอง
  → `it('assigns FreeTrial plan with 30-day trialEndsAt on signup')`
- **Rule B** — คำนวณ "effective status" แบบ lazy: tenant ที่ `status` ในฐานข้อมูลยังเป็น `TRIALING` แต่
  `trialEndsAt` ผ่านไปแล้ว ต้องถูกปฏิบัติเหมือน `EXPIRED` ทันที โดยไม่ต้องมี cron มา flip field ก่อน
  → `it('treats a TRIALING tenant past trialEndsAt as EXPIRED without a status update')`
- **Rule C** — ห้ามสร้างห้องใหม่ (ทั้ง `RoomCreate` และ `RoomBatchCreate`) ถ้า effective status เป็น
  `EXPIRED` หรือ `CANCELED` แม้จะยังไม่ถึง room limit ก็ตาม
  → `it('blocks room creation when tenant status is EXPIRED regardless of room count')`
  → `it('blocks room creation when tenant status is CANCELED')`
- **Rule D** — ห้ามสร้างห้องใหม่ถ้าจำนวนห้อง active (ไม่รวม soft-deleted) ที่มีอยู่ + จำนวนที่จะสร้างใหม่
  เกิน limit ของแผน (จาก `FeatureLimit`)
  → `it('blocks creating an 11th room on a 10-room plan')`
  → `it('allows creating up to exactly the plan limit')` (boundary: ห้องที่ 10 บนแผน 10 ห้องต้องผ่าน)
- **Rule E** — `TenantFeatureOverride` ต้องมีสิทธิ์เหนือกว่า `FeatureLimit` ของแผนเสมอ ทั้ง 2 ทิศทาง
  → `it('uses TenantFeatureOverride.value instead of the plan FeatureLimit when an override exists')`
  → `it('blocks room creation entirely when TenantFeatureOverride.allowed is false')`
- **Rule F** — แผนที่ไม่มี `FeatureLimit` row สำหรับ `room_management` (เช่น Reference) = unlimited ไม่ถูก
  block ไม่ว่าจะมีกี่ห้องแล้วก็ตาม
  → `it('never blocks room creation for a plan with no FeatureLimit row (Reference plan)')`
- **Rule G** — `RoomBatchCreate` ต้องนับ "ห้องที่มีอยู่แล้ว + ห้องที่ขอสร้างใน batch นี้" รวมกันเทียบกับ
  limit ไม่ใช่เช็คแค่ยอดเดิมอย่างเดียว (กัน bypass limit ผ่านการสร้างทีเดียวหลายห้อง)
  → `it('blocks a batch-create that would push total rooms past the plan limit')`
  → `it('allows a batch-create that lands exactly on the plan limit')`
- **Rule H** — เปลี่ยนแผนของ tenant (manual, admin) ต้องตั้ง `status: 'ACTIVE'` และ `currentPeriodEnd`
  ใหม่เสมอ (ไม่ใช่แค่เปลี่ยน `planId` เฉยๆ)
  → `it('sets status to ACTIVE and computes a new currentPeriodEnd on manual plan update')`

### Wiring/plumbing tests

- `RoomCreateOrchestrator` เรียก `roomRepository.countByWorkSpaceId` และ
  `tenantLimitRepository.checkCanCreateRoom` ด้วย `{workSpaceId, currentCount, requestedCount: 1}` ที่ถูกต้อง
  **ก่อน** เรียก `roomRepository.findByName`/`create`
- `RoomBatchCreateOrchestrator` ส่ง `requestedCount: totalRequested` (ยอดรวมจากทุก building/floor) ไม่ใช่
  ค่าอื่น
- `TenantLimitPublicService.checkCanCreateRoom` เรียกผ่าน `TenantRoomLimitCheckUseCase.handle()` (มี audit
  log) ไม่ใช่เรียก orchestrator ตรงๆ — และอ่าน `traceId`/`audit` จาก `getAuditContext()`
- `TenantRoomLimitCheckOrchestrator` เรียก `tenantRepository.findRoomLimitContextByWorkSpaceId` **ครั้งเดียว**
  (single round trip, ไม่ query tenant/plan/override แยกกันหลายครั้ง)
- `server/rooms/di/room.container.ts` inject `tenantLimitPublicService()` จริง (ไม่ใช่
  `new TenantPrismaRepository(prisma)` ตรงๆ) — ตรวจผ่าน `pnpm lint` (eslint guard
  `ddd-boundaries/no-cross-domain-import` ต้องไม่ error)
- Signup orchestrator ส่ง `planId: 'FreeTrial'` + `trialEndsAt` ที่คำนวณถูกต้องเข้า `tenantRepository.create`
  (mock `ITenantRepository`, ตรวจ argument ที่ถูกเรียก)

## Verification

1. `make prisma-generate` หลังแก้ schema (**user รันเอง** ตาม [[feedback_prisma_migration_commands]] —
   Claude เตรียมไฟล์ schema/migration ให้เท่านั้น ไม่รัน `migrate`/`generate`/`push-db` เอง)
2. `pnpm lint` ต้องผ่านไม่มี error ใหม่ (โดยเฉพาะ `ddd-boundaries/no-cross-domain-import`)
3. `pnpm build` (หรือ `tsc --noEmit`) ต้องผ่าน — strict mode จะจับ type ของ `TenantStatus` enum ที่เพิ่มใหม่
4. `pnpm test` ต้องผ่านทุก spec ที่เขียนใหม่ (business rule + wiring ด้านบน) และ spec เดิมของ
   `RoomCreateOrchestrator`/`RoomBatchCreateOrchestrator` ที่ต้องอัปเดต mock ให้มี
   `tenantLimitRepository` เพิ่ม
5. Manual verification (ต้อง `make supabase-start` + seed ใหม่ก่อน):
   - สมัครสมาชิกใหม่ → เช็คใน DB ว่า tenant ได้ `planId: 'FreeTrial'`, `status: 'TRIALING'`,
     `trialEndsAt` = createdAt + 30 วัน
   - สมัครสมาชิกใหม่ (ยัง TRIALING) → สร้างห้องห้องแรกเลยต้องถูก block ด้วย `error.room.limitExceeded`
     ทันที (FreeTrial limit = 0 ตามดีไซน์ล่าสุด)
   - สลับ tenant ไปแผน `Basic` (manual) → สร้างห้องจนครบ 10 ห้อง → ห้องที่ 11 ต้องถูก block ด้วย
     `error.room.limitExceeded`
   - Batch-create ห้องรวดเดียว 15 ห้องตอนมีอยู่แล้ว 5 ห้อง (แผน 10 ห้อง) → ต้องถูก block ทั้ง batch
   - ปรับ `Tenant.status = 'EXPIRED'` ตรงๆ ใน DB (จำลอง manual) → สร้างห้องใหม่ต้องถูก block ด้วย
     `error.room.planExpired` แม้ยังไม่ถึง limit
   - เปลี่ยน `Tenant.planId` เป็น `Reference` → สร้างห้องเกิน 20 ห้องได้ไม่ถูก block

---

## Follow-up docs (ไม่รวมในรอบนี้)

- ~~Role-based authorization gate สำหรับ server action~~ — ✅ implemented แล้วใน
  `docs/feature/tenant/plan-purchase-self-service.md` (Permission Guard, permission `purchase_plan`)
- ~~Admin UI สำหรับดู/สลับแผนของ tenant~~ — **ตัดออกจาก scope โปรเจกต์นี้ถาวร** ตามที่ user ยืนยัน: ระบบจัดการ
  ฝั่ง ops/Super Admin เป็นคนละ project กันเลย ไม่ใช่แค่ deferred
- Payment gateway integration (ถ้าต้องการเก็บเงินอัตโนมัติในอนาคต)
- **App-wide gating เมื่อ tenant EXPIRED** (ตอนนี้ block แค่ room creation) — **ยกระดับความสำคัญขึ้นเป็นลำดับถัดไป
  ที่ควรทำก่อน** เพราะ trial แบบ unlimited room (ดูหมายเหตุด้านบน) เปิดช่องให้สมัคร trial ครั้งเดียว
  batch-create ห้องทั้งหมดแล้วใช้ฟีเจอร์อื่นฟรีตลอดไปได้หลัง trial หมดอายุ
- **IP-based trial-abuse detection/blocking** (ใหม่ — เพิ่มจาก discuss 2026-09-09) — ข้อมูล `ip`/`userAgent`
  ถูก log ไว้ใน `AuditLog` ทุก signup อยู่แล้ววันนี้ (ไม่ต้องเพิ่ม code เก็บข้อมูล) เหลือแค่ต้องออกแบบ logic
  ตรวจจับ/บล็อกจริงตอนมีข้อมูลการใช้งานจริงมากพอที่จะเห็น pattern การ abuse — priority ต่ำกว่า app-wide EXPIRED
  gating ด้านบน เพราะปิดช่องโหว่ "สมัครหลายบัญชี" ซึ่งเบากว่าช่องโหว่ "บัญชีเดียวใช้ฟรีตลอดไป"
