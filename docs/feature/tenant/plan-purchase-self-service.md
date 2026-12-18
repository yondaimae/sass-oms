# Feature: Self-Service Plan Purchase (OWNER) + Permission Guard

> **สถานะ:** ✅ **Implemented (backend + frontend)** — Layer A/B/C/D ตามแผนนี้ทำแล้วด้วย TDD ฝั่ง backend (spec
> ก่อน confirm red แล้วค่อยเขียน implementation ให้ผ่าน) `pnpm lint` และ `pnpm test` (1012 tests) ผ่านทั้งหมด
> ยังเหลือ `make prisma-generate` + migration ที่ **user ต้องรันเอง** ก่อน `pnpm build`/`tsc --noEmit` จะผ่านสนิท
> (2 ไฟล์ที่รอ: `prisma/seed.ts`, `tenant.prisma.repository.ts`) — เพิ่ม 2 read endpoint ที่ไม่ได้ระบุไว้ในแผน
> เดิม (`tenantPlanList`, `tenantSummaryRead`) เพื่อให้หน้า UI แสดงแผน/สถานะปัจจุบันได้ — หน้า UI ยังไม่เคย
> รันทดสอบจริงกับ DB ที่ migrate แล้ว (แค่ยืนยันว่า compile ผ่านและ route ตอบสนองถูกต้องตอนไม่ login)
>
> **แก้ไข 2026-09-12:** ตัด `SUPER_ADMIN` ออกจาก `RolePermission` ของ `purchase_plan` (ตอน seed แรกใส่ไว้
> "เผื่อ role นี้ถูกใช้จริงในอนาคต" — ดูโค้ด snippet ด้านล่าง) ตามที่ user สั่งให้เหลือแค่ `OWNER` เท่านั้นที่ซื้อ
> แผนได้ — `SUPER_ADMIN` เป็นบัญชี platform admin คนละเรื่องกับเจ้าของ workspace ไม่ควรมีสิทธิ์ซื้อแผนแทน
> tenant ตัวใดตัวหนึ่ง ดู `prisma/fix-purchase-plan-owner-only.ts` สำหรับ script ที่ user รันเองเพื่อ soft-delete
> grant เดิมออกจาก DB ที่ seed ไปแล้ว

> **แก้ไข 2026-09-24 (supersede บางส่วน):** ตัดสินใจที่ว่า "submit สลิป = activate ทันที ไม่มี pending" และ "Super Admin UI อยู่คนละ project" **ถูกแทนที่แล้ว**
> ด้วย `docs/feature/tenant/plan-purchase-admin-confirmation.md` — การซื้อแผนเป็น `PENDING` รอ platform admin ยืนยัน (หน้า `/admin/plan-purchases`) และ
> สลิปเก็บใน bucket `platFormSlip`; เนื้อหาด้านล่างที่พูดถึง `recordPlanPurchase`/activate ทันที/bucket `slips` เป็นประวัติของดีไซน์รอบแรก

## บริบท/ปัญหา

ต่อยอดจาก `docs/feature/tenant/plan-subscription-trial.md` (implemented แล้ว — มี `TenantPlanUpdateOrchestrator`
เป็น domain capability สำหรับสลับแผนของ tenant แต่ **ยังไม่มี Server Action/UI ใดๆ เรียกใช้งานได้จริง**
ตามที่ระบุไว้ใน Non-goals ของเอกสารนั้น)

จาก discuss กับ user (2026-09-09) สรุปโจทย์ที่ต่างจากที่คาดไว้ตอนแรก:

- **Super Admin ของระบบนี้อยู่คนละ project กันเลย** — เอกสารนี้จึงไม่ต้องสร้างระบบจัดการ tenant สำหรับฝั่ง
  ops/staff ใดๆ ทั้งสิ้น (ไม่ใช่แค่ deferred แต่ **ไม่อยู่ใน scope ของ project นี้เลย**)
- สิ่งที่ต้องสร้างจริงคือ **ให้ `OWNER` ของ tenant ซื้อ/อัปเกรดแผนของตัวเองได้** จากลิสต์ที่มีอยู่ ยกเว้นแผน
  `Reference` (แผนที่สงวนไว้ให้ฝั่ง ops จัดการเองนอกแอปนี้)
- การจ่ายเงินเป็นแบบ**โอนผ่านธนาคาร + แนบสลิปเป็นหลักฐาน** — ตรวจโค้ดพบว่ามี pattern เดียวกันนี้ทำไว้แล้วใน
  `server/billing` สำหรับให้ผู้เช่าห้องจ่ายบิล (`Slip` model, `slipCreate.orchestrator.ts:1-27`) โดย**ไม่มีขั้นตอน
  อนุมัติแยกในแอปเลย** — สร้าง record แล้วถือว่าเป็นหลักฐานทันที (self-service, trust-based) — user ยืนยันให้ใช้
  pattern เดียวกันสำหรับการซื้อแผนของ tenant เอง (activate ทันทีตอน submit สลิป ไม่ต้องมี pending state)
- ไม่ต้องรองรับ downgrade แผน (user ตั้งคำถามกลับว่าทำไมต้องมี — ตัดออกจาก scope ทำให้ไม่ต้องจัดการ edge case
  "ห้องเกิน limit ของแผนใหม่ที่ต่ำกว่า" เลย)

**ช่องว่างที่ต้องปิดก่อนสร้างฟีเจอร์นี้ได้จริง — ไม่มี authorization ใดๆ ในระบบเลย:**

- `getAuthorizedActionContext()` (`server/share/libs/actionContext.ts:9-17`) เช็คแค่ว่า login อยู่ไหม (ผ่าน
  `authorizedHelper` → `AuthorizeOrchestrator.execute()`) แล้ว resolve `workSpaceId`/`actorId` เท่านั้น
  **ไม่เช็ค role/permission เลยสักจุดเดียว**
- `AuthorizeOrchestrator.execute()` (`server/auth/applications/authorize/authorize.orchestrator.ts:14-28`) เรียก
  `memberShipRepository.findFirst(profile.id)` ได้แค่ `{workspaceId}` — ทิ้ง `roleId` ที่ query เจอไปเฉยๆ
  (`server/users/infrastructure/memberShip.prisma.repository.ts:25-34`)
- Schema มี `Role`/`Permission`/`RolePermission` (`prisma/schema/users.prisma:37-82`) พร้อม seed data
  (`prisma/seed.ts` — `permissionsData`/`rolePermissionData`) มาตั้งแต่ต้น **แต่ไม่มี code จุดไหนอ่าน
  `RolePermission` เพื่อเช็คสิทธิ์เลยแม้แต่จุดเดียว** (ตรวจแล้วด้วย grep ทั้ง `server/`)
- ผลคือถ้าเปิด Server Action สำหรับซื้อแผนตอนนี้เลยโดยไม่ปิดช่องว่างนี้ก่อน **user role ไหนก็เรียกได้หมด**
  (`OPERATOR`/`USER` ก็อัปเกรดแผนของ tenant ได้เหมือน `OWNER`) — ต้องปิดช่องนี้ก่อนเปิด action

งานนี้จึงมี 2 ส่วนที่ผูกกัน: **(A) Permission Guard** (ต่อยอด pipeline `getAuthorizedActionContext()` เดิมที่
ทุก action ใช้อยู่แล้ว ให้เช็ค permission ได้ — ออกแบบให้ reuse ได้กับ feature อื่นในอนาคตตามที่ user ขอ) และ
**(B) Tenant Plan Purchase** (ฟีเจอร์จริงที่ใช้ guard นี้)

## ขอบเขต (Scope)

- ✅ `OWNER` ซื้อ/อัปเกรดแผนของ tenant ตัวเองได้ (ยกเว้น `Reference` และ `FreeTrial` ซึ่งไม่ใช่แผนที่ "ซื้อ" ได้)
- ✅ Permission Guard แบบ reusable ผูกกับ pipeline `getAuthorizedActionContext()` เดิม
- ✅ บันทึกหลักฐานการโอน (สลิป) ต่อการซื้อแต่ละครั้งเป็น record แยก เพื่อให้ฝั่ง ops (project แยก) reconcile
  กับ statement ธนาคารเองได้ทีหลัง
- ❌ **ไม่ทำ** ระบบอนุมัติ/pending state ใดๆ ในแอปนี้ — submit สลิป = activate ทันที (self-service, trust-based)
- ❌ **ไม่ทำ** downgrade แผน
- ❌ **ไม่ทำ** payment gateway อัตโนมัติ
- ❌ **ไม่ทำ** UI/tool สำหรับฝั่ง ops/Super Admin — เป็นคนละ project ตามที่ user ยืนยัน
- ❌ **ไม่ทำ** app-wide gating เมื่อ tenant EXPIRED (ยังคง deferred ตามเอกสารเดิม)

## แนวทางแก้ไข

### Layer A: Permission Guard (`server/auth`, `server/users`) — ต่อยอด pipeline เดิม ไม่สร้างระบบใหม่ซ้อน

**A.1 Schema/Seed** — ไม่ต้องแก้ schema (ตาราง `Role`/`Permission`/`RolePermission`/`Membership` มีอยู่แล้ว) เพิ่ม
แค่ seed data ใน `prisma/seed.ts`:

```ts
permissionsData.push({
    key: 'purchase_plan',
    name: 'purchase plan',
    description: 'Can purchase/upgrade the tenant subscription plan',
})
rolePermissionData.push(
    {roleId: EnumRole.OWNER, permissionKey: 'purchase_plan'},
    {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'purchase_plan'}, // เผื่อ role นี้ถูกใช้จริงในอนาคต
)
```

**A.2 `server/users/domain/repositories/memberShip.repository.ts`** (internal interface ของ users domain) —
เพิ่ม `roleId` เข้า `findFirst` return และเพิ่ม method ใหม่:

```ts
export interface IMemberShipRepository {
    findByWorkSpaceName(profileId: string, workSpaceName: string): Promise<{ workspaceId: string } | null>
    findFirst(profileId: string): Promise<{ workspaceId: string; roleId: string } | null>;
    hasPermission(roleId: string, permissionKey: string): Promise<boolean>;
}
```

**A.3 `server/users/infrastructure/memberShip.prisma.repository.ts`** — implement ส่วนที่เพิ่ม:

```ts
public async findFirst(profileId: string) {
    const data = await this.client.membership.findFirst({where: {profileId}});
    return data ? {workspaceId: data.workspaceId, roleId: data.roleId} : null;
}

public async hasPermission(roleId: string, permissionKey: string): Promise<boolean> {
    const count = await this.client.rolePermission.count({
        where: {roleId, permissionKey, deletedAt: null},
    });
    return count > 0;
}
```

**A.4 `server/auth/domain/contracts/memberShip.repository.ts`** (contract ฝั่ง auth — `MemberShipPrismaRepository`
satisfy ได้เลยแบบ structural typing เหมือนที่ทำอยู่แล้วทุกวันนี้ ไม่ต้องแก้ DI ใดๆ) แก้ให้ตรงกับ A.2:

```ts
export interface IMemberShipRepository {
    findFirst(profileId: string): Promise<{ workspaceId: string; roleId: string } | null>;
    hasPermission(roleId: string, permissionKey: string): Promise<boolean>;
}
```

**A.5 Error ใหม่** (`server/auth/domain/errors/auth.error.ts`) — **reuse code `error.auth.forbidden` ที่มีอยู่แล้ว**
แทนการสร้าง code ใหม่: ตรวจ `messages/key/error/auth.ts:3` (`forbidden: 'error.auth.forbidden'`) และ
`messages/locales/th/error/auth.ts` (`forbidden: 'ไม่มีสิทธิ์เข้าถึงข้อมูลส่วนนี้'`) พบว่า mapping มีอยู่แล้วตั้งแต่
ต้นแต่ **ไม่มี `DomainError` class ไหนใช้ code นี้เลยสักจุด** (grep แล้วไม่เจอ) — เป็น dead infra แบบเดียวกับตาราง
`Role`/`Permission` เอง จึง reuse แทนสร้างซ้ำ:

```ts
export class PermissionDeniedError extends DomainError {
    readonly code = 'error.auth.forbidden';
    constructor() { super('error.auth.forbidden', 403); }
}
```

> ไม่ต้องแก้ไฟล์ใน `messages/` สำหรับ error นี้เลย — message mapping มีอยู่แล้ว

**A.6 `AuthorizeOrchestrator.execute(requiredPermission?: string)`**
(`server/auth/applications/authorize/authorize.orchestrator.ts`):

```ts
async execute(requiredPermission?: string) {
    const user = await this.authRepository.getUser();
    if (!user) throw new Error('User not found');
    const profile = await this.profileRepository.findById(user.id);
    if (!profile) throw new Error('Profile not found');
    const memberShip = await this.memberShipRepository.findFirst(profile.id);
    if (!memberShip) throw new MemberShipNotFound();
    if (requiredPermission) {
        const allowed = await this.memberShipRepository.hasPermission(memberShip.roleId, requiredPermission);
        if (!allowed) throw new PermissionDeniedError();
    }
    return {id: user.id, workSpaceId: memberShip.workspaceId};
}
```

**A.7** `AuthorizeUseCase.handle(traceId?, requiredPermission?)` →
`authorizedHelper(supabaseServer, traceId?, requiredPermission?)` →
`getAuthorizedActionContext(traceId, requiredPermission?)` — ส่งพารามิเตอร์ใหม่นี้ทะลุตลอดสาย
(ทุกจุดเป็น optional param เดิมที่ยังไม่ส่งจะยังทำงานเหมือนเดิมทุกประการ — **ไม่กระทบ action เดิมที่มีอยู่
แม้แต่ตัวเดียว**) ผลคือ action ในอนาคตที่ต้องการ permission guard เรียกแค่:
`getAuthorizedActionContext(traceId, 'some_permission_key')` — ไม่ต้องเพิ่ม cross-domain wiring ต่อ feature อีก

### Layer B: Tenant Plan Purchase (`server/tenant`)

**B.1 Schema (`prisma/schema/tenant.prisma`)**

เพิ่ม flag บน `Plan` แทนการ hardcode รายชื่อ plan ที่ซื้อไม่ได้ไว้ในโค้ด — ตั้งชื่อ/สไตล์ตาม
`Feature.isPremium Boolean @default(false)` (`tenant.prisma:31`) ที่มีอยู่แล้วในไฟล์เดียวกัน:

```prisma
model Plan {
  id                String         @id
  name              String
  price             Decimal        @default(0) @db.Decimal(10, 2)
  billingPeriodDays Int            @default(30)
  isPurchasable     Boolean        @default(true)   // ★ ใหม่ — false = ซื้อ/อัปเกรดเองไม่ได้ (Reference, FreeTrial)
  createdAt         DateTime       @default(now())
  deletedAt         DateTime?
  updatedAt         DateTime       @updatedAt
  featureLimits     FeatureLimit[]
  planFeatures      PlanFeature[]
  Tenant            Tenant[]
  tenantPlanPurchases TenantPlanPurchase[]

  @@schema("tenant")
}
```

Seed (`prisma/seed.ts`) แก้ `planData` ให้ `FreeTrial`/`Reference` เป็น `isPurchasable: false` (ค่า default
`true` ครอบ `Basic`/`Starter` ให้อัตโนมัติ ไม่ต้องระบุ):

```ts
const planData: Prisma.PlanCreateManyInput[] = [
    {id: 'FreeTrial', name: 'Free Trial', price: 0, billingPeriodDays: 30, isPurchasable: false},
    {id: 'Basic', name: 'Basic', price: 100, billingPeriodDays: 30},
    {id: 'Starter', name: 'Starter', price: 200, billingPeriodDays: 30},
    {id: 'Reference', name: 'Reference', price: 0, billingPeriodDays: 30, isPurchasable: false},
]
```

> ข้อดีของการเก็บเป็น flag ในตารางแทน constant ในโค้ด: ฝั่ง ops (project แยก) ปิด/เปิดการขายแผนใดแผนหนึ่งชั่วคราว
> ได้โดยแก้ข้อมูลตรงๆ ไม่ต้อง deploy โค้ดใหม่ — ตรงกับที่ user ขอ ("easy for query and setting")

เพิ่ม model ใหม่เก็บหลักฐานการซื้อแต่ละครั้ง (แยกจาก `billing.Slip` เพราะนั่นผูกกับ `Invoice` ของผู้เช่าห้อง
คนละบริบทกับการซื้อแผนของ tenant เอง):

```prisma
model TenantPlanPurchase {
  id        String    @id @default(cuid())
  tenantId  String
  planId    String
  amount    Decimal   @db.Decimal(10, 2)
  slipUrl   String
  note      String?
  actorId   String    @db.Uuid
  createdAt DateTime  @default(now())
  deletedAt DateTime?

  tenant Tenant @relation(fields: [tenantId], references: [id])
  plan   Plan   @relation(fields: [planId], references: [id])

  @@index([tenantId])
  @@schema("tenant")
}
```

(เพิ่ม back-relation `tenantPlanPurchases TenantPlanPurchase[]` บน `Tenant` และ `Plan`)

> เก็บเป็น dedicated table แทนพึ่ง `AuditLog` ทั่วไป ตาม [[feedback_root_cause_over_workaround]] — ฝั่ง ops
> (project แยก) ต้อง query ประวัติการซื้อ+สลิปได้ตรงๆ โดยไม่ต้องพึ่ง Winston log

**B.2 DTO ใหม่** (`server/tenant/applications/dto/tenantPlanPurchase.dto.ts`) — reuse pattern เดียวกับ
`SlipCreateSchema`:

```ts
export const TenantPlanPurchaseSchema = z.object({
    workSpaceId: z.string().optional(),
    planId: z.string().min(1, MessageKeyMap.validate.required),
    slipPath: z.string().min(1, MessageKeyMap.validate.required),
    bucket: z.string().min(1).default('slips'),
    note: z.string().optional(),
});
export type TenantPlanPurchaseCommand = z.infer<typeof TenantPlanPurchaseSchema>;
```

**B.3 Errors ใหม่** (`server/tenant/domain/errors/tenant.error.ts`):

```ts
export class TenantPlanNotFoundError extends DomainError {
    readonly code = 'error.tenant.planNotFound';
    constructor() { super('error.tenant.planNotFound', 404); }
}

export class TenantPlanNotPurchasableError extends DomainError {
    readonly code = 'error.tenant.planNotPurchasable';
    constructor() { super('error.tenant.planNotPurchasable', 400); }
}
```

**B.4 `ITenantRepository`** เพิ่ม:

```ts
findPlanById(planId: string): Promise<{
    id: string; price: number; billingPeriodDays: number; isPurchasable: boolean;
} | null>

// resolve tenant จาก workSpaceId เอง (ตาม pattern เดียวกับ findRoomLimitContextByWorkSpaceId ที่มีอยู่แล้ว)
// แล้วอัปเดต Tenant + insert TenantPlanPurchase ใน $transaction เดียว (atomic)
recordPlanPurchase(workSpaceId: string, props: {
    planId: string; amount: number; billingPeriodDays: number; slipUrl: string; note?: string; actorId: string;
}): Promise<{ id: string } | null>
```

**B.5 `TenantPrismaRepository`** implement:

```ts
async findPlanById(planId: string) {
    const plan = await this.client.plan.findFirst({where: {id: planId, deletedAt: null}});
    if (!plan) return null;
    return {
        id: plan.id, price: plan.price.toNumber(),
        billingPeriodDays: plan.billingPeriodDays, isPurchasable: plan.isPurchasable,
    };
}

async recordPlanPurchase(workSpaceId: string, props: {...}) {
    const workSpace = await this.client.workSpaces.findUnique({where: {id: workSpaceId}, select: {tenantId: true}});
    if (!workSpace) return null;
    const currentPeriodEnd = new Date(Date.now() + props.billingPeriodDays * 24 * 60 * 60 * 1000);
    return this.client.$transaction(async (tx) => {
        await tx.tenant.update({
            where: {id: workSpace.tenantId},
            data: {planId: props.planId, status: 'ACTIVE', currentPeriodEnd},
        });
        const purchase = await tx.tenantPlanPurchase.create({
            data: {
                tenantId: workSpace.tenantId, planId: props.planId, amount: props.amount,
                slipUrl: props.slipUrl, note: props.note, actorId: props.actorId,
            },
        });
        return {id: purchase.id};
    });
}
```

**B.6 `TenantPlanPurchaseOrchestrator`** (ใหม่ — แยกจาก `TenantPlanUpdateOrchestrator` เดิมที่เป็น raw capability
ไม่ผูก business rule ใดๆ, ยังคงไว้เผื่อ ops tool ในอนาคต):

```ts
export class TenantPlanPurchaseOrchestrator {
    constructor(private readonly tenantRepository: ITenantRepository) {}

    async execute(command: {
        workSpaceId: string; planId: string; slipUrl: string; note?: string; actorId: string;
    }): Promise<string> {
        const plan = await this.tenantRepository.findPlanById(command.planId);
        if (!plan) throw new TenantPlanNotFoundError();
        if (!plan.isPurchasable) throw new TenantPlanNotPurchasableError();

        const result = await this.tenantRepository.recordPlanPurchase(command.workSpaceId, {
            planId: plan.id, amount: plan.price, billingPeriodDays: plan.billingPeriodDays,
            slipUrl: command.slipUrl, note: command.note, actorId: command.actorId,
        });
        if (!result) throw new TenantUpdatePlanError();
        return result.id;
    }
}
```

> ราคา (`amount`) มาจาก `plan.price` ที่ query จาก DB เสมอ **ไม่รับจาก client แม้แต่ field เดียว** — กัน
> การปลอมยอดเงินในสลิป/request ตรงๆ ส่วนเช็คซื้อได้/ไม่ได้เปลี่ยนจาก hardcoded array เป็นอ่าน `plan.isPurchasable`
> จาก query เดียวกันกับที่เช็ค "plan มีอยู่จริงไหม" — ไม่ต้อง query 2 รอบ

**B.7 `TenantPlanPurchaseUseCase`** — ตาม pattern เดิม (audit log ผ่าน `logAuditSuccess`/`logAuditFail`)

**B.8 DI** — `server/tenant/di/tenant.container.ts` เพิ่ม `tenantPlanPurchaseUseCase` และ expose
`storageRepository` (ผ่าน `storagePublicService()` เหมือน `server/billing/di/slip.container.ts:19`) สำหรับ
rollback ไฟล์ที่ action เรียกใช้

**B.9 Server Action ใหม่** (`server/tenant/infrastructure/actions/tenantPlanPurchase.action.ts`) — reuse pattern
เดียวกับ `slipCreateAction` (`server/billing/infrastructure/actions/slipCreate.action.ts:11-28`) ทุกจุด รวมถึง
rollback ไฟล์ที่ upload ไปแล้วถ้า business logic fail หลัง upload สำเร็จ:

```ts
'use server'
export const tenantPlanPurchaseAction = async (command: TenantPlanPurchaseCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'purchase_plan');
            const newCommand = await TenantPlanPurchaseSchema.parseAsync({...command, workSpaceId});
            const {tenantPlanPurchaseUseCase, storageRepository} = tenantContainer();
            try {
                const result = await tenantPlanPurchaseUseCase.handle(
                    {...newCommand, actorId: actorId as string}, traceId, {ip, userAgent, actorId},
                );
                revalidatePath("/settings/plan");
                return result;
            } catch (error) {
                await storageRepository.delete(newCommand.slipPath, newCommand.bucket).catch(() => {});
                throw error;
            }
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
```

**Flow ฝั่ง client:** เหมือน billing invoice — เรียก `storageUploadAction({file, bucket: 'slips', folder:
'plan-purchases'})` ก่อนเพื่อได้ `path` แล้วค่อยเรียก `tenantPlanPurchaseAction({planId, slipPath: path, bucket:
'slips', note})` — ไม่ต้องแก้ `ALLOWED_STORAGE_BUCKETS` เพราะ `'slips'` มีอยู่แล้ว

### Layer C: Message mapping (`messages/`)

ตรวจแล้วพบว่า error ของ tenant domain ที่ implement ไปแล้วก่อนหน้า (`TenantNotFoundError`,
`TenantUpdatePlanError`) **ไม่เคยถูก map ข้อความไว้เลย** (ช่องว่างแบบเดียวกับที่เจอและแก้ไปแล้วใน
`server/rooms/domain/errors/rooms.error.ts` — ดู `messages/key/error/room.ts` และ
`messages/locales/th/error/room.ts`) ถือโอกาสปิดพร้อมกับ error ใหม่ 2 ตัวของ feature นี้ในรอบเดียว:

**`messages/key/error/tenant.ts`:**

```ts
export const tenantKeyError = {
    create: 'error.tenant.create',
    notFound: 'error.tenant.notFound',
    updatePlan: 'error.tenant.updatePlan',
    planNotFound: 'error.tenant.planNotFound',
    planNotPurchasable: 'error.tenant.planNotPurchasable',
} as const
```

**`messages/locales/th/error/tenant.ts`:**

```ts
export const tenantError = {
    create: 'เกิดปัญหาในการสร้าง Tenant',
    notFound: 'ไม่พบข้อมูล Tenant ที่ระบุ',
    updatePlan: 'ไม่สามารถเปลี่ยนแผนของ Tenant ได้',
    planNotFound: 'ไม่พบแผนที่เลือก',
    planNotPurchasable: 'แผนนี้ไม่สามารถซื้อหรืออัปเกรดเองได้',
}
```

`PermissionDeniedError` (Layer A.5) ไม่ต้องแก้ไฟล์ใน `messages/` เลย — reuse `error.auth.forbidden` ที่ map
ไว้แล้วตั้งแต่ต้น

### Layer D: Frontend — **implemented**

ตอน implement จริงพบว่าต้องเพิ่ม read-side 2 จุดที่แผนเดิมไม่ได้ระบุไว้ (แผนเดิมโฟกัสแค่ฝั่งเขียน/purchase):

- **`ITenantRepository.listPurchasablePlans()`** — คืนเฉพาะแผนที่ `isPurchasable: true` (query เดียว, เรียงตาม
  ราคา) ใช้แสดงการ์ดแผนบนหน้า UI
- **`ITenantRepository.findSummaryByWorkSpaceId()`** — คืนแผน/สถานะ/`trialEndsAt`/`currentPeriodEnd` ปัจจุบัน
  ของ tenant (join `workSpaces -> tenant -> plan.name` แบบเดียวกับ `findRoomLimitContextByWorkSpaceId` ที่มีอยู่
  แล้ว) ใช้แสดงการ์ดสถานะปัจจุบันบนหน้า UI
- ทั้งสองมี Orchestrator/UseCase/Action ของตัวเอง (`tenant-plan-list`, `tenant-summary-read`) ตาม pattern เดิม —
  **ไม่ต้อง permission guard** เพราะเป็นแค่การดูข้อมูล ไม่ใช่ mutation (ต่างจาก `tenantPlanPurchaseAction` ที่ยัง
  gate ด้วย `purchase_plan` เหมือนเดิม)

ไฟล์ที่สร้างจริง:

- `app/(dashboard)/settings/plan/page.tsx` — fetch-on-flag pattern ปกติ, ดึง `tenantSummaryReadAction()` +
  `tenantPlanListAction()` พร้อมกัน, แสดง card สถานะปัจจุบัน (badge ตาม `TenantStatus`, `trialEndsAt`/
  `currentPeriodEnd` แล้วแต่สถานะ) + การ์ดแผนที่ซื้อได้ (ปุ่ม disable เมื่อเป็นแผนปัจจุบันอยู่แล้ว)
- `app/(dashboard)/settings/plan/components/PurchasePlanDialog.tsx` — reuse pattern เดียวกับ
  `ConfirmPaymentDialog`/`ReplaceSlipDialog` ของ billing ทุกจุด (drag-drop slip upload, `validateFileSize`,
  `useFormAction`) → เรียก `storageUploadAction({bucket:'slips', folder:'plan-purchases'})` แล้วต่อด้วย
  `tenantPlanPurchaseAction`
- เพิ่ม nav item "แผนการใช้งาน" ใน `components/dashboard/sidebar.tsx` (`settingsChildren`)
- ถ้า action คืน `error.auth.forbidden` (กรณี role ไม่ใช่ OWNER) → toast error ปกติผ่าน `handleActionResponse`
  โดยอัตโนมัติ ไม่ต้อง handle พิเศษ

> **หมายเหตุการทดสอบ:** ยืนยันแค่ว่า route compile ผ่านและ redirect ไป `/signin` ถูกต้องตอนไม่ login (ยังไม่มี
> migration รันจริงและไม่มี test session ในสภาพแวดล้อมนี้) — Manual verification เต็มรูปแบบ (ดูหัวข้อ
> Verification) ต้องรอ user รัน migration + login ทดสอบเอง

## Tests

### Business rule tests (ออกแบบก่อน)

- **Rule A** — `AuthorizeOrchestrator.execute(requiredPermission)` ต้อง throw `PermissionDeniedError`
  เมื่อ role ของ caller ไม่มี permission นั้นใน `RolePermission`
  → `it('throws PermissionDeniedError when the caller role lacks the required permission')`
- **Rule B** — `AuthorizeOrchestrator.execute()` (ไม่ส่ง `requiredPermission`) ต้องไม่เช็ค permission เลย
  (backward compatible กับ action เดิมทุกตัว)
  → `it('skips the permission check entirely when no requiredPermission is given')`
- **Rule C** — `AuthorizeOrchestrator.execute(requiredPermission)` ต้องผ่านเมื่อ role มี permission นั้นจริง
  → `it('allows the call through when the caller role has the required permission')`
- **Rule D** — `TenantPlanPurchaseOrchestrator` ต้อง throw `TenantPlanNotPurchasableError` เมื่อ plan ที่ query
  ได้มี `isPurchasable: false` (เช่น `Reference`, `FreeTrial`) **โดยไม่เขียนอะไรเลย** (ไม่เรียก
  `recordPlanPurchase`)
  → `it('blocks purchasing a plan whose isPurchasable flag is false')`
- **Rule E** — `TenantPlanPurchaseOrchestrator` ต้อง throw `TenantPlanNotFoundError` เมื่อ `planId` ที่ส่งมาไม่มี
  plan จริงในระบบ (แยกกรณีจาก Rule D ให้ชัดว่าเป็นคนละ error กัน)
  → `it('throws TenantPlanNotFoundError when the planId does not exist')`
- **Rule F** — `amount` ที่บันทึกต้องมาจาก `plan.price` ที่ query จาก DB เสมอ (ไม่มี field ไหนรับ amount จาก
  command เข้ามาแทนเลย — ตรวจ argument ที่ส่งเข้า `recordPlanPurchase`)
  → `it('records the purchase using the plan price looked up from the repository, never a client-supplied amount')`
- **Rule G** — ซื้อสำเร็จต้องตั้ง `status: 'ACTIVE'` และ `currentPeriodEnd = now + plan.billingPeriodDays` เสมอ
  (ไม่ใช่ hardcode 30 วัน — ต้อง honor ค่าจริงของแผนที่ซื้อ)
  → `it('activates the tenant with a currentPeriodEnd based on the purchased plan billingPeriodDays')`
- **Rule H** — ซื้อไม่สำเร็จ (`recordPlanPurchase` คืน null เช่น workspace ไม่พบ) → throw
  `TenantUpdatePlanError`
  → `it('throws TenantUpdatePlanError when recordPlanPurchase fails')`

### Wiring/plumbing tests

- `getAuthorizedActionContext(traceId, permission)` ส่ง `permission` ทะลุไปถึง
  `AuthorizeOrchestrator.execute` ถูกต้องตลอดสาย (`authorizedHelper` → `AuthorizeUseCase.handle` →
  `AuthorizeOrchestrator.execute`)
- `tenantPlanPurchaseAction` เรียก `getAuthorizedActionContext(traceId, 'purchase_plan')` (permission key ถูกต้อง)
- `tenantPlanPurchaseAction` ลบไฟล์ที่ upload ไปแล้วผ่าน `storageRepository.delete()` เมื่อ
  `tenantPlanPurchaseUseCase.handle` throw (mirror `slipCreateAction` ที่มี behavior เดียวกันอยู่แล้ว)
- `TenantPrismaRepository.recordPlanPurchase` update `Tenant` และ insert `TenantPlanPurchase` ใน
  `$transaction` เดียว (integration test เช็คว่าถ้า insert `TenantPlanPurchase` fail แล้ว `Tenant.update`
  ต้อง rollback ด้วย — ไม่ปล่อยให้ state ครึ่งๆ กลางๆ)
- `pnpm lint` ต้องไม่ error ที่ `ddd-boundaries/no-cross-domain-import` — `tenant.container.ts` ต้อง import
  `storagePublicService` ไม่ใช่ `StorageSupabaseRepository` ตรงๆ

## Verification

1. `make prisma-generate` + migration (**user รันเอง** ตาม [[feedback_prisma_migration_commands]])
2. `pnpm lint`
3. `pnpm build` (`tsc --noEmit`)
4. `pnpm test`
5. Manual verification (ต้อง seed ใหม่ก่อน เพื่อให้มี permission `purchase_plan` ผูกกับ `OWNER`):
   - Login เป็น `OWNER` → เห็นปุ่มซื้อแผน → อัปโหลดสลิป → เลือก `Basic` → สำเร็จ, tenant เปลี่ยนเป็น
     `status: ACTIVE`, `planId: Basic`, `currentPeriodEnd` = วันนี้ + 30 วัน, มี `TenantPlanPurchase` row ใหม่
   - เรียก action ตรงๆ (ไม่ผ่าน UI) ด้วย `planId: 'Reference'` → ต้องโดน block ด้วย
     `error.tenant.planNotPurchasable` แม้จะ inspect request เอง
   - แก้ role ของ user ทดสอบเป็น `OPERATOR` แล้วเรียก action เดิม → ต้องโดน block ด้วย
     `error.auth.forbidden`
   - ตรวจว่า action เดิมทั้งหมด (room create, billing, ฯลฯ) ยังทำงานปกติ — permission guard เป็น optional
     param จึงไม่ควรกระทบ action ที่ไม่ได้ส่ง `requiredPermission` เข้ามาเลย

---

## Follow-up docs (ไม่รวมในรอบนี้)

- Payment gateway integration (auto-charge แทน manual slip)
- App-wide gating เมื่อ tenant EXPIRED (ตอนนี้ยัง block แค่ room creation)
