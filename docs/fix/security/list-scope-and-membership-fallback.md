# Fix: list query ไม่บังคับ workspace scope (T4) + membership fallback เข้า workspace ที่ถูกลบได้ (T3)

> **สถานะ:** ✅ Implemented + merged เข้า `develop` (`7871121` T3, `4a23889` T4, `c0bf119` docs) — ผล manual verification
> (หัวข้อ Verification) ยังไม่ได้บันทึกไว้ในเอกสารนี้ — ดู "ผลการ implement" ท้ายไฟล์
>
> ที่มา: `docs/fix/security/tenant-and-cross-domain-leak-audit.md` ข้อ T4 (🟢) และ T3 (🟢) — ทั้งสองข้อเป็น scoping
> ที่ยังไม่รั่วจริงวันนี้ แต่ปล่อยให้ความผิดพลาดในอนาคตกลายเป็นข้อมูลรั่ว/ผู้ใช้หลุดเข้า workspace ผิดตัวแบบเงียบๆ

## บริบท/ปัญหา

### T4 — list query ไม่มีอะไรบังคับว่าต้องมี `workSpaceId`

**ขอบเขตกว้างกว่าที่ audit บันทึกไว้** — audit นับ 17 จุดที่ใช้ `filter?.workSpaceId` แต่ root cause จริงอยู่ที่ helper กลาง
และกระทบ list ทั้ง **12 ตัว** ที่สร้างจาก `RequestListSchema` (รวม room/payment method/common expense ที่ใช้ `...filter`
ซึ่ง grep รอบแรกไม่เจอ)

**Root cause:** `server/share/zod/schema.ts` — `RequestListSchema`:

```ts
filter: filterSchema.optional(),   // ← filter ทั้งก้อนหายไปได้
```

filter schema ทุกตัวประกาศ `workSpaceId: z.string()` เป็น required อยู่แล้ว แต่เพราะ `filter` ทั้งก้อน optional:

1. **type** — `RequestListXCommand['filter']` เป็น `{workSpaceId: string, ...} | undefined` → repository ต้องเขียน
   `filter?.workSpaceId` และ `tsc` ไม่เตือนถ้าผู้เรียกไม่ส่ง filter เลย
2. **runtime** — ถ้า `filter` เป็น `undefined`, Prisma ตัดเงื่อนไข `workSpaceId: undefined` ทิ้ง → **คืนข้อมูลทุก tenant**
3. **`z.string()` รับ `''`** — ไม่ได้รั่ว (Prisma หา `workSpaceId = ''` ไม่เจออะไร) แต่ไม่ควรเป็นค่าที่ parse ผ่าน

| list | schema (`applications/dto/`) | repository `list()` | รูปแบบที่ใช้ |
|---|---|---|---|
| Room | `rooms/…/room.dto.ts:26` | `rooms/infrastructure/prisma/room.prisma.repository.ts:25` | `...filter` |
| Meter record | `meter/…/meterRecord.dto.ts:44` | `meter/infrastructure/prisma/meterRecord.prisma.repository.ts:46` | `filter?.workSpaceId` |
| Adjustment | `billing/…/adjustment.dto.ts:44` | `billing/infrastructure/prisma/adjustment.prisma.repository.ts:79,85,90` | `filter?.workSpaceId` ×3 |
| Special charge | `billing/…/specialCharge.dto.ts:29` | `specialCharge.prisma.repository.ts:56,62,67` | `filter?.workSpaceId` ×3 |
| Room subscription | `billing/…/roomSubscription.dto.ts:49` | `roomSubscription.prisma.repository.ts:116,122,128` | `filter?.workSpaceId` ×3 |
| Utility setting | `billing/…/utilitySetting.dto.ts:31` | `utilitySetting.prisma.repository.ts:38,43` | `filter?.workSpaceId` ×2 |
| Common expense | `billing/…/commonExpense.dto.ts:21` | `commonExpense.prisma.repository.ts:52,57` | `filter?.workSpaceId` + `...filter` |
| Billing config | `billing/…/billingConfig.dto.ts:32` | `billingConfig.prisma.repository.ts:19` | `filter?.workSpaceId` |
| Billing cycle | `billing/…/billingCycle.dto.ts:27` | `billingCycle.prisma.repository.ts:306` | `filter?.workSpaceId` |
| Invoice | `billing/…/invoice.dto.ts:12` | `invoice.prisma.repository.ts:27` | `filter?.workSpaceId` |
| Slip | `billing/…/slip.dto.ts:31` | `slip.prisma.repository.ts:40` | `filter?.workSpaceId` |
| Payment method | `billing/…/paymentMethod.dto.ts:39` | `paymentMethod.prisma.repository.ts:31` | `...filter` |

**ปัจจุบันไม่รั่ว เพราะ:** ทุก list action (12 ตัว + `billingCycleAction`) parse ด้วย
`{...command, filter: {...command.filter, workSpaceId}}` จาก session; `billingStaticDataReadAction` ส่ง
`filter: {workSpaceId}` ครบ; ทางข้าม domain ทางเดียว (`MeterReadingPublicService.list()`,
`server/meter/infrastructure/services/meterReadingPublic.service.ts:55-61`) ย้าย `workSpaceId` เข้า `filter` เองก่อนเรียก
use case — แต่ทั้งหมดนี้เป็น**วินัยของผู้เรียกทุกคน** ไม่มี type/schema ไหนบังคับ

**กลิ่นที่ยืนยันว่า type ผิดตำแหน่ง:** frontend 4 จุดต้องส่ง `workSpaceId: ''` ไปหลอก type ทั้งที่เป็นค่าที่ server เท่านั้น
ควรกำหนด (action override ทิ้งอยู่แล้ว):

- `app/(dashboard)/(protected)/page.tsx:14` — `billingCycleAction`
- `app/(dashboard)/(protected)/billing/components/BillingPageClient.tsx:134` — `billingCycleAction`
- `app/(dashboard)/(protected)/billing/components/ReplaceSlipDialog.tsx:58` — `slipListAction`
- `app/(dashboard)/(protected)/billing/report/page.tsx:69` — `billingCycleAction`

คือ action ทุกตัวใช้ type เดียวกัน (`RequestListXCommand`) ทั้งเป็น**input จาก client** และเป็น**command ที่ parse แล้วฝั่ง
server** — สองอย่างนี้ต้องการ `workSpaceId` ต่างกันตรงข้าม (client ห้ามส่ง / server ต้องมีเสมอ)

### T3 — membership fallback เลือก workspace ที่ถูก soft-delete ได้

- `server/auth/applications/authorize/authorize.orchestrator.ts:37` — ถ้าไม่มี cookie workspace (หรือ cookie ชี้ไปที่
  ที่ใช้ไม่ได้แล้ว) fallback ไป `memberShipRepository.findFirst(profile.id)`
- `server/users/infrastructure/memberShip.prisma.repository.ts:47` — `findFirst` กรองแค่ `membership.deletedAt: null`
  **ไม่มี `workspace: {deletedAt: null}`** เหมือน `findByProfileAndWorkspace` (บรรทัด 38) และ**ไม่มี `orderBy`**
- `server/workSpaces/infrastructure/prisma/workSpace.prisma.repository.ts:63` (`softDelete`) ไม่ลบ membership ตาม

**สถานการณ์:** owner มี 2 workspace (X, Y) อยู่ใน Y แล้วลบ X (`WorkSpaceDeleteOrchestrator` กันแค่การลบ workspace ที่
active อยู่) → membership ของ X ยังไม่ถูกลบ → cookie หาย/หมดอายุ → `findFirst` อาจคืน membership ของ X → ผู้ใช้ทำงานอยู่ใน
workspace ที่ถูกลบไปแล้ว (อ่าน/เขียนข้อมูลใต้ X) — ไม่ข้าม tenant (X อยู่ tenant เดียวกัน) แต่เป็น state ที่ผิด และเพราะไม่มี
`orderBy` ผลลัพธ์ขึ้นกับลำดับที่ Postgres คืนมา (ไม่ deterministic)

## แนวทางแก้ไข

### T4 — แยก type ของ client input ออกจาก command ฝั่ง server แล้วให้ `filter` เป็น required

#### Backend — `server/share/zod/schema.ts`

```ts
// filter เป็น required — filter schema ทุกตัวมี workSpaceId ที่ action เติมจาก session เสมอ ถ้า filter หายไป Prisma จะตัด
// เงื่อนไข workSpaceId ทิ้งและคืนข้อมูลทุก tenant ดู docs/fix/security/list-scope-and-membership-fallback.md
export const RequestListSchema = <T extends z.ZodTypeAny>(filterSchema: T) =>
    z.object({
        skip: ...,
        take: ...,
        search: z.string().optional(),
        filter: filterSchema,
        sort: sortSchema.array().optional(),
    });

// input ที่ client ส่งเข้า list action — filter optional และห้ามมี workSpaceId (server เติมจาก session เอง)
export type ClientListRequest<T extends { filter: object }> =
    Omit<T, 'filter'> & { filter?: Omit<T['filter'], 'workSpaceId'> };
```

#### Backend — filter schema ทั้ง 12 ตัว

`workSpaceId: z.string()` → `workSpaceId: z.string().min(1)` (กัน `''` ผ่าน parse)

#### Backend — list action ทั้ง 12 ตัว + `billingCycleAction`

เปลี่ยนแค่ type ของ parameter — logic เดิมไม่เปลี่ยน:

```ts
export const adjustmentListAction = async (command: ClientListRequest<RequestListAdjustmentCommand>) => {
    ...
    const newCommand = await RequestListAdjustmentSchema.parseAsync({
        ...command,
        filter: {...command.filter, workSpaceId},
    });
```

#### Backend — repository `list()` ทั้ง 12 ตัว

- `filter?.x` → `filter.x` ทุกจุด (ตอนนี้ `filter` เป็น non-optional ใน type แล้ว — `tsc` บังคับให้ผู้เรียกทุกคนส่ง)
- จุดที่ใช้ `...filter` (room, payment method, common expense) คงไว้ได้ เพราะ `filter` มี `workSpaceId: string` เสมอแล้ว
- ไม่เพิ่ม runtime throw ใน repository — type + zod `.min(1)` ปิดทั้ง compile time และ runtime ของทางเข้าจริงแล้ว

#### Frontend — 4 จุด

ลบ `workSpaceId: ''` ออก — หลังเปลี่ยน type เป็น `ClientListRequest` object literal ที่ยังมี `workSpaceId` จะเป็น
excess property error ใน `tsc` จึงหาไม่หลุดสักจุด

#### ทางเลือกที่พิจารณาแล้วไม่เลือก

- **เปลี่ยน signature เป็น `list(workSpaceId, request)`** — ชัดเจนเหมือน `softDelete(id, workSpaceId)` แต่ต้องแก้ interface
  + orchestrator + spec ทั้ง 12 ชุด และ `workSpaceId` จะซ้ำทั้งใน argument และใน `filter` — แก้ที่ helper กลางจุดเดียวได้ผล
  เท่ากันด้วย churn น้อยกว่ามาก
- **throw ใน repository ถ้าไม่มี `workSpaceId`** — จับได้แค่ตอน runtime และต้องใส่ซ้ำ 12 ที่

### T3 — `MemberShipPrismaRepository.findFirst()`

```ts
public async findFirst(profileId: string) {
    const data = await this.client.membership.findFirst({
        where: {
            profileId,
            deletedAt: null,
            workspace: {deletedAt: null},   // เหมือน findByProfileAndWorkspace — ไม่ fallback เข้า workspace ที่ถูกลบ
        },
        orderBy: {createdAt: 'asc'},        // deterministic — membership ที่เก่าที่สุด (ปกติคือ workspace แรกที่ signup)
    });
```

**ไม่ทำในแผนนี้:** cascade soft-delete membership ตอนลบ workspace — แก้ที่จุดอ่านจุดเดียวพอ (ทุกทางที่ resolve membership
กรอง `workspace.deletedAt` แล้วทั้งคู่) ส่วน cascade เป็นการเปลี่ยนข้อมูลที่ต้องคิดเรื่อง restore/audit แยกต่างหาก

## Tests

### Business rule tests

**Rule A (T4) — list request ที่ไม่มี workspace scope ต้องไม่ผ่านการ parse**
- `server/share/zod/schema.spec.ts` (ใหม่)
  - `it('rejects a list request without a filter so a query can never run unscoped')`
- per-domain (share ห้าม import domain ตาม ddd-boundaries จึงแยกตาม domain):
  `server/billing/applications/dto/listRequest.dto.spec.ts` (ใหม่, `it.each` 10 schema ของ billing),
  `server/rooms/applications/dto/room.dto.spec.ts`, `server/meter/applications/dto/meterRecord.dto.spec.ts`
  - `it.each(schemas)('%s rejects a list request without a filter')`
  - `it.each(schemas)('%s rejects an empty workSpaceId')`
  - `it.each(schemas)('%s accepts a filter carrying the caller workSpaceId')`

**Rule B (T4) — ทุก query ใน `list()` ถูก scope ด้วย `filter.workSpaceId` (รวม subquery หา referencedIds)**
- repository spec ของทั้ง 12 ตัว (mock `PrismaClient` แบบเดียวกับ `roomSubscription.prisma.repository.spec.ts` แล้วตรวจ
  `where` ของทุก `findMany`/`count` ที่ `list()` เรียก) — 5 ตัวที่มี spec อยู่แล้วเพิ่ม `it`, 7 ตัวที่เหลือ (room, meterRecord,
  invoice, billingConfig, billingCycle, slip, paymentMethod) เพิ่มใน spec เดิมถ้ามี หรือสร้างใหม่
  - `it('scopes every query of list() to filter.workSpaceId')`

**Rule C (T4) — client เลือก workspace เองไม่ได้**
- `server/billing/infrastructure/actions/adjustmentList.action.spec.ts` (ใหม่, mock `getAuthorizedActionContext` แบบ action
  spec ที่มีอยู่ เช่น `server/tenant/infrastructure/actions/tenantPlanPurchaseOwner.action.spec.ts`)
  - `it('overrides a client-supplied filter.workSpaceId with the session workspace')` — ส่ง
    `{filter: {workSpaceId: 'ws-other'}}` แบบ cast (จำลอง client ที่ข้าม type) → use case ได้ `filter.workSpaceId === 'ws-1'`

**Rule D (T3) — fallback ไม่พาผู้ใช้เข้า workspace ที่ถูก soft-delete**
- `server/users/infrastructure/memberShip.prisma.repository.spec.ts` (ใหม่)
  - `it('findFirst() ignores memberships of soft-deleted workspaces')` — ตรวจ `where.workspace` เป็น `{deletedAt: null}`

**Rule E (T3) — fallback เลือก workspace แบบ deterministic**
- `it('findFirst() picks the oldest active membership')` — ตรวจ `orderBy: {createdAt: 'asc'}`

### Wiring/plumbing tests

- **type-level (ตรวจโดย `tsc --noEmit` เพราะ `tsconfig.json` include spec ด้วย):** ใน `server/share/zod/schema.spec.ts`
  - `// @ts-expect-error` — สร้าง `RequestListAdjustmentCommand`-shaped object โดยไม่มี `filter` ต้องเป็น type error
  - `// @ts-expect-error` — `ClientListRequest<…>` ที่มี `filter.workSpaceId` ต้องเป็น type error
  (ถ้าวันหนึ่ง type กลับไปหลวม `@ts-expect-error` ที่ไม่ได้ใช้จะทำให้ `tsc` fail)
- `meterReadingPublic.service.spec.ts` — ยังส่ง `filter: {workSpaceId}` ต่อให้ use case (test เดิมต้องผ่านต่อ)
- `authorize.orchestrator.spec.ts` — fallback path เดิมยังผ่าน (orchestrator ไม่เปลี่ยน)
- spec เดิมที่สร้าง list command โดยไม่มี `filter` (เช่น `billingConfigList.orchestrator.spec.ts` และ repository spec 5 ตัว)
  ต้องเติม `filter: {workSpaceId}` — เป็นผลที่ตั้งใจของ Rule A ไม่ใช่ regression
- frontend 4 จุดที่ลบ `workSpaceId: ''` ต้อง compile ผ่าน

## Verification

- `pnpm lint` — ไม่มี error ใหม่ (รวม `ddd-boundaries` — spec ใหม่ใน share ต้องไม่ import domain)
- `tsc --noEmit` — ผ่าน (รวม `@ts-expect-error` ของ wiring test)
- `pnpm test` — ผ่านทั้งหมด

**Manual:**
1. **T4** — เปิดทุกหน้าที่ใช้ list แล้วข้อมูลขึ้นครบเหมือนเดิม: `/settings/adjustment`, `/settings/special-charge`,
   `/settings/utility-rates`, `/settings/common-expenses`, `/settings/payment-methods`, `/settings/room-subscription`,
   `/settings/billing-config`, `/meter-record`, `/rooms`, Dashboard (`/`), `/billing` (รวม Replace slip dialog),
   `/billing/report`
2. **T3** — ผู้ใช้ที่มี 2 workspace: อยู่ใน Y แล้วลบ X จากหน้า `/workspaces` → ลบ cookie active workspace ใน devtools →
   reload → ต้องเข้า Y (ไม่ใช่ X ที่ถูกลบ)

## ผลการ implement

ทำตามแผนทุกข้อ — ส่วนที่ต่างจากแผน (เฉพาะวิธีจัดไฟล์ test ไม่ใช่ดีไซน์):

- **Rule B เขียนแบบ table-driven แทนการเติม `it` ลง spec เดิมของ repository ทีละไฟล์** — ใช้ helper ใหม่
  `server/share/testing/recordingPrisma.ts` (`makeRecordingPrisma()` = PrismaClient ปลอมแบบ Proxy ที่บันทึกทุก query,
  `isScopedTo(where, workSpaceId)` = หา `workSpaceId`/`workspaceId` ลึกทุกชั้นรวม relation filter) แล้วตรวจทุก read query
  ที่ `list()` ยิง แยกไฟล์ตาม domain (ddd-boundaries):
  `server/billing/infrastructure/prisma/listScope.prisma.repository.spec.ts` (10 repository),
  `server/rooms/infrastructure/prisma/roomListScope.prisma.repository.spec.ts`,
  `server/meter/infrastructure/prisma/meterRecordListScope.prisma.repository.spec.ts` — ไม่ต้อง mock ทีละ model
  ตาม shape ของแต่ละ repository และ repository ใหม่เพิ่มแค่ 1 แถวในตาราง
- **ไม่มี spec เดิมต้องแก้** — ที่คาดไว้ว่าต้องเติม `filter` ใน spec เดิม (หัวข้อ Wiring) ไม่เกิดขึ้นจริง: `tsc` ฟ้องแค่
  frontend 4 จุดที่ส่ง `workSpaceId: ''` เท่านั้น

**TDD:** red ก่อนแก้ — vitest fail 27 ข้อ (Rule A 25 ข้อใน 12 schema + generic, Rule D, Rule E) และ `tsc` fail 3 จุดใน
`server/share/zod/schema.spec.ts` (`ClientListRequest` ยังไม่มี + `@ts-expect-error` 2 ตัวที่ยังไม่ได้ใช้) — Rule B (12
repository) และ Rule C ผ่านตั้งแต่ก่อนแก้ตามที่คาด เพราะเป็น regression guard ของพฤติกรรมที่ถูกอยู่แล้วเมื่อผู้เรียกส่ง
filter ครบ (ช่องโหว่ของ T4 คือกรณี filter หาย ซึ่ง Rule A + type-level test ปิด)

**ไฟล์ที่แก้:** `server/share/zod/schema.ts`, filter schema 12 ไฟล์ (`workSpaceId` `.min(1)`), repository 12 ไฟล์
(`filter?.` → `filter.`), list action 13 ไฟล์ (`ClientListRequest<…>`), frontend 4 ไฟล์ (ลบ `workSpaceId: ''`),
`server/users/infrastructure/memberShip.prisma.repository.ts` (T3)

**ผล:** `pnpm lint` 0 error (34 warning เท่ากับ `develop`), `tsc --noEmit` ผ่าน, `pnpm test` 318 files / 1828 tests ผ่าน

**ยังเหลือ:** manual verification 2 ข้อในหัวข้อ Verification
