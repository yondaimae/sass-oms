# Billing Cycle Summary Modal

> สถานะ: **รอ approve** — ห้าม implement จนกว่าจะ review เอกสารนี้แล้ว

## 1. เป้าหมาย

หน้า `/billing` (`app/billing/page.tsx`) ปัจจุบันมี `CycleSummaryCard` แสดงสรุปแบบย่อของรอบบิลที่กำลังดูอยู่
(จำนวนห้องที่เลือก/มิเตอร์ครบ/ออกบิลแล้ว + ยอดรวมทั้งก้อน) แต่ไม่มีทางดู **breakdown รายละเอียด** ว่ายอดรวมนั้น
ประกอบด้วยอะไรบ้าง (ค่าเช่า/ค่าน้ำไฟ/ค่าบริการเสริม/ส่วนกลาง/ส่วนลด-เพิ่มเติม/ค่าใช้จ่ายพิเศษ คิดเป็นเท่าไหร่แต่ละ
หมวด) และสถานะการชำระเงินของ invoice ในรอบนั้นแยกเป็นเท่าไหร่ (DRAFT/PUBLISHED/PAID)

Feature นี้เพิ่มปุ่ม **"ดูสรุปรายละเอียด"** บน `CycleSummaryCard` ที่เปิด **modal** แสดง breakdown ครบทั้งสองมิติ
(หมวดหมู่ค่าใช้จ่าย + สถานะการชำระ) ของรอบบิลที่กำลังเลือกอยู่

## 2. Scope — Frontend-only

> **Decision (พูดคุยแล้ว):** เคยพิจารณาให้ backend คำนวณ breakdown แทน (Prisma `groupBy`/SUM) เพื่อ
> performance แต่ข้อมูลที่ต้องใช้ **ถูก fetch มาครบอยู่แล้ว** ผ่าน `billingCycleAction` ตอนโหลดหน้า (สำหรับ
> ตารางหลัก + `EditInvoiceDialog`) ดังนั้นคำนวณฝั่ง server จะเป็นการยิง request ซ้ำเพื่อ recompute สิ่งที่ client
> มีอยู่ในมืออยู่แล้ว — จำนวนห้องต่อ workspace ปกติต่ำกว่า 100 ห้อง (ยืนยันจาก user) ทำให้ client-side `reduce()`
> เร็วกว่าและไม่มี extra round-trip แน่นอน จึง**คงไว้ที่ client-side** ตามแผนเดิม — ถ้าในอนาคตมี workspace ที่ห้อง
> เยอะจนกระทบ initial page load (ไม่ใช่ modal นี้) ค่อยพิจารณาปรับ data-fetching shape ของทั้งหน้าใหม่แยกต่างหาก

ข้อมูลที่ต้องใช้ทั้งหมด **มีอยู่แล้ว** ใน `cyclePeriod` (type `IResponseBillingCyclePeriod`) ที่ page fetch มา
ผ่าน `billingCycleAction` อยู่แล้ว (`app/billing/page.tsx:130-135`) — แต่ละ `invoice[]` มี `invoiceItems[]`
ครบทุก category/amount และ `status` อยู่แล้ว **จึงไม่ต้องเพิ่ม server action, orchestrator, repository query,
หรือ Prisma schema ใดๆ ทั้งสิ้น** — งานทั้งหมดอยู่ใน `app/billing/components/` เป็น derived/aggregated state
คำนวณฝั่ง client จาก data ที่มีอยู่แล้ว (เข้าเกณฑ์ "Frontend: State & Data Fetching Pattern" ใน CLAUDE.md ที่ใช้
`useMemo` สำหรับ derived state)

ยืนยันจากโค้ดที่อ่านแล้ว:
- `BillingCycleOrchestrator.execute()` (`server/billing/applications/billing-cycle/billingCycle.orchestrator.ts:50-83`)
  map `invoice.items` → `invoiceItems` ให้ทุกห้องอยู่แล้ว ไม่ว่าจะออกบิลแล้วหรือยัง (ห้องที่ยังไม่ออกบิล
  `invoiceItems: []`)
- `BillingCyclePrismaRepository.findByMonth()` (`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:21-32`)
  ใช้ `include: {invoices: {include: {items: true}}}` — **ไม่ filter `isActive`** ดังนั้น `invoiceItems` ที่
  frontend ได้รับ มีทั้งแถว active และแถวเก่าที่ถูก deactivate จากการแก้ไขบิล (revise) ปนกันมาด้วย

**ผลกระทบสำคัญ:** ฝั่ง frontend ต้อง filter `item.isActive !== false` เองก่อนรวมยอด — เหมือน pattern ที่
`handleOpenEditInvoice` ใน `page.tsx:359,375,384,392` ทำอยู่แล้วทุกจุด (filter `item.isActive` ก่อนใช้งาน
เสมอ) มิเช่นนั้นยอดรวมในสรุปจะเพี้ยน (นับแถวที่ถูกแทนที่ไปแล้วซ้ำ)

## 3. UI/UX

### 3.1 Trigger

เพิ่มปุ่ม icon-only (หรือ text button ขนาดเล็ก) ใน `CycleSummaryCard.tsx` วางไว้ข้าง header (แถวบนสุดที่มี
ไอคอน `FileText` + ชื่อเดือน/ปี) — โชว์เสมอเมื่อ card render แล้ว (ไม่ผูกกับ `existingCycle` เหมือนปุ่ม
"เผยแพร่ทั้งหมด/ยืนยันชำระแล้วทั้งหมด" ที่โชว์เฉพาะ DRAFT/PUBLISHED) เพราะอยากให้ดู breakdown ได้แม้ยังไม่มี
รอบบิลจริง (โชว่ empty state ในนั้นแทน) — ใช้ icon `PieChart` หรือ `Receipt` จาก `lucide-react`

```tsx
<Button size="sm" variant="ghost" onClick={onOpenSummary} className="shrink-0 gap-1.5">
    <PieChart className="h-4 w-4" /> ดูสรุปรายละเอียด
</Button>
```

### 3.2 Modal Content — `CycleSummaryDialog.tsx`

ใหม่: `app/billing/components/CycleSummaryDialog.tsx` ('use client', ใช้ `Dialog`/`DialogContent`/
`DialogHeader`/`DialogTitle` จาก `@/components/ui/dialog` — pattern เดียวกับ `GlobalActionDialog.tsx` และ
`InvoicePreviewDialog.tsx`)

โครงสร้างเนื้อหา (บนลงล่าง):

1. **Header** — เดือน/ปี (`monthOptions`), ช่วงวันที่บิล (`formatBillingPeriod`), badge สถานะรอบบิล
   (สี/label จาก `getCycleStyle`) — reuse ตรรกะเดียวกับส่วนบนของ `CycleSummaryCard`
2. **Empty state** — ถ้า `!cyclePeriod?.id` (ยังไม่มีรอบบิลจริงสำหรับเดือนนี้) แสดงข้อความ
   "ยังไม่มีรอบบิลสำหรับเดือนนี้" แล้วจบ (ไม่ต้อง render breakdown ด้านล่าง)
3. **สรุปตามหมวดหมู่ค่าใช้จ่าย (Category Breakdown)** — list/table แถวละ 1 category ที่ปรากฏจริง
   (`categoryMeta` — icon/label/color) เรียงตามลำดับคงที่ `['BASE_RENT','UTILITY','SUBSCRIPTION',
   'COMMON_EXPENSE','ADJUSTMENT','SPECIAL_CHARGE']` แสดง: ไอคอน, label, ยอดรวม (`formatCurrency`), % ของ
   grand total (progress bar บางๆ เหมือนที่ `CycleSummaryCard` ใช้กับ selectedCount/MAX_ROOMS_PER_GENERATION)
4. **สรุปตามสถานะ Invoice (Status Breakdown)** — 3 แถว DRAFT/PUBLISHED/PAID แสดงจำนวนห้อง + ยอดรวมต่อสถานะ
   ใช้สี/badge จาก `getCycleStyle(status)` เดียวกับที่ใช้ใน `InvoiceStatusBadge.tsx`
5. **สรุปห้อง** — จำนวนห้องทั้งหมด (occupied), ออกบิลแล้ว, ยังไม่ออกบิล, มิเตอร์ครบพร้อมออกบิล (เลขเดียวกับที่
   `CycleSummaryCard` โชว์อยู่แล้ว แต่ขยายให้เห็นครบทุกกลุ่มในที่เดียว)
6. **Grand Total footer** — ผลรวมทั้งหมด (ต้องเท่ากับ `cyclePeriod.totalAmount` ที่ backend ส่งมา — ใช้เป็น
   sanity check ตอน implement ว่า client-side aggregation ตรงกับ `BillingCalculationService`/persisted total)

### 3.3 Props

```ts
interface CycleSummaryDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    cyclePeriod: IResponseBillingCyclePeriod | null;
    cycleMonth: number;
    cycleYear: number;
    periodPreview: {startDate: Date; endDate: Date} | null; // ใช้โชว์ช่วงวันที่ตอนยังไม่มีรอบบิลจริง (เหมือน CycleSummaryCard)
}
```

ไม่ต้องรับ `roomBillingData`/`selectedRoomIds` เพิ่ม —คำนวณทุกอย่างจาก `cyclePeriod.invoice[]` ตรงๆ ภายใน
component เอง (self-contained, ง่ายต่อการ component-test)

## 4. Calculation Logic (ภายใน `CycleSummaryDialog.tsx`, ทั้งหมดเป็น `useMemo`)

```ts
// เฉพาะห้องที่ออกบิลแล้ว (inv.id truthy) เท่านั้นที่มี invoiceItems ให้รวม
const invoicedRooms = useMemo(
    () => (cyclePeriod?.invoice ?? []).filter((inv) => !!inv.id),
    [cyclePeriod],
);

const categoryTotals = useMemo(() => {
    const totals = new Map<ItemCategory, number>();
    invoicedRooms.forEach((inv) => {
        inv.invoiceItems
            .filter((item) => item.isActive !== false) // กันแถวเก่าที่ revise ทับไปแล้ว — ดู §2
            .forEach((item) => totals.set(item.category, (totals.get(item.category) ?? 0) + item.amount));
    });
    return totals;
}, [invoicedRooms]);

const statusBreakdown = useMemo(() => {
    const base = {DRAFT: {count: 0, amount: 0}, PUBLISHED: {count: 0, amount: 0}, PAID: {count: 0, amount: 0}};
    invoicedRooms.forEach((inv) => {
        if (!inv.status) return;
        base[inv.status].count += 1;
        base[inv.status].amount += inv.grandTotal;
    });
    return base;
}, [invoicedRooms]);

const grandTotal = useMemo(
    () => invoicedRooms.reduce((sum, inv) => sum + inv.grandTotal, 0),
    [invoicedRooms],
);

const roomStats = useMemo(() => ({
    total: cyclePeriod?.invoice.length ?? 0,
    invoiced: invoicedRooms.length,
    notInvoiced: (cyclePeriod?.invoice.length ?? 0) - invoicedRooms.length,
    meterReady: (cyclePeriod?.invoice ?? []).filter(
        (inv) => inv.meter.some((m) => m.type === 'WATER') && inv.meter.some((m) => m.type === 'ELECTRIC'),
    ).length,
}), [cyclePeriod, invoicedRooms]);
```

หมายเหตุ: `grandTotal` (รวมจาก `inv.grandTotal` ต่อห้อง) ควรตรงกับ `cyclePeriod.totalAmount` เสมอ — ถ้าไม่ตรง
แปลว่ามี item ที่ active แต่ `invoice.grandTotal` (persisted) ไม่ได้ recompute ตาม ให้ตรวจ
`billingCycle.prisma.repository.ts` ก่อน (ไม่ควรเกิดตาม flow ปัจจุบัน แต่ใส่ไว้เป็นจุดสังเกตตอน dev)

## 5. Files

### สร้างใหม่
- `app/billing/components/CycleSummaryDialog.tsx` — modal component ตาม §3–4
- `app/billing/components/CycleSummaryDialog.spec.tsx` — component test (ดู §7)

### แก้ไข
- `app/billing/components/CycleSummaryCard.tsx` — เพิ่ม prop `onOpenSummary: () => void` และปุ่ม trigger (§3.1)
- `app/billing/page.tsx` —
  - เพิ่ม state `const [isSummaryOpen, setIsSummaryOpen] = useState(false)`
  - ส่ง `onOpenSummary={() => setIsSummaryOpen(true)}` เข้า `<CycleSummaryCard/>`
  - render `<CycleSummaryDialog open={isSummaryOpen} onOpenChange={setIsSummaryOpen} cyclePeriod={cyclePeriod} cycleMonth={cycleMonth} cycleYear={cycleYear} periodPreview={periodPreview}/>` ต่อจาก `<InvoicePreviewDialog/>` ที่ท้าย component

**ไม่แตะ**: `server/billing/**` ทั้งหมด, `billing.types.ts` (reuse `categoryMeta`/`formatCurrency`/
`getCycleStyle`/`formatBillingPeriod`/`monthOptions` ของเดิมทุกตัว ไม่ต้องเพิ่ม util ใหม่)

## 6. Roadmap

1. `CycleSummaryDialog.tsx` — โครง Dialog + header + empty state
2. เพิ่ม category breakdown block (§3.2 ข้อ 3) + calculation (§4)
3. เพิ่ม status breakdown block (§3.2 ข้อ 4)
4. เพิ่ม room stats block + grand total footer (§3.2 ข้อ 5-6)
5. `CycleSummaryCard.tsx` — เพิ่มปุ่ม trigger + prop `onOpenSummary`
6. `page.tsx` — wire state + render dialog
7. Component test: `CycleSummaryDialog.spec.tsx`
8. Manual verify บน dev server (`pnpm dev`) — เทียบยอดที่ modal โชว์กับยอดใน `CycleSummaryCard`/
   `EditInvoiceDialog` ของรอบบิลจริงอย่างน้อย 1 รอบที่มีทั้ง DRAFT/PUBLISHED/PAID ปนกัน และ 1 รอบที่มี item
   ที่เคยถูก revise (เพื่อยืนยัน `isActive` filter ทำงานถูก)

## 7. Testing

Feature นี้ไม่มี business logic ฝั่ง server (ไม่มี orchestrator/domain service ใหม่) — ตาม "Pragmatic Testing"
ใน CLAUDE.md เขียนแค่ **Component Test** พอ:

`app/billing/components/CycleSummaryDialog.spec.tsx` (Vitest + Testing Library + jsdom):
- ให้ mock `cyclePeriod` ที่มี invoice 3 ห้อง (1 DRAFT, 1 PUBLISHED, 1 PAID) แต่ละห้องมี invoiceItems ครบทุก
  category บางแถว `isActive: false` — assert ว่า category totals ที่ render ไม่รวมแถว inactive
- assert status breakdown นับจำนวนห้อง/ยอดถูกต้องต่อสถานะ
- assert grand total footer ตรงกับผลรวม
- assert empty state แสดงเมื่อ `cyclePeriod.id` เป็น `undefined`
- assert `onOpenChange(false)` ถูกเรียกเมื่อกดปิด dialog

ไม่ต้องมี integration/E2E test เพิ่มสำหรับ feature นี้ (ไม่มี DB query ใหม่ให้ทดสอบ) — คงอาศัย E2E ของหน้า
billing ที่มีอยู่แล้ว (ถ้ามี) ครอบ happy path เดิม
