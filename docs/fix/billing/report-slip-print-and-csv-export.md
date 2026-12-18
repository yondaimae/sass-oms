# Fix: แสดงสลิปตอนพิมพ์/PDF และ CSV export ของ Billing Report

> **สถานะ:** ✅ Implemented (2026-09-23) — `pnpm lint`/`pnpm build`/`pnpm test` ผ่านทั้งหมด (1297/1297)

ต่อยอดจาก [[report-missing-payment-slip]] (`docs/fix/billing/report-missing-payment-slip.md`) ที่ implement
แค่การแสดงผลบนจอ (thumbnail + คลิกดูรูปเต็ม) และตั้งใจ scope out พิมพ์/export ไว้ก่อน — รอบนี้ปิด gap ที่เหลือ

## บริบท/ปัญหา

Trace จากโค้ดจริง:

1. **พิมพ์/PDF** — `exportReportToPdf()` (`billingReport.export.ts:97-99`) คือ `window.print()` ตรงๆ ไม่มี
   PDF library แยก — ใช้ DOM เดียวกับที่แสดงบนจอ ผ่าน CSS `@media print` ควบคุมว่าอะไรโชว์/ซ่อน ผลคือ "print"
   กับ "PDF export" เป็น code path เดียวกันเป๊ะ ตอนที่ผมเพิ่ม slip thumbnail รอบก่อน ผมใส่ class `print:hidden`
   บน wrapper ของสลิป (`BillingReportRoomCard.tsx`) โดยไม่ได้ตั้งใจ — เป็นการเผลอ exclude ออกจากทั้งพิมพ์และ PDF
   ทั้งที่ควรจะโชว์
2. **CSV export** — `buildBillingReportCsvRows()`/`CSV_HEADER` (`billingReport.export.ts:6, 51-67`) ไม่มี field
   ไหนอ้างถึงสลิปเลย เพราะ derive จาก `computeReportLineItems(inv.invoiceItems)` (ระดับ item) ไม่เคยแตะ
   `inv.slip` (ระดับ invoice) ที่เพิ่งเพิ่มเข้า `IResponseInvoiceDetail` ในรอบก่อน

ข้อมูล `inv.slip` (signed URL + amount + paymentDate + note) มีอยู่แล้วใน `cyclePeriod.invoice[]` ที่ page.tsx
โหลดมาแสดงบนจอ — ไม่ต้อง fetch เพิ่ม ทั้งพิมพ์และ CSV ใช้ข้อมูลชุดเดียวกันนี้ได้เลย

**Confirm กับ user แล้ว (2026-09-23):**

- CSV: เพิ่มคอลัมน์ "มีสลิป" เป็น Yes/No indicator (`มี`/`ไม่มี`) เท่านั้น **ไม่ใส่ signed URL ลง CSV**
  (URL หมดอายุใน 1 ชม. เปิดไฟล์ทีหลังลิงก์จะพังไปแล้ว)
- พิมพ์/PDF: ขยาย thumbnail ให้ใหญ่ขึ้น (~160x160) เพื่อให้อ่านตัวเลขในสลิปได้จริงตอนพิมพ์ ต่างจากบนจอที่เป็นแค่
  thumbnail เล็กๆ (64x64)

## แนวทางแก้ไข

### 1. พิมพ์/PDF — `BillingReportRoomCard.tsx`

ลบ `print:hidden` ออกจาก wrapper div ของสลิป (บรรทัดที่เพิ่มไว้ผิดในรอบก่อน) แล้วเพิ่ม print-specific size
utility ให้ thumbnail ใหญ่ขึ้นตอนพิมพ์:

```tsx
<div className="flex items-center gap-3 rounded-md border border-border bg-muted/30 p-2">
    <img
        src={invoice.slip.slipUrl}
        alt={`สลิปการโอนเงิน ห้อง ${invoice.roomName}`}
        data-testid="slip-thumbnail"
        className="h-16 w-16 cursor-pointer rounded object-cover print:h-40 print:w-40 print:cursor-default"
        onClick={() => setIsSlipOpen(true)}
    />
    ...
```

หมายเหตุ: โค้ดเดิมในโปรเจกต์ (โลโก้ workspace ใน `BillingReportLetterhead.tsx`, `InvoicePrintSheet.tsx`) ก็ใช้
`<img>` ธรรมดาไม่มี `onLoad`/`decode()` รอโหลดก่อน `window.print()` เหมือนกัน (มีแค่ fixed `setTimeout` รอ
DOM mount/animation ไม่ใช่รอรูปโหลด) — รอบนี้ทำตาม pattern เดิมเป๊ะ ไม่เพิ่ม mechanism ใหม่ที่ไม่มีต้นแบบใน
โปรเจกต์ (ความเสี่ยงเดียวกับที่โลโก้มีอยู่แล้วและใช้งานได้จริงมาตลอด ไม่ใช่ความเสี่ยงใหม่ที่สลิปสร้างขึ้นเพิ่ม)

Enlarge dialog (คลิกดูรูปเต็ม) ไม่ต้องแก้ — เป็น interactive element ที่ปิดอยู่โดย default (`isSlipOpen=false`)
อยู่แล้ว ไม่ปรากฏตอนพิมพ์โดยธรรมชาติ

### 2. CSV export — `billingReport.export.ts`

เพิ่ม header คอลัมน์ที่ 9 และค่า indicator ต่อห้อง (ใส่ที่แถว "ยอดรวมห้องนี้" เท่านั้น เพราะเป็น fact
ระดับห้อง ไม่ใช่ระดับ item — แถว item รายการย่อยปล่อยคอลัมน์นี้ว่างไว้ เหมือนคอลัมน์อื่นๆ ที่เป็น room-level
อยู่แล้วในแถว subtotal เช่น "ยอดรวมห้อง"):

```ts
const CSV_HEADER = ["ห้อง", "สถานะบิล", "หมวดหมู่", "รายการ", "จำนวนเงิน", "สถานะรายการ", "เหตุผล", "ยอดรวมห้อง", "มีสลิป"];

export function buildBillingReportCsvRows(cyclePeriod: IResponseBillingCyclePeriod | null): string[][] {
    const invoicedRooms = (cyclePeriod?.invoice ?? []).filter((inv) => !!inv.id);
    return invoicedRooms.flatMap((inv) => {
        const itemRows = computeReportLineItems(inv.invoiceItems).map(({item, state}) => [
            inv.roomName, inv.status ?? "-", categoryMeta[item.category].label, item.name,
            formatCurrency(item.amount), LINE_ITEM_STATE_LABEL[state], item.reason ?? "",
            formatCurrency(inv.grandTotal), "", // ว่างไว้ในแถว item — ไม่ใช่ room-level fact
        ]);
        const subtotalRow = [
            inv.roomName, inv.status ?? "-", "", "ยอดรวมห้องนี้", "", "", "",
            formatCurrency(inv.grandTotal), inv.slip ? "มี" : "ไม่มี",
        ];
        return [...itemRows, subtotalRow];
    });
}
```

## Tests

### Business rule tests

- **Rule H** — แถว subtotal ของห้องที่มีสลิป (`inv.slip` ไม่ null) ต้องมีค่า `"มี"` ในคอลัมน์ "มีสลิป"
- **Rule I** — แถว subtotal ของห้องที่ไม่มีสลิป (`inv.slip` เป็น `null`/`undefined`) ต้องมีค่า `"ไม่มี"`
- **Rule J** — แถว item (ไม่ใช่ subtotal) ต้องมีคอลัมน์ "มีสลิป" เป็นค่าว่างเสมอ ไม่ว่าห้องนั้นจะมีสลิปหรือไม่
  (กันไม่ให้ค่า Yes/No ไปปนกับ per-item data ที่อาจตีความผิดว่าเป็น per-item flag)
- **Rule K** — พิมพ์/PDF ต้องไม่มี `print:hidden` บน wrapper ของสลิปอีกต่อไป (สลิปต้องปรากฏตอนพิมพ์) —
  component test เช็คว่า class string ของ wrapper ไม่มี `print:hidden`
- **Rule L** — thumbnail ต้องมี print-specific size class (`print:h-40 print:w-40`) แยกจาก on-screen size
  (`h-16 w-16`) เพื่อยืนยันว่าใหญ่ขึ้นจริงตอนพิมพ์ ไม่ใช่แค่ลบ `print:hidden` เฉยๆ

### Verification

1. `pnpm lint` ผ่านไม่มี error ใหม่
2. `pnpm build` ผ่าน
3. `pnpm test` ผ่านทั้งหมด
4. Manual: เปิด `/billing/report`, ยืนยัน export CSV มีคอลัมน์ "มีสลิป" ที่แถว subtotal, กด PDF/Print
   (Ctrl+P) แล้วเห็น thumbnail สลิปขนาดใหญ่ขึ้นในหน้าพิมพ์ ทั้งพิมพ์ทั้งฉบับและพิมพ์รายห้องเดี่ยว
