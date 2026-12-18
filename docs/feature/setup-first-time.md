# Feature: First-Time Setup Wizard (ตั้งค่าเริ่มต้นใช้งานครั้งแรก)

> สถานะ: **Implement เสร็จครบทุก phase (1-10) รวม step "Utility Setting" (5 steps, wizard step นี้กรอกค่าไฟ+
> ค่าน้ำพร้อมกันในฟอร์มเดียว) และปุ่ม "ย้อนกลับ" + step indicator dots — migration + prisma generate รันแล้ว,
> Quality Gates ผ่านหมด (lint, tsc, test 244)** — เหลือแค่ manual verify ผ่าน UI จริง

## บริบทปัจจุบัน

- ทั้ง 5 อย่างที่ต้องตั้งค่ามี module + form component พร้อมใช้อยู่แล้วทุกตัว ไม่ต้องสร้าง domain ใหม่เลย แค่ประกอบเป็น
  wizard:

  | ลำดับ | รายการที่ user ระบุ  | Domain / Action ที่มีอยู่แล้ว                                                              | Form component ที่มีอยู่แล้ว                        | หน้า settings เดิม                |
    |-----|------------------|----------------------------------------------------------------------------------|-----------------------------------------------|---------------------------------|
  | 1   | Room Service Profile (workspace-profile) | `server/workSpaces` — `workSpaceProfileUpdateAction`                             | ไม่มี component แยก — form ฝังอยู่ใน page โดยตรง (ดูด้านล่าง) | `/settings/information`         |
  | 2   | Payment method   | `server/billing` — `paymentMethodCreateAction`                                   | `components/payment-method/form.tsx` (`PaymentMethodForm`) | `/settings/payment-methods`     |
  | 3   | Common Expense   | `server/billing` — `commonExpenseCreateAction`                                   | `components/common-expense/form.tsx` (`CommonExpenseForm`) | `/settings/common-expenses`     |
  | 4   | Utility Setting (เพิ่มใหม่ — user แจ้งว่าตกไป) | `server/billing` — `utilitySettingCreateAction` (อัตราค่าไฟ/น้ำต่อหน่วย) | wizard ใช้ component ใหม่ `components/onboarding/utility-setting-setup-step.tsx` แยกจาก `components/utility-setting/form.tsx` เดิม (ดู Decision ข้อ 8) | `/settings/utility-rates`       |
  | 5   | Billing Cycle    | `server/billing` — `billingConfigCreateAction` (ในโค้ดเรียกว่า "ตั้งค่าใบแจ้งหนี้"/BillingConfig — cut-off day ฯลฯ) | `components/billing-config/form.tsx` (`BillingConfigForm`) | `/settings/billing-config`      |

  ลำดับ step 4 (Utility Setting) วางไว้ก่อน Billing Cycle (step 5) เพราะเป็นรายการ "ตั้งค่าที่ใช้คำนวณบิล"
  เหมือนกับ Common Expense — ส่วน Billing Cycle (cut-off day) เป็น step สุดท้ายที่ "เปิดใช้งานรอบบิล" จริง

- `PaymentMethodForm`, `CommonExpenseForm`, `BillingConfigForm` ทั้ง 3 ตัวมี shape เดียวกันอยู่แล้ว — รับ prop
  `{onSuccess, defaultValues?, mode}` และมีปุ่ม submit ของตัวเองในฟอร์ม ไม่ได้ห่อด้วย `Dialog` เอง (หน้า list
  เป็นคนห่อด้วย `FormDialog` อีกที) → เอาไปฝังเป็น step ใน wizard modal ได้ตรงๆ โดยไม่ต้องแก้ component เดิมเลย —
  `UtilitySettingForm` เดิม (shape เดียวกันนี้) **ไม่ได้เอามาใช้ใน wizard** อีกต่อไป (ดู Decision ข้อ 8)
- ส่วน "Room Service Profile" (step 1) ตอนนี้ฟอร์มยังฝังอยู่ใน `app/settings/information/page.tsx` ทั้งก้อน
  (ไม่ได้แยกเป็น component แบบ 3 อันข้างบน) → งานนี้ต้อง **extract ออกมาเป็น
  `../../components/workspace/profileForm.tsx`** (`WorkSpaceProfileForm`) ให้ shape เดียวกัน
  (`{onSuccess, defaultValues}`, ไม่มี `mode` เพราะ profile เป็น singleton แก้ได้อย่างเดียว ไม่มี add) แล้วให้ ทั้งหน้า
  `/settings/information` และ wizard step 1 เรียกใช้ component เดียวกัน — ไม่ทำซ้ำ logic upload logo (pattern จาก
  `ReplaceSlipDialog.tsx`)
- ไม่มี concept "first-time setup" / "onboarding" ในโค้ดหรือ Prisma schema มาก่อนเลย (grep แล้วไม่เจอ) — ต้องสร้างกลไก
  detect ใหม่ทั้งหมด
- ไม่มี shared dashboard layout — ทุกหน้า (`app/rooms/page.tsx`, `app/billing/page.tsx`,
  `app/settings/*/page.tsx` ฯลฯ) import `Sidebar` + `TopBar` เองทุกไฟล์ ไม่มี wrapper กลาง ยกเว้น
  `app/layout.tsx` (root layout) ที่เป็น ancestor เดียวที่ครอบทุก route จริง (รวม `/signin`, `/signup`,
  `/verify-email` ด้วย) — ปัจจุบัน mount แค่ `<Toaster/>` และ `<Analytics/>` แบบ global ที่นั่น
- `WorkSpaceProfileReadOrchestrator.execute()` (`workspace-profile-read/`) ดึงข้อมูลผ่าน
  `repository.findById()` แล้ว `toJSON()` ทั้งก้อนของ `WorkSpaceEntity` อยู่แล้ว — ถ้าเพิ่ม field ใหม่ใน entity
  จะติดมากับ response นี้อัตโนมัติโดยไม่ต้องแก้ orchestrator นี้เลย (แต่จะไม่ใช้ action นี้สำหรับ gate check
  เพราะมันมีการยิง `storageRepository.createSignedUrl()` ทุกครั้งด้วย — หนักเกินไปสำหรับ check
  ที่ต้องรันทุกครั้งที่เปลี่ยนหน้า ดู Decision ข้อ 3)
- Action รุ่นใหม่สุดในโปรเจกต์ (เช่น `slipUpdate.action.ts`) ใช้ helper `getAuthorizedActionContext(traceId)`
  แทนการเขียน `cookies()` + `getSupabaseServer()` + `authorizedHelper()` ซ้ำเอง — action ใหม่ในฟีเจอร์นี้จะ ใช้ helper
  ตัวนี้ ถ้า user ยังไม่ login/ไม่มี workspace มันจะ throw แล้วถูก `withTrace` ครอบเป็น
  `ResponseError` กลับไป ไม่ throw ทะลุไปที่ client — เข้ากับ pattern `isResponseError()` ที่ frontend ใช้
  เช็คอยู่แล้วพอดี (ไม่ต้องมี logic พิเศษแยกเช็ค "login หรือยัง" ที่ frontend)

## Decision

1. **Skip ได้ (confirmed โดย user)** — ไม่บังคับกรอกครบทั้ง 4 ขั้นตอนก่อนใช้งานแอปได้ ผู้ใช้กด "ข้าม"
   (skip) ได้ทั้งทีละ step และข้ามทั้ง wizard เลยก็ได้ ✅ เมื่อข้าม (ไม่ว่าจะข้ามทีละ step หรือข้ามทั้งหมด)
   ถือว่า "จบการตั้งค่าเริ่มต้น" ไปแล้ว **ไม่เด้งมาถามซ้ำอีกในการ login ครั้งถัดไป** — ยังกลับมาตั้งค่าทีหลังได้
   ตามปกติผ่านเมนู "ตั้งค่าระบบ" ในหน้า Settings เดิมทุกหน้า (ไม่ได้ลบ/แก้ 4 หน้านั้น)
2. **แสดงเป็น Modal wizard แบบ dismissible (confirmed โดย user)** ✅ ไม่ใช่หน้า `/setup` แยก เพราะ:
   ไม่ต้องเพิ่ม route/redirect logic หลัง signup, ปิด modal แล้วกลับมาเห็น dashboard เดิมได้ทันทีโดยไม่ต้อง navigate,
   และ implement ง่ายกว่าด้วย component เดิม (`Dialog` จาก shadcn)
3. **Detect ด้วย field ใหม่ `setupCompletedAt DateTime?` บน `WorkSpaces` model (confirmed โดย user)** ✅ ตาม pattern
   nullable timestamp ที่ใช้อยู่แล้วในโปรเจกต์ (`deletedAt`): `null` = ยังไม่เคยเห็น/ยังไม่เคย จบ wizard (จะโชว์ modal),
   มีค่า = จบแล้ว (ไม่ว่าจะกรอกครบหรือข้าม — ไม่แยก 2 สถานะนี้เพราะไม่มีที่ใช้ ต่อ ตาม YAGNI) ไม่ derive จากการเช็คว่ามี
   PaymentMethod/CommonExpense อยู่หรือยัง เพราะ user ลบข้อมูล ที่เคยตั้งไว้หมดในภายหลังได้ (เช่น ลบ payment method
   ทุกอันทิ้ง) ซึ่งจะทำให้ modal โผล่มาอีกทั้งที่ตั้งค่า เสร็จไปแล้วจริงๆ — ผิดเจตนา
    - Workspace เก่าที่มีอยู่แล้วก่อน migration นี้ (dev DB) จะได้ `setupCompletedAt = null` ทั้งหมดหลัง migrate (ไม่มี
      default) → จะเห็น modal นี้ตอน login ครั้งถัดไปทุก workspace ที่มีอยู่ — ไม่มีปัญหาเพราะ
      [[project_dev_supabase_no_real_data]] เป็น dev DB ไม่มีข้อมูลจริง กด skip ได้เลย
4. **Gate check เป็น action แยกเบาๆ ไม่ reuse `workSpaceProfileReadAction` (confirmed โดย user)** ✅ — เพิ่ม use-case
   ใหม่
   `workspace-setup-status-read` ที่คืนแค่ `{setupCompletedAt}` (ไม่ generate signed URL ของ logo) เพราะ action
   นี้จะถูกเรียกทุกครั้งที่โหลดหน้าแรกของแอป (mount ที่ root layout) ต่างจาก profile read ที่เรียก เฉพาะตอนเข้าหน้า
   `/settings/information`
5. **Mount gate ที่ `app/layout.tsx` (root layout) เป็น client component ใหม่ (confirmed โดย user)** ✅ แทนการเพิ่ม route
   guard/ middleware เพราะไม่มี shared dashboard layout ให้เกาะอยู่แล้ว (ดูบริบทด้านบน) — component นี้ยิง
   `workspaceSetupStatusReadAction()` ตอน mount, ถ้า `isResponseError(res)` (ยังไม่ login/ไม่มี workspace
   เช่นตอนอยู่หน้า `/signin`) ก็ไม่ render อะไรเลย เข้ากับ pattern fetch-on-flag + `isResponseError` เดิม ของโปรเจกต์
   ไม่ต้องเขียน auth-check แยกเอง
6. **ปุ่ม "ข้ามข้อนี้" แยกทีละ step (confirmed โดย user)** ✅ ตามที่เสนอไว้ใน Frontend #2 ด้านล่าง — ไม่ต้องแก้
   อะไรเพิ่มจากแผนเดิม
7. **มี reminder เตือนหลัง skip (confirmed โดย user)** ✅ — เพิ่ม **Setup Reminder Checklist** เป็นการ์ด/แบนเนอร์
   dismissible ที่หน้า dashboard หลัก (`app/page.tsx`) โชว์เฉพาะตอนที่ `setupCompletedAt` มีค่าแล้ว (ผ่าน wizard ไปแล้ว
   ไม่ว่าจะกรอกครบหรือข้าม) **และ** ยังมีอย่างน้อย 1 ใน 4 อย่าง (payment method / common expense / utility setting /
   billing config) ที่ยังไม่มีข้อมูลจริงอยู่เลย — เช็คจาก **ข้อมูลจริงที่มีอยู่** (เรียก list action ของแต่ละ domain
   ตรงๆ จาก frontend) ไม่ใช่ผูกกับ flag ที่ persist ไว้ตอน skip เพราะ:
    - ถ้า user กลับไปเพิ่ม payment method เองทีหลังผ่านหน้า Settings ปกติ (ไม่ผ่าน wizard) reminder ต้อง
      หายไปเองโดยไม่ต้องมี flag แยกให้ sync — เช็คจากข้อมูลจริงได้ผลลัพธ์นี้ฟรีอยู่แล้ว
    - ไม่ต้องเพิ่ม schema/state ใหม่สำหรับ "รู้ว่า step ไหนถูก skip ไปบ้าง" (ตัด scope ตาม YAGNI เหมือน Decision ข้อ 3
      ที่ตัดสินใจไปแล้วว่าไม่แยกสถานะ skip/complete)
    - ข้อเสีย (ยอมรับได้): banner จะไม่รู้ว่า user เคย "ตั้งใจ skip" step ไหนไปเจาะจง รู้แค่ "ยังไม่มีข้อมูล"
      เท่านั้น — ตรงกับสิ่งที่ user ต้องทำอยู่ดี (ไปตั้งค่าให้มีข้อมูล)
8. **Wizard step Utility Setting กรอกค่าไฟ+ค่าน้ำพร้อมกันในฟอร์มเดียว (confirmed โดย user — เลือก "wizard step only" จาก
   2 ตัวเลือกที่เสนอ)** ✅ สร้าง component ใหม่ `components/onboarding/utility-setting-setup-step.tsx`
   แทนการ reuse `UtilitySettingForm` เดิมตรงๆ **เฉพาะใน wizard เท่านั้น** — หน้า `/settings/utility-rates`
   (standalone) ยังใช้ `UtilitySettingForm` เดิมแบบเลือก type ทีละรายการเหมือนเดิมทุกอย่าง เพราะ:
    - ที่หน้า Settings ปกติ user อาจต้องการเพิ่ม/แก้แค่ type เดียว (เช่น มี ELECTRIC อยู่แล้ว อยากเพิ่มแค่ WATER,
      หรือลบแล้วเพิ่มใหม่แค่ type เดียว) — บังคับกรอกทั้งคู่ทุกครั้งจะเสียความยืดหยุ่นตรงนั้น
    - ในบริบท wizard ครั้งแรก แทบทุก workspace ต้องตั้งทั้งค่าไฟและค่าน้ำอยู่แล้ว การกรอกพร้อมกันในฟอร์มเดียว ลดจำนวนรอบ
      submit ในขั้นตอน onboarding ลงจาก 2 ครั้งเหลือ 1 ครั้ง
    - component ใหม่ยิง `utilitySettingCreateAction()` 2 ครั้งพร้อมกัน (`Promise.all`, type `ELECTRIC` +
      `WATER`) จาก field `electricUnitPrice`/`waterUnitPrice` ในฟอร์มเดียว — ไม่แตะ `UtilitySettingForm`/
      `UtilitySettingSchema`/action เดิมเลยแม้แต่น้อย (แค่เรียก action เดิมซ้ำ 2 ครั้งจาก UI ใหม่)

## แผนสุดท้าย

### Data Model — เพิ่มใน `prisma/schema/workspaces.prisma`

```prisma
model WorkSpaces {
  // ...fields เดิม...
  setupCompletedAt DateTime? // null = ยังไม่เคยจบ first-time setup wizard, มีค่า = จบแล้ว (กรอกครบหรือข้ามก็ได้)
}
```

### โครงสร้าง module ที่ต้องแก้/เพิ่ม

```
server/workSpaces/
├── di/workSpace.container.ts                                        [แก้: ประกอบ use-case ใหม่ 2 ตัว]
├── domain/
│   ├── entities/workSpace.entity.ts                                 [แก้: เพิ่ม field setupCompletedAt
│   │                                                                        + method completeSetup()]
│   └── errors/workSpace.error.ts                                    [แก้: เพิ่ม WorkSpaceSetupCompleteError]
├── applications/
│   ├── dto/workSpace.dto.ts                                         [แก้: เพิ่ม WorkSpaceSetupStatusProps]
│   ├── workspace-setup-status-read/                                 [ใหม่]
│   │   ├── workSpaceSetupStatusRead.orchestrator.ts
│   │   └── workSpaceSetupStatusRead.usecase.ts
│   └── workspace-setup-complete/                                    [ใหม่]
│       ├── workSpaceSetupComplete.orchestrator.ts
│       └── workSpaceSetupComplete.usecase.ts
└── infrastructure/actions/
    ├── workSpaceSetupStatusRead.action.ts                           [ใหม่]
    └── workSpaceSetupComplete.action.ts                             [ใหม่]
```

ไม่ต้องแก้ `IWorkSpaceRepository` เลย — ทั้ง 2 use-case ใหม่ reuse `findById()` และ `update()` ที่มีอยู่แล้ว (เหมือน
`workspace-profile-update` เดิม)

### Entity behavior (`WorkSpaceEntity`)

```ts
public get setupCompletedAt(): Date | null | undefined {
    return this.props.setupCompletedAt;
}

public completeSetup(): void {
    this.props.setupCompletedAt = new Date();
    this.props.updatedAt = new Date();
}
```

### Orchestrator flow

- **`WorkSpaceSetupStatusReadOrchestrator.execute(workSpaceId)`**: `repository.findById()` → ถ้าไม่เจอ throw
  `WorkSpaceNotFoundError` → return `{setupCompletedAt: workSpace.setupCompletedAt}`
- **`WorkSpaceSetupCompleteOrchestrator.execute(workSpaceId)`**: `repository.findById()` → ถ้าไม่เจอ throw
  `WorkSpaceNotFoundError` → `entity.completeSetup()` → `repository.update(entity)` → ถ้า fail throw
  `WorkSpaceSetupCompleteError` → return entity ที่อัปเดตแล้ว (สำหรับ audit log before/after)

### Error Codes ที่จะเพิ่ม

| Error Class                   | Code                            | Status |
|-------------------------------|---------------------------------|--------|
| `WorkSpaceSetupCompleteError` | `error.workSpace.setupComplete` | 500    |

(`WorkSpaceNotFoundError` ใช้ตัวที่มีอยู่แล้ว ไม่ต้องเพิ่มใหม่)

### Frontend

#### 1. Extract `../../components/workspace/profileForm.tsx` (`WorkSpaceProfileForm`)

- ย้าย logic ทั้งก้อนจาก `app/settings/information/page.tsx` (react-hook-form + zod +
  `workSpaceProfileUpdateAction` + upload logo ผ่าน `storageUploadAction`) มาเป็น component แยก รับ prop
  `{onSuccess, defaultValues}` ให้ shape ตรงกับ `PaymentMethodForm`/`CommonExpenseForm`/`BillingConfigForm`
- แก้ `app/settings/information/page.tsx` ให้เหลือแค่ fetch-on-flag (`workSpaceProfileReadAction`) + render
  `<WorkSpaceProfileForm defaultValues={data} onSuccess={...} />` — พฤติกรรมหน้านี้เดิมต้องเหมือนเดิม ทุกอย่าง (ไม่ใช่
  feature ใหม่ แค่ refactor เพื่อ reuse)

#### 2. `components/onboarding/first-time-setup-wizard.tsx` (`FirstTimeSetupWizard`)

- Modal (shadcn `Dialog`) แบบ stepper **5 steps**, prop `{open, onFinish}` (ไม่มี `onOpenChange` แยก — ทุกทาง ที่ dialog
  จะปิด ไม่ว่า overlay click/Esc/ปุ่ม X ก็ผูกเข้ากับ `handleFinish()` เส้นทางเดียวหมด ไม่ปล่อยให้ปิด เฉยๆ โดยไม่ persist
  `setupCompletedAt`)
- แต่ละ step render form component ที่มีอยู่แล้วตรงๆ:
    1. `<WorkSpaceProfileForm defaultValues={...} onSuccess={goNext} />` (ต้อง fetch profile ปัจจุบันมา prefill ก่อนเปิด
       step นี้ เพราะ record มีอยู่แล้วเสมอตั้งแต่ signup)
    2. `<PaymentMethodForm mode="add" onSuccess={goNext} />`
    3. `<CommonExpenseForm mode="add" onSuccess={goNext} />`
    4. `<UtilitySettingSetupStep onSuccess={goNext} />` (component ใหม่เฉพาะ wizard — กรอกค่าไฟ+ค่าน้ำ
       พร้อมกันในฟอร์มเดียว ดู Decision ข้อ 8 และ Frontend #6 ด้านล่าง — ไม่ใช่ `UtilitySettingForm` เดิม)
    5. `<BillingConfigForm mode="add" onSuccess={handleFinish} />`
- แต่ละ step มีปุ่ม "ข้ามข้อนี้" (เรียก `goNext()` ตรงๆ โดยไม่ submit ฟอร์ม — ถ้าเป็น step สุดท้ายจะเรียก
  `handleFinish()` แทน) และปุ่ม "ข้ามทั้งหมด" ที่มุม modal (เรียก `handleFinish()` ทันทีจาก step ไหนก็ได้)
- ปุ่ม "ย้อนกลับ" (`goPrev()`, disabled ตอน step แรก) อยู่ข้างปุ่ม "ข้ามข้อนี้" — ใช้ย้อนกลับไปแก้ step ก่อนหน้า
  ได้โดยไม่ต้องปิด modal ทิ้งทั้งหมด
- step indicator เป็นแถบจุด (dots) ใต้ `Progress` bar กดจุดไหนก็กระโดดไปที่ step นั้นได้ตรงๆ (`setStep(i)`) —
  ปลอดภัยเพราะทุก step เป็นฟอร์ม `mode="add"` อิสระจากกัน ไม่มี state ที่ต้อง validate ตามลำดับก่อน
- `handleFinish()` เรียก `workspaceSetupCompleteAction()` แล้ว `onFinish()` (ปิด modal) — เรียก action นี้
  ทั้งกรณีกรอกครบและกรณีกด "ข้ามทั้งหมด" (ตาม Decision ข้อ 1)

#### 3. `components/onboarding/first-time-setup-gate.tsx` (`FirstTimeSetupGate`)

- Client component ไม่ render UI เองนอกจาก wizard (ไม่มี footprint ถ้าไม่ต้องโชว์)
- `useEffect` ตอน mount: เรียก `workspaceSetupStatusReadAction()` → ถ้า `isResponseError(res)` return เฉยๆ (ไม่ login) →
  ถ้า `res.setupCompletedAt` เป็น `null` → `setOpen(true)`
- Render `<FirstTimeSetupWizard open={open} onFinish={() => setOpen(false)} />` (ไม่ render อะไรเลยถ้า
  `open` เป็น `false` — คืน `null`)

#### 4. `app/layout.tsx`

- เพิ่ม `<FirstTimeSetupGate />` เป็น sibling ของ `{children}` ข้าง `<Toaster/>` (mount ครั้งเดียว ครอบทุก route เหมือน
  `Toaster`/`Analytics`)

#### 5. `components/onboarding/setup-reminder-checklist.tsx` (`SetupReminderChecklist`)

- Client component, mount ที่ `app/page.tsx` (หน้า dashboard หลัก) เหนือเนื้อหาเดิม
- fetch-on-flag ตอน mount ยิงพร้อมกัน (ไม่ต้องรอทีละอัน):
    - `workspaceSetupStatusReadAction()` → ถ้า `isResponseError` หรือ `setupCompletedAt` เป็น `null` (ยัง ไม่ผ่าน wizard
      เลย — กรณีนี้ gate จะโชว์ modal อยู่แล้ว) → ไม่ render banner นี้เลย
    - `paymentMethodListAction({skip:0, take:1})`, `commonExpenseListAction({skip:0, take:1})`,
      `utilitySettingListAction({skip:0, take:1})`, `billingConfigListAction({skip:0, take:1})` → เอาแค่
      `total` ของแต่ละอันมาเช็ค `> 0`
- ถ้าทั้ง 4 อย่างมีข้อมูลครบแล้ว (`total > 0` ทุกตัว) → ไม่ render banner เลย (ถือว่าตั้งค่าครบจริงแล้ว)
- ถ้ายังขาดอย่างน้อย 1 อย่าง → render การ์ด checklist แสดงรายการที่ยังไม่มีข้อมูล พร้อมลิงก์ไปหน้า Settings
  ที่เกี่ยวข้องตรงๆ (`/settings/payment-methods`, `/settings/common-expenses`, `/settings/utility-rates`,
  `/settings/billing-config`) และปุ่มปิด (×) เพื่อซ่อนไว้ก่อน — การซ่อนเป็นแค่ local state ในหน้านั้น (ไม่ persist ข้าม
  session/reload) เพราะยังไม่มี requirement ต้องจำการปิดข้ามอุปกรณ์/ข้ามวัน — ถ้าต้องการจำ ถาวรให้แจ้งเพิ่มทีหลัง
- ไม่รวม "Room Service Profile" ในเช็คลิสต์นี้ เพราะ record มีอยู่แล้วเสมอตั้งแต่ signup (มีอย่างน้อย `name`)
  ไม่มีเกณฑ์ชัดเจนว่า "กรอกครบ" คือแค่ไหน (address/mobile ว่างได้ตามปกติ) — ถ้าต้องการรวม step นี้ด้วยเสนอ เกณฑ์แยกให้
  confirm ก่อน (เช่น เช็คว่า `address` หรือ `mobile` มีค่าอย่างน้อย 1 อย่าง)

#### 6. `components/onboarding/utility-setting-setup-step.tsx` (`UtilitySettingSetupStep`)

- Component ใหม่ **เฉพาะใช้ใน wizard** (ไม่ใช่ variant ของ `UtilitySettingForm` เดิม, ไม่มี `mode`/
  `defaultValues` prop เพราะใช้แค่ตอน "add ครั้งแรก" เท่านั้น) รับ prop `{onSuccess}` อย่างเดียว
- ฟอร์มเดียวมี 2 field: `electricUnitPrice`, `waterUnitPrice` (ทั้งคู่ validate ด้วย schema เดียวกับ
  `UtilitySettingSchema.unitPrice` เดิม คือ `min(1)` ผ่าน `z.coerce.number()`) ไม่มี field `type`/`isActive`
  ให้เลือกเหมือนฟอร์มเดิม เพราะ hardcode สร้างทั้ง 2 type พร้อมกันเสมอ (`isActive: true` เสมอ)
- Submit ครั้งเดียวยิง `utilitySettingCreateAction()` **2 ครั้งพร้อมกันผ่าน `Promise.all`** — ครั้งแรก
  `{type: 'ELECTRIC', unitPrice: electricUnitPrice, isActive: true}`, ครั้งที่สอง
  `{type: 'WATER', unitPrice: waterUnitPrice, isActive: true}` — ถ้าอันใดอันหนึ่ง error ให้ return
  `ResponseError` นั้นออกไปให้ `useFormAction` แสดง toast (เช็คอันแรกที่ error ก่อน ไม่ต้อง aggregate หลาย error
  พร้อมกันเพราะเป็น edge case ที่ไม่คุ้มความซับซ้อนเพิ่ม)
- ใช้ action `utilitySettingCreateAction` ตัวเดิมเป๊ะๆ (ไม่แก้ DTO/schema/action ของ `utility-setting`
  domain เลยแม้แต่บรรทัดเดียว) — เป็นแค่ UI ใหม่ที่เรียก use-case เดิมซ้ำสองรอบ

## Task Breakdown

### 1. Prisma Schema ✅

- [x] เพิ่ม `setupCompletedAt DateTime?` ใน `WorkSpaces` model (`prisma/schema/workspaces.prisma`)
- [x] `make migrate-dev name=add-workspace-setup-completed-at` (migration
  `20260708075126_add_workspace_setup_completed_at` applied สำเร็จ)
- [x] `make prisma-generate`
- [x] Quality Gates check (lint ผ่าน, `tsc --noEmit` ผ่าน 0 error, `pnpm build` ผ่าน, test 244 ผ่านหมด)

### 2. Domain Layer ✅

- [x] แก้ `WorkSpaceEntity`: เพิ่ม field `setupCompletedAt` + getter + method `completeSetup()`
- [x] เพิ่ม `WorkSpaceSetupCompleteError` ใน `domain/errors/workSpace.error.ts` (+ เพิ่ม i18n key
  `error.workSpace.setupComplete` ใน `messages/key/error/workSpaces.ts` และคำแปลไทยใน
  `messages/locales/th/error/workSpaces.ts`)
- [x] Quality Gates check

### 3. Application Layer + DTO ✅

- [x] สร้าง `workspace-setup-status-read/` (orchestrator + usecase)
- [x] สร้าง `workspace-setup-complete/` (orchestrator + usecase)
- [x] Unit test: `workSpaceSetupComplete.orchestrator.spec.ts` — 3 cases (not-found, update-fail, success)
  ผ่านทั้งหมด
- [x] Quality Gates check

### 4. Infrastructure Layer ✅

- [x] แก้ `di/workSpace.container.ts` ประกอบ use-case ใหม่ทั้ง 2 ตัว
- [x] สร้าง `infrastructure/actions/workSpaceSetupStatusRead.action.ts`
- [x] สร้าง `infrastructure/actions/workSpaceSetupComplete.action.ts` (ไม่ได้ `revalidatePath` เพราะไม่มี list page
  ที่แสดงค่านี้ — ใช้ `getAuthorizedActionContext` ตาม convention ล่าสุดของโปรเจกต์)
- [x] Quality Gates check

### 5. Frontend — Refactor ✅

- [x] Extract `../../components/workspace/profileForm.tsx` (`WorkSpaceProfileForm`) จาก
  `app/settings/information/page.tsx`
- [x] แก้ `app/settings/information/page.tsx` ให้เรียกใช้ component ใหม่แทน (พฤติกรรมเดิมไม่เปลี่ยน)
- [ ] Component test: `WorkSpaceProfileForm.spec.tsx` — ยังไม่ได้เพิ่ม (ของเดิมก็ไม่มี component test สำหรับ
  หน้านี้มาก่อน ไม่ใช่ regression จากงานนี้)
- [x] Quality Gates check

### 6. Frontend — Wizard ✅

- [x] สร้าง `components/onboarding/first-time-setup-wizard.tsx` (**5 steps** ตามลำดับ — เพิ่ม Utility Setting เป็น step
  4, Billing Cycle เลื่อนเป็น step 5 — ปุ่มข้ามทีละ step + ข้ามทั้งหมด — รวมถึง overlay click/Esc/ปุ่ม X ก็ถือเป็น
  "ข้ามทั้งหมด" เหมือนกันหมด เพื่อให้ทุกทาง dismiss จบด้วยการ mark
  `setupCompletedAt` เสมอ)
- [x] สร้าง `components/onboarding/first-time-setup-gate.tsx`
- [x] แก้ `app/layout.tsx` mount `<FirstTimeSetupGate />`
- [ ] Manual verify: signup workspace ใหม่ → เห็น modal 5 steps → ทดสอบทั้ง 2 เส้นทาง (กรอกครบ / กด
  "ข้ามทั้งหมด") → login รอบถัดไปต้องไม่เห็น modal อีก → เข้า `/settings/information` ฯลฯ ต้องยังใช้งานได้ ปกติ —
  migration/generate รันแล้ว พร้อม verify ผ่าน UI จริงได้
- [x] Quality Gates check (lint, `tsc --noEmit`, `pnpm build`, test 244 ผ่านหมดทุกตัว)

### 7. Frontend — Reminder Checklist ✅

- [x] สร้าง `components/onboarding/setup-reminder-checklist.tsx` (เช็ค 4 อย่าง: payment method / common expense /
  utility setting / billing config)
- [x] แก้ `app/page.tsx` mount `<SetupReminderChecklist />` เหนือเนื้อหาเดิมของ dashboard
- [ ] Manual verify: skip บาง step ใน wizard → เห็น checklist เตือนเฉพาะ step ที่ขาด → ไปตั้งค่าให้ครบผ่าน หน้า Settings
  ปกติ (ไม่ผ่าน wizard) → checklist ต้องหายไปเองโดยไม่ต้อง refresh flag ใดๆ เพิ่ม → กดปิด (×)
  แล้ว reload หน้า → checklist กลับมาแสดงใหม่ได้ (เพราะ dismiss เป็น local state ไม่ persist ตาม Decision ข้อ 7)
- [x] Quality Gates check (lint, tests ผ่าน)

### 8. เพิ่ม Utility Setting เป็น step ที่ 4 (แก้ตาม feedback ของ user) ✅

- [x] แก้ `components/onboarding/first-time-setup-wizard.tsx`: เพิ่ม `steps` entry ที่ 4 ("ค่าสาธารณูปโภค" / ไอคอน
  `Zap`), เพิ่ม step component (ตอนแรกใช้ `UtilitySettingForm mode="add"` เดิม — ภายหลังเปลี่ยนเป็น
  `UtilitySettingSetupStep` ใหม่ตาม task 10), เลื่อน `BillingConfigForm` เป็น step ที่ 5 (index 4)
- [x] แก้ `components/onboarding/setup-reminder-checklist.tsx`: เพิ่มเช็ค
  `utilitySettingListAction({skip:0, take:1})` และ item ลิงก์ไป `/settings/utility-rates`
- [x] Quality Gates check (lint ผ่าน, `tsc --noEmit` ผ่าน 0 error, test 244 ผ่านหมด)
- [ ] Manual verify ยังไม่ทำ (รอ verify รวมกับ task 6/7 ด้านบน — ตอนนี้เป็น 5 steps แล้ว)

### 9. เพิ่มปุ่มย้อนกลับ + step indicator dots (แก้ตาม feedback ของ user) ✅

- [x] แก้ `components/onboarding/first-time-setup-wizard.tsx`: เพิ่ม `goPrev()`, ปุ่ม "ย้อนกลับ" (disabled ตอน step แรก)
  วางข้างปุ่ม "ข้ามข้อนี้"
- [x] เพิ่มแถบ step indicator dots ใต้ `Progress` bar — กดจุดไหนกระโดดไป step นั้นได้ตรงๆ ผ่าน `setStep(i)`
- [x] Quality Gates check (lint ผ่าน, `tsc --noEmit` ผ่าน 0 error, test 244 ผ่านหมด)
- [ ] Manual verify: กดย้อนกลับจาก step 3 ไป step 1 แล้วข้อมูลที่กรอกไว้ใน step 1 (ถ้ายังไม่ submit) หายได้ตาม
  ปกติของฟอร์ม (เพราะ mount ใหม่ทุกครั้งที่ step เปลี่ยน ไม่มี state คงค้าง) — ถือว่าเป็นพฤติกรรมที่ยอมรับได้ เพราะแต่ละ
  step เป็นฟอร์ม "add" อิสระ ถ้า user ย้อนไปแก้ต้องกรอกใหม่ (ไม่ใช่ bug)

### 10. Utility Setting step กรอกค่าไฟ+ค่าน้ำพร้อมกัน (แก้ตาม feedback ของ user) ✅

- [x] ถาม user ว่าต้องการให้เปลี่ยนแค่ใน wizard หรือเปลี่ยน `UtilitySettingForm` เดิมทั้งหมด — user เลือก
  "wizard step only" (ดู Decision ข้อ 8)
- [x] สร้าง `components/onboarding/utility-setting-setup-step.tsx` (`UtilitySettingSetupStep`) — ฟอร์มใหม่ 2 field
  (`electricUnitPrice`, `waterUnitPrice`) ยิง `utilitySettingCreateAction()` 2 ครั้งพร้อมกันผ่าน
  `Promise.all` ไม่แตะ `UtilitySettingForm`/DTO/action เดิมของ `utility-setting` domain เลย
- [x] แก้ `components/onboarding/first-time-setup-wizard.tsx`: step 4 เปลี่ยนจาก
  `<UtilitySettingForm mode="add" .../>` เป็น `<UtilitySettingSetupStep onSuccess={handleStepSuccess} />`
- [x] Quality Gates check (lint ผ่าน, `tsc --noEmit` ผ่าน 0 error, test 244 ผ่านหมด)
- [ ] Manual verify: กรอกค่าไฟ+ค่าน้ำในฟอร์มเดียวแล้วกด submit ครั้งเดียว → ต้องเห็น 2 record (ELECTRIC, WATER)
  ที่หน้า `/settings/utility-rates` → หน้านั้นยังใช้ `UtilitySettingForm` เดิมแบบเลือก type ทีละอันได้ปกติ
  ไม่กระทบจากงานนี้

## หมายเหตุ — สมมติฐานเล็กๆ ที่ยังไม่ได้ถาม (ปรับได้ระหว่าง implement)

- Reminder checklist ไม่รวมเช็ค "Room Service Profile" (เหตุผลดู Frontend #5 ด้านบน) — ถ้าต้องการรวมด้วย
  แจ้งเกณฑ์ที่ต้องการมาได้
- การปิด (×) reminder checklist เป็น local state ไม่ persist (หายไปเมื่อ reload หน้า) — ถ้าต้องการให้จำการปิด ไว้ข้าม
  session ต้องเพิ่ม localStorage หรือ field ใหม่ ซึ่งยังไม่ได้ทำในแผนนี้
