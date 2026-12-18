# Print Invoice by Room (`/billing` page)

> **สถานะ:** ✅ **Implemented** — ตาม TDD ทุกไฟล์ (เขียน spec ก่อน confirm red แล้วค่อยแก้โค้ดให้ผ่าน) ตรงตามแผน
> ทุกจุด — `pnpm lint`/`pnpm test` (126 files / 704 tests)/`tsc --noEmit`/`pnpm build` ผ่านครบ (ดู Verification)
>
> ต่อยอดจาก `docs/feature/billing/config-invoice.md` — ใช้ `billingConfig.invoiceOrientation` เดียวกัน เป็น
> พื้นผิวที่ 3 ที่ต้องเคารพ orientation (ต่อจากพิมพ์ทั้งฉบับที่ `/billing/report` และแชร์เป็นรูปภาพผ่าน
> `InvoiceCapture.tsx`)

## บริบท/ปัญหา

Trace โค้ดปัจจุบันแล้วพบว่า `/billing` page (`app/billing/page.tsx`) มีปุ่ม "Share" ต่อห้องอยู่แล้ว
(`RoomActionsMenu.tsx:46-48` → `onShare` → `handleOpenPreview` เปิด `InvoicePreviewDialog` → กด "แชร์ใบแจ้งหนี้"
→ `handleShareInvoice` capture `InvoiceCapture` เป็น PNG) แต่ยังไม่มีทางพิมพ์ใบแจ้งหนี้รายห้องจากหน้านี้เลย —
ทางเดียวที่พิมพ์ได้ตอนนี้คือ `/billing/report` (ต้องมี `BillingCycle` ที่ generate แล้ว, ต้องขยาย accordion
ก่อน, และเนื้อหาที่พิมพ์เป็นสไตล์ audit-summary กระชับ ไม่มี header/โลโก้ต่อใบ — ดู
`BillingReportRoomCard.tsx`) ไม่เหมาะเป็น "ใบแจ้งหนี้" ที่ยื่นให้ผู้เช่าโดยตรง

User ขอ 3 อย่าง: (1) เพิ่มปุ่มพิมพ์ต่อห้องใน `RoomActionsMenu` ของหน้า `/billing`, (2) เนื้อหาที่พิมพ์มี header
+ detail, (3) หารือเรื่อง capacity ของกระดาษ A4 ก่อน implement

### บทสรุปการหารือ (คุยกับ user แล้ว — ดูรายละเอียดการคำนวณด้านล่าง)

คำนวณพื้นที่ใช้งานจริงของ A4 แนวตั้ง (~180×267mm หลังหักขอบ) เทียบกับความสูงของแต่ละ block
(header ~30mm, รายการปกติ ~12mm/รายการ, รายการ UTILITY ที่มี meter breakdown ~26mm/รายการ, แถวรวม ~15mm,
ส่วนชำระเงิน ~90mm สำหรับ 2 ช่องทาง, footer ~10mm) พบว่า:
- ใบแจ้งหนี้ทั่วไป (~6 รายการ, UTILITY 2 รายการ, 2 ช่องทางชำระเงิน) ≈ 245mm — พอดี 1 หน้า
- ใบแจ้งหนี้ที่มีรายการเยอะ (~9 รายการ จาก ADJUSTMENT/SPECIAL_CHARGE/SUBSCRIPTION สะสม) ≈ 280mm — **ล้นหน้าแรก**
- แนวนอนไม่ได้ช่วยเสมอไป เพราะพื้นที่สูงที่ใช้ได้จริงเหลือแค่ ~180mm แม้ item grid จะเป็น 2 คอลัมน์ก็ตาม

เพราะฟีเจอร์นี้เป็น "พิมพ์ทีละห้อง" (ปุ่มเดียว = ห้องเดียว = งานพิมพ์เดียว เหมือนปุ่ม Share) จึงไม่ใช่คำถามว่า "1
หน้าใส่กี่ห้อง" แต่เป็นคำถามว่า "1 ห้องนี้ต้องใช้กี่แผ่น" — คำตอบคือปกติ 1 แผ่น นานๆ ครั้งถึงจะล้นเป็น 2 แผ่นสำหรับ
ใบแจ้งหนี้ที่มีรายการสะสมเยอะ

**ผลการตัดสินใจร่วมกับ user:**
1. **ขอบเขต:** พิมพ์ทีละห้องเท่านั้น (เหมือนปุ่ม Share) — ไม่ทำ batch print หลายห้องพร้อมกันในรอบนี้
   > **[อัปเดต 2026-11-01]** แทนที่ด้วยใบแจ้งหนี้ผู้เช่า A5 × 2 ต่อ A4 + ปุ่ม "พิมพ์ใบแจ้งหนี้ทั้งหมด" แล้ว —
   > `InvoicePrintSheet`/`InvoiceCapture` ถูกลบ ดู `docs/feature/billing/tenant-print-invoice.md`
2. **การล้นหน้า:** ปล่อยให้ล้นหน้าที่ 2 ตามธรรมชาติ (ใช้ `break-inside-avoid` กันไม่ให้แถว/ตาราง meter/แถว
   ชำระเงินถูกตัดครึ่งระหว่างหน้า — เทคนิคเดียวกับที่ `BillingReportRoomCard.tsx` ใช้อยู่แล้ว) ไม่พยายามบีบให้พอดี
   1 หน้าเสมอ (เสี่ยงเนื้อหาแน่นเกินไปอ่านยาก)
3. **Header:** ใช้ header แบบเบา (โลโก้ + ชื่อหอ) เหมือนที่ `InvoiceCapture.tsx` ใช้อยู่แล้วตอนแชร์รูปภาพ — ไม่ใช้
   letterhead เต็ม (ที่อยู่/เบอร์โทร) แบบ `BillingReportLetterhead.tsx`

## แนวทางแก้ไข — Frontend-only (ไม่มี backend/domain logic ใหม่)

ฟีเจอร์นี้ไม่ต้องแตะ `server/billing` เลย — reuse action ที่มีอยู่แล้วทั้งหมด (`invoicePreviewAction`,
`billingConfigReadAction`, `workSpaceProfileReadAction`, `meterRecordListAction`, `utilitySettingListAction`,
`paymentMethodListAction` — ทุกตัว fetch อยู่แล้วใน `app/billing/page.tsx`)

### 1. `RoomActionsMenu.tsx` — เพิ่มปุ่ม Print

เพิ่ม prop `onPrint: () => void` และ `DropdownMenuItem` ใหม่ (ไอคอน `Printer` จาก lucide-react) วางถัดจาก Share
— ไม่ gate ด้วย `invoiceStatus` เหมือน Share เดิม (พิมพ์ได้ทั้ง live-preview และ finalized invoice)

```tsx
<DropdownMenuItem onClick={onPrint} className="gap-2">
    <Printer className="h-4 w-4"/>พิมพ์ใบแจ้งหนี้
</DropdownMenuItem>
```

`BillingRoomList.tsx` ส่ง `onPrint={() => onOpenPrint(room.id, room.roomNumber)}` ผ่านมาจาก parent (pattern
เดียวกับ `onOpenPreview`)

### 2. `app/billing/page.tsx` — state + fetch + trigger print

State ใหม่ (แยกจาก `previewRoom`/`preview` ของ dialog เดิม — พิมพ์ไม่ต้องเปิด dialog):

```tsx
const [printRoom, setPrintRoom] = useState<{roomId: string; roomNumber: string} | null>(null);
const [printPreview, setPrintPreview] = useState<IResponseInvoicePreview | null>(null);
```

Fetch ใช้ `cycleMonth`/`cycleYear` ของหน้า (ตัวกรองหลักที่ผู้ใช้เลือกอยู่ ไม่ใช่ `previewMonth`/`previewYear`
ของ dialog ซึ่งเป็นตัวกรองอิสระของตัวเอง):

```tsx
const handleOpenPrint = (roomId: string, roomNumber: string) => {
    setPrintPreview(null);
    setPrintRoom({roomId, roomNumber});
};

useEffect(() => {
    if (!printRoom) return;
    async function fetchAndPrint() {
        const res = await invoicePreviewAction({roomId: printRoom!.roomId, month: cycleMonth, year: cycleYear});
        if (isResponseError(res)) { setPrintRoom(null); return; }
        setPrintPreview(res);
    }
    fetchAndPrint();
}, [printRoom, cycleMonth, cycleYear]);

// รอ printPreview มาแล้วค่อยสั่งพิมพ์ (เนื้อหาต้อง mount ใน DOM ก่อน window.print() ถึงจะเห็น)
useEffect(() => {
    if (!printRoom || !printPreview) return;
    const timer = setTimeout(() => window.print(), 100);
    return () => clearTimeout(timer);
}, [printRoom, printPreview]);

// afterprint ยิงทั้งตอนพิมพ์จริงและตอนกด cancel — reset state กลับเป็นปกติเสมอ (pattern เดียวกับ
// app/billing/report/page.tsx)
useEffect(() => {
    const handleAfterPrint = () => { setPrintRoom(null); setPrintPreview(null); };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
}, []);
```

`@page` orientation style tag — วางเดียวกับที่ `/billing/report` ทำ:

```tsx
<style>{`@page { size: A4 ${billingConfig?.invoiceOrientation === 'LANDSCAPE' ? 'landscape' : 'portrait'}; }`}</style>
```

หน้านี้มี UI ซับซ้อนกว่า `/billing/report` มาก (sidebar/topbar/filter/room list/generate bar/dialog หลายตัว) —
แทนที่จะไล่แปะ `print:hidden` ทีละจุดเหมือนหน้า report (เสี่ยงลืมบางจุด) ให้ครอบ **ทั้งหน้าเดิมทั้งหมด** ด้วย
`<div className="print:hidden">...UI เดิมทั้งหมด...</div>` ก้อนเดียว แล้ววาง `InvoicePrintSheet` เป็น sibling
นอกก้อนนั้น (แสดงเฉพาะตอนพิมพ์เท่านั้น ไม่โผล่บนจอเลยแม้ระหว่างรอ fetch):

```tsx
return (
    <div className="min-h-screen bg-background">
        <style>{`@page { size: A4 ${...}; }`}</style>
        <div className="print:hidden">
            {/* ...JSX เดิมทั้งหมดของหน้านี้ ไม่แก้อะไรข้างใน... */}
        </div>
        {printRoom && printPreview && (
            <InvoicePrintSheet
                workspaceName={workspaceProfile?.name ?? 'หอพัก'}
                workspaceLogoUrl={workspaceProfile?.logoUrl}
                roomNumber={printRoom.roomNumber}
                monthLabel={monthOptions.find((m) => m.value === cycleMonth)?.label ?? ''}
                year={cycleYear}
                preview={printPreview}
                meterRecords={meterRecords}
                utilitySettings={utilitySettings}
                paymentMethods={paymentMethods}
                orientation={billingConfig?.invoiceOrientation ?? 'PORTRAIT'}
            />
        )}
    </div>
);
```

### 3. Component ใหม่ — `app/billing/components/InvoicePrintSheet.tsx`

ต่างจาก `InvoiceCapture.tsx` (inline-style, fixed pixel width สำหรับ capture เป็นรูปภาพ) — component นี้ใช้
Tailwind + `hidden print:block` (ไม่โชว์บนจอเลย โชว์เฉพาะตอนพิมพ์) กว้างเต็มหน้ากระดาษจริง (`w-full`) เพราะพิมพ์
ลง A4 ตรงๆ ไม่ใช่ capture เป็น pixel คงที่:

- **Header (เบา ตาม decision ข้อ 3):** โลโก้ (ถ้ามี) + ชื่อ workspace + "ใบแจ้งหนี้ / Invoice" — เหมือน
  `InvoiceCapture` header เป๊ะๆ แต่เป็น Tailwind
- **Meta row:** ห้อง + รอบบิล (เดือน/ปี)
- **Live-preview indicator (Rule C ด้านล่าง):** ถ้า `preview.mode === 'LIVE_PREVIEW'` แสดง banner
  เดียวกับที่ `InvoicePreviewDialog` โชว์บนจอ ("ยอดนี้เป็นการประมาณการ...") — กันไม่ให้ใบพิมพ์ที่ยังไม่ finalize
  ดูเหมือนบิลทางการ
- **Detail:** รายการ items (ใช้ `categoryMeta`/`formatCurrency`/`formatReading` เดียวกับ dialog) + meter
  breakdown สำหรับ UTILITY items, แถวรวม, ส่วนชำระเงิน (QR/bank) — เนื้อหาเหมือน `InvoicePreviewDialog`/
  `InvoiceCapture` ทุกประการ แค่ layout เป็น Tailwind print-friendly
- **Pagination safety (Rule D):** ทุก item row / meter grid / payment row ใส่ class `break-inside-avoid`
  (เทคนิคเดียวกับ `BillingReportRoomCard.tsx:63`)
- **Orientation branching:** เมื่อ `orientation === 'LANDSCAPE'` รายการ items ใช้ grid 2 คอลัมน์ (เหมือน
  `InvoiceCapture` แต่เป็น Tailwind `print:grid print:grid-cols-2`)

## Tests

### Business rule tests

- **Rule A — ปุ่มพิมพ์ใช้ได้ทุกสถานะบิล (ไม่ gate เหมือน ConfirmPayment/EditInvoice)**
  `it('renders the print action regardless of invoiceStatus (draft, published, paid, or not yet invoiced)')`
  (`RoomActionsMenu.spec.tsx` — parametrize ทั้ง 4 ค่า `invoiceStatus`)
- **Rule B — orientation ของใบพิมพ์ตรงกับ BillingConfig เสมอ (พื้นผิวที่ 3 ที่ต้องเคารพ config เดียวกับพิมพ์
  ทั้งฉบับและแชร์)**
  `it('renders a two-column item grid when orientation is LANDSCAPE, single column when PORTRAIT')`
  (`InvoicePrintSheet.spec.tsx`)
- **Rule C — ใบพิมพ์ที่ยังเป็นการประมาณการต้องมี indicator กันสับสนกับบิลทางการ**
  `it('shows the live-preview estimate banner when preview.mode is LIVE_PREVIEW')`
  `it('does not show the estimate banner when preview.mode is FINALIZED')`
  (`InvoicePrintSheet.spec.tsx`)
- **Rule D — แต่ละแถว/ตาราง meter/แถวชำระเงินต้องไม่ถูกตัดครึ่งข้ามหน้า (ปล่อยให้ล้นเป็นหน้าที่ 2 ได้ตามธรรมชาติ
  แต่ห้ามตัดกลางรายการ)**
  `it('applies break-inside-avoid to every item row, meter breakdown, and payment row')`
  (`InvoicePrintSheet.spec.tsx` — เช็ค className โดยตรง เพราะ jsdom ไม่รองรับการจำลอง print pagination จริง)

### Wiring/plumbing tests

- `RoomActionsMenu.spec.tsx` — คลิกปุ่มพิมพ์เรียก `onPrint` (ไม่ใช่ `onShare`)
- `BillingRoomList.spec.tsx` (ถ้ามี) — ส่ง `onOpenPrint(room.id, room.roomNumber)` ถูกต้องทั้ง mobile card และ
  desktop table
- `InvoicePrintSheet.spec.tsx` — render header ถูกต้องเมื่อไม่มีโลโก้ (fallback), render รายการ UTILITY พร้อม
  meter breakdown ถูกต้อง (reuse assertion pattern จาก `InvoiceCapture.spec.tsx`/`InvoicePreviewDialog`
  ที่มีอยู่แล้ว)
- `app/billing/page.tsx` **ไม่มี spec ใหม่** — ตาม precedent เดิมของไฟล์นี้และ `app/billing/report/page.tsx`
  (ทั้งคู่ไม่มี `.spec.tsx` เพราะเป็น orchestration layer ที่พึ่ง `window.print()`/effects จำนวนมาก — ตรวจผ่าน
  manual verification แทน ตาม Testing Strategy: Pragmatic Testing)

## Verification

1. `pnpm lint` — ผ่าน ไม่มี error/warning ใหม่จากไฟล์ที่แก้ (warning เดิม 1 จุดที่ `app/billing/page.tsx:178`
   เป็นของเดิมอยู่แล้วก่อนแก้ ไม่เกี่ยวกับ effect ใหม่ที่เพิ่ม)
2. `pnpm test` (`vitest run`) — ผ่านทั้งหมด **126 test files / 704 tests** (+2 ไฟล์ +12 tests จากเดิม:
   `RoomActionsMenu.spec.tsx` 5 tests, `InvoicePrintSheet.spec.tsx` 7 tests)
3. `tsc --noEmit` — ตรวจเทียบ baseline ไม่มี error ใหม่เลย (ระหว่างทางเจอ type error ใน
   `InvoicePrintSheet.spec.tsx` เอง — mock `IResponseInvoice` ขาด `roomId`/`status` ที่ interface บังคับ, แก้
   fixture แล้ว)
4. `pnpm build` (`next build`) — **Compiled successfully**, generate static pages ผ่านครบ 20 routes
5. Manual verification (ยังไม่ทำ — รอ user ทดสอบเองบน dev server):
   - ตั้งค่า orientation ทั้ง 2 แบบที่ `/settings/billing-config` แล้วกดพิมพ์ห้องที่มีรายการน้อย (~4-6 รายการ)
     → ตรวจว่าพอดี 1 หน้า ทั้ง 2 orientation
   - หาห้อง/สร้างข้อมูลทดสอบที่มีรายการเยอะ (adjustment + special charge + subscription หลายรายการ) → ตรวจว่า
     ล้นไปหน้าที่ 2 อย่างถูกต้อง ไม่มีแถว/ตาราง meter/แถวชำระเงินถูกตัดครึ่งกลางหน้า
   - ห้องที่ยังไม่ generate invoice จริง (mode: LIVE_PREVIEW) → ตรวจว่า banner ประมาณการโชว์ในใบพิมพ์
   - ห้องที่ generate invoice แล้ว (mode: FINALIZED) → ตรวจว่าไม่มี banner ประมาณการ
   - พิมพ์ 2 ห้องติดกัน (กดพิมพ์ห้อง A จบ แล้วกดพิมพ์ห้อง B) → ตรวจว่า state reset ถูกต้อง ไม่ค้างข้อมูลห้องเก่า
