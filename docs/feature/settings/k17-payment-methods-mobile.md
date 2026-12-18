# K17 · จัดหน้า /settings/payment-methods ให้เรียบร้อยบนมือถือ

> **สถานะ: ✅ Implemented** (2026-12-10, branch `feat/settings/k17-payment-methods-mobile` ตัดจาก `develop` @ `9d4336d`) — ยังไม่ commit
> แผนได้รับอนุมัติตามที่เขียน (รวมข้อ 4 และคงข้อความเดิมที่ hardcode ไว้) ผลและ gate ดู `docs/keen/K17-RESULT.md`
>
> **As-built (ต่างจากแผนเล็กน้อย):**
> - การ์ด `data-testid="payment-method-card"`, empty state `data-testid="payment-method-empty"` (E2E/test ใช้)
> - รายการการ์ดมือถือใช้ `grid gap-3 px-4 pb-4 sm:hidden` (ไม่มี `pt` เพราะหัวการ์ดอยู่ข้างบนแล้ว); ตอนว่างไม่ render การ์ดรายการเลย
>   (ตาราง/footer "แสดง 0 จาก 2" หายไปด้วย) — แถว "ไม่พบข้อมูล" ในตารางจึงถูกลบ
> - `WorkspaceManageLink` รับ `className` และเปลี่ยนเป็น `variant="ghost" size="sm"` ให้เข้ากับปุ่มออกจากระบบ (ข้อความเดิม);
>   ใน `OnboardingShell` อยู่ซ้ายของแถวบน ปุ่มออกจากระบบ `ml-auto` ชิดขวาเสมอแม้ไม่มีลิงก์
> - E2E Rule A (375px) ตรวจเพิ่มว่าตารางซ่อนอยู่ และ `scrollWidth ≤ 375` (ไม่มีเลื่อนแนวนอน)
> - เพิ่ม page spec Rule A (การ์ด 1 ใบต่อช่องทาง ควบคู่ตาราง) และ Rule F กรณีต่ำกว่าเพดานปุ่มยังกดได้
>
> ขอบเขต: UI ล้วน — **ไม่แตะ server code, schema, data, cache** · คงเดิม: กล่องข้าม K9-1 (`PaymentSetupSkip`) และพฤติกรรมของมัน, เพดาน 2 ช่องทาง,
> permission (`view_setting` ที่หน้า, `add_setting`/`change_setting`/`delete_setting` ที่ action)
>
> ที่มา: ลิงก์ "ใส่ช่องทางชำระเงิน" ของ K9 ทุกจุด (`PaymentInfoAlert`, `InvoicePreviewDialog`, `payment-info-banner`) และ onboarding พามาหน้านี้ —
> หอใหม่จากแคมเปญโฆษณาจะเห็นหน้านี้บนมือถือเป็นหน้าแรกๆ เจ้าของบอกว่าต้องดูเรียบร้อยกว่านี้

## บริบท/ปัญหา (trace จากโค้ดจริง)

หน้าเป็น client component แบบ legacy fetch-on-flag ทั้งไฟล์ `app/(dashboard)/settings/payment-methods/page.tsx`

| # | สิ่งที่เห็นบนมือถือ | ต้นเหตุในโค้ด |
|---|---|---|
| 1 | รายการเป็นตารางเลื่อนแนวนอน | `page.tsx:208` `<div className="overflow-x-auto">` — K16 เอา `hidden … sm:block` ออกเพื่อให้แถวไม่หาย (`docs/keen/K16-RESULT.md`) แต่ยังไม่มีมุมมองมือถือ ตาราง 5 คอลัมน์ (`:211-217`) จึงกว้างเกิน 375px; skeleton ก็ประกาศว่าไม่มี mobile card (`:167` `hasMobileCards={false}`) |
| 2 | ไม่มีช่องทาง = การ์ดว่าง | `:221-226` แถวเดียว "ไม่พบข้อมูล" ใน `TableCell colSpan={5}` + footer "แสดง 0 จาก 2 ช่องทางสูงสุด" (`:277-281`) — ไม่บอกว่าหน้านี้มีไว้ทำอะไร และปุ่มเพิ่มอยู่บนสุดแยกจากการ์ด |
| 3 | ปุ่ม "เพิ่มช่องทางใหม่" เป็นรูปตึก | `:5` import `Building2`, `:194` `<Building2 …/>` — หน้า settings อื่นใช้ `Plus` (เช่น special-charge/utility-rates) |
| 4 | ลิงก์ "จัดการพื้นที่ทำงานทั้งหมด" อยู่บนสุดของหน้า | **ไม่ได้มาจากหน้านี้** — มาจาก settings layout: `app/(dashboard)/settings/layout.tsx:16` และ `:24` render `<WorkspaceManageLink/>` เหนือ `children` ของ**ทุกหน้าใน `/settings`** (`components/settings/workspace-manage-link.tsx:18-27`, `mb-6 flex justify-end`) — เพิ่มใน `a2a5b44` เหตุผลที่คอมเมนต์ `workspace-manage-link.tsx:9-12`: ตอนตั้งค่ายังไม่ครบ `OnboardingShell` ไม่มี Sidebar (`components/settings/onboarding-shell.tsx:23-24`) จึงไม่มีทางกลับไปสลับหอพัก; แต่ตอนตั้งค่าครบแล้ว `DashboardShell` มีเมนู "พื้นที่ทำงาน" ปักบนสุดของ Sidebar อยู่แล้ว (`components/dashboard/sidebar.tsx:76-77`, seed `prisma/seed.ts:364-369` url `/workspaces`) → ในโหมดปกติลิงก์นี้ซ้ำกับ Sidebar และไม่เกี่ยวกับเนื้อหาหน้า |
| 5 | ช่องว่างใหญ่ใต้หัวการ์ด | `components/ui/card.tsx:11` `Card` มี `flex-col gap-6 py-6` + `page.tsx:204` `CardHeader className="pb-4"` → ระหว่างหัวการ์ด "รายการช่องทางการชำระเงิน" กับตาราง ~40px (gap 24 + pb 16) และหัวการ์ดซ้ำความหมายกับ h1 ของหน้า |

สิ่งที่ต้องคงไว้ (อ่านแล้ว):
- `PaymentSetupSkip` (`components/PaymentSetupSkip.tsx:21`) แสดงเฉพาะ `total === 0 && !paymentStepDone`; หน้า render ที่ `page.tsx:198-202` ระหว่างหัวหน้ากับการ์ด, `handleSkipped` `:171-177` (refresh / push `/settings` ตาม `nextAfterPaymentSkip`)
- เพดาน: `MAX_PAYMENT_METHODS_PER_WORKSPACE = 2` (`:34`), ปุ่มเพิ่ม disabled + title "จำกัดสูงสุด 2 ช่องทางต่อหอพัก" (`:188-192`) — server ก็ enforce เองอยู่แล้ว
- `useRequirePermission('view_setting')` (`:87`)
- K16 guard `architecture/mobileListVisibility.ts:36-41`: ไฟล์ที่มี `<Table` และ `hidden … sm:block` ต้องมี `sm:hidden` ในไฟล์เดียวกัน (หรืออยู่ใน `SPLIT_MOBILE_VIEWS`); `findSkeletonMismatch` (`:44-49`) ห้ามซ่อนตารางถ้ายังส่ง `hasMobileCards={false}`
- E2E K16 `e2e/settings/mobileListRows.e2e-spec.ts:44-66` (Rule A/B ที่ 375px) หาแถวด้วย `table tbody tr` — ต้องปรับเป็นการ์ดในงานนี้ (ดู Tests)
- E2E K9-1 `e2e/settings/skipPaymentSetup.e2e-spec.ts:34-36` หาข้อความคำอธิบาย + ปุ่ม "ข้ามไปก่อน ใส่ทีหลังได้" — ไม่เปลี่ยน
- Decision 1 ของ `docs/keen/k9-onboarding-skip-payment-plan.md:86` "Block nothing" → ห้ามมีคำว่าต้องใส่ข้อมูลรับเงินก่อนส่งบิล

## แนวทางแก้ไข

### Backend
ไม่มี — ไม่แตะ action/usecase/repository/schema

### Frontend

แยก component ใหม่ใน `app/(dashboard)/settings/payment-methods/components/` (ทดสอบแยกได้โดยไม่ต้อง mock action ของหน้า):

- `paymentMethodDisplay.tsx` — ย้าย `StatusBadge`, `QrThumbnail`, `ChannelDetail` ออกจาก `page.tsx:36-84` (โค้ดเดิม ไม่เปลี่ยนพฤติกรรม) + helper `paymentTypeLabel(type)` แทน ternary `:232` เพื่อใช้ร่วมกันระหว่างตารางกับการ์ด
- `PaymentMethodCard.tsx` — การ์ดมือถือ 1 ใบต่อ 1 ช่องทาง (pattern เดียวกับ `SpecialChargeCard` ใน `settings/special-charge/page.tsx:46-95`)
- `PaymentMethodEmptyState.tsx` — สถานะว่าง

#### ข้อ 1 · รายการบนมือถือ = การ์ด, desktop = ตารางเดิม

ก่อน:
```
┌ รายการช่องทางการชำระเงิน ───────────────┐
│ ชื่อที่แสดง │ ประเภท │ รายละเอียด │ เปิด… →  (เลื่อนแนวนอน)
└──────────────────────────────────────────┘
```
หลัง (375px):
```
┌──────────────────────────────────────┐
│ [QR]  บัญชีหลัก                 [⋯] │
│       พร้อมเพย์ · 0812345678         │
│       ● เปิดใช้งาน                   │
├──────────────────────────────────────┤
│ [QR]  บัญชีธนาคาร               [⋯] │
│       โอนผ่านธนาคาร · กสิกรไทย       │
│       นาย ก · 123-4-56789-0          │
│       ● ปิดใช้งาน                    │
└──────────────────────────────────────┘
แสดง 2 จาก 2 ช่องทางสูงสุด
```
- `page.tsx`: ใน `CardContent` เพิ่ม `<div className="grid gap-3 p-4 sm:hidden">{data.map(→ <PaymentMethodCard …/>)}</div>` และเปลี่ยน wrapper ตาราง `:208` เป็น `hidden overflow-x-auto sm:block` (คู่ `sm:hidden`/`hidden sm:block` ในไฟล์เดียวกัน → K16 guard ผ่าน)
- `PaymentMethodCard` props `{item, onEdit, onDelete}`: QR thumbnail (`QrThumbnail` เดิม), `item.label` (truncate), บรรทัดประเภท `paymentTypeLabel` + (`promptPayId` | `bankName`), บรรทัดบัญชี `accountName · accountNumber` เฉพาะ BANK_TRANSFER, `StatusBadge`, เมนู `⋯` ที่มี "แก้ไข"/"ลบ" และ `sr-only` "Open menu" เหมือนตาราง (E2E ใช้ชื่อนี้) — handler ของหน้า `handleOpenEditItem`/`handleDeleteDialogOpen` เดิม
- ข้อความยาว (ชื่อบัญชี/เลขบัญชี) ใช้ `min-w-0` + `truncate`/`break-all` ไม่ให้ดันการ์ดเกิน 375px
- skeleton `:167` → `hasMobileCards={true}` (default) ให้ loading ตรงกับหน้าจริง
- `key` ใช้ `item.id` แทน `index` (`:229`) ทั้งตารางและการ์ด

#### ข้อ 2 · สถานะว่าง

ก่อน: การ์ด "รายการช่องทางการชำระเงิน" + "ไม่พบข้อมูล" + "แสดง 0 จาก 2 ช่องทางสูงสุด"; ปุ่มเพิ่มอยู่บนหัวหน้า

หลัง (`total === 0`) — แทนการ์ดรายการทั้งใบ:
```
[กล่องข้าม K9-1 — แสดงเฉพาะตอน onboarding, ตำแหน่งเดิม]
┌──────────────────────────────────────┐
│               (Wallet)               │
│      ยังไม่มีช่องทางรับเงิน            │
│  ใส่บัญชีธนาคารหรือพร้อมเพย์ของหอ …   │
│  ยังไม่ใส่ก็ส่งบิลได้ตามปกติ …        │
│      [ + เพิ่มช่องทางชำระเงิน ]       │
└──────────────────────────────────────┘
```
- `PaymentMethodEmptyState` props `{onAdd}` — `Card` เส้นประ, ไอคอน `Wallet`, ข้อความจาก message group ใหม่ (ด้านล่าง), ปุ่มเรียก `handleOpenAddItem` เดิม (`:115-119`)
- ตอน `total === 0` **ซ่อนปุ่มเพิ่มบนหัวหน้า** ให้เหลือปุ่มหลักปุ่มเดียว (เพดานไม่เกี่ยว เพราะ 0 < 2 เสมอ); `total > 0` ปุ่มบนหัวหน้ากลับมาเหมือนเดิมพร้อม disabled ที่ 2
- `PaymentSetupSkip` อยู่ตำแหน่งเดิม (ใต้หัวหน้า เหนือ empty state) ไม่แก้ไฟล์ ไม่เปลี่ยน props
- ข้อความไม่มีคำว่า "ต้อง"/"จำเป็น"/"ก่อนส่งบิล" (decision 1) — ประโยคที่ 2 บอกตรงข้ามคือส่งบิลได้ และสอดคล้องกับกล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" ของ K9-2

#### ข้อ 3 · ไอคอนปุ่มเพิ่ม

ก่อน: `Building2` (`:194`) · หลัง: `Plus` — ตรงกับปุ่มเพิ่มของหน้า settings อื่น และสื่อ "เพิ่ม" ไม่ใช่ "หอพัก" (`Building2` ใช้เป็นไอคอนพื้นที่ทำงาน/หอพักในแอปอยู่แล้ว จึงยิ่งชวนสับสนกับลิงก์ข้อ 4) — ตัด `Building2` ออกจาก import

#### ข้อ 4 · ลิงก์ "จัดการพื้นที่ทำงานทั้งหมด"

ก่อน: ทุกหน้าใน `/settings` มีปุ่ม outline ชิดขวาบนสุด (`settings/layout.tsx:16,24`) ทั้งโหมด onboarding และโหมดปกติ

ข้อเสนอ — **ไม่ย้ายมาไว้หน้านี้หน้าเดียว** (ลิงก์นี้ไม่เกี่ยวกับช่องทางชำระเงินเลย การย้ายมาที่นี่จะยิ่งแปลก และทำให้หน้า settings อื่นช่วง onboarding ไม่มีทางกลับ `/workspaces`) แต่**ย้ายจาก settings layout ไปไว้ใน chrome ของ `OnboardingShell`** ซึ่งเป็นที่เดียวที่มันจำเป็นจริง:
- `settings/layout.tsx`: เอา `<WorkspaceManageLink/>` ออกทั้ง 2 จุด (`:16`, `:24`) — branch ตั้งค่าครบกลับเป็น `children` อย่างเดียว
- `onboarding-shell.tsx:40-52`: แถวบนที่มีปุ่มออกจากระบบ เปลี่ยนเป็น `flex justify-between` แล้ววาง `<WorkspaceManageLink/>` ทางซ้าย (ปรับ component ให้รับ `className` เพื่อตัด `mb-6` และใช้ `variant="ghost" size="sm"` ให้เข้ากับปุ่มออกจากระบบ) — ข้อความเดิม ไม่มี string ใหม่
- โหมดปกติ: ใช้เมนู "พื้นที่ทำงาน" ที่ปักบน Sidebar (`sidebar.tsx:76-77`) ซึ่งมีอยู่แล้ว (มือถือเปิดผ่านปุ่มเมนู)
- ผลกับหน้าอื่น: ช่วง onboarding ทุกหน้า (ไม่ใช่แค่ `/settings`) เห็นลิงก์ใน shell — ไม่มีผลเสีย เพราะ `(protected)` บล็อกหน้าอื่นไว้แล้ว; ข้อยกเว้น `/settings/plan/orders` (`workspace-manage-link.tsx:16`) ยังทำงานเหมือนเดิมเพราะเช็คใน component
- เมนู Sidebar gate ด้วย feature `workspace_management` + `view_workspace` ส่วน `WorkspaceManageLink` gate แค่ `view_workspace` — ตรวจแล้วใน seed ทุกแผนมี
  `workspace_management`: แผนขายทุกตัว `prisma/planCatalog.ts:47`, Reference `:61`, FreeTrial `prisma/seed.ts:25` และ role ทุกตัวในหอได้ `view_workspace`
  (`prisma/seed.ts:318-325`) → ทุกคนที่เห็นลิงก์วันนี้เห็นเมนู Sidebar แทน (ตรวจกับ DB dev/staging/prod ด้วยตาตอน manual verification ว่าเมนู "พื้นที่ทำงาน" ขึ้นจริง)

ทางเลือกที่ไม่แนะนำ: (ก) ซ่อนเฉพาะ path `/settings/payment-methods` ใน component — แก้แค่อาการ หน้า settings อื่นยังมีปุ่มลอย (ข) ย้ายมาหน้านี้หน้าเดียว — เหตุผลด้านบน

#### ข้อ 5 · ช่องว่างใต้หัวการ์ด

ก่อน: `Card` `gap-6 py-6` + `CardHeader pb-4` → ~40px ระหว่างหัวการ์ดกับรายการ

หลัง: `<Card className="gap-0 overflow-hidden py-0">` + `<CardHeader className="px-4 pt-4 pb-3 sm:px-6">` (ไม่ใช้ class `border-b` บน header เพราะ `card.tsx:24` เติม `pb-6` ให้อัตโนมัติ) → หัวการ์ดชิดรายการ ~12px, footer `:277` คงเดิม — ไม่แก้ `components/ui/card.tsx` และไม่แก้ `SettingsListSkeleton` (ใช้ร่วม 7 หน้า; skeleton ต่างกันไม่กี่ px ยอมรับได้)

### ข้อความใหม่ (message group ให้ Norm แก้ทีหลัง)

group ใหม่ `paymentMethodPage` — `messages/key/content/paymentMethodPage.ts` (`contentPaymentMethodPageKey`, key `content.paymentMethodPage.*`) +
`messages/locales/th/content/paymentMethodPage.ts` (`contentPaymentMethodPage`) และลงทะเบียนใน `messages/key/content/index.ts` + `messages/locales/th/content/index.ts`
(แบบเดียวกับ group `paymentSetup` ของ K9) — ใช้ผ่าน `t(MessageKeyMap.content.paymentMethodEmpty…)`

| key | ข้อความ (ร่าง) | ที่ใช้ |
|---|---|---|
| `paymentMethodEmptyTitle` | ยังไม่มีช่องทางรับเงิน | หัว empty state |
| `paymentMethodEmptyMessage` | ใส่บัญชีธนาคารหรือพร้อมเพย์ของหอ แล้วบิลที่ส่งให้ผู้เช่าจะแสดงเลขบัญชีหรือ QR ให้โอนเข้าบัญชีคุณได้เลย | คำอธิบายหน้านี้ |
| `paymentMethodEmptyNote` | ยังไม่ใส่ก็ส่งบิลได้ตามปกติ — บิลจะให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง | บรรทัดรอง (decision 1) |
| `paymentMethodEmptyAddButton` | เพิ่มช่องทางชำระเงิน | ปุ่มใน empty state |

ไม่มีข้อความใหม่อื่น — การ์ดมือถือใช้ข้อความเดิมของหน้า ("พร้อมเพย์", "โอนผ่านธนาคาร", "เปิดใช้งาน"/"ปิดใช้งาน", "แก้ไข", "ลบ") ซึ่งยัง hardcode อยู่ใน `page.tsx`
ตามเดิม (การย้ายข้อความเดิมเข้า group ไม่อยู่ในขอบเขต K17 — ถ้าอยากให้ Norm แก้ได้ด้วย บอกได้ จะย้ายในงานเดียวกัน)

### ไม่ทำใน K17
- ไม่ migrate หน้าเป็น SSR-first (CLAUDE.md แนะนำตอนแก้หน้าใหญ่) — `handleSkipped`/`isFetch` ผูกกับ flow K9-1 ที่ให้คงไว้ การย้ายเป็น `router.refresh()` เปลี่ยนจังหวะ redirect ของ onboarding; เสนอเป็นงานแยกถ้าต้องการ
- ไม่แก้ฟอร์ม `components/payment-method/form.tsx` / dialog

## Tests

### Business rule tests

- **Rule A — มือถือเห็นทุกช่องทางที่ระบบนับ เป็นการ์ดที่อ่านได้ ไม่ต้องเลื่อนแนวนอน**
  - E2E (ปรับ `e2e/settings/mobileListRows.e2e-spec.ts` Rule A): `it('on a 375px screen every payment method the footer counts is a visible card')` — นับ `[data-testid="payment-method-card"]` ที่ visible = ตัวเลขใน footer, และ `document.documentElement.scrollWidth <= 375`
  - Component `PaymentMethodCard.spec.tsx`: `it('shows the PromptPay id for a PromptPay method')`, `it('shows bank, account name and number for a bank-transfer method')`, `it('shows whether the method is active')`
- **Rule B — แก้/ลบช่องทางได้จากมือถือ**
  - E2E (ปรับ Rule B): `it('on a 375px screen the card menu opens with edit and delete')` — หา `Open menu` ภายในการ์ดแทน `table tbody tr`
  - Component: `it('calls onEdit / onDelete from the card menu')`
- **Rule C — desktop ยังเป็นตารางเดิม** — E2E Rule C เดิม (1280px, `table tbody tr`) ต้องผ่านโดยไม่แก้
- **Rule D — หน้าว่างบอกว่าหน้านี้มีไว้ทำอะไร และมีปุ่มเพิ่มชัดเจนปุ่มเดียว**
  - `PaymentMethodEmptyState.spec.tsx`: `it('explains what payment methods are for and offers one add button that opens the form')`
  - `it('never says payment info is required before sending bills')` — ข้อความทั้งหมดไม่ match `/ต้องใส่|จำเป็น|ก่อนส่งบิล/` (decision 1)
- **Rule E — กล่องข้าม K9-1 ไม่เปลี่ยน** — `PaymentSetupSkip.spec.tsx` / `paymentSetupSkipNext.spec.ts` เดิมผ่านโดยไม่แก้ + `e2e/settings/skipPaymentSetup.e2e-spec.ts` ผ่าน (ข้อความ + ปุ่มข้าม + พาไปแดชบอร์ด)
- **Rule F — เพดาน 2 ช่องทางยังอยู่** — page spec ใหม่ `page.spec.tsx` (mock `paymentMethodListAction`): `it('disables the add button when the dorm already has 2 methods')`, `it('shows the empty state instead of the list when the dorm has none')`
- **Rule G — ทางไป /workspaces ยังมีตอน onboarding แต่ไม่ลอยในหน้า settings ปกติ**
  - `onboarding-shell.spec.tsx`: `it('shows the workspace management link while setup is incomplete')`
  - `settings/layout.spec.tsx`: แก้ 2 assertion `:41`, `:53` เป็น `it('does not render the workspace link inside settings pages')`

### Wiring/plumbing tests
- `architecture/mobileListVisibility.spec.ts` ผ่านโดยไม่แก้ guard และไม่เพิ่ม `SPLIT_MOBILE_VIEWS` (การ์ดกับตารางอยู่ `page.tsx` เดียวกัน)
- `components/settings/workspace-manage-link.spec.tsx` เดิมผ่าน (+ กรณี `className` ถ้าเพิ่ม prop)
- key ใหม่ 4 ตัวมีใน `th` locale (test ความครบของ message ที่มีอยู่ ถ้ามี — ถ้าไม่มีจะครอบด้วย component test ว่าไม่ render key ดิบ)

## Verification

1. `pnpm lint` (max-warnings 0)
2. `pnpm exec tsc --noEmit`
3. `pnpm test` (รวม `architecture/*`)
4. `pnpm build` แล้ว `git checkout -- next-env.d.ts`
5. `pnpm test:e2e e2e/settings/mobileListRows.e2e-spec.ts e2e/settings/skipPaymentSetup.e2e-spec.ts` (warm `pnpm dev` ก่อน, รันทีละ task)
6. ไม่ต้อง `pnpm test:int` (ไม่แตะ repository/schema) · `make e2e-prodlike` เจ้าของรันตอน release ตามปกติ (ไม่มี cache/session)
7. Manual ที่ 375/390px และ 1280px: หอที่มี 0 / 1 PromptPay / 2 (PromptPay + ธนาคาร ชื่อบัญชียาว) — ไม่มีเลื่อนแนวนอน, เมนู ⋯ แก้/ลบได้, ปุ่มเพิ่ม disabled ที่ 2,
   หอใหม่ (onboarding) เห็นกล่องข้าม + empty state + ลิงก์ "จัดการพื้นที่ทำงานทั้งหมด" ในแถวบนของ shell, หอที่ตั้งค่าครบไม่เห็นลิงก์นั้นในหน้า settings แต่เห็นเมนู "พื้นที่ทำงาน" ใน Sidebar
