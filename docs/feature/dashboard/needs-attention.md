# Feature: Dashboard "ต้องดำเนินการ" (Needs Attention)

> **สถานะ:** ✅ Implemented (TDD — spec ทุกไฟล์เขียนก่อนและยืนยัน red แล้ว) — commit แล้วบน
> `feature/notification/implement` และ rebase ลง `develop` @ `495d22c` เมื่อ 2026-10-01 (`abe496d`) — หลัง rebase:
> `pnpm lint` 0 error, `tsc --noEmit` ไม่มี error, `pnpm test` 323 files / 1870 tests ผ่านทั้งหมด (52 tests ของ feature
> นี้) — query ใหม่ทุกตัว scope ด้วย `workSpaceId` และเรียกข้าม domain ผ่าน Public Service เท่านั้น (ตรวจตามกติกา
> `docs/fix/security/tenant-and-cross-domain-leak-audit.md`) — เหลือ manual verification ผ่าน browser (ข้อ 4 ใน
> Verification) ก่อนเปิด PR

## บริบท/ปัญหา

หลังคุยเรื่องระบบแจ้งเตือน (socket / schedule / email) ได้ข้อสรุปว่า**ยังไม่ต้องทำ notification center**
เพราะผู้ใช้ (owner/operator) ทำงานเป็นรอบเดือน สิ่งที่มีคุณค่าจริงคือ "เตือนสิ่งที่ลืม" ไม่ใช่ "แจ้งสิ่งที่เพิ่ง
เกิด" — และสิ่งที่ลืมทั้งหมด **คำนวณได้จาก state ปัจจุบันใน DB** โดยไม่ต้องมีตาราง Notification/cron/socket:
แก้ปัญหาเสร็จ รายการก็หายไปเอง

ตรวจโค้ดปัจจุบัน:

- `app/(dashboard)/(protected)/page.tsx:9-41` — Dashboard เป็น SSR อยู่แล้ว ดึง `roomListAction` +
  `billingCycleAction` (เฉพาะรอบเดือนปัจจุบัน) ส่งให้ `StatsCards`/`RoomStatusTable` — **ไม่เห็นบิลค้างของรอบ
  ก่อนหน้าเลย** (บิล PUBLISHED ของเดือนที่แล้วที่ยังไม่จ่าย หายจากหน้าแรกทันทีที่ขึ้นเดือนใหม่)
- `Invoice.status` (`prisma/schema/billing.prisma`, enum `BillStatus`: `DRAFT`/`PUBLISHED`/`PAID`) +
  `BillingCycle.dueDate` มีอยู่แล้ว → หา "บิลเลยกำหนดชำระ" ได้ตรงๆ
- `BillingConfig.cutoffDay` — มิเตอร์บันทึกได้เมื่อ `วันนี้ >= cutOffDay` เท่านั้น
  (`server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts:34-37`) และออกบิลได้
  เมื่อ `วันนี้ >= cutOffDay` (`invoiceBatchCreate.orchestrator.ts:24-25`) — รอบเดือนของมิเตอร์ = เดือนปฏิทิน
  ปัจจุบัน (`meter-record/page.tsx:61`)
- billing domain มี contract พร้อมใช้แล้ว: `IMeterReadingRepository.findByCycle(roomIds, month, year)`
  (`server/billing/domain/contracts/meterReading.repository.ts`) และ `IRoomRepository`
  (`server/billing/domain/contracts/room.repository.ts`)
- มี precedent ของ "read-model สรุปสถานะข้าม domain ที่อยู่ใน billing" แล้ว คือ
  `OnboardingChecklistReadOrchestrator` (`server/billing/applications/onboarding-checklist-read/`)

**นอก scope โดยตั้งใจ (มีที่แสดงอยู่แล้ว ไม่ทำซ้ำ):**

- แผน/trial ใกล้หมด, หมดอายุ, ช่วงผ่อนผัน → มี banner แล้ว (`docs/feature/tenant/expired-notice-banner.md`,
  `evaluateTenantNotice()` ใน `server/tenant/domain/services/tenantStatusEvaluation.service.ts`)
- ตั้งค่าเริ่มต้นไม่ครบ → มี onboarding checklist แล้ว

## แนวทางแก้ไข

### รายการที่แสดง (Attention items)

| type | เงื่อนไข | ข้อความ (ตัวอย่าง) | ลิงก์ |
|---|---|---|---|
| `OVERDUE_INVOICES` | Invoice `PUBLISHED` ที่ `cycle.dueDate < วันนี้` (ทุกรอบ ไม่ใช่แค่เดือนนี้) | "บิลเลยกำหนดชำระ 3 ห้อง รวม ฿12,500" | `/billing` |
| `DRAFT_INVOICES` | Invoice `DRAFT` (ทุกรอบ) | "บิลยังไม่ได้ส่ง 5 ห้อง" | `/billing` |
| `METER_MISSING` | `cutOffDay > 0` และ `วันนี้ >= cutOffDay` และ**ยังไม่มีรอบบิลเดือนนี้** และมีห้อง `OCCUPIED` ที่ยังไม่มีเลขมิเตอร์ active ของเดือนนี้ ครบทุก `UtilityType` ที่ตั้งค่าไว้ (ออกบิลไปแล้ว = เลิกเตือน เพราะบิลออกไปแล้ว การเตือนจดมิเตอร์ไม่มีประโยชน์และอาจแก้ไม่ได้แล้ว) | "ยังไม่ได้จดมิเตอร์ 4 ห้อง" | `/meter-record` |
| `CYCLE_NOT_GENERATED` | `วันนี้ >= cutOffDay` และมีห้อง `OCCUPIED` และยังไม่มี `BillingCycle` ของเดือนนี้ | "ยังไม่ได้ออกบิลรอบเดือนนี้" | `/billing` |

ทุกรายการ soft-deleted (`deletedAt != null`) ไม่นับ ไม่มีรายการ → ไม่ render section เลย

### Backend — billing domain (use-case ใหม่ `dashboard-attention-read`)

```
server/billing/
├── domain/services/dashboardAttention.service.ts        # pure: รับ snapshot → คืน AttentionItem[]
├── applications/dto/dashboardAttention.dto.ts           # AttentionItem type
├── applications/dashboard-attention-read/
│   ├── dashboardAttentionRead.orchestrator.ts
│   └── dashboardAttentionRead.usecase.ts
├── di/dashboardAttention.container.ts
└── infrastructure/actions/dashboardAttentionRead.action.ts
```

1. **Repository (billing-owned, read-only)** — เพิ่มใน `IInvoiceRepository`/Prisma repo เดิม:
    - `aggregateOverdue(workSpaceId, today): Promise<{count: number; amount: number}>` — `aggregate`
      (`_count` + `_sum.grandTotal`) where `status: 'PUBLISHED'`, `deletedAt: null`,
      `cycle: {dueDate: {lt: today}, deletedAt: null, workSpaceId}` (ไม่ findMany มาบวกเองใน JS)
    - `countDraft(workSpaceId): Promise<number>` — `count`
    - ใช้ของเดิม: `billingCycleRepository.findByPeriod`-ลักษณะเดียวกับ `billingCycleFindByPeriod`,
      `billingConfigRepository.findByWorkSpaceId`, `utilitySettingRepository` (type ที่ active)
2. **Cross-domain contract — ใช้ของเดิมทั้งหมด ไม่เพิ่ม method ใหม่** — `IRoomRepository.findOccupiedByIds([], workSpaceId)`
   (ส่ง `ids` ว่าง = คืนห้อง `OCCUPIED` ทั้งหมดของ workspace — `room.prisma.repository.ts:126-133`) และ
   `IMeterReadingRepository.findByCycle()` (filter `isActive: true`, `deletedAt: null` อยู่แล้ว —
   `meterRecord.prisma.repository.ts:280-289`) ผ่าน Public Service เดิมของ rooms/meter
3. **Domain service** `DashboardAttentionService.evaluate(input)` — pure function, รับ
   `{today, cutOffDay, occupiedRoomIds, requiredUtilityTypes, meterReadings, hasCurrentCycle, overdue, draftCount}`
   (`requiredUtilityTypes` = type ที่มี `UtilitySetting` active — `findByType` ทีละ type วนแค่ 2 ค่า
   `ELECTRIC`/`WATER` ตามข้อยกเว้น N+1 ใน `CLAUDE.md`; `hasCurrentCycle` จาก `findCycleStatus()` เดิม)
   คืน `AttentionItem[]` เรียงตามความสำคัญ (`OVERDUE_INVOICES` → `METER_MISSING` → `CYCLE_NOT_GENERATED` →
   `DRAFT_INVOICES`)
4. **Orchestrator** — `Promise.all` อ่านทุกอย่าง (อ่านมิเตอร์เฉพาะเมื่อผ่าน cutOffDay แล้ว, ยังไม่มีรอบบิล, มีห้องมีผู้เช่า
   และตั้งค่ามิเตอร์ไว้อย่างน้อย 1 type) → `service.evaluate()`; backend คืนแค่ `{type, count, amount?}` —
   ข้อความ/ลิงก์เป็นเรื่องของ frontend
5. **UseCase** — log เฉพาะตอน fail (`logAuditFail` + `logError` แล้ว re-throw) แบบเดียวกับ
   `OnboardingChecklistReadUseCase` เพราะเป็น read ที่เรียกทุกครั้งที่เปิดหน้า dashboard
6. **Action** — `getAuthorizedActionContext(traceId, 'view_dashboard')` (ทุก role มี `view_dashboard` ตาม seed)
7. **"วันนี้"** — ใช้หลักเดียวกับ guard เดิม (`new Date().getDate()` ใน orchestrator ของ meter/invoice) เพื่อให้
   dashboard บอก "จดมิเตอร์ได้แล้ว" ตรงกับตอนที่ guard ยอมให้จดจริง — `today` ส่งเข้า service เป็น input
   เพื่อให้ test กำหนดวันได้

> ⚠️ ข้อสังเกต (นอก scope): guard เดิมใช้ `getDate()` ตามเวลา server — บน Vercel คือ UTC จึงเร็ว/ช้ากว่าเวลาไทย
> 7 ชม. ช่วง 00:00–07:00 ICT ถ้าจะแก้ควรแก้ทั้ง guard และ dashboard พร้อมกันเป็นงานแยก

### Frontend

1. `components/dashboard/needs-attention.tsx` — presentational `NeedsAttention({items})`, `Card` + list ของ
   รายการ (icon + ข้อความ + ปุ่มลิงก์), สี destructive สำหรับ `OVERDUE_INVOICES`, สีเหลืองสำหรับที่เหลือ;
   `items.length === 0` → `return null`; ข้อความภาษาไทยเขียนตรงใน component + `formatCurrency` แบบเดียวกับ
   `stats-cards.tsx`/`room-status-table.tsx` (widget ในโซน dashboard ไม่ได้ใช้ `MessageKeyMap`)
2. `app/(dashboard)/(protected)/page.tsx` — เพิ่ม `dashboardAttentionReadAction()` ใน `Promise.all` เดิม,
   error → `[]` (fail-open: หน้า dashboard ต้องไม่พังเพราะ section นี้) แล้ว render `<NeedsAttention>` เหนือ
   `StatsCards`
3. ไม่ต้องแก้ `revalidatePath` — mutation เดิม (publish/markPaid/meter create) revalidate path ของตัวเองอยู่แล้ว
   และ dashboard เป็น dynamic SSR ทุก request

## Tests

### Business rule tests

`dashboardAttention.service.spec.ts` (unit, pure):

- **Rule A — บิลเลยกำหนดเท่านั้นที่นับเป็น overdue**
    - `it('counts PUBLISHED invoices whose due date has passed as overdue')`
    - `it('does not count an invoice due today as overdue')`
    - `it('shows no overdue item when every published invoice is paid or not yet due')`
- **Rule B — ยอดเงินค้างต้องตรงกับผลรวม grandTotal** — `it('reports the overdue total amount')`
- **Rule C — เตือนจดมิเตอร์เฉพาะเมื่อจดได้จริง**
    - `it('does not ask for meter readings before the cut-off day')`
    - `it('does not ask for meter readings when no billing config exists (cutOffDay 0)')`
    - `it('asks for meter readings on/after cut-off day for occupied rooms missing a reading')`
- **Rule D — นับเฉพาะห้องที่มีผู้เช่า และนับห้องละครั้ง**
    - `it('ignores vacant rooms when counting missing meter readings')`
    - `it('counts a room once even if both electric and water are missing')`
    - `it('treats a room as complete only when every configured utility type has a reading')`
- **Rule C2** — `it('stops asking for meter readings once the current cycle has been generated')`
- **Rule E — เตือนออกบิลเมื่อถึงรอบแล้วแต่ยังไม่มีรอบบิล**
    - `it('flags the current cycle as not generated after cut-off when rooms are occupied')`
    - `it('does not flag cycle generation when there are no occupied rooms')`
- **Rule F — ไม่มีอะไรต้องทำ → ไม่มีรายการ** — `it('returns no items when everything is up to date')`
- **Rule G — ลำดับความสำคัญ** — `it('orders overdue invoices first')`

`invoice.prisma.repository.spec.ts` (mock Prisma client แบบเดียวกับ spec เดิมของไฟล์นี้ — ตรวจ `where` ที่ส่งให้
`aggregate`/`count`):

- **Rule H** — `it('excludes soft-deleted invoices and cycles and other workspaces from overdue and draft counts')`,
  `it('uses a DB aggregate for the overdue total instead of loading invoices')`

`needs-attention.spec.tsx` / `page` (component):

- **Rule I — fail-open** — `it('renders the dashboard without the section when the attention action fails')`
- **Rule J** — `it('renders nothing when there are no items')`

### Wiring/plumbing tests

- `dashboardAttentionRead.orchestrator.spec.ts` — ส่ง `workSpaceId`/เดือน/ปีถูกต้องให้แต่ละ repository,
  ไม่เรียก `findByCycle` เมื่อยังไม่ถึง cutOffDay
- `dashboardAttentionRead.usecase.spec.ts` — log success / re-throw error
- `needs-attention.spec.tsx` — แต่ละ type render ข้อความ + ลิงก์ถูกหน้า

## Verification

1. `pnpm lint`
2. `pnpm build` (`tsc` strict)
3. `pnpm test` + `pnpm test:int`
4. Manual: dev DB — (ก) ห้องมีผู้เช่าแต่ยังไม่จดมิเตอร์หลัง cutOffDay → เห็น "ยังไม่ได้จดมิเตอร์" แล้วจดครบ
   → รายการหาย; (ข) publish บิลที่ dueDate ผ่านแล้ว → เห็น overdue, mark paid → หาย; (ค) ทุกอย่างเรียบร้อย →
   ไม่มี section
