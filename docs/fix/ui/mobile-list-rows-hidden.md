# K16 — แถวในรายการหายบนมือถือ (payment-methods, common-expenses)

> **สถานะ:** ✅ Implemented 2026-12-10 ตามแผนนี้ทุกข้อ ไม่มีดีไซน์เปลี่ยน (branch `fix/ui/mobile-list-rows-hidden` จาก `develop` @ `46146fa`,
> ยังไม่ commit) — ผล gate และ checklist อยู่ใน `docs/keen/K16-RESULT.md`
>
> As-built: TDD red ตามที่คาด — architecture 2 ข้อ (Rule E repo scan + skeleton ตรงกับหน้า, ชี้ 2 ไฟล์นี้พอดี) และ E2E 3 ข้อ (Rule A ×2, Rule B);
> Rule C และ Rule D (`/billing`, `/rooms` ที่ 375px) เขียวตั้งแต่ก่อนแก้ → ยืนยันว่า `/billing` ไม่ได้ซ่อนแถว ไม่แตะหน้านั้น
> guard ตรวจ string literal ทุกตัวในไฟล์ที่มี `<Table` (token `hidden` ตรงตัว ไม่นับ `overflow-hidden`)
>
> ขอบเขต: แก้เฉพาะ "แถวไม่แสดงบนจอมือถือ" — **ไม่** redesign หน้า payment-methods (เป็นงาน K17 แยก)

## บริบท/ปัญหา

### อาการที่เห็น (dev, จอกว้างระดับมือถือ)

`/settings/payment-methods` — การ์ดบอก "แสดง 1 จาก 2 ช่องทางสูงสุด" แต่ไม่มีแถวของช่องทางที่มีอยู่ 1 รายการให้เห็นเลย
ส่วนบน desktop แถวแสดงปกติ เจ้าของบอกว่า pattern เดียวกันซ่อนแถวบนมือถือในหน้าอื่นด้วย (ยกตัวอย่างรายการห้องใน `/billing`)

### Root cause (trace จากโค้ดจริง)

**ไม่มี component กลางของ list/table ที่เป็นต้นเหตุ** — `Table` ใน `components/ui/table.tsx:8-20` ไม่ซ่อนอะไรเลย (ครอบด้วย
`div.relative.w-full.overflow-x-auto` เท่านั้น) และ `globals.css` ไม่ได้ override breakpoint หรือ `.hidden` การซ่อน/แสดงตามจอทำ
**ในแต่ละหน้าเอง** ตาม pattern ของโปรเจกต์: ก้อน card view `sm:hidden` (แสดงเฉพาะ < 640px) คู่กับก้อนตาราง `hidden sm:block`
(แสดงเฉพาะ ≥ 640px) — รายการจะแสดงครบทุกขนาดจอก็ต่อเมื่อ**มีครบทั้งสองก้อน**

สองหน้าต่อไปนี้มีแค่ก้อนตาราง `hidden sm:block` แต่**ไม่มีก้อน card view `sm:hidden`** → ต่ำกว่า 640px ไม่มีอะไรแสดงแถวเลย:

| หน้า | ไฟล์:บรรทัด | สิ่งที่เกิด |
|---|---|---|
| `/settings/payment-methods` | `app/(dashboard)/settings/payment-methods/page.tsx:208` — `<div className="hidden overflow-x-auto sm:block">` ครอบ `<Table>` (`:209-275`) | ตารางทั้งก้อนถูกซ่อน แต่ footer "แสดง {total} จาก 2 ช่องทางสูงสุด" (`:277-281`) อยู่**นอก** div ที่ซ่อน จึงยังแสดง → ตรงกับอาการ "บอก 1 แต่ไม่เห็นแถว" ทุกประการ |
| `/settings/common-expenses` | `app/(dashboard)/settings/common-expenses/page.tsx:177` — `<div className="hidden overflow-x-auto sm:block">` ครอบ `<Table>` | รายการค่าใช้จ่ายส่วนกลางหายทั้งหมดบนมือถือ (เหลือแค่การ์ด + ช่องค้นหา) — ยังไม่มีใครรายงาน แต่เป็น bug เดียวกัน |

หลักฐานว่าเป็น bug ตั้งแต่สร้างหน้า ไม่ใช่ regression:

- `git log -S"sm:hidden"` ของทั้งสองไฟล์ (รวม path เดิม `app/settings/payment-methods/page.tsx`, `app/billing/common-expense/page.tsx`)
  ว่างเปล่า — ไม่เคยมี mobile card view เลย; `git blame` บรรทัด wrapper ชี้ไปที่ commit ที่สร้างหน้า (`4f9a848` feat(settings):
  payment method, `3df37aa` common expense) — wrapper `hidden … sm:block` ถูก copy มาจากหน้าที่มี card view คู่กัน แต่ไม่ได้ copy ก้อน
  card view มาด้วย
- skeleton ของสองหน้านี้รู้อยู่แล้วว่าไม่มี mobile card: `payment-methods/page.tsx:167` และ `common-expenses/page.tsx:134` เรียก
  `SettingsListSkeleton hasMobileCards={false}` ซึ่งทำให้ skeleton แสดงตาราง**ทุกขนาดจอ** (`components/dashboard/settings-list-skeleton.tsx:72`
  — `hasMobileCards ? "hidden overflow-x-auto sm:block" : "overflow-x-auto"`) — คือตอนโหลดบนมือถือเห็นโครงตาราง แล้วพอข้อมูลมาตารางจริง
  กลับหายไป skeleton กับหน้าจริงจึงขัดกันเอง

### ทุกหน้าที่ใช้ pattern card `sm:hidden` + table `hidden sm:block` (และ `<Table>` ทั้งหมด)

ตรวจทุกไฟล์ `.tsx` ใน `app/` + `components/` ที่มี `<Table` หรือ wrapper `hidden … (sm|md|lg):block` และเทียบว่า mobile view วนข้อมูลชุดเดียวกับตาราง
หรือไม่:

| หน้า / component | ก้อนมือถือ | ก้อน desktop | ข้อมูลชุดเดียวกัน? | มือถือ |
|---|---|---|---|---|
| `/settings/payment-methods` — `settings/payment-methods/page.tsx` | **ไม่มี** | `:208` | — | ❌ **พัง** (K16) |
| `/settings/common-expenses` — `settings/common-expenses/page.tsx` | **ไม่มี** | `:177` | — | ❌ **พัง** |
| `/billing` — `billing/components/BillingRoomList.tsx` | `:63` `sm:hidden` | `:136` `hidden sm:block` | `filteredRooms` ทั้งคู่ (`:70`, `:189`) | ✅ ในโค้ด (ดูหมายเหตุ) |
| `/billing` loading — `billing/components/BillingCycleSkeleton.tsx` | `:30` | `:52` | skeleton | ✅ |
| `/meter-record` — `MeterMobileList.tsx` + `MeterRecordTable.tsx` (แยกไฟล์ ประกอบที่ `meter-record-page-client.tsx:271-285`) | `MeterMobileList.tsx:17,28` | `MeterRecordTable.tsx:24` | `filteredRooms` ทั้งคู่ | ✅ |
| `/meter-record` loading — `MeterRecordSkeleton.tsx` | `:31` | `:54` | skeleton | ✅ |
| `/rooms` — `(protected)/rooms/page.tsx` | `:406` | `:432` | `filteredRooms` (`:412`, `:451`) | ✅ |
| `/rooms` loading — `RoomsPageSkeleton.tsx` | `:45` | `:66` | skeleton | ✅ |
| `/settings/adjustment` — `settings/adjustment/page.tsx` | `:273` | `:293` | `filteredData` (`:279`, `:313`) | ✅ |
| `/settings/special-charge` — `settings/special-charge/page.tsx` | `:268` | `:288` | `filteredData` (`:274`, `:308`) | ✅ |
| `/settings/utility-rates` — `settings/utility-rates/page.tsx` | `:214` | `:235` | `filteredData` (`:220`, `:253`) | ✅ |
| `/settings/billing-config` — `settings/billing-config/page.tsx` | `:87` | `:127` | `data` (`:93`, `:143`) | ✅ |
| `/settings/plan` ประวัติการซื้อ — `settings/plan/components/PlanPurchaseHistory.tsx` | `:146` | `:165` | `items` (`:147`, `:179`) | ✅ |
| `/users` — `(protected)/users/users-page-client.tsx` (breakpoint `md`) | `:292` `md:hidden` | `:305` `hidden md:block` | `filteredUsers` (`:301`, `:327`) | ✅ |
| `/` แดชบอร์ด — `components/dashboard/room-status-table.tsx` | `:124` | `:139` | `previewRooms` (`:128`, `:157`) | ✅ |
| `/` loading — `components/dashboard/dashboard-page-skeleton.tsx` | `:37` | `:56` | skeleton | ✅ |
| settings loading — `components/dashboard/settings-list-skeleton.tsx` | `:48` (ถ้า `hasMobileCards`) | `:72` | skeleton | ✅ (ตรงกับ flag) |
| `/admin/plan-purchases` — `(admin)/admin/plan-purchases/plan-purchases-page-client.tsx` | `:171` | `:183` | `items` (`:172`, `:196`) | ✅ |
| `/help` — `help/help-page-client.tsx`, `help/components/PlanPriceTable.tsx` | ไม่ใช้ pattern — ตารางแสดงทุกขนาดจอ | — | — | ✅ (เลื่อนแนวนอนได้) |

ส่วน `hidden sm:block` / `lg:hidden` อื่นที่เจอ (`top-bar.tsx`, `pagination.tsx`, `ui/sidebar.tsx`, `SaveActionBar.tsx:18`,
`BillingPageClient.tsx:679`, `PlanPurchaseStatusNotice.tsx`, `settings/(account)/layout.tsx:38/57`) เป็นข้อความ/ไอคอน/เมนูนำทาง ไม่ใช่แถวข้อมูล
และมีตัวแทนบนมือถือแล้ว — ไม่อยู่ในขอบเขต

**หมายเหตุ `/billing`:** จากโค้ด รายการห้องบนมือถือ render ครบ — `BillingRoomList.tsx:63-133` วน `filteredRooms` ชุดเดียวกับตาราง และ
`BillingPageClient.tsx:649` ส่ง `filteredRooms` ตัวเดียวกันให้ ไม่มี parent ที่ซ่อนตามจอ (`dashboard-shell.tsx:49-72`,
`BillingPageClient.tsx:593` ซ่อนแค่ตอน `print`) แถบ "สร้าง Invoice" บนมือถือเป็น `fixed bottom-0` (`:677`) แต่มี spacer `h-20 sm:hidden`
(`:705`) กันการ์ดสุดท้ายโดนทับแล้ว — **root cause ข้างบนไม่ครอบ `/billing`** จึงไม่แก้โค้ดหน้านี้ในงานนี้ แต่ใส่ `/billing` ไว้ใน E2E ที่จอมือถือ
(Rule D) เพื่อยืนยันด้วยเบราว์เซอร์จริง — ถ้า E2E นั้นแดง ให้หยุดแล้ว trace แยก (อาการที่เจ้าของเห็นอาจเป็นอย่างอื่น เช่น เลื่อนดูหน้าไม่ถึง
หรือกรองเดือนที่ยังไม่มีห้อง) ไม่เดาแก้ในงานนี้

## แนวทางแก้ไข

### Backend

ไม่มี — ข้อมูลมาครบแล้ว (`paymentMethodListAction`/`commonExpenseListAction` คืนแถวถูกต้อง footer นับได้ 1) ปัญหาอยู่ที่ CSS ของหน้าเท่านั้น

### Frontend

แก้แบบเล็กที่สุดและสอดคล้องกับ skeleton ที่มีอยู่แล้ว: **ให้ตารางแสดงทุกขนาดจอ** (เลื่อนแนวนอนได้บนมือถือ) แทนการสร้าง card view ใหม่

1. `app/(dashboard)/settings/payment-methods/page.tsx:208` — `className="hidden overflow-x-auto sm:block"` → `className="overflow-x-auto"`
2. `app/(dashboard)/settings/common-expenses/page.tsx:177` — เหมือนกัน
3. ไม่แตะ `SettingsListSkeleton hasMobileCards={false}` (ตอนนี้ถูกต้องแล้ว — skeleton กับหน้าจริงจะตรงกันหลังแก้)

เหตุผลที่ไม่เพิ่ม card view `sm:hidden`:

- payment-methods กำลังจะ redesign ใน K17 — card view ที่ทำตอนนี้จะถูกรื้อ
- คอลัมน์ actions (`DropdownMenu` แก้ไข/ลบ) อยู่ในตารางเดียวกัน ตารางที่เลื่อนแนวนอนได้ก็ยังกดได้ครบ — ผู้ใช้ทำงานบนมือถือได้ทันที
- skeleton ของสองหน้านี้ออกแบบไว้แล้วว่าเป็น "ตารางทุกขนาดจอ" — การแก้นี้ทำให้หน้าจริงตรงกับ skeleton

(ถ้าภายหลังอยากได้ card view ของ common-expenses ให้ทำเป็นงาน UX แยก แล้วเปลี่ยน skeleton เป็น `hasMobileCards` พร้อมกัน)

### Guard กันเกิดซ้ำ (architecture test)

เพิ่ม `architecture/mobileListVisibility.ts` + `architecture/mobileListVisibility.spec.ts` (รันใน `pnpm test`): สแกน `app/**/*.tsx` และ
`components/**/*.tsx` ที่มี `<Table` — ถ้าไฟล์ไหนมี element ที่ class มีทั้ง `hidden` และ `<bp>:block` (bp = `sm`/`md`/`lg`) ครอบตาราง ไฟล์นั้น
ต้องมี `<bp>:hidden` ที่ breakpoint เดียวกันด้วย หรืออยู่ในรายการคู่ไฟล์ที่ประกาศไว้ (mobile view อยู่ต่างไฟล์) พร้อมเหตุผล:

```ts
// mobile view อยู่คนละไฟล์กับตาราง — ต้องประกอบคู่กันที่หน้าเดียวกัน
export const SPLIT_MOBILE_VIEWS: Record<string, string> = {
    'app/(dashboard)/(protected)/meter-record/components/MeterRecordTable.tsx':
        'app/(dashboard)/(protected)/meter-record/components/MeterMobileList.tsx',
};
```

(ไฟล์ที่ใช้ `hasMobileCards ? … : …` แบบ `settings-list-skeleton.tsx` มีทั้งสองก้อนอยู่แล้ว ผ่านกติกาโดยไม่ต้องยกเว้น) — guard เป็นการตรวจแบบ
static (regex บน source) เหมือน architecture test อื่นในโปรเจกต์ ไม่ได้พิสูจน์ว่าแสดงผลจริง ส่วนนั้นเป็นหน้าที่ของ E2E

## Tests

### Business rule tests

กติกาที่งานนี้ต้องคุ้มครอง:

- **Rule A — แถวทุกแถวที่มีอยู่ต้องมองเห็นได้บนจอมือถือ:** เจ้าของหอที่เปิดหน้ารายการบนมือถือต้องเห็นทุกแถวที่ระบบนับว่ามี
  (จำนวนแถวที่มองเห็น = จำนวนที่ footer/ข้อมูลบอก) ไม่ใช่เห็นตัวนับแต่ไม่เห็นแถว
- **Rule B — ทำงานกับแถวได้บนมือถือ:** จากจอมือถือต้องเปิดเมนูของแถวแล้วเห็น "แก้ไข" และ "ลบ" ได้ (ไม่ต้องสลับไป desktop)
- **Rule C — desktop ไม่เปลี่ยน:** ที่จอ ≥ 640px แถวยังแสดงในตารางเหมือนเดิม
- **Rule D — หน้าที่ใช้ pattern เดียวกันไม่มีหน้าไหนซ่อนแถวบนมือถือ:** `/billing` (รายการห้อง) และ `/rooms` แสดงแถวบนจอมือถือ
  (ยืนยันข้อสังเกตของเจ้าของเรื่อง `/billing` ด้วยเบราว์เซอร์จริง)
- **Rule E — รายการที่ซ่อนตารางบนจอเล็กต้องมีรายการสำหรับจอเล็กเสมอ:** กันคนสร้างหน้าใหม่แล้ว copy แค่ก้อน `hidden sm:block`

E2E (Playwright) — `e2e/settings/mobileListRows.e2e-spec.ts`, viewport `{width: 375, height: 812}` (`test.use({viewport: …})`), ใช้ workspace
ของ billing E2E (`resolveBillingWorkspace()` + cookie `active_workspace_id` แบบ `e2e/billing/noPaymentInvoice.e2e-spec.ts:31-33`) และ
`restorePaymentSetup(workSpaceId)` ใน `beforeAll` เพื่อให้มีช่องทางชำระเงิน 1 รายการ (`prisma/seed-e2e-workspace.ts:97-107`) และค่าใช้จ่าย
ส่วนกลาง 1 รายการ (`:111-117`) — **อ่านอย่างเดียว ไม่สร้าง/ลบแถว**:

| Rule | `it(...)` |
|---|---|
| A | `Rule A: on a 375px screen every payment method the footer counts is visible as a row` — จำนวน `getByRole('row')` ที่ `toBeVisible()` ใน tbody = ตัวเลขใน "แสดง N จาก 2 ช่องทางสูงสุด" และ label ของช่องทาง `toBeVisible()` (**ตัวที่ red ตอนนี้**) |
| A | `Rule A: on a 375px screen every common expense is visible as a row` — ชื่อค่าใช้จ่ายของ seed `toBeVisible()` (**red ตอนนี้**) |
| B | `Rule B: on a 375px screen the row menu opens with edit and delete` — กดปุ่ม "Open menu" ของแถวแรก (`scrollIntoViewIfNeeded`) แล้วเห็น `menuitem` "แก้ไข" และ "ลบ" (ไม่กด) — **red ตอนนี้** (ปุ่มถูกซ่อน) |
| C | `Rule C: on a desktop screen the payment method row still shows in the table` — viewport 1280 แถวมองเห็นใน `table` |
| D | `Rule D: on a 375px screen the /billing room list and /rooms list show every room` — ทุกห้องใน `BILLING_E2E.rooms` `toBeVisible()` ในทั้งสองหน้า (คาดว่า green ตั้งแต่ก่อนแก้ — ถ้า red = มี root cause อื่น ต้องหยุดรายงาน) |

Architecture (Vitest) — `architecture/mobileListVisibility.spec.ts`:

| Rule | `it(...)` |
|---|---|
| E | `Rule E: every file that hides a table below a breakpoint also renders a list for that breakpoint` — สแกนทั้ง repo (**red ตอนนี้** — fail ชี้ `payment-methods/page.tsx`, `common-expenses/page.tsx`) |
| E | `Rule E: flags a fixture with "hidden sm:block" around a Table and no "sm:hidden"` (fixture string — พิสูจน์ว่า detector จับได้) |
| E | `Rule E: accepts a fixture with a matching "md:hidden" / "hidden md:block" pair` และ `rejects a mismatched breakpoint pair ("sm:hidden" + "hidden md:block")` |

### Wiring/plumbing tests

- `architecture/mobileListVisibility.spec.ts` — `every SPLIT_MOBILE_VIEWS entry points at files that exist, and the mobile file has the matching "<bp>:hidden"`
  (กัน allowlist เน่าเมื่อย้าย/ลบไฟล์)
- `architecture/mobileListVisibility.spec.ts` — `the settings skeletons agree with their pages`: หน้าที่เรียก `SettingsListSkeleton hasMobileCards={false}`
  ต้องไม่มี wrapper `hidden … sm:block` รอบตาราง (สิ่งที่ทำให้ skeleton กับหน้าจริงขัดกันใน K16)
- ไม่เพิ่ม component test (jsdom ไม่ประมวลผล CSS ของ Tailwind จึงพิสูจน์การมองเห็นตามขนาดจอไม่ได้ — viewport check อยู่ใน E2E)

## Verification

1. `pnpm lint`
2. `pnpm exec tsc --noEmit`
3. `pnpm test` (รวม `architecture/mobileListVisibility.spec.ts`)
4. `pnpm test:e2e e2e/settings/mobileListRows.e2e-spec.ts` (warm `pnpm dev` ก่อน; ตรวจ `pgrep -f playwright` ว่าไม่มี E2E อื่นรันอยู่) แล้ว
   `pnpm test:e2e` ทั้งชุด — แตะ UI จึงต้องรัน
5. `pnpm build` แล้ว `git checkout -- next-env.d.ts`
6. Manual: Chrome DevTools device toolbar (iPhone 12/13, 390px) บน dev
    - `/settings/payment-methods` — เห็นแถวช่องทาง 1 แถวตรงกับ "แสดง 1 จาก 2", เลื่อนตารางแนวนอนถึงปุ่ม `…` แล้วเมนูแก้ไข/ลบเปิดได้
    - `/settings/common-expenses` — เห็นทุกรายการ, ค้นหาแล้วรายการกรองถูก
    - ระหว่างโหลด skeleton เป็นตาราง และหลังโหลดยังเป็นตาราง (ไม่หายไป)
    - `/billing`, `/rooms` — แถวยังแสดงเหมือนก่อนแก้
    - desktop (≥ 1024px) ทั้งสองหน้าไม่เปลี่ยน
7. ไม่มีการแก้ schema/ข้อมูล — ไม่ต้อง migrate/seed
