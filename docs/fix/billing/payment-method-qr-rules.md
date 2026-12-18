# ช่องทางชำระเงิน: กติกา QR ไม่ตรงกับที่ใบแจ้งหนี้ใช้จริง

> **สถานะ:** ✅ Implemented (2026-10-26) — migration `payment_method_qr_payload` รันแล้ว; ผ่านทุก gate: `pnpm lint`,
> `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e` (27 passed, 1 skipped) — ยังเหลือ manual
> verification (ไม่มี E2E ครอบฟอร์มช่องทางชำระเงิน) — ดู "สิ่งที่ต่างจากแผนตอน implement" ท้ายไฟล์

## บริบท/ปัญหา

ผู้ใช้เจอ 2 อาการในหน้า ตั้งค่า → ช่องทางการชำระเงิน (`components/payment-method/form.tsx`):

1. ประเภท **พร้อมเพย์ (QR)** บังคับอัปโหลดรูป QR แต่รูปอะไรก็ได้ผ่าน (ไม่ใช่ QR ก็ได้) ทั้งที่ระบบใช้ "เลขพร้อมเพย์" สร้าง QR
2. ประเภท **โอนผ่านธนาคาร** ไม่บังคับ QR เลย

Trace จากโค้ดจริง:

- **ใบแจ้งหนี้ไม่เคยใช้รูป QR ที่อัปโหลด** — `app/(dashboard)/(protected)/billing/components/InvoiceCapture.tsx:136` และ
  `InvoicePrintSheet.tsx:133` วาด QR จาก `pm.promptPayId` เท่านั้น (`generatePayload(pm.promptPayId, {amount})`) ถ้าไม่มี
  `promptPayId` จะแสดง "ยังไม่ได้ตั้งค่า QR" — `qrImageUrl` ถูกใช้แค่ thumbnail ในหน้าตั้งค่า
  (`app/(dashboard)/settings/payment-methods/page.tsx:42`)
- **กติกา required กลับด้านกับสิ่งที่ใบแจ้งหนี้ใช้** — `server/billing/applications/dto/paymentMethod.dto.ts:21-23` บังคับ
  `qrImagePath` สำหรับ `PROMPTPAY_QR` แต่ `promptPayId` เป็น optional และไม่ตรวจรูปแบบเลย → บันทึกพร้อมเพย์ที่มีแต่รูปแมว
  ไม่มีเลข ได้ แล้วทุกใบแจ้งหนี้ขึ้น "ยังไม่ได้ตั้งค่า QR" โดยไม่มีอะไรเตือน
- **การอัปโหลดตรวจแค่ว่าเป็นรูปจริง** — `server/storage/domain/services/storageFileGuard.service.ts:38` (`assertUploadableImage`)
  ตรวจ magic bytes + ขนาด ไม่ได้ตรวจว่ามี QR ในรูป
- **โอนผ่านธนาคาร** — `paymentMethod.dto.ts:24-29` บังคับแค่ `bankName`/`accountNumber`; QR ในใบแจ้งหนี้มาจาก `promptPayId`
  (optional) เช่นกัน ส่วนรูปที่อัปโหลดก็ไม่ถูกแสดงในใบแจ้งหนี้
- ตรวจรูปแบบเลขพร้อมเพย์มีอยู่แล้วฝั่งแพลตฟอร์ม — `server/platformAdmin/applications/dto/platformPaymentSetting.dto.ts:6-17`
  (`stripPromptPaySeparators` + 10/13 หลัก + `MessageKeyMap.validate.invalidPromptPayId`) แต่อยู่ใน domain `platformAdmin`
  billing import ไม่ได้ (ddd-boundaries)

## การตัดสินใจ (discuss กับ user 2026-10-26)

| ประเภท | แหล่ง QR ในใบแจ้งหนี้ | ฟิลด์บังคับ |
|---|---|---|
| `PROMPTPAY_QR` | generate จาก `promptPayId` + ยอดเงิน (เหมือนเดิม) | `label`, `promptPayId` (10/13 หลัก) — **ไม่มีอัปโหลดรูปอีก** |
| `BANK_TRANSFER` | **`qrPayload`** (ข้อความที่ถอดจาก QR ของธนาคาร) วาดใหม่ด้วย `QRCodeSVG` | `label`, `bankName`, `accountNumber`, **`qrPayload`** — **ตัด `promptPayId` ออก** |

- โอนผ่านธนาคาร: ผู้ใช้ยังอัปโหลดรูป QR จากแอปธนาคารเหมือนเดิม แต่ browser **ถอด QR ทันที** (`jsqr`) — ไม่มี QR ในรูป → ปฏิเสธ;
  มี QR → เก็บแค่ payload string ลงคอลัมน์ใหม่ `qrPayload` **ไม่อัปโหลดไฟล์รูปอีก** (ไม่มีปัญหา signed URL หมดอายุ/CORS ตอน
  `html-to-image` capture ใบแจ้งหนี้ และ QR ที่วาดใหม่คมกว่ารูปถ่าย)
- server ตรวจ payload ซ้ำเสมอ (client bypass ได้) ว่าเป็น **Thai QR (EMVCo)** จริง: ขึ้นต้น `000201`, ลงท้ายด้วย tag `6304`
  + CRC16-CCITT ที่ถูกต้อง, ยาวไม่เกิน 512 — กัน QR ที่เป็น URL/ข้อความทั่วไป
- **ข้อมูลเดิม (backward compat):** ไม่ backfill — แถวเดิมที่ไม่ครบกติกาใหม่ยังแสดงในใบแจ้งหนี้เหมือนเดิม
  (`BANK_TRANSFER` ที่มี `promptPayId` แต่ไม่มี `qrPayload` ยัง generate QR จาก `promptPayId` ต่อ) จะถูกบังคับกรอกให้ครบตอน
  แก้ไขครั้งถัดไปเท่านั้น
- คอลัมน์ `qrImageUrl`/`qrImagePath`/`qrImageBucket` **คงไว้ก่อน** (เลิกเขียน) — ไฟล์เดิมถูกลบผ่าน cleanup ที่มีอยู่แล้วใน
  `PaymentMethodUpdateOrchestrator` (path เปลี่ยนเป็น `null` → delete) ตอนแก้ไขครั้งถัดไป; การ drop คอลัมน์เป็น follow-up แยก

## แนวทางแก้ไข

### Prisma (`prisma/schema/billing.prisma`)

```prisma
model PaymentMethod {
  // ...
  promptPayId String? // ใช้เมื่อ type = PROMPTPAY_QR (BANK_TRANSFER แถวเก่าอาจยังมี — legacy fallback)
  qrPayload   String? // ใช้เมื่อ type = BANK_TRANSFER — Thai QR payload ที่ถอดจากรูป QR ของธนาคาร
  // qrImage* — legacy เลิกเขียนแล้ว
}
```

user รัน: `make migrate-dev name=payment_method_qr_payload` → `make prisma-generate`

### Shared helper (`server/share/libs/promptPay.ts`)

ย้าย `stripPromptPaySeparators` + `PROMPT_PAY_PATTERN` จาก `platformPaymentSetting.dto.ts` มาไว้ที่นี่ (consumer ที่ 2 แล้ว)
export `isValidPromptPayId(value)`; `platformAdmin` import กลับจาก share (ไม่เปลี่ยนพฤติกรรม)

### Backend — billing

- **`domain/services/thaiQrPayload.service.ts`** (pure) — `isThaiQrPayload(payload): boolean` ตรวจ `000201` / `6304` + CRC16 /
  ความยาว
- **`applications/dto/paymentMethod.dto.ts`**
  - เพิ่ม `qrPayload: z.string().trim().max(512).optional().nullable()`
  - ลบ `qrImageUrl`/`qrImagePath` ออกจาก schema ฝั่ง input (zod strip ทิ้ง — client ส่งมาก็ไม่ถูกเขียน)
  - `superRefine`:
    - `PROMPTPAY_QR`: `promptPayId` ว่าง → `validate.required`; ผิดรูปแบบ → `validate.invalidPromptPayId`
    - `BANK_TRANSFER`: `bankName`/`accountNumber` เหมือนเดิม + `qrPayload` ว่าง → `validate.required`; ไม่ผ่าน
      `isThaiQrPayload` → `validate.invalidThaiQr` (key ใหม่)
- **Normalize ตามประเภท** (ใน entity `PaymentMethodEntity.create` หรือ helper ที่ orchestrator create/update เรียก) — กันฟิลด์ค้าง
  เมื่อเปลี่ยนประเภท:
  - `PROMPTPAY_QR` → `promptPayId = stripPromptPaySeparators(...)`, `bankName/accountName/accountNumber/qrPayload = null`
  - `BANK_TRANSFER` → `promptPayId = null`
  - ทั้งสองประเภท → `qrImagePath/qrImageUrl/qrImageBucket = null`
- **`PaymentMethodCreate/UpdateOrchestrator`** — เลิกเรียก `resolveQrImageBucket` (ไม่มี path ใหม่เข้ามาแล้ว); update ยังลบไฟล์เดิม
  เมื่อ `previousQrImagePath` มีค่า (โค้ดเดิมทำอยู่แล้ว)
- **`paymentMethod.prisma.repository.ts`** — map `qrPayload` ใน `toDomain`/`toPersistence`; entity เพิ่ม getter `qrPayload`
- **`PaymentMethodListOrchestrator`** — ไม่ต้องแก้ (sign เฉพาะแถว legacy ที่ยังมี `qrImagePath`)
- `paymentMethodQrImage.service.ts` — ลบ `resolveQrImageBucket` ถ้าไม่มีผู้ใช้แล้ว (เหลือ `isSignableQrImagePath` สำหรับ legacy list)

### Frontend

- **`components/payment-method/form.tsx`**
  - `PROMPTPAY_QR`: ไม่มีช่องอัปโหลด; `promptPayId` บังคับ + **live preview** `QRCodeSVG` จาก `generatePayload(promptPayId)`
    เมื่อเลขถูกรูปแบบ (ให้เจ้าของหอสแกนทดสอบก่อนบันทึก)
  - `BANK_TRANSFER`: ไม่มีช่อง `promptPayId`; ช่อง "อัปโหลด QR จากแอปธนาคาร" (บังคับ) → อ่านไฟล์เป็น `ImageData` ผ่าน canvas →
    `jsQR` → ไม่เจอ QR: แสดง error ใต้ช่อง ไม่ set ค่า; เจอ: `setValue('qrPayload', data)` + preview `QRCodeSVG(qrPayload)`
    (แสดงสิ่งที่จะออกในใบแจ้งหนี้จริง ไม่ใช่รูปที่อัปโหลด) — accept `image/png,image/jpeg,image/webp` (HEIC ถอดใน canvas
    ไม่ได้บนหลาย browser)
  - ตัดโค้ด `storageUploadAction` ออกจากฟอร์มนี้
  - logic ถอด QR แยกเป็น `components/payment-method/decodeQrFromFile.ts` (test ได้)
- **ใบแจ้งหนี้** — สร้าง pure helper `app/(dashboard)/(protected)/billing/components/paymentQr.ts`:
  ```ts
  export function resolvePaymentQrValue(pm, amount): string | null {
      if (pm.type === 'BANK_TRANSFER' && pm.qrPayload) return pm.qrPayload;   // QR ธนาคาร (ไม่มียอดเงิน)
      if (pm.promptPayId) return generatePayload(pm.promptPayId, amount > 0 ? {amount} : {}); // PP + legacy BANK_TRANSFER
      return null;                                                              // "ยังไม่ได้ตั้งค่า QR"
  }
  ```
  แล้ว `InvoiceCapture.tsx` + `InvoicePrintSheet.tsx` ใช้ helper เดียวกัน (ตอนนี้ duplicate logic กันอยู่)
- **หน้าตั้งค่า (`settings/payment-methods/page.tsx`)** — `ChannelDetail` แสดง thumbnail จาก `QRCodeSVG` (`promptPayId` /
  `qrPayload`) แทน `qrImageUrl`; แถว legacy ที่ยังมีแค่ `qrImageUrl` ยังแสดงรูปเดิม
- `IResponsePaymentMethod` + `billing.types.ts` เพิ่ม `qrPayload`
- **i18n** — `validate.invalidThaiQr` (`QR นี้ไม่ใช่ QR รับเงินของธนาคาร`), ข้อความ "ไม่พบ QR Code ในรูป" สำหรับ client decode
- **dependency** — `pnpm add jsqr`

## Tests

### Business rule tests

**Rule A — พร้อมเพย์ต้องมีเลขพร้อมเพย์ที่ใช้สร้าง QR ได้จริง** (`paymentMethod.dto.spec.ts`)
- `it('rejects a PromptPay method without a PromptPay number')`
- `it('rejects a PromptPay number that is not 10 or 13 digits')`
- `it('accepts a PromptPay method with a valid number and no QR image')`

**Rule B — โอนผ่านธนาคารต้องมี QR รับเงินของธนาคารที่ถอดได้จริง** (`paymentMethod.dto.spec.ts`, `thaiQrPayload.service.spec.ts`)
- `it('rejects a bank transfer method without a QR payload')`
- `it('rejects a QR payload that is not a Thai QR (e.g. a URL)')`
- `it('rejects a Thai QR payload whose CRC does not match')`
- `it('accepts a bank transfer method with bank name, account number and a valid Thai QR payload')`

**Rule C — ฟิลด์ของประเภทอื่นไม่ค้างเมื่อบันทึก/เปลี่ยนประเภท** (create/update orchestrator spec)
- `it('clears bank fields and QR payload when saving a PromptPay method')`
- `it('clears the PromptPay number when saving a bank transfer method')`
- `it('stores the PromptPay number without separators')`

**Rule D — ไม่รับไฟล์ QR image จาก client อีก และไฟล์เดิมถูกลบเมื่อแก้ไข** (update orchestrator spec)
- `it('ignores qrImagePath sent by the client')`
- `it('deletes the legacy QR image file when a method is updated')`

**Rule E — ใบแจ้งหนี้แสดง QR ที่ถูกแหล่งตามประเภท ไม่ทำแถวเดิมหาย** (`paymentQr.spec.ts`)
- `it('embeds the invoice amount in the PromptPay QR')`
- `it('renders the bank QR payload unchanged for bank transfer')`
- `it('falls back to the PromptPay number for legacy bank transfer rows without a QR payload')`
- `it('returns null when the method has no QR source')`

**Rule F — รูปที่ไม่มี QR ถูกปฏิเสธที่ฟอร์ม** (`form.spec.tsx` / `decodeQrFromFile.spec.ts`, mock `jsqr`)
- `it('shows an error and keeps qrPayload empty when the image has no QR code')`
- `it('sets qrPayload from the decoded QR and shows the preview')`

### Wiring/plumbing tests

- `paymentMethod.prisma.repository` map `qrPayload` ทั้งสองทาง (`.int-spec.ts` — create แล้วอ่านกลับใน transaction ที่ rollback)
- `platformPaymentSetting.dto.spec.ts` เดิมยังผ่านหลังย้าย helper ไป `server/share/libs/promptPay.ts`
- `InvoiceCapture.spec.tsx` / `InvoicePrintSheet.spec.tsx` — `BANK_TRANSFER` ที่มี `qrPayload` แสดง QR (ไม่ใช่ "ยังไม่ได้ตั้งค่า QR")
- `form.spec.tsx` — `PROMPTPAY_QR` ไม่แสดงช่องอัปโหลด, `BANK_TRANSFER` ไม่แสดงช่องเลขพร้อมเพย์

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`
- `pnpm test:e2e` (แตะฟอร์มตั้งค่า + ใบแจ้งหนี้) — ตรวจ e2e/fixture ที่สร้าง payment method ด้วยรูป QR ให้ตรงกติกาใหม่
- Manual:
  1. เพิ่มพร้อมเพย์โดยไม่กรอกเลข → error; กรอก `0812345678` → preview QR → สแกนด้วยแอปธนาคารได้ชื่อบัญชีถูก
  2. เพิ่มโอนผ่านธนาคาร อัปโหลดรูปที่ไม่ใช่ QR → error; อัปโหลด QR รับเงินจากแอปธนาคาร → preview → บันทึก
  3. ใบแจ้งหนี้ (แชร์รูป + พิมพ์) แสดง QR ทั้งสองช่องทาง สแกนได้; QR พร้อมเพย์มียอดเงิน
  4. แถวเดิมที่มีรูป QR อย่างเดียว ยังแสดงในหน้าตั้งค่า; แก้ไขแล้วบังคับกรอกตามกติกาใหม่ และไฟล์รูปเดิมถูกลบจาก storage

## สิ่งที่ต่างจากแผนตอน implement

- **Normalize ตามประเภท** อยู่ใน domain service `server/billing/domain/services/paymentMethodChannel.service.ts`
  (`toChannelProps`) ที่ orchestrator create/update เรียก — ไม่ใส่ใน `PaymentMethodEntity.create` เพราะ `toDomain` ของ repository ก็เรียก
  `create` ด้วย (normalize ตอนอ่านจะลบ `promptPayId` ของแถว legacy `BANK_TRANSFER` ทำให้ fallback ในใบแจ้งหนี้หาย)
- `PaymentMethodEntity.create` เลิก throw เมื่อ `PROMPTPAY_QR` ไม่มี `qrImagePath` (กติกาใหม่อยู่ใน `PaymentMethodSchema` ทั้ง client/server)
  — invariant `BANK_TRANSFER` ต้องมี `bankName`/`accountNumber` คงเดิม (แถวเดิมผ่านอยู่แล้ว)
- **ลบไฟล์ QR legacy ตอนแก้ไขเฉพาะ path ใน namespace ของ workspace นี้** (`isOwnedQrImagePath`) — โค้ดเดิมลบทุก path ที่เปลี่ยน
  ถ้าแถวเก่ามี path นอก namespace (ก่อน storage-path-ownership) จะลบไฟล์ของคนอื่นได้ — เพิ่ม test
  `does not delete a legacy QR path outside the workspace namespace`
- `resolveQrImageBucket` + `PaymentMethodQrImageInvalidError` (`error.billing.paymentMethodQrInvalid`) ถูกลบ (ไม่มี path ใหม่เข้ามาแล้ว);
  `isSignableQrImagePath` เปลี่ยนชื่อเป็น `isOwnedQrImagePath` (ใช้ทั้ง sign ใน list และลบใน update)
- ฟอร์ม: ถ้าถอด QR ไม่ได้ ข้อความ `validate.qrNotFound` แสดงแทน `validate.required` แม้กดบันทึกแล้ว (เฉพาะเจาะจงกว่า) — test Rule F
  ปรับตาม และเพิ่ม `requires a QR for bank transfer when nothing was uploaded`; ไม่จำกัดขนาดไฟล์ฝั่ง client อีก (ไม่อัปโหลดแล้ว)
- `architecture/storageUploadLimits.spec.ts` ตัดรายการ `components/payment-method/form.tsx` ออก; `architecture/zodContract.spec.ts`
  เปลี่ยน path required เป็น `promptPayId` + เพิ่ม `qrPayload`
- E2E seed: `E2E_PAYMENT_METHOD` (`prisma/e2eWorkspace.constants.ts`) เพิ่ม `qrPayload` และ `e2e/support/e2eSeedData.spec.ts` ตรวจผ่าน
  `PaymentMethodSchema` ด้วย — แถว E2E เดิมใน DB (ไม่มี `qrPayload`) ยังแสดงได้ตาม legacy rule ไม่ต้อง reseed
- **Follow-up (แยก):** drop คอลัมน์ `qrImage*` และเอา folder `payment-method` ออกจาก `ALLOWED_STORAGE_FOLDERS`/storage scope เมื่อไม่มีแถว
  legacy เหลือ (server ยังรับอัปโหลดเข้า folder นี้ได้ แม้ UI ไม่ใช้แล้ว)
