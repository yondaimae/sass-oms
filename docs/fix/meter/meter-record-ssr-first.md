# เปลี่ยนหน้าจดมิเตอร์ (/meter-record) เป็น SSR-first

> **สถานะ:** ✅ Implemented (29 ต.ค. 2569, branch `fix/meter-record-ssr-first` จาก `develop`) — quality gates ผ่านครบ รอ review ก่อน commit
>
> แทน "ทางเลือก A" (ให้ `meterRecordListAction` คืนอัตราปัจจุบัน) ที่เคยเสนอใน `docs/fix/billing/draft-bill-delete-and-recreate.md`

## บริบท/ปัญหา

### อาการ

E2E `e2e/meter-record/meterRecord.e2e-spec.ts` fail — `beforeEach` รอ `waitForLoadState('networkidle')` เกิน 30 วินาที
หลังเพิ่มคำเตือน Rule K (เลขมิเตอร์ที่ใช้อัตราเดิม)

### Root cause (trace จากโค้ดจริง)

- `app/(dashboard)/(protected)/meter-record/page.tsx:1` เป็น `'use client'` ทั้งหน้า ดึงข้อมูลแบบ fetch-on-flag หลัง render:
    - `page.tsx:81-106` — `Promise.all` ของ `meterRecordListAction` / `roomListAction` / `billingConfigReadAction` / `utilitySettingListAction`
    - `page.tsx:109-123` — `billingCycleFindByPeriodAction` ทุกครั้งที่เปลี่ยนเดือน
- server action ที่เรียกจาก browser **ถูกส่งทีละตัว** (เขียน `Promise.all` ก็ยังต่อคิว) และทุกตัวเริ่มด้วย `getAuthorizedActionContext()`
  (`server/share/libs/actionContext.ts:11` อ่าน Membership/Profile/WorkSpaces/PlatformAdmin/RolePermission) → ตัวละ ~3 วินาทีบน dev DB
- dev ใช้ React Strict Mode → effect ตอนเปิดหน้ารันสองรอบ → 5 action กลายเป็น 10
- `utilitySettingListAction` ต้องใช้ `view_setting` (`utilitySettingList.action.ts:15`) — ผู้ใช้ที่มีแค่ `view_meter` ไม่เห็นคำเตือน Rule K

### วัดก่อนแก้ (dev, 29 ต.ค. 2569)

วิธีเดิม: เปิด `/meter-record` ด้วย Playwright (storageState ของ E2E) แล้วจับเวลาจน `networkidle` + นับ POST ของ server action — 4 รอบ

| รอบ | เวลาถึง networkidle | action POST |
|---|---|---|
| 1 (cold) | 34.1s | 10 |
| 2 | 29.4s | 10 |
| 3 | 29.6s | 10 |
| 4 | 30.9s | 10 |

### วัดหลังแก้ (dev, 29 ต.ค. 2569 — script และวิธีเดียวกัน)

| รอบ | เวลาถึง networkidle | action POST |
|---|---|---|
| 1 (cold) | 9.7s | 0 |
| 2 | 5.1s | 0 |
| 3 | 4.6s | 0 |
| 4 | 5.5s | 0 |

จาก ~30s เหลือ ~5s (warm) — server อ่าน 5 อย่างพร้อมกันใน request เดียว แทน action 10 ครั้งที่ browser ส่งทีละครั้ง (แต่ละครั้ง authorize ใหม่)

## แนวทางแก้ไข

### Frontend — `/meter-record`

**`page.tsx` → async Server Component** (ตาม "SSR-first pattern" ใน CLAUDE.md, ตัวอย่าง `users/page.tsx`)

```tsx
export default async function MeterRecordPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
    const {cycleMonth, cycleYear} = resolveMeterCycle(await searchParams, new Date())
    const [meterRecordRes, roomRes, billingConfigRes, billingCycleRes, currentRateRes] = await Promise.all([
        meterRecordListAction({skip: 0, take: 1000}),
        roomListAction({skip: 0, take: 1000}),
        billingConfigReadAction(),
        billingCycleFindByPeriodAction({month: cycleMonth, year: cycleYear}),
        meterCurrentRateReadAction(),
    ])
    return <MeterRecordPageClient
        cycleMonth={cycleMonth} cycleYear={cycleYear}
        meterRecords={isResponseError(meterRecordRes) ? [] : meterRecordRes.data}
        rooms={isResponseError(roomRes) ? [] : roomRes.data}
        cutOffDay={isResponseError(billingConfigRes) ? 0 : billingConfigRes.cutOffDay}
        billingCycle={billingCycleRes && !isResponseError(billingCycleRes) ? billingCycleRes : null}
        currentRates={isResponseError(currentRateRes) ? {} : currentRateRes}/>
}
```

- อ่านทั้ง 5 อย่างพร้อมกันจริงบน server ภายใน GET เดียว — browser ไม่ยิง server action ตอนเปิดหน้าเลย
- อ่านไม่สำเร็จ → ค่าว่างแบบเดียวกับพฤติกรรมเดิม (เดิมไม่ setState เมื่อ error) — การล็อกจริงยังกันที่ server (`MeterEditableGuardService`)

**เดือนที่เลือกอยู่ใน URL** — `/meter-record?month=10&year=2026`

- `resolveMeterCycle(searchParams, now)` (ฟังก์ชัน pure ใน `components/meterRecord.types.ts`): `month` 1–12 และ `year` ≥ 2000 ตาม `meterConfigSchema` เดิม
  — ไม่มี/ผิดรูปแบบ → **เดือนปัจจุบันตามเวลาไทย (`Asia/Bangkok`)**
- เหตุผลที่ต้องระบุ timezone: container production ไม่ตั้ง TZ (= UTC, ดู `deploy/cron/crontab:1`) — ถ้าใช้ `new Date().getMonth()` บน server
  ช่วง 00:00–06:59 วันที่ 1 ของเดือน (เวลาไทย) หน้าจะเปิดเดือนก่อนหน้า ต่างจากเดิมที่ใช้เวลาของ browser

**Client Component ใหม่ `meter-record-page-client.tsx`** — ย้าย state/ฟอร์ม/ตารางจาก `page.tsx` เดิมมาเกือบทั้งหมด โดย:

- รับข้อมูลเป็น prop แทน `useEffect` fetch — ไม่มี `isFetch`/fetch-on-flag แล้ว
- `useRequirePermission('view_meter')` และ `hasPermission('add_meter')` คงไว้ใน client ตาม CLAUDE.md
- เปลี่ยนเดือน: `MeterFilterCard` รับ `cycleMonth`/`cycleYear`/`onCycleChange` แทน `getValues`/`setValue` ของฟอร์ม แล้ว `MonthYearPicker` → `startTransition(() => router.push('/meter-record?month=..&year=..'))` แสดง `MeterRecordSkeleton`
  ระหว่าง `isPending` — `cycleMonth`/`cycleYear` มาจาก prop ไม่ใช่ field ของฟอร์มอีกต่อไป (`meterConfigSchema` ยังเก็บ `cycleMonth`/`cycleYear`
  ไว้ส่งใน command เหมือนเดิม โดยตั้งค่าจาก prop)
- บันทึกสำเร็จ: `router.refresh()` แทน `setIsFetch(true)`
- ตรรกะเดิมคงไว้ทั้งหมด: ล็อกรายห้อง (`lockedRoomIds`), ล็อกทั้งหน้า (`isBillingLocked`), วันตัดรอบ (`isRecordAllowed` ใช้เวลาของ browser เหมือนเดิม),
  validation (`buildMeterRecordCommands`, เลขปัจจุบัน ≥ เลขก่อนหน้า, ต้องกรอกอย่างน้อย 1 รายการ), `hasStaleRateReading` (Rule K)
- ไม่เพิ่ม `loading.tsx` — `app/(dashboard)/(protected)/loading.tsx` ครอบอยู่แล้วตอนเข้าหน้าจากเมนู

### Backend — meter (Rule K ไม่ต้องใช้ `view_setting`)

- read use-case ใหม่ `server/meter/applications/meter-current-rate-read/` (สร้างด้วย `pnpm gen:usecase --kind read`)
    - `MeterCurrentRateReadOrchestrator.execute(workSpaceId)` → `{WATER?: number, ELECTRIC?: number}` เรียก
      `IUtilitySettingRepository.findByType()` (contract เดิม `server/meter/domain/contracts/utilitySetting.repository.ts`) ทีละประเภท —
      loop ตาม `UtilityType` 2 ค่า (ค่าคงที่เล็ก ไม่ต้อง batch ตาม CLAUDE.md) ประเภทที่ยังไม่ตั้งอัตราไม่ใส่ใน object
    - implementation คือ `BillingConfigPublicService.findByType` ที่ wire ไว้แล้วใน `server/meter/di/meterRecord.container.ts:23` — ไม่มี
      plumbing ข้าม domain ใหม่
    - `logReadSuccess` + เพิ่มใน `architecture/readUseCaseLogging.spec.ts`
- action ใหม่ `server/meter/infrastructure/actions/meterCurrentRateRead.action.ts` — `getAuthorizedActionContext(traceId, 'view_meter')`
- ไม่เปลี่ยน `meterRecordListAction` (หน้า Billing ใช้อยู่ — ไม่ต้องจ่าย query เพิ่ม)

### สิ่งที่ไม่เปลี่ยน

- server action ทั้งหมดที่หน้าใช้ (เขียน/อ่าน) — แค่ย้ายจุดเรียกจาก browser ไปที่ server
- การเปลี่ยนเดือนจะอ่านข้อมูลทั้ง 5 อย่างใหม่ (เดิมอ่านแค่รอบบิล) แต่เป็น request เดียวที่อ่านพร้อมกันบน server

### หน้าอื่นใต้ `app/(dashboard)` ที่ยังโหลดข้อมูลจาก browser ตอนเปิดหน้า (ไม่แก้ใน branch นี้)

| หน้า | ไฟล์ | action ที่เรียกตอนเปิด |
|---|---|---|
| Billing | `(protected)/billing/components/BillingPageClient.tsx` (page.tsx เป็น server แต่ client ยิงต่อ) | `billingCycleAction`, `meterRecordListAction` |
| Billing audit log | `(protected)/billing/audit-log/page.tsx` | `billingCycleAuditReportAction` |
| Billing report | `(protected)/billing/report/page.tsx` | `billingConfigReadAction`, `billingCycleAction` |
| Rooms | `(protected)/rooms/page.tsx` | `roomListAction` |
| Settings › adjustment | `settings/adjustment/page.tsx` | `adjustmentListAction`, `roomListAction` |
| Settings › billing config | `settings/billing-config/page.tsx` | `billingConfigListAction` |
| Settings › common expenses | `settings/common-expenses/page.tsx` | `commonExpenseListAction` |
| Settings › payment methods | `settings/payment-methods/page.tsx` | `paymentMethodListAction` |
| Settings › room subscription | `settings/room-subscription/page.tsx` | `roomSubscriptionListAction`, `roomListAction` |
| Settings › special charge | `settings/special-charge/page.tsx` | `specialChargeListAction`, `roomListAction` |
| Settings › utility rates | `settings/utility-rates/page.tsx` | `utilitySettingListAction` |

ตรวจแล้วไม่นับ: `ReplaceSlipDialog` (โหลดตอนเปิด dialog), `WorkspaceTabGuard` (ตรวจตอน focus/visibility เท่านั้น),
`TourProvider` (ตรวจเฉพาะหน้า `/`), `users` (SSR-first แล้ว)

### เจอระหว่าง trace (ไม่ใช่เงินผิด/ข้อมูลหาย/จ่ายเงินเราไม่ได้ → ลง After Launch ใน `docs/backlog/backlog.md` แล้วเป็น AL-07 / AL-08)

- `meterRecordCreate.action.ts:18` `revalidatePath("/meter/meter-record")` ชี้ path ที่ไม่มีอยู่ (route จริงคือ `/meter-record`) — หลังแก้นี้หน้าเป็น
  dynamic + `router.refresh()` จึงไม่มีผล แต่ควรแก้ให้ถูก
- วันตัดรอบ: หน้าเว็บเช็คด้วยเวลา browser แต่ `MeterRecordCreateOrchestrator` (`new Date().getDate()`) เช็คด้วยเวลา container (UTC) — ช่วง
  00:00–06:59 เวลาไทยของวันตัดรอบ หน้าเว็บให้กดบันทึกแต่ server ปฏิเสธ

## Tests

### Business rule tests

**Rule A — เปิดหน้าแล้วข้อมูลมาจาก server ครบในครั้งเดียว ไม่มี server action จาก browser**
- `page.spec.tsx` (server component)
    - `it('loads readings, rooms, cut-off day, the month\'s cycle and current rates on the server and passes them to the client')`
    - `it('falls back to empty data when a read fails, like the old page did')`
- E2E `meterRecord.e2e-spec.ts`: `test('loads the page without calling a server action from the browser')` (นับ request ที่มี header `next-action` = 0)

**Rule B — เดือนที่เลือกมาจาก URL**
- `meterRecord.types.spec.ts` (`resolveMeterCycle`)
    - `it('uses month and year from the URL')`
    - `it('falls back to the current month in Thai time when the URL has no month')`
    - `it('uses Thai time, not server UTC, on the first night of a month')` (เช่น 2026-10-31T18:00Z → พฤศจิกายน)
    - `it('ignores an invalid month or year')`
- `page.spec.tsx`: `it('reads the billing cycle of the month in the URL')`
- `meter-record-page-client.spec.tsx`: `it('changing the month navigates to ?month=&year=')`

**Rule C — คำเตือน Rule K ยังทำงาน และไม่ต้องใช้ `view_setting`**
- `meterCurrentRateRead.orchestrator.spec.ts`
    - `it('returns the current rate of each configured utility type')`
    - `it('leaves out a type that has no rate yet')`
- `meter-record-page-client.spec.tsx`: Rule K เดิมทั้ง 4 ข้อ (ย้ายจาก `page.spec.tsx` เปลี่ยนจาก mock action เป็น prop)

**Rule D — พฤติกรรมเดิมไม่เปลี่ยน** (ย้ายจาก `page.spec.tsx` เดิมเข้า `meter-record-page-client.spec.tsx`)
- ล็อกรายห้อง 3 ข้อ (Rule G เดิม), permission guard 2 ข้อ, ปุ่มบันทึกตาม `add_meter` 2 ข้อ
- `it('shows the cut-off warning and disables saving before the cut-off day')`
- `it('refreshes the server data after a successful save')` (`router.refresh()` ถูกเรียก)

### Wiring/plumbing tests

- `meterCurrentRateRead.usecase.spec.ts` — `logReadSuccess` (ไม่ลง AuditLog), fail → `logAuditFail` + re-throw; เพิ่มใน `readUseCaseLogging.spec.ts`
- E2E meter-record เดิมทั้งไฟล์ต้องผ่าน

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build` (แล้ว `git checkout -- next-env.d.ts`)
- `pnpm test:e2e` เฉพาะ `e2e/meter-record` และ `e2e/billing` (billing จดมิเตอร์ผ่านหน้านี้) — ทีละ task
- วัดหลังแก้ด้วยวิธีเดียวกับตาราง "วัดก่อนแก้" แล้วบันทึกลง doc นี้
- Manual: เปิดหน้า → เปลี่ยนเดือน (URL เปลี่ยน, ล็อกรายห้องตามเดือนนั้น) → จดแล้วบันทึก (ตารางอัปเดตโดยไม่โหลดหน้าใหม่) → ผู้ใช้ที่ไม่มี `view_setting`
  เห็นคำเตือน Rule K
