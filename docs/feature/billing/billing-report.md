# Billing Report — หน้า `/billing/report`

> สถานะ: **✅ Implemented (ดีไซน์เดิม: การ์ดต่อห้อง) → 🔄 กำลังปรับดีไซน์ใหม่ตาม feedback** — ดู §2.0
> (Revision) ก่อน implement ต่อ

## 0. Revision Log

- **2026-07-25** — Implement รอบแรกเสร็จแล้ว (การ์ดต่อห้อง `BillingReportRoomCard` แสดงตารางมิเตอร์ + รายการ
  invoiceItems แยกกัน) แต่ user feedback หลังใช้งานจริง: **"data is many duplicate and user don't
  understand, i want to display like accounting report"** — ปัญหาคือการ์ดแสดงยอดเงินซ้ำ 2 ที่ในห้องเดียวกัน
  (ตารางมิเตอร์แสดงยอดค่าน้ำ/ค่าไฟ แล้วรายการ invoiceItems ด้านล่างแสดงยอดเดียวกันซ้ำอีกรอบในรูป
  UTILITY item) และเลย์เอาต์แบบการ์ดกระจายไม่คุ้นตาแบบรายงานบัญชี → user เลือก
  **"ตารางสรุปแบบบัญชี 1 แถว/ห้อง"** (rent roll style) จาก 3 ตัวเลือกที่เสนอ ดู §2.0 สำหรับดีไซน์ใหม่ที่แทนที่
  §2.4 เดิม

## 1. บริบท/ปัญหา

หน้า `/billing` (operational) ให้จัดการรอบบิลแบบ interactive (เลือกห้อง, generate, publish, mark paid, edit
invoice) และมี `CycleSummaryDialog` (modal) ให้ดู breakdown ยอดคร่าวๆ ของรอบบิลที่กำลังดูอยู่ ส่วน
`/billing/audit-log` เป็น timeline ของ "การกระทำ" (GENERATE/PUBLISH/MARK_PAID/...) ไม่ใช่ตัวเลขทางการเงิน —
**ยังไม่มีหน้าไหนที่แสดงรายละเอียดทางการเงินแบบเต็ม** ของรอบบิลหนึ่งเดือน ระดับ
`BillingCycle → Invoice (ต่อห้อง) → InvoiceItem (แต่ละบรรทัด)` ในที่เดียว ที่ดูง่าย พิมพ์ได้ และ export
ได้ — งานนี้คือหน้ารายงานนั้น

**Decision จาก AskUserQuestion กับ user:**
- Scope: **หน้ารายละเอียดของรอบบิลเดียว** (ไม่ใช่ตารางข้ามหลายเดือน) — ดู "ทุกรายละเอียด" ของเดือนที่เลือก ลง
  ถึงระดับ invoiceItem
- Route: หน้าใหม่ `/billing/report` (แยกจาก `/billing` และ `/billing/audit-log`)
- Export: CSV + Print/PDF (แบบเดียวกับ `/billing/audit-log`)

### ข้อมูลที่ต้องใช้มีอยู่แล้วทั้งหมด — ไม่ต้องแก้ backend

ยืนยันจากโค้ดที่อ่านแล้ว: `billingCycleAction` (`server/billing/infrastructure/actions/billingCycle.action.ts`)
→ `BillingCycleOrchestrator.execute()` (`server/billing/applications/billing-cycle/billingCycle.orchestrator.ts`)
คืนค่า `IResponseBillingCyclePeriod` ที่มี `invoice: IResponseInvoiceDetail[]` ครบทุกห้อง (occupied rooms
ทั้งหมด ไม่ใช่แค่ห้องที่ออกบิลแล้ว) แต่ละห้องมี `invoiceItems: IResponseInvoiceItem[]` (ครบทุก
category/amount/isActive/reason) และ `meter: IResponseMeterReading[]` (เลขมิเตอร์ก่อน/หลัง + ยอดเงิน) —
**Action นี้ถูกใช้อยู่แล้วโดย `/billing` page** (`app/billing/page.tsx:130` เป็นต้นไป) ดังนั้นหน้ารายงานนี้
**reuse `billingCycleAction` ตรงๆ ไม่ต้องเพิ่ม server action / orchestrator / repository query / Prisma
schema ใดๆ ทั้งสิ้น** — เข้าเกณฑ์เดียวกับที่ `docs/feature/billing/billing-cycle-summary.md` เคยตัดสินใจไว้
(feature นั้น implement ไปแล้ว เป็น `CycleSummaryDialog.tsx` ที่ import อยู่ใน `app/billing/page.tsx` แล้ว)

**ข้อควรระวังที่สืบทอดมาจาก `billing-cycle-summary.md` (ยังจริงอยู่):**
`BillingCyclePrismaRepository.findByMonth()` (`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:21-32`)
ใช้ `include: {invoices: {include: {items: true}}}` **ไม่ filter `isActive`** — `invoiceItems` ที่ frontend
ได้รับมีทั้งแถว active และแถวเก่าที่ถูก deactivate จากการแก้ไขบิล (revise) ปนกันมา **ต้อง filter
`item.isActive !== false` เองก่อนรวมยอด/แสดงผล/export ทุกจุด** มิเช่นนั้นยอดในรายงานจะเพี้ยน (นับแถวที่ถูก
แทนที่ไปแล้วซ้ำ)

## 2. แนวทางแก้ไข — Frontend-only

ไม่แตะ `server/billing/**` เลย งานทั้งหมดอยู่ใน `app/billing/report/` (ใหม่) + refactor เล็กน้อย 2 จุดใน
component ที่มีอยู่แล้ว (เพื่อ reuse logic ไม่ duplicate)

### 2.0 Revision: ตารางสรุปแบบบัญชี (แทนที่การ์ดต่อห้องเดิมใน §2.4)

**รูปแบบที่เลือก (rent-roll style):** ตาราง 1 แถว = 1 ห้อง, คอลัมน์ = แต่ละหมวดหมู่ค่าใช้จ่าย, แถวท้ายตาราง
= ผลรวมทุกคอลัมน์ — เหมือนตารางบัญชี/ใบสรุปยอดที่ accountant คุ้นเคย อ่านครั้งเดียวเห็นทุกห้องพร้อมกัน
ไม่ต้องไล่เปิดการ์ดทีละห้อง และ**ไม่มีของซ้ำ**เพราะแต่ละยอดเงินปรากฏแค่ 1 ช่องต่อ 1 ห้อง (ตัดตารางมิเตอร์
รายละเอียดออกจากรายงานนี้ไปเลย — เลขมิเตอร์ก่อน/หลังไม่ใช่ตัวเลข "บัญชี" อยู่แล้ว ดูได้จาก
`EditInvoiceDialog`/`InvoicePreviewDialog` ที่หน้า `/billing` แทนถ้าต้องการรายละเอียดระดับนั้น)

```
ห้อง   | ค่าเช่า | น้ำประปา | ไฟฟ้า | ส่วนกลาง | ค่าบริการ | ค่าบริการพิเศษ | ส่วนลด/ปรับปรุง | รวม    | สถานะ
A101   | 3,000  | 160     | 500  | 100     | 0        | 0             | -100           | 3,660  | PUBLISHED
A102   | 3,000  | 200     | 450  | 100     | 0        | 0             | 0              | 3,750  | PAID
-----------------------------------------------------------------------------------------------------
รวม     | 6,000  | 360     | 950  | 200     | 0        | 0             | -100           | 7,410  |
```

**คอลัมน์หมวดหมู่ใช้ชุดเดียวกับ `CATEGORY_ROWS` ที่ `BillingReportSummaryCard` ใช้อยู่แล้ว** (ไม่สร้าง
taxonomy ใหม่): `BASE_RENT`, `UTILITY_WATER`, `UTILITY_ELECTRIC`, `UTILITY_OTHER`, `SUBSCRIPTION`,
`COMMON_EXPENSE`, `ADJUSTMENT`, `SPECIAL_CHARGE` — คอลัมน์ที่ทุกห้องเป็น 0 ตลอดทั้งรอบบิล (เช่นไม่มีห้องไหนมี
`SPECIAL_CHARGE` เดือนนี้) **ซ่อนออกจากตาราง** (เหมือน `BillingReportSummaryCard` ที่กรอง
`categoryTotals.has(row.key)` อยู่แล้ว) กันตารางกว้างเกินความจำเป็น

**เปลี่ยน `computeCycleBreakdown` (ไม่ใช่เพิ่มฟังก์ชันคำนวณคู่ขนานใหม่)** — เพิ่ม field
`roomCategoryRows: RoomCategoryRow[]` ที่คำนวณยอดต่อห้องแยกตามคอลัมน์หมวดหมู่ **ครั้งเดียว** แล้วให้
`categoryTotals` (ที่ `BillingReportSummaryCard` ใช้อยู่แล้ว) sum จาก `roomCategoryRows` แทนการ loop
`invoicedRooms` แยกต่างหากเหมือนเดิม — ป้องกันมี logic แยก UTILITY_WATER/UTILITY_ELECTRIC/UTILITY_OTHER อยู่
2 ที่ (เสี่ยงเพี้ยนไม่ตรงกันถ้าแก้ที่เดียวลืมอีกที่ เหตุผลเดียวกับที่ extract `computeCycleBreakdown` ออกมาแต่แรก):

```ts
// app/billing/components/billing.types.ts (แก้ computeCycleBreakdown เดิม)
export interface RoomCategoryRow {
    roomId: string;
    roomName: string;
    status: 'DRAFT' | 'PUBLISHED' | 'PAID' | null;
    amounts: Record<string, number>; // key = CATEGORY_ROW key เช่น 'BASE_RENT' | 'UTILITY_WATER' | ... ไม่มี key = 0
    grandTotal: number;
}

export interface CycleBreakdown {
    categoryTotals: Map<string, number>;       // sum จาก roomCategoryRows.amounts (behavior เดิมไม่เปลี่ยน)
    statusBreakdown: Record<'DRAFT' | 'PUBLISHED' | 'PAID', {count: number; amount: number}>;
    grandTotal: number;
    roomStats: {total: number; invoiced: number; notInvoiced: number; meterReady: number};
    invoicedRooms: IResponseInvoiceDetail[];
    roomCategoryRows: RoomCategoryRow[];        // ★ เพิ่มใหม่ — ตาราง ledger ใช้ตรงๆ
}
```

`CycleSummaryDialog.tsx` ไม่ต้องแก้เลย (ใช้แค่ `categoryTotals`/`statusBreakdown`/`grandTotal`/`roomStats`
เหมือนเดิม, field ใหม่เป็น additive ไม่กระทบ behavior เดิม — มี `CycleSummaryDialog.spec.tsx` คอยจับ
regression อยู่แล้ว)

**CSV export ไม่เปลี่ยน** — ยังคง 1 แถวต่อ 1 invoiceItem ที่ active (ระดับรายละเอียดที่สุด) ตาม §2.6 เดิม
เพราะ user ขอ "all detail" ระดับ invoiceItem ไว้ตั้งแต่ scope แรก ตารางบนหน้าเว็บเป็นแค่ "สรุปให้อ่านง่าย"
ส่วน CSV ยังเป็น export ระดับ detail สำหรับ reconciliation แยกวัตถุประสงค์กัน

**Mobile/responsive:** ตารางบัญชีนี้มีคอลัมน์ตายตัวเยอะ (สูงสุด 9 คอลัมน์) ไม่เหมาะแปลงเป็น card-per-room
แบบ pattern ปกติของโปรเจกต์ (ซึ่งจะกลับไปเป็นปัญหาเดิมที่ user บ่นพอดี) — ใช้ตาราง desktop เดียวทุก viewport
ห่อด้วย `overflow-x-auto` ให้ scroll แนวนอนบนจอเล็ก (เหมือนรายงานบัญชีจริงที่มักดูบนจอกว้าง/สั่งพิมพ์) —
เบี่ยงจาก convention "sm:hidden card / hidden sm:block table" ปกติของ CLAUDE.md โดยตั้งใจ เพราะ requirement
ของ feature นี้ (ต้องเหมือนรายงานบัญชี, ไม่ซ้ำ) สำคัญกว่า pattern list ทั่วไป

### 2.1 Refactor เพื่อ reuse (ก่อนสร้างหน้าใหม่)

`CycleSummaryDialog.tsx` มี `useMemo` คำนวณ `categoryTotals`/`statusBreakdown`/`grandTotal`/`roomStats` จาก
`cyclePeriod` อยู่แล้ว (บรรทัด 62–112) ซึ่งเป็นการคำนวณ**เดียวกันเป๊ะๆ**ที่หน้ารายงานนี้ต้องใช้ที่ส่วน "สรุปรอบบิล"
ด้านบนของรายงาน — จึงย้าย logic นี้ออกมาเป็น pure function `computeCycleBreakdown(cyclePeriod)` ใน
`app/billing/components/billing.types.ts` (ไฟล์ shared util ของทุกหน้า billing อยู่แล้ว) แล้วให้ทั้ง
`CycleSummaryDialog.tsx` และหน้ารายงานใหม่เรียกใช้ร่วมกันผ่าน `useMemo(() => computeCycleBreakdown(cyclePeriod), [cyclePeriod])`
— ไม่ inline คำนวณซ้ำสองที่

```ts
// app/billing/components/billing.types.ts (เพิ่ม)
export interface CycleBreakdown {
    categoryTotals: Map<string, number>;
    statusBreakdown: Record<'DRAFT' | 'PUBLISHED' | 'PAID', {count: number; amount: number}>;
    grandTotal: number;
    roomStats: {total: number; invoiced: number; notInvoiced: number; meterReady: number};
    invoicedRooms: IResponseInvoiceDetail[]; // เฉพาะห้องที่ออกบิลแล้ว (invoice.id truthy)
}

export function computeCycleBreakdown(cyclePeriod: IResponseBillingCyclePeriod | null): CycleBreakdown {
    // ย้าย logic เดิมจาก CycleSummaryDialog.tsx มาตรงนี้ทั้งหมด (categoryTotals แยก UTILITY_WATER/UTILITY_ELECTRIC/UTILITY_OTHER
    // ด้วยชื่อคงที่ตามเดิม, filter item.isActive !== false ทุกจุด, filter invoicedRooms = invoice.id truthy)
}
```

`CycleSummaryDialog.tsx` แก้ให้เรียก `computeCycleBreakdown(cyclePeriod)` แทน `useMemo` เดิม 4 ก้อน — พฤติกรรม
เดิมไม่เปลี่ยน (มี `CycleSummaryDialog.spec.tsx` อยู่แล้วคอยจับ regression)

เหตุผลที่ทำ refactor นี้ก่อน (ไม่ใช่ over-engineer): เป็นการคำนวณreal business logic เดียวกัน ถ้าไม่ extract
จะต้อง copy 50 บรรทัดมาไว้ในหน้าใหม่ ผิด DRY และเสี่ยง 2 จุดคำนวณเพี้ยนไม่ตรงกันถ้าแก้ที่เดียวลืมอีกที่ —
สอดคล้องกับหลัก "Domain Service (pure function, ไม่มี dependency)" ใน CLAUDE.md แม้จะเป็นฝั่ง frontend ก็ตาม
รูปแบบเดียวกัน

`auditReport.types.ts` มี `csvEscape()` (private function) ที่หน้ารายงานใหม่ต้องใช้ซ้ำเป๊ะๆสำหรับ CSV export —
เปลี่ยนจาก `function csvEscape` เป็น `export function csvEscape` (1 บรรทัด) แล้ว import ไปใช้ในไฟล์ export
ของหน้าใหม่ แทนการ copy logic escape ซ้ำ

### 2.2 โครงสร้างไฟล์ใหม่

```
app/billing/report/
├── page.tsx                                  # 'use client', fetch-on-flag, filter state, compose ด้านล่าง
└── components/
    ├── billingReport.export.ts               # exportInvoiceItemsToCsv(), exportReportToPdf()
    ├── billingReport.export.spec.ts
    ├── BillingReportSummaryCard.tsx           # หัวรายงาน + breakdown ตามหมวดหมู่/สถานะ/ห้อง (ใช้ computeCycleBreakdown)
    ├── BillingReportSummaryCard.spec.tsx
    ├── BillingReportLedgerTable.tsx           # ★ แทนที่ BillingReportRoomCard เดิม — ตาราง 1 แถว/ห้อง x คอลัมน์หมวดหมู่ + แถวรวม
    └── BillingReportLedgerTable.spec.tsx
```

> `BillingReportRoomCard.tsx`/`.spec.tsx` (ดีไซน์เดิม, implement ไปแล้วรอบแรก) ถูกลบทิ้งตอน implement
> revision นี้ — แทนที่ทั้งหมดด้วย `BillingReportLedgerTable`

**Reuse ตรงๆ ไม่สร้างใหม่:**
- `NoCycleEmptyState` — ย้ายจาก `app/billing/audit-log/components/` เป็น shared component
  `app/billing/components/NoCycleEmptyState.tsx` (ไฟล์เดิมไม่ผูกกับ audit-log เลย เป็น presentational
  ล้วนๆ) แล้วอัปเดต import ใน `app/billing/audit-log/page.tsx` ให้ชี้ที่ใหม่ — ย้ายไฟล์ 1 ไฟล์ + แก้ import 1
  บรรทัดในไฟล์เดิม ความเสี่ยงต่ำ
- `AuditReportMonthFilterCard` — reuse เดิมโดยไม่ย้าย (import ตรงจาก
  `app/billing/audit-log/components/AuditReportMonthFilterCard` เข้ามาในหน้าใหม่) เพราะ component นี้
  generic อยู่แล้ว (`month`/`year`/`onChange` props ล้วนๆ ไม่มี audit-log-specific logic) การย้ายไฟล์เพิ่มความ
  เสี่ยงโดยไม่ได้อะไรเพิ่มจากการ import ข้าม route folder ตรงๆ (Next.js `app/` ไม่มีการบังคับ domain boundary
  แบบ `server/` — ESLint guard `ddd-boundaries` ใช้กับ `server/**` เท่านั้น) — ถ้า reviewer อยากให้ย้ายเป็น
  shared ด้วยเหมือน `NoCycleEmptyState` แจ้งได้ตอน review แผนนี้
- `categoryMeta`/`formatCurrency`/`formatReading`/`formatBillingPeriod`/`monthOptions`/`getCycleStyle` จาก
  `app/billing/components/billing.types.ts` — ใช้ตรงๆ เหมือนหน้าอื่นทุกหน้า
- `Sidebar`/`TopBar` layout pattern เหมือน `app/billing/audit-log/page.tsx` ทุกประการ (รวม `print:hidden` บน
  sidebar/topbar/filter/ปุ่ม export)

### 2.3 `page.tsx`

```tsx
'use client'
export default function BillingReportPage() {
    const [month, setMonth] = useState(() => new Date().getMonth() + 1);
    const [year, setYear] = useState(() => new Date().getFullYear());
    const [cyclePeriod, setCyclePeriod] = useState<IResponseBillingCyclePeriod | null>(null);
    const [isFetch, setIsFetch] = useState(true);

    useEffect(() => {
        async function fetchData() {
            const res = await billingCycleAction({filter: {cycleMonth: month, cycleYear: year, workSpaceId: ''}, skip: 0, take: 1000});
            if (isResponseError(res)) { setCyclePeriod(null); setIsFetch(false); return; }
            setCyclePeriod(res);
            setIsFetch(false);
        }
        if (isFetch) fetchData();
    }, [isFetch, month, year]);

    useEffect(() => { setIsFetch(true); }, [month, year]);

    const breakdown = useMemo(() => computeCycleBreakdown(cyclePeriod), [cyclePeriod]);
    const hasCycle = !!cyclePeriod?.id;

    // render: Sidebar/TopBar (print:hidden) → header (title + MonthFilterCard + CSV/PDF buttons, print:hidden)
    // → !hasCycle ? <NoCycleEmptyState/> : <BillingReportSummaryCard breakdown={breakdown} cyclePeriod={cyclePeriod}/>
    //   + <BillingReportLedgerTable rows={breakdown.roomCategoryRows}/>
}
```

**ห้องที่ยังไม่ออกบิล** (`invoice.id` undefined) **ไม่ render เป็นการ์ดรายละเอียด** (ไม่มี invoiceItems ให้
แสดง) — นับรวมอยู่ใน `breakdown.roomStats.notInvoiced` ที่ `BillingReportSummaryCard` แสดงเป็นตัวเลขเดียว
พอ (เหมือน `CycleSummaryDialog` เดิมทำ) กันไม่ให้รายงานยาวเปล่าประโยชน์ด้วยห้องที่ไม่มีอะไรให้รายงาน

### 2.4 `BillingReportLedgerTable.tsx`

รับ `rows: RoomCategoryRow[]` (จาก `breakdown.roomCategoryRows`) เป็น prop ตรงๆ — component นี้**ไม่คำนวณเอง**
(pure presentational, คำนวณทำใน `computeCycleBreakdown` แล้วครั้งเดียวตาม §2.0):

- คอลัมน์ = `CATEGORY_ROWS` (import เดียวกับที่ `BillingReportSummaryCard` ใช้ — ย้าย `CATEGORY_ROWS` const
  ไปไว้ที่ `app/billing/components/billing.types.ts` ให้ทั้งสอง component reuse แทนที่จะประกาศซ้ำในไฟล์เดิม
  `BillingReportSummaryCard.tsx`) **กรองคอลัมน์ที่ทุกแถวเป็น 0 ออก** เหมือนที่ summary card กรอง
  `categoryTotals.has(row.key)` อยู่แล้ว
- แถวข้อมูล: `ห้อง` (link/text) + badge สถานะ (`getCycleStyle(row.status)`) + ยอดต่อคอลัมน์
  (`formatCurrency(row.amounts[key] ?? 0)`, ติดลบสีแดงเหมือนเดิม) + `รวม` (`formatCurrency(row.grandTotal)`)
- แถวท้ายตาราง (footer, `<tfoot>`): label "รวมทั้งหมด" + ผลรวมแต่ละคอลัมน์
  (`breakdown.categoryTotals.get(key)`) + `breakdown.grandTotal` — เน้น bold/พื้นหลังต่าง ให้เห็นชัดว่าเป็น
  yod รวม เหมือนรายงานบัญชีจริง
- ห่อ `<table>` ด้วย `<div className="overflow-x-auto">` ทุก viewport (เหตุผล mobile ดู §2.0)
- ห้องที่ยังไม่ออกบิล **ไม่มีแถวในตารางนี้** (`roomCategoryRows` มาจาก `invoicedRooms` เท่านั้น เหมือนเดิม)

### 2.5 `BillingReportSummaryCard.tsx`

เนื้อหาเดียวกับที่ `CycleSummaryDialog.tsx` แสดงอยู่ในปัจจุบัน (category breakdown + status breakdown + room
stats + grand total) แต่ render เป็น section ธรรมดาในหน้า (ไม่ใช่ modal) รับ `breakdown: CycleBreakdown` +
`cyclePeriod` (สำหรับ header เดือน/ปี/ช่วงวันที่/สถานะรอบบิล) เป็น prop ตรงๆ — เพิ่ม header ช่วงวันที่บิล
(`formatBillingPeriod`) เหมือน `CycleSummaryDialog` มี

### 2.6 `billingReport.export.ts`

```ts
export function exportInvoiceItemsToCsv(cyclePeriod: IResponseBillingCyclePeriod | null): void {
    const invoicedRooms = (cyclePeriod?.invoice ?? []).filter((inv) => !!inv.id);
    const header = ["ห้อง", "สถานะบิล", "หมวดหมู่", "รายการ", "จำนวนเงิน", "ยอดรวมห้อง"];
    const rows = invoicedRooms.flatMap((inv) =>
        inv.invoiceItems
            .filter((item) => item.isActive !== false)
            .map((item) => [inv.roomName, inv.status ?? "-", categoryMeta[item.category].label, item.name, formatCurrency(item.amount), formatCurrency(inv.grandTotal)])
    );
    // ... csvEscape (import จาก auditReport.types.ts) + BOM + Blob + download เหมือน exportEventsToCsv เป๊ะ
    // filename: billing-report-${cycleMonth}-${cycleYear}.csv
}

export function exportReportToPdf(): void { window.print(); } // เหมือน auditReport.types.ts เป๊ะ
```

**1 แถว CSV ต่อ 1 invoiceItem ที่ active** (ไม่ใช่ 1 แถวต่อห้อง) เพราะ user ขอ "all detail" ระดับ
invoiceItem — ตรงกับที่ scope ตอบไว้ใน AskUserQuestion

### 2.7 Sidebar Nav

เพิ่ม nav item ใน `components/dashboard/sidebar.tsx` (array เดียวกับที่มี `{name: "ประวัติการดำเนินการ", href: "/billing/audit-log", ...}`):

```ts
{name: "รายงานบิล", href: "/billing/report", icon: FileBarChart2},
```

(import `FileBarChart2` เพิ่มจาก `lucide-react`)

## 3. Tests

### Business rule tests (ความถูกต้องทางการเงินของรายงาน — ต้องมาก่อน)

ทดสอบผ่าน pure function `computeCycleBreakdown` และ `exportInvoiceItemsToCsv` โดยตรง (ไม่ต้อง mock อะไร —
รับ/คืนข้อมูลธรรมดา) และผ่าน component test ของ `BillingReportRoomCard`/`BillingReportSummaryCard`:

- **Rule A** — `it('excludes deactivated invoiceItems (isActive: false) from category totals, room subtotal display, and CSV rows')`
  ป้องกันนับแถวที่ถูก revise แทนที่ไปแล้วซ้ำ (ที่มาจาก `findByMonth()` ไม่ filter `isActive` ที่ query — ดู §1)
- **Rule B** — `it('excludes rooms without an invoice (invoice.id undefined) from the room-detail cards and CSV rows, counting them only in roomStats.notInvoiced')`
  ป้องกันรายงานแสดงห้องที่ยังไม่ออกบิลราวกับมีบิลจริง (grandTotal 0 ที่ดูเหมือนบิลออกแล้วแต่ไม่มีรายการ)
- **Rule C** — `it('sums each invoiced room active invoiceItem amounts to equal invoice.grandTotal')`
  sanity check ว่าตัวเลขที่แสดงต่อห้องสอดคล้องกันเอง (ถ้าไม่ตรง แปลว่ามี item active ที่ grandTotal ที่
  persist ไว้ไม่ได้ recompute ตาม — ควรเป็นสัญญาณเตือนตอน dev เหมือนที่ `billing-cycle-summary.md` เคยระบุไว้)
- **Rule D** — `it('sums all invoiced rooms grandTotal to equal cyclePeriod.totalAmount')`
  sanity check ระดับรอบบิลทั้งก้อน
- **Rule E** — `it('produces exactly one CSV row per active invoiceItem across all invoiced rooms, with comma/quote values escaped and UTF-8 BOM prefixed')`
- **Rule F** — `it('shows NoCycleEmptyState and disables CSV/PDF export buttons when no billing cycle exists for the selected month')`
  ป้องกัน export ไฟล์เปล่า/ไม่มีความหมายตอนยังไม่มีรอบบิล
- **Rule G** — `it('computes roomCategoryRows with exactly one row per invoiced room, columns summed from active invoiceItems only (isActive: false excluded)')`
  ป้องกันตาราง ledger แสดงยอดเพี้ยนจากแถวที่ถูก revise เหมือน Rule A แต่ตรวจที่ระดับ per-room-per-column
- **Rule H** — `it('sums roomCategoryRows column amounts and grandTotal to equal categoryTotals and grandTotal respectively')`
  sanity check ว่า refactor `computeCycleBreakdown` ให้ `categoryTotals` sum จาก `roomCategoryRows` (§2.0)
  ไม่ทำให้ตัวเลขสรุปกับตาราง ledger เพี้ยนไม่ตรงกัน — ป้องกัน regression ที่ user เจอมาก่อน (ข้อมูลไม่ตรงกันระหว่าง
  section ต่างๆ ในรายงานเดียว)

### Wiring/plumbing tests

- `BillingReportSummaryCard.spec.tsx` — render `breakdown` fixture (3 ห้อง: DRAFT/PUBLISHED/PAID, มี item
  `isActive: false` ปนอยู่) แล้ว assert ตัวเลขที่ renderตรงกับ fixture ที่ผ่าน `computeCycleBreakdown` แล้ว
  (ต้องยังผ่านหลังเพิ่ม field `roomCategoryRows` — field ใหม่เป็น additive)
- `BillingReportLedgerTable.spec.tsx` — render `rows` fixture ตรงๆ (ไม่ผ่าน `computeCycleBreakdown`, mock
  ข้อมูล table โดยตรงเหมือน `BillingReportSummaryCard.spec.tsx` เดิมทำกับ `breakdown`): assert จำนวนแถว =
  จำนวนห้อง, ซ่อนคอลัมน์ที่ทุกแถว 0, แถวท้ายตาราง (footer) เท่ากับผลรวมที่ส่งเข้ามา, ค่าติดลบแสดงสีแดง
- `billingReport.export.spec.ts` — สลับ mock `document.createElement`/`URL.createObjectURL` เหมือน pattern
  ทดสอบ CSV export อื่นในโปรเจกต์ (ถ้ามี — ตรวจตอน implement ว่า `auditReport.types.ts` มี spec คู่หรือไม่
  เพื่อ copy pattern mock)

**ไม่มี integration/E2E ใหม่** — ไม่มี DB query ใหม่ (reuse `billingCycleAction` เดิมที่มี coverage อยู่แล้วผ่าน
`/billing` page) ตาม "Pragmatic Testing" ใน CLAUDE.md

## 4. Verification

1. `pnpm lint` — ผ่านไม่มี error ใหม่ (รวม `ddd-boundaries` guard แม้ feature นี้ไม่แตะ `server/**` เลย)
2. `pnpm build` (หรือ `tsc --noEmit`) — ผ่านไม่มี type error
3. `pnpm test` — ผ่าน 100% รวม spec ใหม่ทั้งหมด + `CycleSummaryDialog.spec.tsx` เดิม (ต้องยัง pass หลัง
   refactor เรียก `computeCycleBreakdown`)
4. Manual verify บน `pnpm dev`:
   - เดือนที่ยังไม่มีรอบบิล → เห็น empty state, ปุ่ม export ปิดใช้งาน
   - เดือนที่มีรอบบิลจริง ผสมสถานะ DRAFT/PUBLISHED/PAID และมีอย่างน้อย 1 invoice ที่เคยถูก revise (มี
     invoiceItem `isActive: false` ปน) → ยอดที่รายงานแสดง (แต่ละแถว + แถวรวมท้ายตาราง) ต้องตรงกับที่เห็นใน
     `CycleSummaryDialog`/`EditInvoiceDialog` ของรอบเดียวกัน และตรงกับ `BillingReportSummaryCard` ด้านบน
     ตาราง (สอง section ต้องเลขตรงกันเป๊ะ — นี่คือจุดที่ user เจอปัญหา "ข้อมูลซ้ำ/ไม่เข้าใจ" มาก่อน)
   - กด CSV → เปิดไฟล์ด้วย Excel/Numbers ตรวจภาษาไทยไม่เพี้ยน, จำนวนแถวตรงกับจำนวน invoiceItem ที่ active
   - กด PDF → print preview ซ่อน sidebar/topbar/ปุ่มครบ เหลือแค่เนื้อหารายงาน, ตาราง ledger อ่านง่ายบนกระดาษ
     (ไม่ตัดคอลัมน์)
   - ทดสอบ mobile viewport (ตาราง scroll แนวนอนได้ ไม่ล้นจอ, แถวหัวตาราง/ท้ายตารางยังอ่านออก)
