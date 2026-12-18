> **สถานะ:** ✅ Implemented (2026-08-28) — ทุก quality gate ผ่าน (`pnpm lint`, `tsc --noEmit` baseline 27
> errors เท่าเดิมไม่เพิ่ม, `pnpm test` 838/838 ผ่าน, `pnpm build` ผ่าน — route ทุกตัวยัง resolve ที่ URL
> เดิม) เหลือ manual browser verification (ดู Verification ท้ายไฟล์)
>
> **เพิ่มเติม (2026-08-28 รอบ 2):** แยก chrome ของ `app/(dashboard)/layout.tsx` ออกเป็น 2 แบบตามสถานะ
> checklist — `DashboardShell` (Sidebar+TopBar ปกติ) เมื่อครบ/error(fail-open), กับ `OnboardingShell` ใหม่
> (ไม่มี Sidebar/TopBar เลย, gradient background + welcome header ต้อนรับชื่อ workspace + ปุ่ม "ออกจากระบบ"
> ในตัว เพราะไม่มี TopBar ให้ logout, ยังคง `DashboardProfileProvider` ไว้ให้หน้า settings ที่ไม่ required
> เรียก `useDashboardProfile()` ได้ปกติ) เมื่อยังตั้งค่าไม่ครบ — เพิ่ม progress bar + ตัวนับ "X / 6 ขั้นตอน"
> ใน `ForcedSetupChecklist` ให้รู้สึกมีความคืบหน้าชัดเจน (แก้ bug เดิมของ `components/ui/progress.tsx` ไปใน
> ตัว — component ไม่เคย forward `value` prop ให้ Radix `ProgressPrimitive.Root` เลย ทำให้
> `aria-valuenow`/`data-state` ไม่เคยทำงานมาก่อน)
>
> **เพิ่มเติม (2026-08-28 รอบ 3):** เพิ่ม "ข้อมูลหอพัก" (workspace profile) เป็น required item ตัวที่ 6 ของ
> checklist — เดิม (ตอนยังมี Dialog wizard) เป็น step แรกของ 5 ขั้นตอน แต่หายไปตอน migrate มาเป็น
> checklist-based (checklist เดิมเช็คแค่ payment method/common expense/utility setting/billing
> config/room) เกณฑ์ "ครบ": ชื่อ workspace เปลี่ยนจาก placeholder `'Default'` ที่ signup ตั้งให้ (ฟิลด์อื่น
> เช่น address/mobile/phone เป็น optional ใน `WorkSpaceProfileUpdateSchema` อยู่แล้วจึงไม่ใช้ตัดสิน) — เพิ่ม
> `hasWorkSpaceProfile` ผ่าน cross-domain contract ใหม่ `server/billing/domain/contracts/workSpace.repository.ts`
> + `WorkSpacePublicService` (`server/workSpaces/infrastructure/services/workSpacePublic.service.ts`,
> ตาม pattern เดียวกับ `RoomPublicService`) ลำดับ redirect ของ `/settings` (page.tsx) ก็ปรับให้
> "ข้อมูลหอพัก" มาก่อนเป็นอันดับแรก (ตรงกับลำดับ wizard เดิม)
>
> **แก้ไขดีไซน์ (2026-08-28 รอบ 4) — กลับคำตัดสินใจเรื่อง exclude ไม่ renumber:** ดีไซน์เดิม (ยืนยันไปตอน
> แรก) คือ exclude เลขห้องแล้ว "ไม่ renumber" (ชั้นขอ 15 ห้อง exclude 13 → ได้จริง 14 ห้อง) — user พบว่านี่
> เป็นพฤติกรรมที่ผิด ต้องการให้ **จำนวนห้องจริงต้องตรงกับที่ระบุเสมอ** ไม่ว่าจะ exclude กี่เลขก็ตาม แก้โดยให้
> `RoomBatchGenerateService.generate()` เดินหน้า local sequence ต่อไปเรื่อยๆ ข้ามเลขที่ exclude แล้วนับเฉพาะ
> ห้องที่ไม่ถูก exclude จนครบ `roomCount` ที่ขอจริง (ชั้นขอ 15 ห้อง exclude 13 → เดินลำดับ 1-12,14,15,16 ได้
> ห้องจริง 15 ห้องตรงตามที่ขอ, ไม่มี A113) — แก้ที่จุดเดียว (`domain/services/roomBatchGenerate.service.ts`)
> เพราะทั้ง backend orchestrator และ frontend live-preview (`RoomBatchCreateForm`) เรียกใช้ service
> เดียวกันนี้ร่วมกัน ไม่ต้องแก้ซ้ำสองที่ — อัปเดต business rule test เดิม (`roomBatchGenerate.service.spec.ts`)
> ให้ยืนยันว่าจำนวนห้องที่ได้ตรงกับ roomCount เสมอ พร้อมเพิ่มเคส exclude หลายเลขและเคสข้ามชั้น (ชั้นถัดไปต้อง
> ไม่ได้รับผลจาก exclude ของชั้นก่อนหน้า)

# Force ตั้งค่าระบบให้ครบก่อนใช้งาน Dashboard (Settings-page based, ไม่ใช่ Dialog wizard)

อ้างอิง wireframe หน้าสร้างห้องพัก: `docs/feature/settings/messageImage_1787875293015.jpg`

## บริบท/ปัญหา

ปัจจุบันมี `FirstTimeSetupGate` (`components/onboarding/first-time-setup-gate.tsx`) mount ที่ root
layout เปิด `FirstTimeSetupWizard` (Dialog 5 ขั้นตอน) เมื่อ `WorkSpace.setupCompletedAt === null` — ทุก
ขั้นตอน**ข้ามได้** (`ข้ามข้อนี้`/`ข้ามทั้งหมด`) และ Dialog ใช้ฟอร์มจำลองแยกของตัวเอง
(`components/workspace/profileForm`, `components/payment-method/form`, `components/common-expense/form`,
`components/billing-config/form`, `components/onboarding/utility-setting-setup-step.tsx`) ที่ทำหน้าที่ซ้ำ
กับหน้า settings จริงที่มีอยู่แล้วทั้งหมดที่ `app/(dashboard)/settings/*`
(`information`, `payment-methods`, `common-expenses`, `utility-rates`, `billing-config`, `room-subscription`,
`special-charge`, `adjustment`, `(account)/profile`, `(account)/security`)

`setupCompletedAt` เองก็เป็นแค่ flag "จบแล้ว (กรอกครบหรือข้ามก็ได้)" ไม่ใช่ตัวบอกว่าตั้งค่าครบจริง —
ความจริงมี `OnboardingChecklistReadOrchestrator`
(`server/billing/applications/onboarding-checklist-read/`) ที่คำนวณ completeness จริงอยู่แล้ว
(`hasPaymentMethod`, `hasCommonExpense`, `hasUtilitySetting`, `hasBillingConfig` — cache ผ่าน
`unstable_cache` + tag invalidation) ใช้แสดงเป็น banner เตือนแบบปิดได้ (`SetupReminderChecklist`) ใน
`DashboardShell` เท่านั้น — ไม่เคยถูกใช้บังคับอะไรเลย

**สิ่งที่ยังขาด:** ไม่มีขั้นตอนสร้างห้องพักเลยใน onboarding เดิม (workspace จบ setup โดยไม่มีห้องได้) และ
ทั้งระบบไม่เคย "บังคับ" ผู้ใช้จริงๆ — ข้ามได้ตลอด

### ทำไมเปลี่ยนแนวทาง (จากดราฟต์แรกที่เพิ่ม step 6 ใน Dialog wizard)

คุยกับ user แล้ว (2026-08-28) เปลี่ยนทิศทางทั้งหมด: **เลิกใช้ Dialog wizard และฟอร์มจำลองซ้ำซ้อนทั้งหมด**
เปลี่ยนเป็น **บังคับผ่านหน้า settings จริง** — ถ้า checklist ที่จำเป็นยังไม่ครบ ให้:
1. บล็อกไม่ให้เข้าหน้า dashboard อื่นทั้งหมด (ห้อง, บิล, มิเตอร์, ผู้ใช้งาน) redirect กลับเข้า `/settings`
2. หน้า `/settings` เองก็ได้ layout แยก (`settings/layout.tsx` ใหม่) ที่ตอน checklist ไม่ครบจะ
   แสดงชุด checklist ที่บังคับทำ (ไม่มีปุ่มข้าม) แทน chrome ปกติ — ตอน checklist ครบแล้ว
   `settings/layout.tsx` ก็ปล่อยผ่านเหมือนเดิมทุกประการ (ไม่กระทบผู้ใช้เก่าที่ตั้งค่าครบแล้วเลย)
3. เพิ่มหน้า settings ใหม่ **`/settings/rooms`** (สร้างห้องพักแบบ bulk ตาม wireframe) เข้าไปเป็นอีกหนึ่ง
   required item ของ checklist

ข้อดี: ลดโค้ดซ้ำซ้อนมหาศาล (ฟอร์มจำลอง 4 ตัวหายไปทั้งหมด ใช้หน้า settings จริงที่มีอยู่แล้ว), completeness
คำนวณจากข้อมูลจริง (ไม่ใช่ flag ที่ตั้งครั้งเดียว), และ "force" มีความหมายจริง (บล็อกจริง ไม่ใช่แค่เตือน)

## แนวทางแก้ไข

### 1. Backend — ขยาย Onboarding Checklist ให้รู้จักห้องพัก (`server/billing` + `server/rooms`)

**`server/billing/applications/dto/onboardingChecklist.dto.ts`** เพิ่ม field:
```ts
export interface IResponseOnboardingChecklistStatus {
    hasPaymentMethod: boolean;
    hasCommonExpense: boolean;
    hasUtilitySetting: boolean;
    hasBillingConfig: boolean;
    hasRoom: boolean; // ★ ใหม่
}
```

**Cross-Domain DI (ตาม pattern ที่มีอยู่แล้วในไฟล์เดียวกัน — billing เรียก room ข้าม domain)**
- เพิ่ม method ใน contract ที่ billing ประกาศเอง: `server/billing/domain/contracts/room.repository.ts`
  → `existsByWorkSpaceId(workSpaceId: string): Promise<boolean>`
- rooms domain implement ผ่าน `RoomPublicService` ที่มีอยู่แล้ว (`server/rooms/infrastructure/services/roomPublic.service.ts`)
  เพิ่ม method `existsByWorkSpaceId` — **ต้องผ่าน UseCase ใหม่เสมอ** (กฎ Public Service Layer): สร้าง
  `applications/room-exist-any/roomExistAny.orchestrator.ts` + `.usecase.ts` เรียก
  `repository.existsByWorkSpaceId(workSpaceId)` (เพิ่ม method นี้ใน `IRoomRepository` +
  `RoomPrismaRepository` ด้วย — impl ง่ายๆ `prisma.room.count({where: {workSpaceId, deletedAt: null}}) > 0`)
- `roomPublic.container.ts` ประกอบ usecase ใหม่นี้เข้า `RoomPublicService`
- `server/billing/di/onboardingChecklist.container.ts` (หรือไฟล์ container ที่ประกอบ orchestrator นี้อยู่)
  inject `roomPublicService()` เข้า `OnboardingChecklistReadOrchestrator` เป็น dependency ตัวที่ 5

**`OnboardingChecklistReadOrchestrator.execute()`** เพิ่ม `this.roomContract.existsByWorkSpaceId(id)` เข้า
`Promise.all` เดิม, คืน `hasRoom` เป็นส่วนหนึ่งของ object เดิม (cache key/tag เดิมใช้ต่อได้ไม่ต้องแก้)

**Shared helper (pure, ไม่ผูก React) — `server/share/libs/onboardingChecklist.ts`**
```ts
export function isOnboardingComplete(checklist: IResponseOnboardingChecklistStatus): boolean {
    return checklist.hasPaymentMethod && checklist.hasCommonExpense
        && checklist.hasUtilitySetting && checklist.hasBillingConfig && checklist.hasRoom;
}
```
ให้ทั้ง `(protected)/layout.tsx` และ `settings/layout.tsx` เรียกใช้ตัวเดียวกัน — เทสได้ตรงๆ ไม่ต้อง mock
Next.js

### 2. Backend — Bulk Room Create (`server/rooms`) — เหมือนดราฟต์แรกทุกประการ ไม่เปลี่ยน

ส่วนนี้ยังคงเดิมจากดราฟต์ก่อนหน้า (ยืนยันกับ user แล้ว: force ไม่มีปุ่มข้าม, เลขห้องขึ้นต้นใหม่ 01 ทุกชั้น,
ยกเว้นเลขห้องไม่ renumber) **เปลี่ยนแค่ที่ frontend เอามาแสดงจากหน้า wizard-step ไปเป็นหน้า settings จริง**
(ดูหัวข้อ 4) — รายละเอียด backend เต็มๆ ยังอยู่ครบทุกจุด:

- `domain/services/roomBatchGenerate.service.ts` — pure formula generate เลขห้อง
- `domain/errors/rooms.error.ts` เพิ่ม `RoomBatchNameExistError`, `RoomBatchUnassignedError`,
  `RoomBatchUnknownRoomNumberError`, `RoomBatchLimitExceededError`
- `applications/dto/room.dto.ts` เพิ่ม `roomBatchCreateSchema`/`RoomBatchCreateCommand`
  (`excludedLocalSeqNumbers`, `includeBuildingName`, `includeFloorNumber`, `buildings[]`, `priceTiers[]`)
- `applications/room-batch-create/roomBatchCreate.orchestrator.ts` + `.usecase.ts`
- `IRoomRepository.createMany()` + `RoomPrismaRepository.createMany()` (`$transaction` เดียว, all-or-nothing)
- `infrastructure/actions/roomBatchCreate.action.ts` (`'use server'`, ใช้ `getAuthorizedActionContext()`
  ตั้งแต่แรก แม้ `roomCreateAction` เดิมยังไม่ migrate)

### 3. Frontend — โครงสร้าง route ใหม่ (route group split)

**ปัญหาที่ต้องแก้:** `app/(dashboard)/layout.tsx` เป็น layout เดียวที่ครอบทุกอย่างใต้ `(dashboard)` อยู่แล้ว
(fetch profile/workSpace/checklist แล้ว render `DashboardShell`) ทั้ง route อื่น (`rooms`, `billing`,
`meter-record`, `users`, `help`) และ `settings` เอง — ถ้าจะ "บล็อกเฉพาะ route อื่น แต่ให้เข้า settings ได้"
ต้องแยก route group ใหม่:

```
app/(dashboard)/
├── layout.tsx                    ← เดิม ไม่แก้ (fetch profile/workSpace/checklist, render DashboardShell)
├── (protected)/                  ← ★ ใหม่ (route group, ไม่มีผลกับ URL) ย้าย route เดิมเข้ามาอยู่ข้างใน
│   ├── layout.tsx                ← ★ ใหม่: เรียก checklist, ถ้าไม่ครบ → redirect('/settings')
│   ├── page.tsx                  (ย้ายจาก app/(dashboard)/page.tsx)
│   ├── loading.tsx                (ย้ายจาก app/(dashboard)/loading.tsx)
│   ├── rooms/                    (ย้ายทั้งโฟลเดอร์)
│   ├── billing/                  (ย้ายทั้งโฟลเดอร์)
│   ├── meter-record/             (ย้ายทั้งโฟลเดอร์)
│   ├── users/                    (ย้ายทั้งโฟลเดอร์)
│   └── help/                     (ย้ายทั้งโฟลเดอร์)
└── settings/                     ← เดิม, sibling ของ (protected) — ไม่ถูกบล็อก
    ├── layout.tsx                ← ★ ใหม่: checklist ไม่ครบ → แสดง forced checklist chrome, ครบ → ปล่อยผ่าน
    ├── page.tsx                  (แก้: redirect ไป required page แรกที่ยังไม่ครบ แทนที่จะ redirect
    │                                ไป /settings/profile ตรงๆ เมื่อยังตั้งค่าไม่ครบ)
    ├── rooms/                    ← ★ ใหม่ page (bulk room create ตาม wireframe)
    │   ├── page.tsx
    │   └── components/RoomBatchCreateForm.tsx
    ├── (account)/                (เดิม ไม่แก้)
    ├── information/ payment-methods/ common-expenses/ utility-rates/ billing-config/ ... (เดิม ไม่แก้)
```

> การย้ายไฟล์เป็น "ย้ายโฟลเดอร์" ล้วนๆ (route group ไม่เปลี่ยน URL path) — ไม่กระทบ business logic ของ
> หน้าเหล่านั้นเลย แค่ path ย้าย ต้องเช็ค relative import (`../components/...`) ที่อาจพังจากการย้ายลึกขึ้น 1
> ระดับ

**`app/(dashboard)/(protected)/layout.tsx` (ใหม่):**
```ts
export default async function ProtectedLayout({children}: {children: React.ReactNode}) {
    const checklist = await onboardingChecklistReadAction();
    if (!isResponseError(checklist) && !isOnboardingComplete(checklist)) {
        redirect('/settings');
    }
    return <>{children}</>;
}
```
(fail-open ถ้า action error — ไม่บล็อกผู้ใช้เพราะ network/DB พังชั่วคราว เป็น business decision ที่ต้อง
ยืนยันกับ user — ดู "คำถามที่ต้องยืนยัน" ด้านล่าง)

**`app/(dashboard)/settings/layout.tsx` (ใหม่):**
```ts
export default async function SettingsLayout({children}: {children: React.ReactNode}) {
    const checklist = await onboardingChecklistReadAction();
    const complete = !isResponseError(checklist) && isOnboardingComplete(checklist);
    if (complete) return <>{children}</>;
    return (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
            <ForcedSetupChecklist checklist={isResponseError(checklist) ? null : checklist}/>
            <div>{children}</div>
        </div>
    );
}
```

**`components/settings/forced-setup-checklist.tsx` (ใหม่ — แทนที่ `setup-reminder-checklist.tsx` เดิม)**
รายการ 5 required items พร้อมลิงก์ไปหน้าจริง, ✓/○ ตามสถานะ, **ไม่มีปุ่มปิด/ข้าม**:
`payment-methods`, `common-expenses`, `utility-rates`, `billing-config`, `rooms` (ใหม่)
- `components/onboarding/setup-reminder-checklist.tsx` เดิม (banner แบบปิดได้ใน `DashboardShell`) **ลบทิ้ง**
  เพราะซ้ำซ้อนกับ flow ใหม่ (ผู้ใช้ที่ตั้งค่าไม่ครบจะถูก redirect เข้า `/settings` เสมออยู่แล้ว ไม่มีทางเห็น
  หน้าอื่นที่จะต้องมี banner เตือน) — ต้องแก้ `DashboardShell` เอา `<SetupReminderChecklist/>` ออกด้วย

**ลบทิ้งทั้งหมด (เลิกใช้ Dialog wizard):**
`components/onboarding/first-time-setup-gate.tsx` + `.spec.tsx`,
`components/onboarding/first-time-setup-wizard.tsx`,
`components/onboarding/utility-setting-setup-step.tsx` + `.spec.tsx`,
เอา `<FirstTimeSetupGate/>` ออกจาก `app/layout.tsx`
(ฟอร์มจำลอง `components/workspace/profileForm`, `components/payment-method/form`,
`components/common-expense/form`, `components/billing-config/form` **ไม่ลบ** — เช็คก่อนว่ามีที่ใช้อื่นอีก
ไหมนอกจาก wizard, ถ้าไม่มีที่ใช้แล้วจริงๆ ค่อยลบเป็นการบ้านแยก ไม่ใช่ scope ของแผนนี้)

**`WorkSpace.setupCompletedAt`** — เลิกใช้เป็นตัวตัดสิน gating (deprecated), เก็บ column ไว้เฉยๆ ไม่ลบ schema
(ไม่ migrate ในแผนนี้ — ความเสี่ยงต่ำกว่าการลบแล้วพบว่ามีที่อื่นอ้างอิงอยู่)
`workSpaceSetupCompleteAction`/usecase เดิม **ไม่ถูกเรียกที่ไหนอีกต่อไป** หลัง wizard ถูกลบ — ทิ้งไว้เป็น
dead code หรือลบพร้อมกันก็ได้ (ตัดสินใจตอน implement)

**หน้าใหม่ `/settings/rooms`** — ใช้ `RoomBatchCreateForm` (client component ใหม่ ตาม UI wireframe เดิมทุก
ประการ: จำนวนอาคาร, ยกเว้นเลขห้อง, checkbox รูปแบบ, per-building `Accordion` + ตารางชั้น, ราคาห้องพัก
repeatable rows) เรียก `roomBatchCreateAction` ตรงๆ, สำเร็จแล้ว `router.push('/settings')` หรือ refresh
checklist ให้ user เห็นสถานะ "✓ ห้องพัก" ทันที
เพิ่มลิงก์ "ห้องพัก" ในเมนูย่อย "ตั้งค่าระบบ" ของ `components/dashboard/sidebar.tsx`

## การตัดสินใจที่ยืนยันกับ user แล้ว (2026-08-28)

1. **Fail-open เมื่อ checklist action error** — ไม่บล็อก render ปกติเมื่อ `onboardingChecklistReadAction`
   คืน error (ยอมรับ trade-off: ผู้ใช้ที่ยังไม่ครบเงื่อนไขอาจหลุดเข้า dashboard ได้ชั่วคราวถ้า action พังจริง
   แลกกับไม่ล็อกผู้ใช้ทั้งระบบตอน network/DB มีปัญหาชั่วคราว)
2. **หน้า settings ที่ไม่ใช่ required เข้าได้เสมอ** — `(protected)/layout.tsx` บล็อกเฉพาะ route นอก
   `/settings` เท่านั้น ภายใน `/settings` ทุกหน้า (required หรือไม่ก็ตาม — `information`,
   `room-subscription`, `special-charge`, `adjustment`, `(account)/*`) เข้าได้เสมอไม่ว่า checklist จะครบ
   หรือไม่ — `settings/layout.tsx` แค่แสดง `ForcedSetupChecklist` เสริมด้านข้าง ไม่ redirect ภายใน settings
   เอง
3. **ลำดับ redirect เริ่มต้นของ `/settings/page.tsx`** เมื่อยังไม่ครบ:
   `payment-methods → common-expenses → utility-rates → billing-config → rooms` (ตรงตามลำดับ wizard เดิม
   บวก rooms ต่อท้าย) — redirect ไปหน้าแรกในลำดับนี้ที่ยังไม่ครบ

## Tests

### Business rule tests

**`isOnboardingComplete` (`server/share/libs/onboardingChecklist.spec.ts`)**
- Rule A: คืน `true` เมื่อทุก flag เป็น `true` (รวม `hasRoom`)
- Rule B (x5, parameterized ต่อ flag): คืน `false` เมื่อมี flag ใดตัวหนึ่งเป็น `false` — รวมเคส `hasRoom: false`
  เท่านั้น (ที่เหลือ true ทั้งหมด) ต้อง `false` เช่นกัน — กันไม่ให้มี room-check ถูกลืม/ผิดตำแหน่งใน `&&` chain

**`OnboardingChecklistReadOrchestrator` (เพิ่มเคสใน spec เดิม)**
- Rule C: `hasRoom` เป็น `true` เมื่อ room contract คืน `true`, `false` เมื่อคืน `false` (mock contract ใหม่)

**`RoomExistAnyOrchestrator` (ใหม่)**
- Rule D: คืน `true` เมื่อ `repository.existsByWorkSpaceId` คืน `true`, `false` เมื่อคืน `false`

**Room batch-create business rules — เหมือนดราฟต์แรกทุกข้อ (Rule A-G เดิม: ชื่อซ้ำ, unassigned room,
unknown room number ใน price tier, exclude ไม่ renumber, cap 300 ห้อง, atomic all-or-nothing)** — ไม่ซ้ำ
รายละเอียดในดราฟต์นี้ ดูหัวข้อ backend ด้านบนอ้างอิงกลับไปที่ orchestrator/service เดิม

### Wiring/plumbing tests

- **`app/(dashboard)/(protected)/layout.tsx`** (mock `onboardingChecklistReadAction` + `redirect` จาก
  `next/navigation`) — Rule: checklist ไม่ครบ → เรียก `redirect('/settings')`; ครบแล้ว → ไม่เรียก
  `redirect` เลย, render children ตรงๆ
- **`app/(dashboard)/settings/layout.tsx`** — checklist ไม่ครบ → render `ForcedSetupChecklist` +
  children; ครบแล้ว → render แค่ children (ไม่มี `ForcedSetupChecklist` เลย)
- **`app/(dashboard)/settings/page.tsx`** — ไม่ครบ → `redirect` ไปหน้า required แรกที่ยังไม่ครบตาม priority
  ที่ตกลงกัน (คำถามข้อ 3); ครบแล้ว → `redirect('/settings/profile')` เหมือนเดิม
- `roomBatchCreateAction` — zod validate ผ่านแล้วเรียก `roomBatchCreateUseCase.handle` ด้วย command ที่ merge
  `workSpaceId` ถูกต้อง, `revalidatePath` เรียกทั้ง `/rooms` และ `/settings` (เพื่อ refresh checklist cache)
- `RoomPrismaRepository.createMany` — integration test เดิม (transaction rollback ทั้งก้อนถ้า row ใดพัง)
- `RoomBatchCreateForm` component test — mock action, ตรวจ preview เลขห้องอัปเดตตาม input, submit ส่ง
  payload shape ถูกต้อง
- Regression: ลบ `first-time-setup-gate.spec.tsx`/`utility-setting-setup-step.spec.tsx` ที่ตายจากการลบ
  component — ต้องลบไฟล์ spec คู่กันไปด้วย ไม่ปล่อยให้ suite แดงค้าง

## Verification

1. `pnpm lint`
2. `pnpm tsc --noEmit` (baseline 27 errors เดิม ต้องไม่เพิ่ม)
3. `pnpm test` ผ่านทุกไฟล์ (รวม spec ใหม่ และหลังลบ spec ของ component ที่เอาออก)
4. Manual: workspace ใหม่ (ไม่มีอะไรครบ) → login แล้วต้องโดน redirect เข้า `/settings` ทันทีที่พยายามเข้า
   `/rooms`, `/billing` ฯลฯ; กรอกครบทั้ง 5 required item (payment method, common expense, utility rate,
   billing config, สร้างห้องพัก) แล้วต้องเข้าหน้าอื่นได้ปกติทันทีโดยไม่ต้อง refresh พิเศษ (เช็ค cache
   invalidation ของ `onboarding-checklist:<workSpaceId>` tag ทำงานถูกหลัง `roomBatchCreateAction`)
