# Feature: Product Tour (ทัวร์แนะนำการใช้งาน)

> สถานะ: **✅ Implemented** — Backend (field + entity + use-cases + actions + DI) และ Frontend
> (`components/tour/*`, mount ที่ root layout, `data-tour` anchors ทั้ง 4 หน้า, ปุ่ม replay ใน TopBar) เสร็จ
> ครบ, Business rule tests ผ่านหมด (`pnpm lint` / `pnpm test` เขียว) — เหลือ `make prisma-generate` (หลัง
> user รัน `migrate-dev` เอง ตาม [[feedback_prisma_migration_commands]]) แล้วค่อย manual verify ผ่าน UI จริง

## บริบท/ปัญหา

- ตอนนี้โปรเจกต์ไม่มี concept "product tour" เลย (grep ทั้ง repo ไม่เจอ `tour`/`joyride`/`driver.js`/`shepherd`/`intro.js`)
- มี onboarding อยู่แล้ว 2 กลไกใน `components/onboarding/` ที่ทำหน้าที่คนละอย่างกับ tour:
  - `first-time-setup-gate.tsx` + `first-time-setup-wizard.tsx` — บังคับ/ชวนกรอก **ข้อมูลตั้งค่า** (payment
    method, common expense, utility rate, billing cycle) ผ่าน modal wizard, gate ด้วย
    `WorkSpaces.setupCompletedAt`
  - `setup-reminder-checklist.tsx` — การ์ดเตือนบนหน้า dashboard ถ้ายังตั้งค่าไม่ครบ
  - สอง component นี้จัดการ **"ข้อมูลที่ต้องกรอก"** ส่วน tour ที่จะสร้างใหม่จัดการ **"อธิบาย UI ว่าอะไรอยู่ตรงไหน"**
    — คนละหน้าที่กัน ไม่ทับซ้อน ไม่ต้องแก้ 2 ไฟล์นี้
- Root layout (`app/layout.tsx`) เป็น ancestor เดียวที่ครอบทุกหน้า (รวม `/signin` ด้วย) และ **ไม่ remount ข้าม
  client-side navigation** ใน App Router — เหมาะเป็นจุด mount ของ tour provider ที่ต้อง maintain step state
  ข้ามหลายหน้า (`components/onboarding/first-time-setup-gate.tsx` ใช้ pattern เดียวกันอยู่แล้วสำหรับ gate)
- Pattern `setupCompletedAt DateTime?` บน `WorkSpaces` (nullable timestamp, `null` = ยังไม่จบ, มีค่า = จบแล้ว
  ไม่ว่าจะกรอกครบหรือข้าม) เป็น pattern ที่ยืนยันแล้วจาก user ตอนทำ setup wizard
  (`docs/feature/setup-first-time.md` Decision #3) — ใช้ field คู่กันชื่อ `tourCompletedAt` แบบเดียวกันเป๊ะ
  สำหรับ track ว่า workspace นี้ผ่าน/ข้าม tour ไปแล้วหรือยัง
- ผลจาก `AskUserQuestion` ที่ confirm กับ user แล้ว:
  1. **Scope**: full-app แบบ per-page (dashboard + rooms + billing + meter-record)
  2. **Implementation**: custom lightweight spotlight+tooltip component ด้วย Radix/Tailwind ที่มีอยู่แล้ว
     ไม่เพิ่ม dependency ใหม่ (ไม่ใช้ react-joyride/driver.js)
  3. **Trigger/persistence**: auto-start ครั้งเดียวต่อ workspace (persist ฝั่ง server แบบเดียวกับ
     `setupCompletedAt`) + ปุ่ม "เริ่มทัวร์ใหม่" ให้ replay ได้ตลอด

## แนวทางแก้ไข

### Backend — `server/workSpaces` (เพิ่ม field คู่กับ `setupCompletedAt`)

1. **Prisma schema** (`prisma/schema/workspaces.prisma`) — เพิ่ม
   `tourCompletedAt DateTime? // null = ยังไม่เคยจบ/ข้าม product tour, มีค่า = จบแล้ว` ต่อจาก
   `setupCompletedAt` (ตาม [[project_dev_supabase_no_real_data]] เป็น dev DB ไม่มีข้อมูลจริง ไม่ต้องมี
   default/backfill พิเศษ)
2. **`WorkSpaceEntity`** — เพิ่ม `tourCompletedAt?: Date | null` ใน `WorkSpaceProps`, default เป็น `null` ใน
   constructor (เหมือน `setupCompletedAt`), getter `get tourCompletedAt()`, และ domain behavior ใหม่
   `completeTour(): void` (มิเรอร์ `completeSetup()` เป๊ะ — set `tourCompletedAt = new Date()` +
   `updatedAt = new Date()`)
3. **`IWorkSpaceRepository`** — ไม่ต้องแก้ interface (reuse `findById`/`update` เดิม เหมือน setup-complete)
4. **`WorkSpacePrismaRepository`** — เพิ่ม `tourCompletedAt` ใน `toDomain()` และ `toPersistence()` (mapping
   ตรงๆ เหมือน `setupCompletedAt` ทั้งสองจุด)
5. **DTO** (`applications/dto/workSpace.dto.ts`) — เพิ่ม
   `export interface WorkSpaceTourStatusProps { tourCompletedAt: Date | null }`
6. **Domain Error** (`domain/errors/workSpace.error.ts`) — เพิ่ม
   `WorkSpaceTourCompleteError extends DomainError` (`code: 'error.workSpace.tourComplete'`,
   `statusCode: 500`) มิเรอร์ `WorkSpaceSetupCompleteError`
7. **Use-case ใหม่ 2 ตัว** (มิเรอร์ `workspace-setup-status-read` และ `workspace-setup-complete` ทุก
   บรรทัด แค่เปลี่ยนชื่อ/field):
   - `applications/workspace-tour-status-read/` → `WorkSpaceTourStatusReadOrchestrator.execute(workSpaceId)`
     คืน `{tourCompletedAt}` (ไม่ generate signed URL ไม่มี query หนัก — เรียกได้ทุกครั้งที่ mount)
   - `applications/workspace-tour-complete/` → `WorkSpaceTourCompleteOrchestrator.execute(workSpaceId)`:
     หา workspace, throw `WorkSpaceNotFoundError` ถ้าไม่เจอ, เรียก `workSpace.completeTour()`, persist,
     throw `WorkSpaceTourCompleteError` ถ้า `update()` คืน `null`
   - ทั้งคู่มี `.usecase.ts` ห่อ audit log (`action: 'WorkSpaceTourStatusRead'` / `'WorkSpaceTourComplete'`,
     `domain: ErrorDomain.WORKSPACE`) เหมือน setup counterpart ทุกอย่าง
8. **Server Actions** — `workSpaceTourStatusRead.action.ts`, `workSpaceTourComplete.action.ts` มิเรอร์
   `workSpaceSetupStatusRead.action.ts` / `workSpaceSetupComplete.action.ts` เป๊ะ (ใช้
   `getAuthorizedActionContext`, ไม่ต้อง `revalidatePath` เพราะไม่มีหน้าไหน list ข้อมูลนี้)
9. **DI Container** (`di/workSpace.container.ts`) — ประกอบ orchestrator/usecase ใหม่ 2 ตัว เพิ่มเข้า return
   object (`workSpaceTourStatusReadUseCase`, `workSpaceTourCompleteUseCase`)

> ไม่แตะ Cross-Domain DI / Public Service เลย — ทุกอย่างอยู่ภายใน `server/workSpaces` domain เดียว

### Frontend — `components/tour/` (component ใหม่ทั้งหมด)

1. **`tour-steps.ts`** — array ของ step config แบบ static (ไม่ผูก React):
   ```ts
   export interface TourStep {
       id: string;
       page: string;            // route ที่ต้อง navigate ไปก่อนโชว์ step นี้
       selector: string;        // ค่า data-tour ของ target element
       title: string;
       description: string;
       placement: "top" | "bottom" | "left" | "right";
   }
   export const tourSteps: TourStep[] = [ /* 8 steps ตามลำดับด้านล่าง */ ];
   ```
   ลำดับ 8 steps (route เปลี่ยนเฉพาะตอนจำเป็น เพื่อลด page navigation):
   | # | page | selector | เนื้อหาอธิบาย |
   |---|------|----------|--------------|
   | 1 | `/` | `nav-sidebar` | ภาพรวมเมนูหลัก (sidebar `<nav>`) |
   | 2 | `/` | `dashboard-stats` | สรุปสถิติหอพัก (StatsCards) |
   | 3 | `/` | `dashboard-room-status` | ตารางสถานะห้องล่าสุด (RoomStatusTable) |
   | 4 | `/rooms` | `rooms-add-button` | ปุ่มเพิ่มห้องใหม่ |
   | 5 | `/rooms` | `rooms-stats` | สถิติ/รายการห้องพักทั้งหมด |
   | 6 | `/billing` | `billing-header` | จุดเริ่มสร้างรอบบิล/ออกใบแจ้งหนี้ |
   | 7 | `/meter-record` | `meter-header` | บันทึกเลขมิเตอร์ก่อนออกบิลทุกรอบ |
   | 8 | `/meter-record` | `nav-settings` | ชี้กลับไปที่เมนู "ตั้งค่าระบบ" ใน sidebar (element เดิมจาก step 1,
   |   |   |   | ไม่ต้อง navigate ไปหน้า settings จริง) |

2. **`tour-reducer.ts`** — pure function แยกจาก React (เทียบเท่า Domain Service — ไม่มี dependency, unit
   test ตรงๆ ได้โดยไม่ต้อง render):
   ```ts
   export type TourState = { active: boolean; stepIndex: number };
   export type TourAction =
       | { type: "START" }
       | { type: "NEXT" }
       | { type: "PREV" }
       | { type: "SKIP" }
       | { type: "FINISH" };
   export function tourReducer(state: TourState, action: TourAction, totalSteps: number): TourState;
   ```
   Business rules ที่ reducer นี้ต้อง encode (ดูหัวข้อ Tests ด้านล่าง): `PREV` ที่ step 0 เป็น no-op, `NEXT`
   ที่ step สุดท้ายเทียบเท่า `FINISH` (active → false), `SKIP`/`FINISH` เซ็ต `active: false` เสมอ

3. **`tour-provider.tsx`** (`'use client'`) — Context ห่อ `tourReducer` + side effects:
   - `startTour()`, `nextStep()`, `prevStep()`, `skipTour()`, ปล่อย `state: {active, stepIndex}` และ
     `currentStep: TourStep | null` ผ่าน `useTour()` hook
   - เมื่อ `currentStep.page !== pathname` → `router.push(currentStep.page)` อัตโนมัติ (ใช้ `usePathname` +
     `useRouter` จาก `next/navigation` เหมือน `first-time-setup-gate.tsx`)
   - persist `stepIndex` ลง `localStorage` (key `dorm.tour.progress`) เฉพาะตอน `active === true` — กัน
     progress หายถ้า user refresh หน้ากลางทัวร์ (root layout ไม่ remount ตอน navigate ปกติอยู่แล้ว แต่ hard
     refresh จะรีเซ็ต React state); เคลียร์ localStorage ทันทีที่ `active` กลายเป็น `false`
   - เมื่อ action เป็น `SKIP` หรือ `FINISH` (ครบ step สุดท้ายผ่าน `NEXT`) → เรียก
     `workSpaceTourCompleteAction()` ครั้งเดียว (guard ด้วย ref กันเรียกซ้ำ) — สอดคล้องกับ semantics เดิมของ
     setup wizard ที่ "ข้าม = จบ ไม่เด้งมาถามซ้ำ" (`docs/feature/setup-first-time.md` Decision #1)
   - render `<TourOverlay/>` ลูกของ provider เมื่อ `state.active`

4. **`tour-overlay.tsx`** — spotlight + tooltip:
   - หา target DOM node ด้วย `document.querySelector(\`[data-tour="${currentStep.selector}"]\`)`, poll ด้วย
     `requestAnimationFrame` loop (timeout ~2s) รอ element mount หลัง navigate หน้าใหม่ — ถ้าไม่เจอในเวลาที่
     กำหนด ให้ auto `nextStep()` ข้าม step นั้นไปเงียบๆ (กัน tour ค้างถ้า selector หลุด/element ไม่ render
     เช่น mobile breakpoint ที่ sidebar ถูกซ่อน)
   - คำนวณตำแหน่งด้วย `getBoundingClientRect()`, ผูก `resize`/`scroll` listener เพื่อ reposition, ใช้
     backdrop เต็มจอ (`fixed inset-0 bg-foreground/50`) + cutout ด้วย `box-shadow` spotlight technique
     (ไม่ต้องพึ่ง `clip-path` ยุ่งยาก) รอบ target rect
   - Tooltip เป็น `Card` เดิมจาก `@/components/ui/card` วางข้าง target ตาม `placement`, มี step counter
     (`"3 / 8"`), ปุ่ม "ย้อนกลับ" (`Button variant="outline"`, disabled ที่ step 0), "ถัดไป"/"เสร็จสิ้น"
     (`Button`), และ "ข้ามทัวร์นี้" (`Button variant="ghost"`)

5. **Mount ที่ `app/layout.tsx`** — ห่อ `{children}` ด้วย `<TourProvider>` (อยู่ระดับเดียวกับ
   `<FirstTimeSetupGate/>`, mount นอก wizard gate)

6. **Auto-start** — component เล็ก `tour-auto-start.tsx` (client, mount อยู่ใน `TourProvider` หรือ
   `app/page.tsx`): เรียก `workSpaceSetupStatusReadAction()` + `workSpaceTourStatusReadAction()` พร้อมกัน
   ตอน mount ที่ pathname `/`, ถ้า `setupCompletedAt !== null && tourCompletedAt === null` และ tour ยังไม่
   `active` → `startTour()` (รอ setup wizard จบก่อนเสมอ กันโชว์ทับกัน — ตรงกับ requirement "auto-start
   หลัง setup wizard")

7. **ปุ่ม replay** — เพิ่ม `DropdownMenuItem` "เริ่มทัวร์แนะนำการใช้งาน" ใน user menu ของ
   `components/dashboard/top-bar.tsx` (ต่อจาก "ตั้งค่าโปรไฟล์") เรียก `startTour()` จาก `useTour()` — ถ้า
   pathname ปัจจุบันไม่ใช่ `/` ให้ `router.push("/")` ก่อน แล้วให้ auto page-navigation ของ provider
   (`page !== pathname`) พาไปหน้าถัดๆ ไปเองตาม step

8. **`data-tour` attributes ที่ต้องเพิ่ม** (ไม่กระทบ logic เดิม แค่เพิ่ม attribute):
   - `components/dashboard/sidebar.tsx`: `<nav>` → `data-tour="nav-sidebar"`; nav item "ตั้งค่าระบบ" →
     `data-tour="nav-settings"` (เพิ่ม field `tourId?: string` ใน `NavItem` type, set เฉพาะ 2 รายการนี้)
   - `app/page.tsx`: wrapper รอบ `<StatsCards/>` → `data-tour="dashboard-stats"`; wrapper รอบ
     `<RoomStatusTable/>` → `data-tour="dashboard-room-status"`
   - `app/rooms/page.tsx`: ปุ่ม "เพิ่มห้องใหม่ (บรรทัด 303)" → `data-tour="rooms-add-button"`; wrapper
     "Quick Stats" (บรรทัด 313) → `data-tour="rooms-stats"`
   - `app/billing/page.tsx`: wrapper `<h1>สร้างรอบบิล</h1>` (บรรทัด 536) → `data-tour="billing-header"`
     (เลือก header แทนปุ่ม "สร้าง Invoice" เพราะปุ่มนั้น conditional render ตาม `shouldShowGenerateBar` — ถ้า
     ไม่มีห้องที่ eligible ปุ่มจะไม่โชว์ ทำให้ selector หา element ไม่เจอ header จึงเป็น anchor ที่ reliable
     กว่า)
   - `app/meter-record/page.tsx`: wrapper header (บรรทัด 261-266) → `data-tour="meter-header"`

### ทำไมไม่ใช้ Cross-Domain DI / Domain Event

Tour เป็นความสามารถของ frontend ล้วนๆ ที่อ่าน/เขียนแค่ field เดียวบน `WorkSpaces` — ไม่มี domain อื่นต้อง
subscribe รับรู้ ไม่มี side-effect ข้าม domain จึงไม่เข้าเกณฑ์ทั้ง Cross-Domain DI Contract และ Domain Event
ตามตารางเกณฑ์ใน CLAUDE.md — เพิ่ม use-case ธรรมดาภายใน `server/workSpaces` พอ

## Tests

### Business rule tests

Rule A — **`WorkSpaceEntity.completeTour()`**: เซ็ต `tourCompletedAt` เป็น `Date` และอัปเดต `updatedAt`
- `it('marks tourCompletedAt with current date when completeTour() is called')`

Rule B — **`WorkSpaceTourCompleteOrchestrator`**: จบ tour ได้ก็ต่อเมื่อ workspace มีอยู่จริง และต้อง throw
ไม่ silent-fail ถ้า persist ไม่สำเร็จ
- `it('throws WorkSpaceNotFoundError when the workspace does not exist')`
- `it('throws WorkSpaceTourCompleteError when repository.update returns null')`
- `it('marks tourCompletedAt and persists it on success')`

Rule C — **`WorkSpaceTourStatusReadOrchestrator`**: อ่านสถานะตรงตาม field จริงเสมอ ไม่ derive จากที่อื่น
- `it('returns tourCompletedAt: null for a workspace that has not completed the tour')`
- `it('returns the persisted tourCompletedAt date once the tour is completed')`

Rule D — **`tourReducer`** (pure state machine ที่ควบคุมว่า tour ทำงานถูกลำดับหรือไม่):
- `it('SKIP always sets active to false regardless of current step')`
- `it('FINISH always sets active to false')`
- `it('NEXT past the last step behaves the same as FINISH (active becomes false)')`
- `it('PREV at step 0 is a no-op (stepIndex stays 0, active stays true)')`
- `it('NEXT before the last step only increments stepIndex, active stays true')`

Rule E — **auto-start gating** (unit test ฟังก์ชัน pure ที่ตัดสินใจว่าควร auto-start หรือไม่ แยกออกจาก
component เพื่อ test ได้โดยไม่ต้อง render, เช่น `shouldAutoStartTour(setupCompletedAt, tourCompletedAt, isTourActive)`):
- `it('does not auto-start while the first-time setup wizard has not been completed yet')`
- `it('does not auto-start when the tour was already completed before')`
- `it('does not auto-start when a tour is already active (avoid double-start)')`
- `it('auto-starts once setup is completed and the tour has never been completed')`

### Wiring/plumbing tests

- `WorkSpaceTourCompleteUseCase` / `WorkSpaceTourStatusReadUseCase`: mock orchestrator, ตรวจว่า error
  ถูก re-throw หลัง log (มิเรอร์ pattern ทดสอบ usecase เดิมของ domain นี้)
- `WorkSpacePrismaRepository`: ตรวจว่า `tourCompletedAt` map ทั้งสองทิศทางถูกต้อง (ต่อ integration test
  เดิมถ้ามี ไม่มีก็ข้าม เพราะโดเมนนี้ยังไม่มี `.prisma.repository.spec.ts` อยู่ก่อนแล้ว)

## Verification

1. `make prisma-generate` (หลัง `migrate-dev` ที่ user รันเอง — ตาม [[feedback_prisma_migration_commands]]
   Claude แก้แค่ schema ไม่รัน migration เอง)
2. `pnpm lint`
3. `pnpm build` (หรือ `tsc --noEmit` ระหว่าง dev)
4. `pnpm test`
5. Manual verify ผ่าน UI จริง:
   - Workspace ใหม่ (หรือ dev workspace ที่ `tourCompletedAt = null` หลัง migrate) → login → จบ/ข้าม setup
     wizard → เห็นทัวร์ auto-start ที่ dashboard พาไปตามลำดับ 8 step ข้าม 4 หน้าได้ครบ
   - กด "ข้ามทัวร์นี้" กลางทาง → ทัวร์ปิด ไม่โชว์ซ้ำ (`tourCompletedAt` ถูกเซ็ตใน DB), reload หน้าไม่เด้งมาอีก
   - กด "เริ่มทัวร์แนะนำการใช้งาน" จาก user menu ซ้ำ → ทัวร์เริ่มใหม่ตั้งแต่ step 1 ได้แม้ `tourCompletedAt`
     มีค่าแล้ว
   - Resize เป็น mobile width กลางทัวร์ (sidebar ถูกซ่อน) → step ที่ target sidebar ไม่เจอ element ต้อง
     ข้ามไป step ถัดไปเองไม่ค้าง
