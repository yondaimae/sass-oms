# Feature: ใบแจ้งหนี้ผู้เช่าแบบเดียว ทั้งกระดาษ (A5 × 2 ต่อ A4) และรูปแชร์ (LINE) + พิมพ์ทั้งรอบ

> **สถานะ:** ✅ Implemented (2026-11-01, branch `feature/tenant-print-invoice`) — `pnpm lint`, `tsc --noEmit`, `pnpm test`,
> `pnpm test:int`, `pnpm build`, E2E billing ผ่านทั้งหมด
>
> ภาพจริงจากแอป (E2E workspace ไม่มีที่อยู่/เบอร์/พร้อมเพย์ จึงไม่มี QR ในภาพ): `actual-print-a4.png` (ใบบนชำระแล้ว,
> ใบล่างยังไม่ชำระ), `actual-share-unpaid.png`, `actual-share-paid.png` ใน `docs/feature/billing/tenant-print-invoice/`
>
> Mock (ไอคอนเป็น emoji แทน lucide icon ของจริง) ใน `docs/feature/billing/tenant-print-invoice/`:
> - `tenant-invoice-a4.png` / `.html` — 1 หน้า A4: ใบบนยังไม่ชำระ (QR), ใบล่างชำระแล้ว (ตรา "ชำระแล้ว" ไม่มี QR) — เปิด `.html`
>   แล้วสั่งพิมพ์ดูขนาดจริงได้
> - `share-image-unpaid.png` / `share-image-paid.png` — รูปแชร์ 1080 px กว้าง (LINE บนมือถือ)

## บริบท/ปัญหา

### สถานะปัจจุบัน (trace จากโค้ดจริง)

- **พิมพ์รายห้องบน `/billing`** — `RoomActionsMenu.tsx:76` → `BillingPageClient.tsx:330` `handleOpenPrint` →
  `invoicePreviewAction` ทีละห้อง (`:216`) → `InvoicePrintSheet.tsx` (`hidden print:block`) → `window.print()` (`:231`) — การ์ดต่อ
  รายการ ไม่มีที่อยู่/เบอร์โทรหอ, วันครบกำหนด, เลขที่, วันที่ออก; 1 ใบเต็ม A4 ตาม `BillingConfig.invoiceOrientation` (`:601`)
- **รูปแชร์** — `handleShareInvoice` (`BillingPageClient.tsx:334`) render `InvoiceCapture.tsx` (กว้าง 400 px inline style,
  การ์ดต่อรายการ) นอกจอ แล้ว `html-to-image` `toBlob(pixelRatio: 2)` → รูป 800 px; ปีเป็น ค.ศ. (`year={cycleYear}` →
  "ตุลาคม 2026") ทั้งในรูปและข้อความแชร์ (`:369`)
- **บิลที่ชำระแล้วยังมี QR ชำระเงิน** ทั้งพิมพ์และรูปแชร์ (`InvoicePrintSheet`/`InvoiceCapture` ไม่ดู status) → ผู้เช่าจ่ายซ้ำได้
- **พิมพ์หลายห้องพร้อมกันไม่มี** — ตัดออกใน `docs/feature/billing/print-invoice-by-room.md:36`; **ไม่มีรายการ batch print ใน After
  Launch ของ `docs/backlog/backlog.md`** (ค้นทั้ง `docs/`) — ข้อ 4 ของ requirement = แก้หมายเหตุขอบเขตในไฟล์นั้น
- **รายงาน `/billing/report`** — ป้ายสถานะ enum ดิบ `{invoice.status}` (`BillingReportRoomCard.tsx:89`); ไอคอนรายการจาก
  `categoryMeta[item.category].icon` (`:178`) → `UTILITY` = `Droplets` ทั้งน้ำและไฟ; ตารางมิเตอร์ไม่มีราคา/หน่วย เพราะ
  `IResponseMeterReading` (`billingCycle.dto.ts:54`) ไม่มี `unitPrice`
- **ข้อมูลบน `/billing` มีครบเกือบหมด:** `cyclePeriod` (`billingCycleAction`) — ทุกห้อง `status`, `roomName`, `grandTotal`,
  `invoiceItems` (`sourceId`, `isActive`), `meter[]`, `slip` (`paymentDate`) + `dueDate`/`cycleMonth`/`cycleYear` ของรอบ;
  `paymentMethods` + `resolvePaymentQrValue()`; `workSpace` (ชื่อ/ที่อยู่/`phone`/`mobile`/โลโก้) จาก `useDashboardProfile()`
    - **ขาด:** `id`/`unitPrice` ของเลขมิเตอร์ และ `createdAt` ของบิล — `BillingCycleOrchestrator` (`billingCycle.orchestrator.ts:64-82`)
      **ได้มาแล้ว** (meter contract `meterReading.repository.ts`, `InvoiceProps.createdAt`) แต่ไม่ map ออก
- **ไม่มีเลขที่ใบแจ้งหนี้และวันเผยแพร่ใน DB** — `Invoice` มีแค่ `id`, `createdAt`, `updatedAt`

### ข้อ 4 ของ user — billing ปัดยอดที่ต้องชำระเป็นจำนวนเต็มจริงไหม

**ปัดจริง ไม่ใช่แค่ใน mock** — `Invoice.grandTotal = roundMoney(Σ amount ของรายการที่ isActive, 0)` ทุกทางที่เขียน:

| ที่ | เมื่อไร |
|---|---|
| `server/billing/domain/services/billingCalculation.service.ts:155` | สร้างบิล |
| `server/billing/infrastructure/prisma/invoice.prisma.repository.ts:258-262` (`where: {invoiceId, isActive: true}`) | แก้บิล (Edit Invoice) |
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:490-494` (`isActive: true`) | สร้างบิลใหม่ (regenerate) |

ที่มา: `docs/fix/billing/whole-number-invoice-rounding.md` — รายการแต่ละบรรทัดเก็บ 2 ตำแหน่ง ปัดเป็นบาทครั้งเดียวที่ยอดรวม
(`Math.round` → .5 ปัดขึ้น) ⇒ ใบแจ้งหนี้แสดงบรรทัด **"ปัดเศษ ±x.xx" = grandTotal − Σ(รายการ active)** เหนือยอดที่ต้องชำระ
(แสดงเฉพาะเมื่อไม่เป็น 0) — บรรทัดทั้งหมดรวมกันได้ยอดที่ต้องชำระพอดี ไม่แตะ logic billing

## การตัดสินใจ (user approve 2026-11-01)

| # | เรื่อง | ตัดสินใจ |
|---|---|---|
| D1 | เลขที่ใบแจ้งหนี้ | `INV-<ปี ค.ศ.><เดือน 2 หลัก>-<ชื่อห้อง>` เช่น `INV-202611-A101` คำนวณจากรอบ + ห้อง ไม่เก็บ (1 รอบ/เดือน BR-60 + ชื่อห้องไม่ซ้ำ = ไม่ซ้ำ, พิมพ์ซ้ำได้เลขเดิม) |
| D2 | วันที่ออก | `Invoice.createdAt` — เก็บ `publishedAt` เพื่อแสดงวันเผยแพร่ ลง After Launch (AL-15) |
| D3 | ตั้งค่า "รูปแบบกระดาษใบแจ้งหนี้" | ใบผู้เช่า (พิมพ์) เป็น A4 แนวตั้ง 2 × A5 เสมอ, รูปแชร์เป็นแบบใหม่แนวตั้ง — ค่าตั้งนี้เหลือผลแค่**การพิมพ์หน้ารายงาน** แก้ป้ายใน `components/billing-config/form.tsx` + `help/page.tsx:412` ให้ตรง |
| D4 | ใบที่รายการเยอะ | ครึ่งหน้าใส่ได้ ~10 รายการ + มิเตอร์ 2 แถว — ใบที่เกิน 10 รายการพิมพ์เต็มหน้า A4 ใบเดียว (ไม่ตัดกลาง ไม่ย่อ) |
| D5 | ปี | **พ.ศ. ทุกวันที่/เดือนที่ผู้เช่าเห็น** — ใบพิมพ์, รูปแชร์, ข้อความแชร์ (`ใบแจ้งหนี้รอบ ตุลาคม 2569`) — เลขที่ใบใช้ ค.ศ. ตาม D1 |
| D6 | "พิมพ์ใบแจ้งหนี้ทั้งหมด" | ค่าเริ่มต้น = **PUBLISHED (ยังไม่ชำระ) เท่านั้น**; ติ๊ก "รวมที่ชำระแล้ว" = เพิ่ม PAID; **ไม่พิมพ์บิลร่างเด็ดขาด** |
| D7 | บิลที่ชำระแล้ว (ทั้งพิมพ์รวม, พิมพ์รายห้อง, รูปแชร์) | ตรา **"ชำระแล้ว"** ชัดเจน (+ "เมื่อ <วันที่ชำระจากสลิป>", "ไม่ต้องชำระซ้ำ") แทนช่องทางชำระเงินทั้งหมด — **ไม่มี QR ไม่มีเลขบัญชี**; ป้ายยอดเปลี่ยนเป็น "ยอดบิล (ชำระแล้ว)" |
| D8 | รูปแชร์ | ดีไซน์เดียวกับใบพิมพ์ 1 ใบต่อรูป ไม่มีเส้นตัด — กว้าง 540 CSS px × `pixelRatio: 2` = **1080 px** จัดเป็นแนวตั้ง (ช่องทางชำระอยู่ใต้ยอดรวม, QR ใหญ่) ตัวอักษรขยายให้อ่านบนมือถือ; ลบ `InvoiceCapture.tsx` (การ์ดเดิม) เมื่อใช้ตัวใหม่ |

## แนวทางแก้ไข

### Backend (billing — read DTO เท่านั้น ไม่แตะ logic/คำนวณ/schema)

`billingCycle.dto.ts` + `billingCycle.orchestrator.ts:64-82` — map field ที่มีอยู่แล้วออกไปเพิ่ม:

```ts
export interface IResponseMeterReading {
    id?: string;          // ใหม่ — จับคู่กับ InvoiceItem.sourceId (เลขที่บิลอ้างจริง)
    type: 'WATER' | 'ELECTRIC';
    previousMeter: number;
    currentMeter: number;
    unitPrice: number;    // ใหม่ — ราคาที่คิดจริงของเลขนั้น
    totalAmount: number;
}
export interface IResponseInvoiceDetail { /* ... */ createdAt?: Date; /* ใหม่ — วันที่ออก (D2) */ }
```

ไม่มี action/permission ใหม่ — ใช้ `billingCycleAction` เดิม

### Frontend — view model + helper (`app/(dashboard)/(protected)/billing/components/`)

- `tenantInvoiceView.ts` (ใหม่, pure function — unit test ได้โดยไม่ render) — ชื่อไฟล์ต้องไม่ใช่ `tenantInvoice.ts`: macOS
  ไม่แยกตัวพิมพ์เล็ก/ใหญ่ `./TenantInvoice` จะ resolve ไปที่ `.ts` ก่อน `.tsx`
    - `buildTenantInvoice(invoice, cycle)` → `TenantInvoiceView` (ข้อมูลหอส่งเข้า component แยก): หัว (หอ, เลขที่ D1, วันที่ออก D2, ห้อง, รอบบิล พ.ศ.,
      ชำระภายใน พ.ศ.), แถวมิเตอร์ = เลขที่ `UTILITY` item ที่ active อ้าง (`sourceId` → `meter[].id`) พร้อมหน่วย/ราคา/ยอด,
      รายการ = item ที่ `isActive` (ไม่มีประวัติแก้ — นั่นเป็นของรายงานเจ้าของ), `rounding = round2(grandTotal − Σ active)`,
      `payable = grandTotal`, `paidAt` (`status === 'PAID'` → `slip.paymentDate`)
    - `selectInvoicesToPrint(cyclePeriod, {includePaid})` — PUBLISHED (+ PAID ถ้าติ๊ก) เรียงตามชื่อห้อง ไม่มี DRAFT/ห้องไม่มีบิล
    - `invoiceNumber`, `formatThaiDate` / `formatThaiMonthYear` (พ.ศ.)
- `billing.types.ts` — `INVOICE_STATUS_LABEL` (ย้ายจาก `CycleSummaryDialog.tsx:48`: ร่าง/ส่งบิลแล้ว/ชำระแล้ว), `getItemIcon(item)`
  (ค่าไฟ → `Zap`)
- `InvoiceMeterTable.tsx` (ใหม่, ใช้ร่วม report + ใบผู้เช่า) — ประเภท | ครั้งก่อน | ปัจจุบัน | หน่วย | [ราคา/หน่วย] | ยอดเงิน,
  prop `showUnitPrice` + class ของแต่ละที่ — หัวคอลัมน์ของรายงานจึงสั้นลงตามใบผู้เช่า (ครั้งก่อน/ปัจจุบัน/หน่วย)

### Frontend — template ใบผู้เช่า (แยกจากรายงาน)

- `TenantInvoice.tsx` — 1 ใบ จาก `TenantInvoiceView` + `paymentMethods`, prop `variant: 'print' | 'image'` — ขนาดทั้งหมดเป็น `em`
  ตาม font-size ของ root (print 8.5pt ใน A5, image 13px ใน 540 px) ดีไซน์เดียวกัน: print = 2 คอลัมน์ (ชำระเงินด้านขวา), image =
  เรียงลงล่าง (ชำระเงินใต้ยอดรวม QR ใหญ่) — ไม่มีป้ายสถานะ, บิลชำระแล้ว = ตรา (D7)
- `TenantInvoicePrintSheet.tsx` — `invoices[]` → `hidden print:block`, `@page { size: A4 portrait; margin: 0 }`, ใบละ
  `height: 148.5mm; break-inside: avoid`, เส้นประ "✂ ตัดตามเส้น" ระหว่างใบบน/ล่าง, ใบ > 10 รายการ = เต็มหน้า (D4)
- ลบ `InvoicePrintSheet.tsx` + `InvoiceCapture.tsx` (+ spec) — test เดิมที่ยังมีความหมาย (โลโก้, QR ของธนาคาร, ไม่มีช่องทาง
  ชำระ → "ติดต่อผู้ดูแลหอเพื่อชำระเงิน") ย้ายไป `TenantInvoice.spec.tsx`
- รูปแชร์ทั้งใบเป็น `whitespace-nowrap` (ยกเว้นที่อยู่/หมายเหตุ): html-to-image คัดลอกความกว้างที่วัดบนจอไปด้วย แล้ว font ในรูป
  กว้างกว่าเล็กน้อย ข้อความสั้นที่พอดีบนจอจึงขึ้นบรรทัดใหม่ทับแถวถัดไป (เจอตอนดูรูปจริง)

### Frontend — หน้า `/billing`

- ปุ่ม "พิมพ์ใบแจ้งหนี้ทั้งหมด" (`CycleSummaryCard`) → `PrintAllInvoicesDialog`: จำนวนใบ + checkbox "รวมที่ชำระแล้ว" + ปุ่มพิมพ์ (disabled ถ้า 0 ใบ); ปุ่มหลัก disabled
  ถ้ารอบไม่มีบิลที่เผยแพร่/ชำระแล้วเลย
- พิมพ์รายห้อง → `TenantInvoicePrintSheet invoices={[ใบเดียว]}` จาก `cyclePeriod` (เลิกยิง `invoicePreviewAction` ตอนพิมพ์)
- แชร์รูป → render `TenantInvoice variant="image"` จาก `cyclePeriod` (ไม่ใช้ preview items อีก) ข้อความแชร์ พ.ศ.
- `@page` ของหน้า `/billing` ไม่อิง `invoiceOrientation` (D3)

### Frontend — `/billing/report` (2 จุด)

- ป้ายสถานะ → `INVOICE_STATUS_LABEL`; ไอคอนรายการ → `getItemIcon` (ค่าไฟ = `Zap`); ตารางมิเตอร์ใช้ `InvoiceMeterTable` (ไม่โชว์ราคา)

### เอกสาร

- `docs/feature/billing/print-invoice-by-room.md:36` — batch print ทำแล้วใน doc นี้
- `docs/backlog/backlog.md` After Launch — **AL-15** เก็บ `publishedAt` ของบิลเพื่อแสดงวันเผยแพร่เป็นวันที่ออก
- ป้ายค่าตั้งรูปแบบกระดาษ + หน้า help ตาม D3

## Tests

### Business rule tests

- **Rule A — ไม่พิมพ์บิลร่างเด็ดขาด, ค่าเริ่มต้นพิมพ์เฉพาะที่ยังไม่ชำระ** (`tenantInvoiceView.spec.ts` `selectInvoicesToPrint`)
    - `it('prints only published unpaid invoices by default')`
    - `it('adds paid invoices when "รวมที่ชำระแล้ว" is ticked')`
    - `it('never prints a draft, even with paid included')`
    - `it('skips rooms without an invoice and sorts by room name')`
- **Rule B — บิลที่ชำระแล้วไม่มีช่องทางชำระ (กันจ่ายซ้ำ)** (`TenantInvoice.spec.tsx`)
    - `it('shows a "ชำระแล้ว" stamp with the payment date and no QR or bank account on a paid invoice')` — ทั้ง print และ image
    - `it('shows the PromptPay QR with the payable amount and bank details on an unpaid invoice')`
- **Rule C — บรรทัดรวมกันได้ยอดที่ต้องชำระพอดี** (`tenantInvoiceView.spec.ts`)
    - `it('adds a rounding line of grandTotal minus active items: 5,218.38 → -0.38')`
    - `it('adds a positive rounding line: 4,222.58 → +0.42')`
    - `it('has no rounding line when the items already sum to a whole baht')`
    - `it('lists only active items')`
- **Rule D — ผู้เช่าคูณหน่วย × ราคาที่เห็นแล้วได้ยอดบรรทัดนั้น** (`tenantInvoiceView.spec.ts`)
    - `it('meter rows carry units, unit price and amount of the reading the invoice charged: 412 × 4.7048 = 1,938.38')`
    - `it('uses the reading the invoice charged (sourceId), not another reading of the room')`
- **Rule E — หัวใบ: ข้อมูลติดต่อ/ชำระครบ ปี พ.ศ.** (`tenantInvoiceView.spec.ts`, `TenantInvoice.spec.tsx`)
    - `it('builds the invoice number from cycle and room: INV-202611-A101')`
    - `it('shows the billing month and every date in Buddhist Era: พฤศจิกายน 2569, ชำระภายใน 10 ธ.ค. 2569')`
    - `it('shows dorm name, address, phone, room, invoice number and issue date, and no status label')`
- **Rule F — ใบไม่ถูกตัดข้ามหน้า 2 ใบ/A4** (`TenantInvoicePrintSheet.spec.tsx`)
    - `it('pairs invoices two per page with a dashed cut line between them')`
    - `it('gives an invoice with more than 10 items a full page of its own')`

### Wiring/plumbing tests

- `billingCycle.orchestrator.spec.ts` — `it('returns the reading id and unit price on each meter row and the invoice createdAt')`
- `BillingPageClient.spec.tsx` — dialog พิมพ์ทั้งหมด (ค่าเริ่มต้นไม่มีห้อง PAID, ติ๊กแล้วมี, disabled เมื่อไม่มีบิล); พิมพ์รายห้องใช้
  template ใหม่และไม่เรียก `invoicePreviewAction`; แชร์ใช้ข้อความ พ.ศ.
- `BillingReportRoomCard.spec.tsx` — ป้าย "ส่งบิลแล้ว"/"ชำระแล้ว" (ไม่มี "PUBLISHED"), ค่าไฟใช้ไอคอนไฟ
- E2E `e2e/billing/billing.e2e-spec.ts` — ขั้น "Print" หลัง Rule E (B1 ชำระแล้ว, B2 ส่งบิลแล้ว; `window.print` ถูก stub):
  ค่าเริ่มต้นพิมพ์แค่ B2 พร้อมยอดถูก, ติ๊ก "รวมที่ชำระแล้ว" → B1 + B2 ในหน้าเดียวมีเส้นตัด 1 เส้น, B1 มีตราและไม่มี QR —
  ตั้ง `E2E_SCREENSHOT_DIR` เพื่อเก็บภาพ print sheet

## Verification

1. `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e`
2. Manual: `/billing` รอบที่มีร่าง/เผยแพร่/ชำระ → พิมพ์ทั้งหมด (Chrome print preview): A4 แนวตั้ง 2 ใบ/หน้า เส้นประ ไม่มีบิลร่าง
   ไม่มีบิลชำระแล้ว; ติ๊ก "รวมที่ชำระแล้ว" → มีตรา ไม่มี QR; สแกน QR ด้วยแอปธนาคารได้ยอดตรง; พิมพ์รายห้อง layout เดียวกัน;
   แชร์รูปบนมือถือ → รูป 1080 px อ่านได้ใน LINE ปี พ.ศ.; `/billing/report` ป้ายไทย + ไอคอนไฟ
