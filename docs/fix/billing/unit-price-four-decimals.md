# Fix: ราคาต่อหน่วยแสดงไม่ตรงกับที่ใช้คำนวณ (4.7048 แสดงเป็น 4.70) — รับได้สูงสุด 4 ตำแหน่ง แสดงตามที่กรอก

> **สถานะ:** ✅ **Implemented** — migration รันแล้วบน dev, quality gates ผ่านครบ (approve 2026-10-31) — สรุปการตัดสินใจ/สิ่งที่ปรับระหว่าง implement อยู่ท้ายเอกสาร

## บริบท/ปัญหา

ยอดเงินถูกต้อง (412 × 4.7048 = 1,938.38) แต่ใบแจ้งหนี้แสดงราคาต่อหน่วยเป็น 4.70 ผู้เช่าเอาเครื่องคิดเลขคูณแล้วได้
412 × 4.70 = 1,936.40 ไม่ตรงกับบิล

### Trace จากโค้ดจริง — มี 2 ชั้น ไม่ใช่แค่การแสดงผล

**ชั้นที่ 1 — ข้อมูลถูกตัดตอนบันทึก (ต้นเหตุจริง):**

| ที่ | ชนิดคอลัมน์ | ผล |
|---|---|---|
| `prisma/schema/billing.prisma:40` `UtilitySetting.unitPrice` | `Decimal(10, 4)` | เก็บ 4.7048 ได้ครบ |
| `prisma/schema/meter.prisma:11` `MeterReading.unitPrice` (snapshot ราคา ณ วันจด) | `Decimal(10, 2)` | **Postgres ปัด 4.7048 → 4.70 ตอน insert** |

- `meterRecordCreate.orchestrator.ts:74-75` คำนวณ `totalAmount = roundMoney(units × 4.7048, 2)` ใน JS ก่อนเขียน → ยอดถูก แต่
  `unitPrice` ที่เก็บคือ 4.70
- ใบแจ้งหนี้อ่าน `meterRecord.unitPrice` (ค่าที่ถูกปัดแล้ว) — ต่อให้แก้ formatter ก็ยังแสดง 4.70

**ผลข้างเคียงของชั้นที่ 1 ที่กระทบเงินจริง:**

- `meterRecord.prisma.repository.ts:128` `reviseCorrection()` (แก้เลขมิเตอร์หลังเผยแพร่) สร้างเวอร์ชันใหม่ด้วย
  `existing.unitPrice` จาก DB = 4.70 → `MeterRecordEntity.calculateTotalAmount()` (`meterRecord.entity.ts:111`) คิด
  412 × 4.70 = 1,936.40 **ยอดเพี้ยนจากอัตราจริง 1.98 บาท**
- `meterRepriceableCountRead.orchestrator.ts:10` `reading.unitPrice !== scope.newPrice` — 4.70 ≠ 4.7048 เสมอ →
  เลขที่ราคาตรงอัตราอยู่แล้วถูกนับว่า "ต้องคิดใหม่" และถูกเขียนเวอร์ชันซ้ำตอนเปลี่ยนอัตรา (dialog บอกจำนวนเกินจริง)

**ชั้นที่ 2 — การแสดงผลปัด 2 ตำแหน่ง/ไม่สม่ำเสมอ:**

| ไฟล์:บรรทัด | โค้ดปัจจุบัน | ผลกับ 4.7048 |
|---|---|---|
| `billing/components/InvoiceCapture.tsx:114` (รูปใบแจ้งหนี้) | `formatCurrency(unitPrice)` (2 ตำแหน่งตายตัว) | 4.70 |
| `billing/components/InvoicePrintSheet.tsx:105` (พิมพ์) | `formatCurrency(unitPrice)` | 4.70 |
| `billing/components/InvoicePreviewDialog.tsx:112` (ดูตัวอย่างบิล) | `formatCurrency(unitPrice)` | 4.70 |
| `settings/utility-rates/page.tsx:96` (การ์ดมือถือ) | `toLocaleString()` (สูงสุด 3 ตำแหน่ง) | 4.705 |
| `settings/utility-rates/page.tsx:265` (ตาราง) | `฿{item.unitPrice}` ดิบ | 7 (ไม่ใช่ 7.00) |
| `utilitySettingUpdate.orchestrator.ts:71` (reason ของเลขที่ถูกคิดราคาใหม่) | `toFixed(2)` | "4.70 → 4.71" |

**หน้ามิเตอร์ (`/meter-record`) ไม่ได้แสดงราคาต่อหน่วยเลย** — `waterUnitPrice`/`electricUnitPrice` ใน
`meter-record-page-client.tsx:136-137` เป็นค่าในฟอร์มที่ไม่ได้ render และ server ใช้อัตราจาก `UtilitySetting` แทนเสมอ
(`meterRecordCreate.orchestrator.ts:74`) จึงไม่มีจุดแสดงผลให้แก้ในหน้านี้ — จุดแสดงราคาในฝั่ง "มิเตอร์ของบิล" คือ
`InvoicePreviewDialog` (แก้ในตารางด้านบนแล้ว)

**Validation ปัจจุบัน:** `utilitySetting.dto.ts:15,35` รับ `number().min(1)` ไม่จำกัดทศนิยม — input `step="0.0001"`
(`components/utility-setting/form.tsx:128`) เป็นแค่ hint ของ browser ส่ง 4.70485 ตรงเข้า action ได้ แล้ว
`Decimal(10,4)` จะปัดเป็น 4.7049 เงียบๆ ขณะที่ `totalAmount` ของเลขที่คิดราคาใหม่คำนวณจาก 4.70485

### ข้อมูลใน DB (ตรวจแล้ว ไม่ได้แก้)

- **dev:** `UtilitySetting` 12 แถว ทุกแถว ≤ 2 ตำแหน่ง; `MeterReading` ไม่มีแถวที่ `totalAmount ≠ round(units × unitPrice, 2)`
- **อัตรา > 4 ตำแหน่ง เป็นไปไม่ได้ในทุก DB** — คอลัมน์ `Decimal(10,4)` ปัดตอนบันทึกอยู่แล้ว (ถ้าเคยกรอก 5+ ตำแหน่ง ค่าที่
  เก็บคือค่าที่ปัดแล้ว) — ที่ต้องดูจริงคืออัตรา 3-4 ตำแหน่ง และเลขมิเตอร์ที่เก็บราคาถูกตัด
- **staging/production เข้าไม่ถึงจากเครื่องนี้** — user รัน SQL อ่านอย่างเดียวด้านล่างเอง (ไม่มี write):

```sql
BEGIN READ ONLY;
-- 1) อัตราที่มี 3-4 ตำแหน่ง (ตัวที่โดนตัดใน MeterReading)
SELECT "workSpaceId", type, "unitPrice", "isActive", "deletedAt" IS NOT NULL AS deleted, "createdAt"::date
FROM billing."UtilitySetting" WHERE "unitPrice" <> round("unitPrice", 2) ORDER BY "createdAt";
-- 2) เลขมิเตอร์ที่ราคาถูกตัด (ยอดคำนวณจากราคาเต็ม แต่เก็บราคา 2 ตำแหน่ง)
SELECT count(*) AS n, count(*) FILTER (WHERE "deletedAt" IS NULL AND "isActive") AS live_active
FROM meter."MeterReading" WHERE "totalAmount" <> round(("currReading" - "prevReading") * "unitPrice", 2);
ROLLBACK;
```

แถวจากข้อ 2 ที่เกิดก่อน migration **ราคาที่หายไปกู้คืนจากแถวเองไม่ได้** — ถ้ามี ให้รายงาน user ตัดสินใจทีหลัง (ไม่แก้ข้อมูลใน
แผนนี้) ผลกระทบที่เหลือของแถวเหล่านี้: แสดง 4.70 ต่อไป และถ้าแก้เลขผ่าน correction จะคิดด้วย 4.70

## แนวทางแก้ไข

### กติกา (ตามที่ user กำหนด)

1. อัตรารับได้**สูงสุด 4 ตำแหน่ง** ตรวจทั้ง client และ server
2. แสดงราคาต่อหน่วย **อย่างน้อย 2 อย่างมาก 4 ตำแหน่ง ตามที่กรอก**: 7 → 7.00, 4.7 → 4.70, 4.7048 → 4.7048
3. ยอดเงิน = `round(units × price, 2)` เหมือนเดิม (ไม่แตะ)
4. hint ในหน้าตั้งค่าอัตรา: "ถ้าปัดอัตรา ให้ปัดลง เพื่อไม่ให้เกินอัตราจริงตามประกาศ สคบ."

### Shared — `server/share/libs/money.ts`

```ts
export const UNIT_PRICE_MAX_DECIMALS = 4;
export const hasAtMostDecimals = (value: number, decimals: number) => roundMoney(value, decimals) === value;
// 7 → "7.00", 4.7048 → "4.7048", 1234.5 → "1,234.50"
export const formatUnitPrice = (value: number) =>
    value.toLocaleString("th-TH", {minimumFractionDigits: 2, maximumFractionDigits: UNIT_PRICE_MAX_DECIMALS});
```

ใช้ทั้ง server (reason text) และ client (ทุกจุดแสดงผล) — ที่เดียว

### Meter domain — schema + migration

- `prisma/schema/meter.prisma:11` `unitPrice Decimal @db.Decimal(10, 2)` → `@db.Decimal(10, 4)` (ให้ snapshot เท่ากับ
  `UtilitySetting`)
- migration (`prisma/migrations/20261031090000_meter_reading_unit_price_4dp`): `ALTER TABLE "meter"."MeterReading" ALTER COLUMN "unitPrice" SET DATA TYPE DECIMAL(10,4);` — ขยาย scale
  ไม่ทำข้อมูลหาย ไม่ย้าย schema — Claude เตรียมไฟล์ไว้แล้ว **user รัน** `make migrate` → `make prisma-generate` เอง
- ไม่ต้องแก้โค้ดอ่าน/เขียน (`toNumber()` คืน 4 ตำแหน่งเอง) — `reviseCorrection` และ `selectRepriceable` ถูกต้องเองหลัง
  migration สำหรับแถวใหม่

### Billing domain — validation

- `utilitySetting.dto.ts` — แยก `UnitPriceSchema` ใช้ร่วม 3 ที่ (`UtilitySettingSchema`, `UtilitySettingUpdateSchema`
  ผ่าน extend, `UtilityRateChangePreviewSchema`):

```ts
const UnitPriceSchema = z.union([z.string(), z.number()]).pipe(
    z.coerce.number<string | number>()
        .min(1, MessageKeyMap.validate.invalidNumber)
        .refine((v) => hasAtMostDecimals(v, UNIT_PRICE_MAX_DECIMALS), MessageKeyMap.validate.unitPriceMaxDecimals),
);
```

- i18n key ใหม่ `validate.unitPriceMaxDecimals` → "ราคาต่อหน่วยทศนิยมได้ไม่เกิน 4 ตำแหน่ง" (`messages/key/validate.ts`,
  `messages/locales/th/validate.ts`)
- form ใช้ schema เดียวกันผ่าน `zodResolver` อยู่แล้ว (`components/utility-setting/form.tsx:40`) → client ตรวจด้วยโดยอัตโนมัติ
  ส่วน action `parseAsync` schema เดียวกัน → server ตรวจด้วย
- `utilitySettingUpdate.orchestrator.ts:71` `toFixed(2)` → `formatUnitPrice(...)`

### Frontend

| ไฟล์ | เปลี่ยน |
|---|---|
| `billing/components/InvoiceCapture.tsx:114` | `formatCurrency(unitPrice)` → `formatUnitPrice(unitPrice)` |
| `billing/components/InvoicePrintSheet.tsx:105` | เหมือนกัน |
| `billing/components/InvoicePreviewDialog.tsx:112` | เหมือนกัน |
| `settings/utility-rates/page.tsx:96,265` | `toLocaleString()` / ค่าดิบ → `formatUnitPrice(...)` |
| `settings/utility-rates/page.tsx:192` (ใต้หัวข้อหน้า) | เพิ่ม hint "ถ้าปัดอัตรา ให้ปัดลง เพื่อไม่ให้เกินอัตราจริงตามประกาศ สคบ." |
| `components/utility-setting/form.tsx` ช่องราคา | เพิ่ม `FormDescription` ข้อความเดียวกัน (ผู้ใช้เห็นตอนกรอกจริง) |

`formatCurrency` (ยอดเงิน) ไม่แตะ — ยังเป็น 2 ตำแหน่งตายตัว

### ข้อยกเว้น billing freeze

billing ถูก freeze ถึง launch แต่ข้อนี้เข้าข้อยกเว้น "เงินผิด": บิลแสดงราคาที่ผู้เช่าเอาไปคูณแล้วไม่ตรงยอด และ correction
คิดเงินด้วยราคาที่ถูกตัด — แก้เฉพาะจุดในแผนนี้ ไม่ refactor อื่น

## Tests

### Business rule tests

- **Rule A — แสดงตามที่กรอก 2-4 ตำแหน่ง** (`server/share/libs/money.spec.ts`)
  - `it('shows a whole-number rate with two decimals: 7 → 7.00')`
  - `it('pads a one-decimal rate to two: 4.7 → 4.70')`
  - `it('shows all four decimals as entered: 4.7048 → 4.7048')`
  - `it('does not pad three decimals to four: 4.705 → 4.705')`
- **Rule B — อัตราทศนิยมเกิน 4 ตำแหน่งถูกปฏิเสธที่ server** (`server/billing/applications/dto/utilitySetting.dto.spec.ts`)
  - `it('accepts a rate with four decimals (4.7048)')`
  - `it('rejects a rate with five decimals (4.70485) with unitPriceMaxDecimals')` — ทั้ง create, update, preview schema
  - `it('accepts a numeric string with four decimals ("4.7048")')`
- **Rule C — ราคาที่เก็บในเลขมิเตอร์ต้องเท่าอัตราเต็ม** (`server/meter/infrastructure/prisma/meterRecord.prisma.repository.int-spec.ts`, DB dev rollback)
  - `it('keeps a 4-decimal unit price on the meter reading (4.7048 stays 4.7048)')` — red ก่อน migration
  - `it('recomputes a correction with the full 4-decimal price: 412 units → 1,938.38')`
- **Rule D — ยอดเงินยังปัด 2 ตำแหน่งเหมือนเดิม** (`meterRecord.entity.spec.ts`)
  - `it('amount is round(units × price, 2): 412 × 4.7048 = 1938.38')`
- **Rule E — เลขที่ราคาตรงอัตราใหม่อยู่แล้วไม่ถูกนับว่าต้องคิดใหม่ (4 ตำแหน่ง)** (`meterRepriceableCountRead.orchestrator.spec.ts`)
  - `it('does not reprice a reading already at 4.7048 when the new rate is 4.7048')`

### Wiring/plumbing tests

- `InvoiceCapture.spec.tsx`, `InvoicePrintSheet.spec.tsx`, `InvoicePreviewDialog.spec.tsx` —
  `it('shows the unit price as 4.7048 บาท, not 4.70')` และ `it('shows 7 as 7.00 บาท')`
- `components/utility-setting/form.spec.tsx` — `it('blocks a rate with five decimals (4.70485) before anything is sent')`,
  `it('saves a rate with four decimals (4.7048)')`,
  `it('shows the round-down hint under the price field')`
- `settings/utility-rates` — การ์ด/ตารางแสดง `฿4.7048` และ `฿7.00`
- `utilitySettingUpdate.orchestrator.spec.ts` — reason ของเลขที่คิดราคาใหม่เป็น `"เปลี่ยนอัตราค่าไฟ 4.70 → 4.7048 ..."`

### Regression — ยอดขาดจาก correction หลังเผยแพร่ (user ขอเพิ่ม)

- `server/meter/infrastructure/prisma/unitPriceFourDecimals.int-spec.ts` — Rule C/E ระดับ DB (red ก่อน migration: ราคาอ่านกลับ
  4.7, correction ได้ 1,936.40)
- `e2e/billing/unitPrice.e2e-spec.ts` — ทางเดิน UI เต็ม: ตั้งอัตราไฟ 4.7048 → จดไฟห้อง E2E-B1 ผิดเป็น 400 → สร้าง + เผยแพร่บิล →
  "แก้ไขบิล" เป็น 412 → บิลแสดง `4.7048 บาท` และค่าไฟ `1,938.38 บาท` (ไม่มี 1,936.40)
- ไม่รวมสองชั้นไว้ใน int-spec เดียว เพราะ `ddd-boundaries` ห้าม spec ของ billing import meter — ฝั่ง billing ของทางเดินนี้ครอบด้วย E2E

## Verification

1. user รัน migration + generate (ด้านบน) ก่อน `pnpm test:int`
2. `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`
3. `pnpm test:e2e` (แตะ UI บิล/ตั้งค่า) — `e2e/billing/rateChange.e2e-spec.ts` ต้องยังผ่าน
4. Manual: ตั้งอัตราไฟ 4.7048 → จดมิเตอร์ 412 หน่วย → ดูตัวอย่าง/รูป/พิมพ์บิล แสดง `4.7048 บาท` และยอด `1,938.38`;
   กรอก 4.70485 → ฟอร์มขึ้น error ไม่บันทึก; ตั้ง 7 → หน้าตั้งค่าแสดง `฿7.00`
5. user รัน SQL อ่านอย่างเดียวบน staging/production แล้วรายงานผล (ไม่แก้ข้อมูล)

## สรุปการ implement (2026-10-31)

**การตัดสินใจของ user หลัง approve:**

- หน้ามิเตอร์ไม่เพิ่มการแสดงราคาต่อหน่วย
- เลขมิเตอร์เก่าที่ราคาถูกตัด: ยังไม่มีลูกค้าจริง ถ้า SQL บน production เจอ = ข้อมูลทดสอบ ปล่อยไว้ ไม่ backfill

**ปรับจากแผนระหว่าง implement:**

- ฟอร์มกรอก 4.70485 — browser บล็อก submit เองก่อนจาก `step="0.0001"` (ข้อความของ browser ไม่ใช่ข้อความไทยของ zod) ไม่มีอะไรถูกส่ง
  — คงไว้แบบนี้ test จึงตรวจว่า input invalid + ไม่เรียก action แทนการหาข้อความไทย; ข้อความ `validate.unitPriceMaxDecimals` ยังทำงาน
  เมื่อข้าม browser (schema เดียวกับ server)
- ข้อความ hint เป็นค่าคงที่ `UNIT_PRICE_ROUND_DOWN_HINT` ใน `components/utility-setting/rateMonth.ts` ใช้ทั้งหน้าและฟอร์ม
- `meterRecord.entity.spec.ts` Rule D ผ่านตั้งแต่ก่อนแก้ (เป็น guard ว่ายอดยังปัดแบบเดิม ไม่ใช่ red test)

**ผลทดสอบ:** `pnpm lint` ✅, `tsc --noEmit` ✅, `pnpm test` ✅ (542 ไฟล์ / 3,088 test), `pnpm build` ✅ —
`pnpm test:int` ✅ (126 test — `unitPriceFourDecimals.int-spec.ts` red 3/3 ก่อน migration, green หลัง),
`pnpm test:e2e` ✅ (39 passed, 1 skipped = skip ตามเงื่อนไขเดิมของ spec อื่น — `unitPrice.e2e-spec.ts` ผ่านครบ 3 ขั้น)
