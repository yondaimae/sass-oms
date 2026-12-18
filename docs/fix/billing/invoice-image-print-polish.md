# ใบแจ้งหนี้ผู้เช่า (รูปแชร์ + พิมพ์): ราคาต่อหน่วย, QR 2 แบบ, ปัดเศษ, สีตอนพิมพ์, เลขที่ใบแจ้งหนี้ พ.ศ.

> **สถานะ: ✅ Implemented (2026-11-02) — รอ user สแกน QR ธนาคารที่ใส่ยอดด้วยแอปธนาคาร และรัน SQL ข้อ 1 บน staging**
> Billing logic ยัง freeze — เปลี่ยนเฉพาะการแสดงผลบนใบแจ้งหนี้ผู้เช่า + payload QR ที่วาด (ไม่แตะยอดเงิน/DB)
> งานแชร์มือถือ/ปุ่ม PC ใน `docs/fix/billing/share-invoice-image-mobile.md` ยังอยู่ครบ ไม่แตะ

## บริบท/ปัญหา

### 1. ราคาต่อหน่วยบนใบ A102 (412 × 4.70 ≠ 1,938.38, 16 × 15.16 ≠ 242.62)

- งาน 4 ตำแหน่ง **อยู่ใน `develop` แล้ว** — `b40c6c7` (fix) + `57cb9bd` (docs), migration `20261031090000_meter_reading_unit_price_4dp`
  ทำให้ `MeterReading.unitPrice` เป็น `Decimal(10, 4)` (`prisma/schema/meter.prisma:11`)
- ใบแจ้งหนี้ผู้เช่าแสดงราคาด้วย `formatUnitPrice` (สูงสุด 4 ตำแหน่ง) อยู่แล้ว (`InvoiceMeterTable.tsx:50`) และอ่าน
  `reading.unitPrice` ตรงๆ (`tenantInvoiceView.ts:78`) — **โค้ดแสดงผลไม่ได้ปัด**
- 1,938.38 / 412 = 4.7048 และ 242.62 / 16 = 15.1638 → ยอดคิดจากอัตรา 4 ตำแหน่ง แต่ราคาที่เก็บบนเลขมิเตอร์เหลือ 2 ตำแหน่ง —
  ตรงกับเลขที่บันทึก**ก่อน** migration: `meterRecordCreate.orchestrator.ts` คิด `totalAmount` จากอัตราเต็มใน JS แต่ Postgres ปัด
  `unitPrice` เป็น `Decimal(10, 2)` ตอน insert (ดู `docs/fix/billing/unit-price-four-decimals.md`) — **ไม่ backfill** (ตัดสินใจไว้แล้ว)
- DB dev ไม่มี A102 ที่ใช้ 412 หน่วย (A102 บน dev ใช้ 1–2 หน่วย ราคา 1) → ใบที่ user เห็นอยู่บน staging/prod — ยืนยันด้วย SQL อ่านอย่างเดียว:
  ```sql
  select r."cycleMonth", r."cycleYear", r.type, r."currReading" - r."prevReading" as units, r."unitPrice", r."totalAmount", r."createdAt"
  from meter."MeterReading" r join rooms."Room" ro on ro.id = r."roomId"
  where ro.name = 'A102' and r."isActive" order by r."createdAt" desc limit 4;
  ```
  คาดว่า `createdAt` ก่อนวันที่ migrate 4 ตำแหน่งบน environment นั้น และ `unitPrice` = 4.7000 / 15.1600
- **ไม่แก้โค้ด** — เพิ่ม E2E ยืนยันกับเลขจดใหม่ที่อัตรา 4.7048 ว่าใบแจ้งหนี้ผู้เช่า (ที่พิมพ์/แชร์) แสดง 4.7048 และหน่วย × ราคา = ยอด

### 2. QR 2 แบบ

- **QR ด้านบน (โอนผ่านธนาคาร)** มาจาก `PaymentMethod.qrPayload` — ข้อความที่ browser ถอดจากรูป QR ที่เจ้าของหออัปโหลดตอนตั้งค่า
  (`jsqr`, ไม่เก็บรูป — `docs/fix/billing/payment-method-qr-rules.md`) แล้ว `resolvePaymentQrValue` วาดตามนั้น (`paymentQr.ts:8`)
  **ไม่ใช่ seed และไม่ได้ hardcode**
- payload บน dev (กสิกรไทย): `000201 010211 2939[0016 A000000677010111 · 0315 004999048333545] 5303764 5802TH 6304 00C7`
  = PromptPay credit transfer (tag 29, AID `A000000677010111`), sub-tag 03 = e-Wallet ID 15 หลัก `004999048333545`, QR แบบ static
  (`01=11`) ไม่มียอด, CRC ถูก → **เป็น PromptPay ที่ใส่ยอดได้**
- ตอนนี้ QR ธนาคารไม่มียอด และป้ายแค่ "โอนผ่านธนาคาร" ส่วน QR พร้อมเพย์ป้าย "สแกนพร้อมเพย์ ยอด X บาท" — ผู้เช่าไม่รู้ว่าต้องเลือกแค่อย่างเดียว

### 3. ปัดเศษ — คงปัดลงเสมอ (ไม่แก้) บันทึก AL ใหม่ + ตัวอย่างใบที่ยอดไม่เต็มบาท

### 4. พิมพ์ — ไม่มี `print-color-adjust` ที่ไหนเลย (grep `color-adjust` ใน `app/`, `components/` ไม่เจอ)

- browser ส่วนใหญ่ไม่พิมพ์สีพื้นหลังโดยค่าเริ่มต้น → วงกลมโลโก้ (`bg-[#00cba9]`, `TenantInvoice.tsx:46`) และแถบยอดรวม
  (`bg-emerald-50`, `:139`) หายตอนพิมพ์ถ้าผู้ใช้ไม่ได้ติ๊ก "Background graphics"

### 5. เลขที่ใบแจ้งหนี้เป็น ค.ศ. ทั้งที่วันที่บนใบเป็น พ.ศ.

- `invoiceNumber()` (`tenantInvoiceView.ts:48`) ใช้ `cycleYear` ตรงๆ → `INV-202610-A102` — เลขนี้สร้างตอนแสดงผลเท่านั้น ไม่ได้เก็บใน DB

## แนวทางแก้ไข (Frontend + domain service ที่ไม่มี I/O)

1. **E2E เท่านั้น** — `e2e/billing/unitPrice.e2e-spec.ts` เพิ่มเทสใบแจ้งหนี้ผู้เช่าของ E2E-B1 (เลขจดใหม่ที่ 4.7048) แสดง `4.7048`,
   412 หน่วย และ `1,938.38`
2. **QR**
    - `server/billing/domain/services/thaiQrPayload.service.ts` เพิ่ม `withPromptPayAmount(payload, amount): string | null` —
      ถ้า payload ถูกต้อง (`isThaiQrPayload`) และมี tag 29 ที่ AID = `A000000677010111` และ amount > 0 → ตั้ง `01=12`, ลบ tag 54 เดิม
      (ถ้ามี) ใส่ `54` = `amount.toFixed(2)` ตามลำดับ tag, คำนวณ CRC ใหม่; อย่างอื่น (เช่น bill payment tag 30, QR ร้านค้า) → `null`
    - `paymentQr.ts` → `resolvePaymentQr(pm, amount): {value, hasAmount} | null` — `PROMPTPAY_QR` generate พร้อมยอด,
      `BANK_TRANSFER` ใช้ `withPromptPayAmount` ได้ → มียอด ไม่ได้ → payload เดิม `hasAmount: false`
    - `TenantInvoice.tsx` ป้าย: พร้อมเพย์ "สแกนจ่ายพร้อมเพย์ ยอด X บาท (ยอดขึ้นอัตโนมัติ)"; ธนาคาร "สแกนโอนเข้าบัญชี<ธนาคาร> ยอด X บาท"
      (มียอด) หรือ "สแกนโอนเข้าบัญชี<ธนาคาร> กรุณาใส่ยอด X บาท" (ไม่มียอด) — มีมากกว่า 1 ช่องทาง: หัวข้อ "ชำระเงิน (เลือกทางใดทางหนึ่ง)"
      แต่ละช่องทางอยู่ในกรอบของตัวเอง คั่นด้วย "หรือ"
3. **ปัดเศษ** — เพิ่ม AL-17 ใน `docs/backlog/backlog.md`
4. **พิมพ์** — ราก `TenantInvoice` ใส่ `[print-color-adjust:exact] [-webkit-print-color-adjust:exact]` (property นี้สืบทอดไปทุก element ลูก)
5. **เลขที่** — `invoiceNumber()` ใช้ `cycleYear + 543` → `INV-256910-A102` (ใบที่แชร์ไปแล้วยังเป็นเลข ค.ศ. — ไม่มีที่ไหนอ้างเลขนี้)

## Tests

### Business rule tests

- **Rule A — ราคาต่อหน่วยบนใบตรงกับยอด (เลขจดใหม่):** E2E `it('the tenant invoice shows 4.7048 and 412 × 4.7048 = 1,938.38')`
- **Rule B — QR ธนาคารที่เป็นพร้อมเพย์ได้ยอดอัตโนมัติ:** `withPromptPayAmount`
  `it('embeds the amount in a static PromptPay payload: 01=12, tag 54, new CRC')`,
  `it('produces the same tags as a PromptPay QR generated for the same e-wallet ID and amount')`,
  `it('replaces an amount that is already in the payload')`
- **Rule C — QR ที่ไม่ใช่พร้อมเพย์แสดงตามเดิม:** `it('returns null for a payload that is not a PromptPay credit transfer')`,
  `it('returns null for an invalid payload')`, `it('returns null when the amount is not positive')`
- **Rule D — ป้ายบอกชัดว่ายอดขึ้นเองหรือต้องใส่เอง:** `it('labels the PromptPay QR "ยอดขึ้นอัตโนมัติ"')`,
  `it('labels a bank QR with the amount embedded "สแกนโอนเข้าบัญชีกสิกรไทย ยอด X บาท"')`,
  `it('asks the tenant to type the amount when the bank QR cannot carry it')`
- **Rule E — เลือกจ่ายทางเดียว:** `it('tells the tenant to pick one way when there are two payment methods')`
- **Rule F — สีพิมพ์ออก:** `it('asks the printer to keep the logo circle and total band colours')`
- **Rule G — เลขที่ใบแจ้งหนี้เป็น พ.ศ.:** `it('builds the invoice number with the Buddhist year: INV-256910-A102')`

### Wiring/plumbing tests

- `resolvePaymentQr` คืน `hasAmount` ถูกตามแหล่ง (PromptPay/ธนาคารที่ใส่ยอดได้/ไม่ได้/แถวเก่าที่มีแค่ `promptPayId`)
- เทสเดิมที่อ้าง `INV-2026…` ปรับเป็น `INV-2569…`

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`, `pnpm test:e2e` (billing)
- รูปตัวอย่าง: รูปแชร์จริงจากปุ่ม "ดาวน์โหลดรูป" (E2E-B1, ยอดไม่เต็มบาท → บรรทัดปัดเศษ), ใบพิมพ์ (emulate print), และรูปที่มี QR 2 แบบ
- **User:** สแกน QR ธนาคารที่ใส่ยอดแล้วด้วยแอปธนาคาร (ต้องขึ้นชื่อบัญชีหอ + ยอดอัตโนมัติ), รัน SQL ข้อ 1 บน staging

## ผลลัพธ์ (2026-11-02)

- Gates: `pnpm lint`, `tsc --noEmit`, `pnpm test` (3221), `pnpm build` ผ่าน; `pnpm test:e2e` billing 20/20 (รวม Rule A ใหม่) — รันก่อนแก้ขนาด QR
  ตอนพิมพ์ (แก้แค่ class ในใบพิมพ์ มี unit test ครอบ)
- รูปตัวอย่าง: รูปแชร์จริงจากปุ่ม "ดาวน์โหลดรูป" ของ E2E-B1 (412 × 4.7048 = 1,938.38, ปัดเศษ −0.38, ยอด 5,238.00, `INV-256911-E2E-B1`),
  ใบพิมพ์ E2E-B1, และรูปแชร์/PDF ที่มี QR 2 แบบ (route ชั่วคราว ลบแล้ว) — PDF พิมพ์แบบ `printBackground: false` (เท่ากับไม่ติ๊ก
  "Background graphics") ยังเห็นวงกลมโลโก้และแถบยอดรวม; Chromium รายงาน `print-color-adjust: exact` ทั้งสองจุด

### สิ่งที่ต่างจากแผน

- **ใบพิมพ์ที่มี 2 ช่องทาง QR ล้นครึ่ง A4** (เห็นจาก PDF ตัวอย่าง: เลขบัญชี/ชื่อบัญชีของช่องทางที่สองถูกตัด) → ใบพิมพ์ที่มีมากกว่า 1 ช่องทาง
  ย่อ QR เป็น `size-[6.5em]` (เดิม 9.5em) และลด padding — รูปแชร์ยัง 15em, ใบพิมพ์ช่องทางเดียวยัง 9.5em
  (`it('Rule E: shrinks both QRs in print when there are two options')`)
- ช่องทางธนาคารที่มี QR ไม่แสดงหัว "โอนผ่านธนาคาร" ซ้ำกับป้าย "สแกนโอนเข้าบัญชี…" (ยังแสดงเมื่อไม่มี QR)
