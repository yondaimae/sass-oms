# Feature: แสดงช่องทางชำระเงิน (QR/บัญชีธนาคาร) บนรูปใบแจ้งหนี้ที่แชร์ (Invoice Capture)

> สถานะ: **Phase 1, 2, 2b implement เสร็จแล้วทั้งหมด** (แสดงช่องทางชำระเงินแบบแถว, generate QR สดจาก
> `promptPayId` ได้ทั้ง `PROMPTPAY_QR`/`BANK_TRANSFER`, placeholder เมื่อไม่มี `promptPayId`) — รวมถึง
> follow-up ที่ทำแล้ว: เปิดให้ `BANK_TRANSFER` อัปโหลดรูป QR ได้ในหน้า settings (`components/payment-method/form.tsx`,
> `PaymentMethodListOrchestrator`) และ **Phase 3 (แสดงโลโก้/ชื่อ workspace จริงในใบแจ้งหนี้ แทน
> "หอพักตัวอย่าง" ที่ hardcode ไว้) implement เสร็จแล้วเช่นกัน** — ดู
> `app/billing/components/InvoiceCapture.tsx` / `InvoiceCapture.spec.tsx`

## บริบทปัจจุบัน

- **Payment Method** (`server/billing/applications/payment-method-*`, หน้า
  `app/settings/payment-methods/page.tsx`) implement เสร็จครบแล้ว — เจ้าของหอตั้งค่าช่องทางรับเงินได้สูงสุด
  2 ช่องทางต่อ workspace (`PROMPTPAY_QR` อัปโหลดรูป QR หรือ `BANK_TRANSFER` กรอกชื่อธนาคาร/เลขบัญชี) แต่
  scope เดิม ([[docs/feature/settings/payment-method.md]] decision ข้อ 2) **ตัดขอบเขตไม่รวมจุดแสดงให้ผู้เช่า
  เห็นตอนจ่ายเงิน** ไว้ชัดเจนว่าเป็นงานถัดไป — นี่คืองานนั้น
- **Slip** (`server/billing/applications/slip-*`, `app/billing/components/ConfirmPaymentDialog.tsx`,
  `app/billing/components/ReplaceSlipDialog.tsx`) คือฟีเจอร์ "หลักฐานการโอนเงินที่เจ้าของอัปโหลดหลังผู้เช่า
  จ่ายเงินแล้ว" — implement เสร็จครบทั้ง backend/frontend อยู่แล้ว **ไม่ใช่ scope ของแผนนี้** (ยืนยันกับ user
  แล้วว่างานนี้ไม่แตะ 2 dialog นี้)
- จุดที่ยังไม่มีข้อมูลช่องทางชำระเงินเลยคือ **`app/billing/components/InvoiceCapture.tsx`** — component ที่
  render ใบแจ้งหนี้เป็น DOM ธรรมดาด้วย inline style (ไม่ใช้ Tailwind class) แล้วถูก capture เป็นรูป PNG ผ่าน
  `html-to-image`'s `toPng()` ใน `handleShareInvoice()` (`app/billing/page.tsx:221-274`) จากนั้นแชร์ผ่าน
  `navigator.share()` (หรือ download ถ้า browser ไม่รองรับ Web Share API) — **รูป PNG นี้คือสิ่งที่ผู้เช่าเห็น
  จริง** (ส่งผ่าน LINE/แชทอื่นๆ) ปัจจุบันมีแค่รายการค่าใช้จ่าย+ยอดรวม ไม่มีข้อมูลว่าจะจ่ายเงินไปที่ไหน
- `app/billing/page.tsx` มี pattern fetch static data ครั้งเดียวตอน mount อยู่แล้ว (บรรทัด ~86-100:
  `roomSubscriptionListAction`, `billingConfigReadAction`, `utilitySettingListAction`,
  `meterRecordListAction` ยิงพร้อมกันด้วย `Promise.all`) — เพิ่ม `paymentMethodListAction` เข้าไปในก้อนเดิมได้
  ตรงๆ ไม่ต้องสร้าง effect ใหม่
- `paymentMethodListAction({skip, take})` (`server/billing/infrastructure/actions/paymentMethodList.action.ts`)
  ใช้ `getAuthorizedActionContext` เติม `workSpaceId` ให้เองฝั่ง server เหมือน action อื่นๆ — เรียกจาก
  frontend โดยไม่ต้องรู้ `workSpaceId` เลย (ดู `app/settings/payment-methods/page.tsx:125` เป็นตัวอย่าง)
- `PaymentMethodListOrchestrator.execute()` map เฉพาะ record ที่ `type === 'PROMPTPAY_QR'` และมี
  `qrImagePath`/`qrImageBucket` ให้เป็น signed URL (อายุ 1 ชั่วโมง) ก่อน return — **ไม่ filter `isActive`
  ให้เองฝั่ง repository** (`PaymentMethodFilterSchema` ไม่มี field `isActive`) ต้อง filter
  `item.isActive` เองฝั่ง frontend เหมือนที่หน้า settings ทำ (ดึงมาทั้งหมดแล้วกรอง)
- ไม่มี backend/schema ใดต้องแก้เลยในแผนนี้ — ของเดิมพอสำหรับ requirement นี้ทั้งหมด (pure frontend
  presentational change)

### บริบทเพิ่มเติม — Phase 2: generate QR พร้อมยอดเงิน

- ปัจจุบัน (Phase 1) รูป QR ที่แสดงในใบแจ้งหนี้ที่แชร์คือรูปที่เจ้าของ**อัปโหลดไว้ล่วงหน้า**ในหน้า settings
  (`qrImageUrl`) ซึ่งเป็น QR แบบ static (ไม่มียอดเงินฝังอยู่) ผู้เช่าต้องพิมพ์จำนวนเงินเองตอนโอน — สิ่งที่ user
  ต้องการตอนนี้คือ generate QR **สดใหม่ทุกครั้งที่แชร์ใบแจ้งหนี้ โดยฝังยอดเงิน (`grandTotal`) เข้าไปในตัว QR
  เอง** ให้แอปธนาคารขึ้นยอดเงินให้อัตโนมัติตอนสแกน (ลด human error เรื่องพิมพ์ยอดผิด)
- QR ประเภทนี้คือ **PromptPay QR มาตรฐาน (EMV QRCPS Merchant Presented Mode)** ที่ธนาคารพาณิชย์ไทยทุกเจ้ารองรับ
  การอ่าน — ต้องสร้าง payload string จาก `promptPayId` (เลขพร้อมเพย์/เบอร์โทร/เลขบัตรประชาชนที่กรอกไว้ตอนตั้งค่า
  ช่องทางในหน้า settings) + amount แล้วเอา payload นั้นไป render เป็นรูป QR — **ไม่ใช่การเอารูป `qrImageUrl` ที่
  อัปโหลดไว้มาใช้อีกต่อไป** (รูปอัปโหลดไม่มีทางฝัง amount เข้าไปได้ เพราะมันเป็นแค่ภาพ ไม่ใช่ payload)
- Verify แล้วว่า network เข้าถึง npm registry ได้ในเครื่องนี้ ตรวจ 2 package ที่จะใช้:
    1. **`promptpay-qr`** (`generatePayload(target: string, {amount?: number}): string`, default export,
       ต้องใช้ `esModuleInterop: true` — โปรเจกต์นี้เปิดอยู่แล้วที่ `tsconfig.json:13`) — generate payload
       string ตามมาตรฐาน EMV ของ ธปท. มี `index.d.ts`/`api.d.ts` ในตัวแพ็กเกจเอง ไม่ต้องหา `@types/*` เพิ่ม
    2. **`qrcode.react`** (export `QRCodeSVG` — React component รับ prop `value`/`size`/`level` แล้ว render
       เป็น `<svg>` ตรงๆ แบบ **synchronous** ไม่มี async/network call ใดๆ)
- เลือก `QRCodeSVG` (ไม่ใช่ `QRCodeCanvas` หรือ generate data URL ด้วย `qrcode` แล้วยัดใส่ `<img>`) เพราะ
  `InvoiceCapture` ถูก capture ด้วย `html-to-image`'s `toPng()` แบบ off-screen render + รอ 2 เฟรม
  (`app/billing/page.tsx:245-246`) — SVG element render เสร็จพร้อมกับ React render ปกติทันที ไม่มีปัญหาเรื่อง
  cross-origin image fetch/CORS เหมือนรูป `qrImageUrl` ที่ต้องใส่ `crossOrigin="anonymous"` + `cacheBust`
  ใน Phase 1 เลย (ข้อดีแถมมาโดยไม่ต้องออกแบบเพิ่ม)
- payment method ที่ตั้งค่าแบบ `PROMPTPAY_QR` **ไม่ได้บังคับกรอก `promptPayId` เสมอไป** (ดู
  `docs/feature/settings/payment-method.md` — DTO validate แค่ต้องมี `qrImagePath`, `promptPayId` เป็น
  optional) เจ้าของบางคนอาจอัปโหลดรูป QR ไว้อย่างเดียวไม่กรอกเลขพร้อมเพย์ → ต้องมี fallback

### บริบทเพิ่มเติม — Phase 2b: revise ตาม feedback ล่าสุด (ให้ `BANK_TRANSFER` generate QR ได้ด้วย + เปลี่ยน layout)

- User ขอเพิ่ม 2 เรื่องจาก Phase 2 เดิม: (1) `BANK_TRANSFER` ต้อง "update QRCODE" ได้ด้วย ไม่ใช่มีแค่
  `PROMPTPAY_QR` เท่านั้นที่ generate QR ได้ (2) เปลี่ยน layout การแสดงผลเป็น **แถว (row) ต่อ 1 ช่องทาง** โดย
  แต่ละแถวแบ่ง 2 คอลัมน์: **คอลัมน์ซ้าย = QR (generate สดใหม่ฝัง `grandTotal` เท่านั้น ห้ามใช้รูปที่อัปโหลดไว้
  จากหน้า payment-method อีกต่อไป)**, **คอลัมน์ขวา = ข้อมูลของช่องทางนั้น** (label + เลขพร้อมเพย์ สำหรับแถว
  พร้อมเพย์ หรือ ชื่อธนาคาร/เลขบัญชี/ชื่อบัญชี สำหรับแถวโอนธนาคาร)
- ปัญหาสำคัญที่ต้องแก้ก่อน implement ได้: **PromptPay QR มาตรฐาน (EMV Merchant Presented Mode) ต้องอ้างอิงจาก
  "PromptPay ID" เท่านั้น (เบอร์โทร/เลขบัตรประชาชน/เลขผู้เสียภาษี/เลข e-Wallet)** — ไม่มีทาง generate QR ที่แอป
  ธนาคารสแกนแล้วโอนถูกบัญชีได้จากแค่ "เลขบัญชีธนาคาร" (`accountNumber`) เพราะ format/checksum ของ payload ไม่
  รองรับ ต่อให้ generate ออกมาได้ (ไม่ error) แอปธนาคารก็จะอ่านผิดบัญชี/สแกนไม่ผ่าน — **ยืนยันกับ user แล้วว่า
  วิธีแก้คือเพิ่มช่อง `promptPayId` (field เดิมที่มีอยู่แล้วใน schema/DTO ตั้งแต่ Phase 2) ให้กรอกได้ตอนตั้งค่า
  ช่องทางแบบ `BANK_TRANSFER` ด้วย ไม่ใช่กรอกได้แค่ตอนเลือก `PROMPTPAY_QR` เหมือนที่ฟอร์มปัจจุบันทำ**
  (`components/payment-method/form.tsx:193-213` — field `promptPayId` ตอนนี้อยู่ใน `{type ===
  'PROMPTPAY_QR' && (...)}` เท่านั้น ต้องย้ายออกมาให้ render ไม่ว่า type ไหน) — ไม่ต้องแก้ DTO/schema/backend
  เพิ่มเพราะ `promptPayId` เป็น optional field อยู่แล้วไม่ผูกกับ type ใน `superRefine`
  (`server/billing/applications/dto/paymentMethod.dto.ts:21-31` เช็คแค่ `qrImagePath` กับ
  `bankName`/`accountNumber` ตาม type ไม่เกี่ยวกับ `promptPayId`)
- ยืนยันกับ user แล้ว: **ถ้า payment method ไหนไม่มี `promptPayId` เลย (ไม่ว่า type ใด) ให้แสดง placeholder
  เปล่าๆ ในคอลัมน์ QR แทน ไม่ fallback ไปโชว์รูป `qrImageUrl` ที่อัปโหลดไว้อีกต่อไป** — เท่ากับตัด branch
  fallback ที่เพิ่งเพิ่มใน Phase 2 ออกทั้งหมด (`crossOrigin="anonymous"` กับ `<img src={pm.qrImageUrl}>` ใน
  `InvoiceCapture.tsx` ไม่ได้ใช้แล้ว) — รูปที่อัปโหลดในหน้า settings ยังมีประโยชน์แค่ตอนแสดงในหน้า settings
  เอง (`ChannelDetail` component) ไม่ใช่ในใบแจ้งหนี้ที่แชร์อีกต่อไป

## Decision

1. **แก้เฉพาะรูปใบแจ้งหนี้ที่แชร์ (`InvoiceCapture` + `handleShareInvoice`)** ไม่แตะ
   `ConfirmPaymentDialog`/`ReplaceSlipDialog` — ยืนยันกับ user แล้ว ✅
2. **แสดงทุกช่องทางที่ `isActive = true` (สูงสุด 2 รายการตาม business rule เดิม)** เรียงตาม `sortOrder` ไม่ใช่
   แสดงแค่รายการแรก — สอดคล้องกับที่หน้า settings อนุญาตให้ตั้งได้หลายช่องทางเพื่อให้ผู้เช่าเลือกจ่ายทางไหนก็ได้
3. **ถ้าไม่มีช่องทางที่ active เลย (`paymentMethods.length === 0`) ไม่ render section นี้เลย** — ใบแจ้งหนี้เดิม
   (ไม่มี payment info) ยังใช้งานได้ปกติ ไม่ throw/ไม่ block การแชร์
4. **ไม่เพิ่ม backend/DTO/action ใหม่ใดๆ** — ใช้ `paymentMethodListAction` + `IResponsePaymentMethod` ที่มี
   อยู่แล้วตรงๆ
5. **(Phase 2, ยังใช้ต่อใน 2b) generate PromptPay QR สดใหม่ฝัง `amount = grandTotal` ด้วย `promptpay-qr` +
   `qrcode.react`'s `QRCodeSVG`** — ทำจาก `promptPayId` ของ payment method นั้น **ไม่ว่าจะเป็น type ไหน**
   (Phase 2b เอาเงื่อนไข "เฉพาะ `PROMPTPAY_QR`" ออก — ดู decision ข้อ 9)
6. ~~Fallback ไปแสดงรูป `qrImageUrl` แบบเดิม (Phase 1) เมื่อไม่มี `promptPayId`~~ **(ยกเลิกใน Phase 2b)** —
   เปลี่ยนเป็นแสดง placeholder แทน ดู decision ข้อ 10
7. **ถ้า `grandTotal <= 0` ไม่ส่ง `amount` เข้า `generatePayload`** (generate เป็น static QR ไม่ฝังยอด) — กัน
   เคส edge case ใบแจ้งหนี้ยอด 0/ติดลบที่ไม่ควรมีคนโอนเงินตามยอดนั้นจริง (ไม่เปลี่ยนจาก Phase 2)
8. ~~`BANK_TRANSFER` ไม่มี QR ให้ generate~~ **(ยกเลิกใน Phase 2b — ดู decision ข้อ 9)**
9. **(Phase 2b ใหม่) `BANK_TRANSFER` generate QR ได้เหมือนกัน โดยอิงจาก `promptPayId` เดียวกัน ไม่ใช่จาก
   `accountNumber`** — ต้องเพิ่มช่อง `promptPayId` ในฟอร์ม settings (`components/payment-method/form.tsx`)
   ให้ render ไม่ว่า `type` ไหน (ปัจจุบันอยู่ใน `{type === 'PROMPTPAY_QR' && ...}` เท่านั้น) พร้อมปรับ
   label/description ให้สื่อว่าใช้สำหรับ generate QR ในใบแจ้งหนี้ ไม่ใช่เฉพาะพร้อมเพย์ — ยืนยันกับ user แล้วว่า
   raw `accountNumber` ใช้ generate QR ตรงๆ ไม่ได้ (ไม่ตรง format ที่แอปธนาคารอ่านได้)
10. **(Phase 2b ใหม่) เมื่อ payment method ไม่มี `promptPayId` เลย → แสดง placeholder เปล่าๆ ในคอลัมน์ QR** (เช่น
    กล่อง dashed border + ข้อความ "ยังไม่ได้ตั้งค่า QR") **แทนที่จะ fallback ไปโชว์ `qrImageUrl`** — ยืนยันกับ
    user แล้ว
11. **(Phase 2b ใหม่) เปลี่ยน layout จาก grid 2 คอลัมน์ต่อ 1 การ์ด (Phase 1) เป็น 1 แถวต่อ 1 payment method**
    โดยแต่ละแถวแบ่ง 2 คอลัมน์ภายใน: คอลัมน์ซ้าย = QR/placeholder, คอลัมน์ขวา = topic tag + label + ข้อมูล —
    ยัง iterate ตาม `paymentMethods` (เรียง `sortOrder`) เหมือนเดิม ไม่ hardcode ว่าแถวไหนต้องเป็น type ไหน
    (รองรับกรณีมี 2 ช่องทาง type เดียวกันด้วย)

## แผนสุดท้าย

### 1. `app/billing/page.tsx` — fetch payment methods เข้า static data เดิม

```ts
import {IResponsePaymentMethod} from "@/server/billing/applications/dto/paymentMethod.dto";
import {paymentMethodListAction} from "@/server/billing/infrastructure/actions/paymentMethodList.action";

const [paymentMethods, setPaymentMethods] = useState<IResponsePaymentMethod[]>([]);

useEffect(() => {
    async function fetchStatic() {
        const [subRes, configRes, utilityRes, meterRes, paymentMethodRes] = await Promise.all([
            roomSubscriptionListAction({skip: 0, take: 1000}),
            billingConfigReadAction(),
            utilitySettingListAction({skip: 0, take: 100}),
            meterRecordListAction({skip: 0, take: 1000}),
            paymentMethodListAction({skip: 0, take: 1000}),
        ]);
        if (!isResponseError(subRes)) setRoomSubscriptions(subRes.data);
        if (!isResponseError(configRes)) setBillingConfig(configRes);
        if (!isResponseError(utilityRes)) setUtilitySettings(utilityRes.data);
        if (!isResponseError(meterRes)) setMeterRecords(meterRes.data);
        if (!isResponseError(paymentMethodRes)) {
            setPaymentMethods(
                paymentMethodRes.data
                    .filter((pm) => pm.isActive)
                    .sort((a, b) => a.sortOrder - b.sortOrder),
            );
        }
    }
    fetchStatic();
}, []);
```

ส่ง `paymentMethods` เข้า `<InvoiceCapture>` ที่ `handleShareInvoice()` (จุดเดียวที่ render component นี้ —
บรรทัด ~235):

```tsx
<InvoiceCapture
    roomNumber={previewRoom.roomNumber}
    monthLabel={monthOptions.find((m) => m.value === previewMonth)?.label ?? ''}
    year={previewYear}
    items={preview.invoice.items ?? []}
    grandTotal={preview.invoice.grandTotal}
    meterRecords={meterRecords}
    utilitySettings={utilitySettings}
    paymentMethods={paymentMethods}
/>
```

เพิ่ม `cacheBust: true` ใน `toPng(target, {quality: 0.95, pixelRatio: 2, skipFonts: true, cacheBust: true})`
— บังคับให้ `html-to-image` fetch รูป QR (signed URL ที่มี token ต่อท้าย) ใหม่แทนที่จะใช้ cache เดิมที่อาจไม่มี
CORS header ติดมา (ความเสี่ยงที่ต้อง manual verify จริง ดูหัวข้อท้ายเอกสาร)

### 2. `app/billing/components/InvoiceCapture.tsx` — Phase 1 (เสร็จแล้ว): section ช่องทางชำระเงินแบบ 2 คอลัมน์

Implement จริงต่างจากร่างแรกเล็กน้อย (ปรับเป็น grid 2 คอลัมน์ + topic tag ตาม type ตามที่ user ขอเพิ่มทีหลัง):
prop `paymentMethods: IResponsePaymentMethod[]`, style `paymentWrap`/`paymentTitle`/`paymentGrid`
(`gridTemplateColumns: '1fr 1fr'`)/`paymentCol`/`paymentTag`/`qrImg`/`paymentLabel`/`paymentSub` แต่ละ
payment method render เป็น card คอลัมน์ของตัวเอง เริ่มด้วย tag บอก type (`พร้อมเพย์`/`โอนผ่านธนาคาร`) — ดู
โค้ดจริงในไฟล์ ไม่ paste ซ้ำที่นี่เพราะจะไม่ sync กับของจริงเมื่อแก้ต่อ

### 3. `app/billing/components/InvoiceCapture.tsx` — Phase 2 (แทนที่แล้วด้วย Phase 2b ด้านล่าง)

เดิม Phase 2 generate QR เฉพาะ `type === 'PROMPTPAY_QR'` และ fallback ไปรูป `qrImageUrl` ถ้าไม่มี
`promptPayId` — โค้ดนี้ถูกแทนที่ทั้งหมดโดย Phase 2b (หัวข้อถัดไป) ไม่ได้ใช้แล้ว เก็บหัวข้อนี้ไว้เป็น
ประวัติเฉยๆ

### 3b. `app/billing/components/InvoiceCapture.tsx` — Phase 2b: layout แบบแถว + generate QR ทุก type

เปลี่ยนจาก grid 2 คอลัมน์ต่อการ์ด (Phase 1) เป็น **1 แถวต่อ payment method** แบ่ง 2 คอลัมน์ภายในแถว (ซ้าย = QR,
ขวา = ข้อมูล) และ generate QR จาก `promptPayId` เสมอไม่ว่า `type` จะเป็นอะไร (ไม่แตะรูป `qrImageUrl` อีกต่อไป):

Style object ใหม่ (แทนที่ `paymentGrid`/`paymentCol`/`qrImg` เดิม):

```ts
paymentWrap: {margin: '0 24px 16px', paddingTop: '14px', borderTop: '1px dashed #e5e7eb'},
paymentTitle: {margin: '0 0 8px', fontSize: '12px', fontWeight: '700', color: '#6b7280'},
paymentRow: {display: 'grid', gridTemplateColumns: '88px 1fr', gap: '12px', alignItems: 'center', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '10px', marginBottom: '8px'},
qrCell: {display: 'flex', alignItems: 'center', justifyContent: 'center'},
qrPlaceholder: {width: '72px', height: '72px', borderRadius: '6px', border: '1px dashed #d1d5db', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', color: '#9ca3af', textAlign: 'center' as const, padding: '4px'},
paymentTag: {display: 'inline-block', margin: '0 0 4px', padding: '2px 8px', borderRadius: '999px', fontSize: '10px', fontWeight: '700', backgroundColor: '#eef2ff', color: '#4338ca'},
paymentLabel: {margin: 0, fontSize: '13px', fontWeight: '600', color: '#111827'},
paymentSub: {margin: '2px 0 0', fontSize: '11px', color: '#6b7280', fontFamily: 'monospace'},
```

Render (แทนที่ block `paymentGrid`/`paymentCol` เดิมทั้งหมด):

```tsx
import {QRCodeSVG} from 'qrcode.react';
import generatePayload from 'promptpay-qr';

{paymentMethods.length > 0 && (
    <div style={c.paymentWrap}>
        <p style={c.paymentTitle}>ช่องทางการชำระเงิน</p>
        {paymentMethods.map((pm) => (
            <div key={pm.id} style={c.paymentRow}>
                <div style={c.qrCell}>
                    {pm.promptPayId ? (
                        <QRCodeSVG
                            value={generatePayload(pm.promptPayId, grandTotal > 0 ? {amount: grandTotal} : {})}
                            size={72}
                            level="M"
                        />
                    ) : (
                        <div style={c.qrPlaceholder}>ยังไม่ได้ตั้งค่า QR</div>
                    )}
                </div>
                <div>
                    <span style={c.paymentTag}>
                        {pm.type === 'PROMPTPAY_QR' ? 'พร้อมเพย์' : 'โอนผ่านธนาคาร'}
                    </span>
                    <p style={c.paymentLabel}>{pm.label}</p>
                    {pm.type === 'PROMPTPAY_QR' && pm.promptPayId && (
                        <p style={c.paymentSub}>{pm.promptPayId}</p>
                    )}
                    {pm.type === 'BANK_TRANSFER' && (
                        <p style={c.paymentSub}>
                            {pm.bankName}<br/>{pm.accountNumber}
                            {pm.accountName ? <><br/>{pm.accountName}</> : null}
                        </p>
                    )}
                </div>
            </div>
        ))}
    </div>
)}
```

จุดที่เปลี่ยนจาก Phase 2:
- QR generate จาก `pm.promptPayId` **เสมอ ไม่เช็ค `pm.type` ก่อน** — ใช้ได้ทั้ง `PROMPTPAY_QR` และ
  `BANK_TRANSFER` (ถ้ากรอก `promptPayId` ไว้)
- ไม่มี branch `<img src={pm.qrImageUrl}>`/`crossOrigin="anonymous"` อีกต่อไป — เอาออกทั้งหมด (ลบ prop
  ที่ไม่ใช้: `qrImageUrl` ยังอยู่ใน `IResponsePaymentMethod` เหมือนเดิมเพราะหน้า settings list ยังใช้
  แต่ `InvoiceCapture` ไม่ import/ใช้ field นี้แล้ว)
- ไม่มี `promptPayId` → แสดง `qrPlaceholder` (กล่อง dashed) แทน
- Layout เปลี่ยนจาก `display: grid, gridTemplateColumns: '1fr 1fr'` (2 การ์ดข้างกัน) เป็น `paymentRow` แนวตั้ง
  (แต่ละแถว 2 คอลัมน์ภายในตัวเอง) — รองรับจำนวนช่องทางเท่าไหร่ก็ต่อแถวลงมาเรื่อยๆ ไม่จำกัดแค่ 2 คอลัมน์เท่ากับ
  จำนวนช่องทาง

### 4. Dependencies ใหม่

```
pnpm add promptpay-qr qrcode.react
```

ตรวจแล้วว่า network เข้าถึง npm registry ได้จากเครื่องนี้ (`pnpm view promptpay-qr` /
`pnpm view qrcode.react` สำเร็จ) ทั้งสอง package มี `.d.ts` ของตัวเองในตัวแพ็กเกจ ไม่ต้องติดตั้ง
`@types/*` เพิ่ม, `esModuleInterop: true` เปิดอยู่แล้วใน `tsconfig.json`

### 5. ไม่มีการเปลี่ยนแปลง backend/schema/DTO

`paymentMethodListAction`, `IResponsePaymentMethod`, signed URL mapping ทั้งหมดมีอยู่แล้วครบ — งานนี้เป็น
frontend-only ทั้ง Phase 1, 2 และ 2b (`promptPayId` มีอยู่ใน `IResponsePaymentMethod`/`PaymentMethodSchema`
แล้วเป็น optional field ไม่ผูกกับ type ตั้งแต่ฟีเจอร์ payment-method เดิม ไม่ต้องเพิ่ม field ใหม่หรือแก้
`superRefine` เลย)

### 6. `components/payment-method/form.tsx` — Phase 2b: เปิดช่อง `promptPayId` ให้ `BANK_TRANSFER` ด้วย

ย้าย `FormField name="promptPayId"` (บรรทัด ~193-213 ปัจจุบัน) ออกจากภายใน `{type === 'PROMPTPAY_QR' &&
(...)}` มาไว้เป็น field ร่วมที่ render เสมอไม่ว่า `type` ไหน — วางไว้หลัง field `label` ก่อนเข้า
type-conditional blocks (`{type === 'PROMPTPAY_QR' && ...}` / `{type === 'BANK_TRANSFER' && ...}`) ส่วน block
อัปโหลดรูป QR (`FormItem` รูป + ปุ่มอัปโหลด) **ยังคงอยู่ใน `PROMPTPAY_QR` เท่านั้นเหมือนเดิม** (ไม่เกี่ยวกับ
เรื่องนี้ — รูปที่อัปโหลดยังมีประโยชน์ตอนแสดงในหน้า settings list เอง)

```tsx
<FormField
    control={form.control}
    name="promptPayId"
    render={({field}) => (
        <FormItem>
            <FormLabel>เลขพร้อมเพย์ (สำหรับสร้าง QR ยอดเงินในใบแจ้งหนี้){" "}
                <span className="text-xs text-muted-foreground">(ไม่บังคับ)</span>
            </FormLabel>
            <FormControl>
                <Input type="text" placeholder="เช่น 08xxxxxxxx" disabled={isLoading}
                       {...field} value={field.value ?? ""}/>
            </FormControl>
            <FormDescription>
                ใช้ generate QR โค้ดที่ฝังยอดเงินอัตโนมัติตอนแชร์ใบแจ้งหนี้ให้ผู้เช่า — ถ้าไม่กรอก
                จะไม่มี QR แสดงในใบแจ้งหนี้สำหรับช่องทางนี้
            </FormDescription>
            <FormMessage/>
        </FormItem>
    )}
/>
```

ไม่ต้องแก้ `PaymentMethodSchema`/DTO เลย เพราะ `promptPayId` เป็น `z.string().optional().nullable()` ที่ไม่ถูก
เช็คใน `superRefine` อยู่แล้ว (`superRefine` เช็คแค่ `qrImagePath` ตอน `PROMPTPAY_QR` และ
`bankName`/`accountNumber` ตอน `BANK_TRANSFER`) — ฟอร์มแค่ต้อง render field นี้ให้กรอกได้ตอนเลือก
`BANK_TRANSFER` ด้วยเท่านั้น

## Error Codes ที่จะเพิ่ม

ไม่มี — ไม่มี use-case/orchestrator ใหม่ ไม่มี error path ใหม่ (การไม่มี payment method ที่ active ไม่ใช่ error
เป็นแค่ empty state ที่ซ่อน section)

---

## Task Breakdown

### Phase 1 — แสดงช่องทางชำระเงิน 2 คอลัมน์ (เสร็จแล้ว)

- [x] แก้ `app/billing/page.tsx`: เพิ่ม state `paymentMethods`, เพิ่ม `paymentMethodListAction` เข้า
  `Promise.all` ใน static-fetch `useEffect` เดิม, filter `isActive` + sort `sortOrder`
- [x] ส่ง prop `paymentMethods` เข้า `<InvoiceCapture>` ใน `handleShareInvoice()`
- [x] เพิ่ม `cacheBust: true` ใน `toPng()` options
- [x] แก้ `app/billing/components/InvoiceCapture.tsx`: เพิ่ม prop `paymentMethods`, render เป็น grid 2
  คอลัมน์ (`paymentGrid`/`paymentCol`) พร้อม topic tag ตาม type (`paymentTag`), ซ่อนทั้ง section ถ้า
  `paymentMethods.length === 0`
- [x] ใส่ `crossOrigin="anonymous"` บน `<img>` ของ QR
- [x] Component test `app/billing/components/InvoiceCapture.spec.tsx` (jsdom + Testing Library — ตั้ง
  `environment`/`setupFiles`/`include` ใหม่ใน `vitest.config.ts` เพราะเป็น component test ไฟล์แรกของ
  repo): ครอบคลุมไม่มี payment method / `PROMPTPAY_QR` / `BANK_TRANSFER` / สองช่องทางพร้อมกัน
- [x] Quality Gates: `pnpm lint`, `tsc --noEmit`, `pnpm test` (234/234 ผ่าน)
- [ ] Manual Verify Phase 1 (ยังไม่ได้ทำ — capture รูปข้าม origin ไม่มีทาง automated test ครอบคลุมได้จริง):
  ตั้งค่า `PROMPTPAY_QR`/`BANK_TRANSFER` จริงในหน้า settings → แชร์ใบแจ้งหนี้ → ตรวจรูป QR/ข้อมูลบัญชีขึ้นจริง
  ไม่ broken, ตรวจ layout 2 คอลัมน์ไม่ล้นตอนมี 2 ช่องทาง, ตรวจ section หายไปตอนไม่มีช่องทาง active

### Phase 2 — generate QR ฝัง `grandTotal` เฉพาะ `PROMPTPAY_QR` (implement แล้ว แต่ถูกแทนที่ด้วย Phase 2b)

- [x] `pnpm add promptpay-qr qrcode.react`
- [x] แก้ `app/billing/components/InvoiceCapture.tsx`: generate QR เฉพาะ `PROMPTPAY_QR` + fallback รูป
  `qrImageUrl` — **โค้ดส่วนนี้จะถูกแก้ทับใน Phase 2b ด้านล่าง (เอา fallback ออก + ขยายไปใช้กับทุก type)**
- [x] อัปเดต `InvoiceCapture.spec.tsx` (เวอร์ชันเก่า จะถูกแก้ทับใน Phase 2b เช่นกัน)
- [x] Quality Gates ผ่าน ณ ตอนนั้น (236/236)

### Phase 2b — layout แบบแถว + `BANK_TRANSFER` generate QR ได้ (implement เสร็จแล้ว)

- [x] แก้ `components/payment-method/form.tsx`: ย้าย `FormField name="promptPayId"` ออกมาจาก
  `{type === 'PROMPTPAY_QR' && ...}` ให้ render เสมอไม่ว่า type ไหน, ปรับ label/description ให้สื่อว่าใช้
  generate QR ในใบแจ้งหนี้ (ไม่ใช่เฉพาะพร้อมเพย์) — ไม่แก้ DTO/schema (`promptPayId` optional อยู่แล้ว)
- [x] แก้ `app/billing/components/InvoiceCapture.tsx`:
    - แทนที่ style `paymentGrid`/`paymentCol`/`qrImg` เดิม ด้วย `paymentRow`/`qrCell`/`qrPlaceholder` (ดู
      หัวข้อ 3b) — ลบ `crossOrigin="anonymous"` กับ `<img src={pm.qrImageUrl}>` ออกทั้งหมด
    - แก้ layout จาก grid 2 คอลัมน์ต่อการ์ด เป็น 1 แถวต่อ payment method (คอลัมน์ซ้าย QR/placeholder,
      คอลัมน์ขวา topic tag + label + ข้อมูล)
    - เอาเงื่อนไข `pm.type === 'PROMPTPAY_QR' &&` ออกจากหน้า generate QR — เช็คแค่ `pm.promptPayId` เฉยๆ
      ไม่ว่า type ไหน
    - ไม่มี `promptPayId` → render `qrPlaceholder` (ไม่ fallback ไปรูปอัปโหลดอีกต่อไป)
- [x] เขียนใหม่ `InvoiceCapture.spec.tsx` ให้ตรงกับ layout ใหม่ (6 เคส): ไม่มี payment method,
  `PROMPTPAY_QR` มี `promptPayId` (QR มี amount), `BANK_TRANSFER` มี `promptPayId` (QR มี amount — เคสใหม่
  ที่สำคัญที่สุดของ Phase 2b), `grandTotal <= 0` (payload ไม่มี amount), ไม่มี `promptPayId` เลย (placeholder
  ไม่ใช่ `<img>`), สองแถวพร้อมกัน (คนละ type, มีแค่แถวเดียวที่มี QR จริง)
- [x] Quality Gates: `pnpm lint`, `tsc --noEmit`, `pnpm test` (236/236 ผ่าน, ไม่มี error ใหม่)

### Phase 2b — Manual Verify (จำเป็น — ต้องสแกนด้วยแอปธนาคารจริง ไม่มีทาง automate ได้)

- [ ] ตั้งค่าช่องทาง `PROMPTPAY_QR` พร้อมกรอก `promptPayId` เป็นเบอร์โทร/เลขบัตรจริงที่ผูกพร้อมเพย์ไว้ → สร้าง
  ใบแจ้งหนี้ที่มียอด > 0 → แชร์ → **สแกน QR ที่ได้ด้วยแอปธนาคารจริงบนมือถือ** ตรวจว่า: (1) แอปจำชื่อ
  บัญชี/พร้อมเพย์ถูกต้อง (2) ยอดเงินขึ้นให้อัตโนมัติตรงกับ `grandTotal` (3) ไม่ให้แก้ยอดได้
- [ ] ตั้งค่าช่องทาง `BANK_TRANSFER` พร้อมกรอก `promptPayId` เดียวกัน (ผูกกับบัญชีธนาคารเดียวกันจริง) → ทำซ้ำ
  ขั้นตอนสแกนเดิม — **สำคัญที่สุด**: ตรวจว่า QR ที่ generate จากแถว `BANK_TRANSFER` สแกนได้จริงและโอนเข้าบัญชี
  ที่ตั้งใจไว้ถูกต้อง (จุดเสี่ยงที่สุดของ Phase 2b เพราะเป็น flow ที่ไม่เคยมีมาก่อน)
- [ ] ทดสอบ payment method ที่ไม่มี `promptPayId` เลย (ทั้งสอง type) → ตรวจว่าแสดง placeholder ไม่ error ไม่มี
  รูปอัปโหลดเก่าหลุดมาแสดง
- [ ] ทดสอบใบแจ้งหนี้ยอด 0 (ถ้าเป็นไปได้ในระบบ) → ตรวจว่า QR ที่ scan ได้ไม่ฝังยอดเงิน (ให้ผู้จ่ายพิมพ์เอง)

## Follow-up: `BANK_TRANSFER` อัปโหลดรูป QR ได้ในหน้า settings (implement เสร็จแล้ว)

หลังจาก Phase 2b พบว่าฟอร์ม settings (`components/payment-method/form.tsx`) เคยบังคับ null ทิ้ง
`qrImageUrl`/`qrImagePath`/`qrImageBucket` เมื่อ `type !== 'PROMPTPAY_QR'` ตอน submit — แก้แล้วให้ block
อัปโหลดรูป QR แสดงและอัปโหลดได้ทั้งสอง type (บังคับเฉพาะ `PROMPTPAY_QR` เหมือนเดิมผ่าน DTO `superRefine`)
พร้อมแก้ `PaymentMethodListOrchestrator` ที่เคย generate signed URL เฉพาะ `type === 'PROMPTPAY_QR'` ให้เช็ค
แค่ `qrImagePath`/`qrImageBucket` แทน (เพิ่ม `paymentMethodList.orchestrator.spec.ts` ที่ไม่เคยมีมาก่อน) และ
`ChannelDetail` ในหน้า list แสดง thumbnail ให้ `BANK_TRANSFER` ที่มีรูปด้วย — **หมายเหตุ: รูปที่อัปโหลดนี้ยังไม่ถูก
ใช้ใน `InvoiceCapture`** (ใบแจ้งหนี้ที่แชร์ยัง generate QR จาก `promptPayId` เท่านั้นตาม Phase 2b เดิม
ไม่เปลี่ยน) — ใช้แค่เป็นข้อมูลอ้างอิงในหน้า settings เอง

## Phase 3: แสดงโลโก้/ชื่อ workspace จริงในใบแจ้งหนี้ (implement เสร็จแล้ว)

Header ของ `InvoiceCapture` เดิม hardcode ข้อความ "หอพักตัวอย่าง" ไว้ตรงๆ ไม่เคยดึงข้อมูล workspace จริงเลย —
เปลี่ยนให้ดึงจาก `workSpaceProfileReadAction()` (module `server/workSpaces`, มี `name`/`logoUrl` พร้อม signed
URL ให้แล้วจาก `WorkSpaceProfileReadOrchestrator`) แทน

**ขอบเขตยืนยันกับ user แล้ว:** แสดงแค่ **โลโก้ + ชื่อ** เท่านั้น ไม่เพิ่ม address/phone/mobile (มี field เหล่านี้
ใน `WorkSpaceProps` แต่ user เลือกไม่เอาเพิ่ม เพื่อความเรียบง่าย)

### การเปลี่ยนแปลง

- `app/billing/page.tsx`: เพิ่ม state `workspaceProfile: Pick<WorkSpaceProps, 'name' | 'logoUrl'> | null`,
  เพิ่ม `workSpaceProfileReadAction()` เข้า `Promise.all` ของ static-fetch เดิม (ก้อนเดียวกับ
  `paymentMethodListAction` ที่เพิ่มไปก่อนหน้า), ส่ง `workspaceName`/`workspaceLogoUrl` เข้า
  `<InvoiceCapture>` (fallback `'หอพัก'` ถ้า fetch ไม่ทันหรือ error ก่อน capture)
- `app/billing/components/InvoiceCapture.tsx`: เพิ่ม prop `workspaceName: string` (required) กับ
  `workspaceLogoUrl?: string | null`, เพิ่ม style `logo` (วงกลม 48px, `objectFit: cover`), header render
  โลโก้ (ถ้ามี, ใส่ `crossOrigin="anonymous"` เหมือน pattern เดิมของไฟล์นี้เพราะเป็น signed URL ข้าม origin)
  แล้วตามด้วยชื่อ workspace จริงแทนข้อความ hardcode เดิม
- `InvoiceCapture.spec.tsx`: เพิ่ม `workspaceName` ใน `baseProps`, เพิ่ม 2 เคสใหม่ — แสดงชื่อ workspace
  ในหัว (ไม่มีโลโก้ → ไม่มี `<img>`), แสดงโลโก้เมื่อมี `workspaceLogoUrl` (`getByAltText` ตรงกับชื่อ)
- ไม่มีการเปลี่ยน backend/DTO ใดๆ — `workSpaceProfileReadAction`/`WorkSpaceProps` มีอยู่ครบจากฟีเจอร์
  workspace profile เดิมแล้ว

### Task Breakdown

- [x] แก้ `app/billing/page.tsx`: fetch workspace profile เข้า static data, ส่ง prop เข้า `InvoiceCapture`
- [x] แก้ `app/billing/components/InvoiceCapture.tsx`: prop + style `logo` + render โลโก้/ชื่อในหัว
- [x] อัปเดต `InvoiceCapture.spec.tsx`: 2 เคสใหม่ (ชื่อ, โลโก้)
- [x] Quality Gates: `pnpm lint`, `tsc --noEmit`, `pnpm test` (241/241 ผ่าน, ไม่มี error ใหม่)
- [ ] Manual Verify: เปิดหน้า settings ข้อมูลหอพัก (`/settings/information`) ตั้งชื่อ+อัปโหลดโลโก้จริง → ไป
  หน้า billing → แชร์ใบแจ้งหนี้ → ตรวจว่าโลโก้/ชื่อจริงขึ้นในรูป PNG ที่ได้ (ไม่ใช่ "หอพักตัวอย่าง" เดิม) และไม่มี
  broken image ถ้ายังไม่ได้อัปโหลดโลโก้ (แสดงแค่ชื่อ ไม่มีช่องว่าง/ไอคอนพัง)
