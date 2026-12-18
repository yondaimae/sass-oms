# Feature: Payment Method (ช่องทางการชำระเงินของ Workspace — PromptPay QR / โอนผ่านธนาคาร)

> สถานะ: **Implement เสร็จครบทุก phase (1-5) — เหลือแค่ manual verify ผ่าน UI จริง** (ไม่ต้องสร้าง bucket
> ใหม่ — reuse bucket `workspace` เดิม, folder `payment-method/`)

## บริบทปัจจุบัน

- Grep ทั้ง repo (`payment`, `promptpay`, `PaymentMethod` ฯลฯ) ไม่พบ domain/table/field ที่เกี่ยวกับ
  ช่องทางการชำระเงินมาก่อนเลย — ต้องสร้าง module ใหม่ทั้งหมด
- งานที่ใกล้เคียงที่สุดมี 2 อย่าง ใช้เป็น template ได้ตรงๆ:
    1. **`server/workSpaces` (workspace logo upload)** — pattern การอัปโหลดรูปคู่กับ path/bucket
       (`logoUrl` + `logoPath` + `logoBucket`), การลบไฟล์เก่าตอนแทนที่ด้วย `try/catch` เงียบๆ ไม่ throw,
       และการอ่านกลับด้วย `createSignedUrl()` (bucket เป็น private ทั้งหมด ไม่ใช้ `getPublicUrl`)
    2. **`server/billing` (Slip feature)** — entity ที่เกี่ยวกับ "เงิน" ของ workspace ถูกเก็บไว้ใน billing
       domain นี้อยู่แล้ว (ไม่ได้แยกเป็น domain `payments` ใหม่) และมี storage contract ของตัวเอง
       (`ISlipStorageRepository` ที่ `server/billing/domain/contracts/slipStorage.repository.ts`) แยกจาก
       `IStorageRepository` ของ workSpaces แม้ shape จะเหมือนกันทุกตัวอักษร — ยืนยันว่าแต่ละ domain
       เป็นเจ้าของ contract ของตัวเอง ไม่ import ข้าม domain (ตาม ESLint guard `ddd-boundaries`)
- `prisma/schema/billing.prisma` เก็บทุกอย่างที่เกี่ยวกับเงินของ workspace ไว้แล้ว (`BillingConfig`,
  `CommonExpense`, `Adjustment`, `Slip` ฯลฯ) → ช่องทางที่ owner ตั้งไว้ให้ผู้เช่าเห็นตอนจ่ายเงิน ก็เป็นเรื่อง
  "เงินระดับ workspace" แบบเดียวกัน จึงควรอยู่ domain เดิม (`server/billing`) ไม่เปิด domain ใหม่
- List CRUD pattern ที่ตรงที่สุดคือ `CommonExpense`
  (`server/billing/applications/common-expense-*`, `app/settings/common-expenses/page.tsx`):
  create/list/update/softDelete, มี `isActive`, ผูกกับ `workSpaceId`, ไม่มี unique constraint บังคับชื่อซ้ำ
  — ต่างจาก `BillingConfig` ที่เป็น singleton ต่อ workspace (feature นี้ผู้ใช้ยืนยันแล้วว่าต้องเป็น **list
  หลายช่องทาง** ไม่ใช่ singleton)
- Action ล่าสุดในโปรเจกต์ (เช่น `slipUpdate.action.ts`) เปลี่ยนไปใช้ helper
  `getAuthorizedActionContext(traceId)` (ที่ `server/share/libs/actionContext.ts`) แทนการเขียน
  `cookies()` + `getSupabaseServer()` + `authorizedHelper()` ซ้ำทุกไฟล์ตามตัวอย่างเก่าใน `CLAUDE.md` —
  แผนนี้จะใช้ helper ตัวใหม่ (สั้นกว่า, DRY กว่า, ได้ `actorId`/`workSpaceId` มาในก้อนเดียว)
- ไม่มี bucket creation script ในโค้ด — bucket `workspace` และ `slips` ถูกสร้างด้วยมือบน Supabase
  Dashboard ไม่มี migration อัตโนมัติ (สอดคล้องกับ [[project_dev_supabase_no_real_data]] — dev project นี้
  ปลอดภัยที่จะ reset/แก้ไขได้)

## Decision

1. **หลายช่องทางต่อ workspace (list, ไม่ใช่ singleton)** — ผู้ใช้ยืนยันแล้ว ✅
2. **ขอบเขตแค่หน้า settings เท่านั้น** ไม่รวมจุดแสดง QR ให้ผู้เช่าเห็นบน invoice/หน้าผู้เช่า — เก็บเป็นงานถัดไป
   แยกต่างหาก ✅
3. **รองรับ 2 ประเภทช่องทาง: `PROMPTPAY_QR` (อัปโหลดรูป QR) และ `BANK_TRANSFER` (กรอกชื่อธนาคาร/เลขบัญชี/
   ชื่อบัญชี) — confirmed** ✅ **และจำกัดสูงสุด 2 รายการต่อ workspace (นับรวมทุก type, ไม่แยกนับตาม type)** ✅
   — enforce เป็น business rule ใน `PaymentMethodCreateOrchestrator` (นับ record ที่ยังไม่ถูกลบทั้งหมดของ
   workspace นั้น ถ้า >= 2 แล้ว throw error ก่อนสร้างใหม่)
4. **Reuse bucket `workspace` เดิม (โฟลเดอร์ใหม่ `payment-method/`)** แทนการสร้าง bucket ใหม่ — confirmed ✅
   (แก้ไขจาก decision รอบก่อนที่เคยระบุให้สร้าง bucket ใหม่ชื่อ `payment-methods` — ยกเลิกแล้ว) ไม่ต้องสร้าง
   bucket ใหม่บน Supabase Dashboard เลย เพราะ bucket `workspace` มีอยู่แล้วและ policy (private, signed URL,
   เจ้าของ workspace เท่านั้นที่อัปโหลด/ลบได้) ตรงกับที่ payment method QR ต้องการพอดี
5. **ห้ามผูก relation ข้าม domain ระหว่าง `PaymentMethod` กับ `WorkSpaces` ใน Prisma schema** — ไม่มี
   `workspace WorkSpaces @relation(...)` บนตัว `PaymentMethod` และไม่มี `paymentMethods PaymentMethod[]`
   ย้อนกลับบน `WorkSpaces` model ✅ เก็บ `workSpaceId` เป็นแค่ scalar column ธรรมดา (ไม่มี FK constraint
   ระดับ Prisma/DB) ต่างจาก `CommonExpense`/`Adjustment`/`Slip` ที่มี `@relation` ไปหา `WorkSpaces` ตรงๆ
   ทุกตัว — เป็นการตัดสินใจของ user เพื่อไม่ให้ module นี้ผูกกับ table ของ domain อื่นแม้แต่ในระดับ schema
   (ไม่ต้องแก้ `prisma/schema/workspaces.prisma` เลยในฟีเจอร์นี้)

## แผนสุดท้าย

### Data Model — `prisma/schema/billing.prisma` (model ใหม่)

```prisma
enum PaymentMethodType {
  PROMPTPAY_QR
  BANK_TRANSFER

  @@schema("billing")
}

model PaymentMethod {
  id          String @id @default(cuid())
  workSpaceId String // scalar เท่านั้น — ไม่มี @relation ไป WorkSpaces ตาม Decision ข้อ 5 (ไม่ join ข้าม domain)

  type  PaymentMethodType
  label String // ชื่อที่แสดงให้ผู้เช่าเห็น เช่น "พร้อมเพย์เจ้าของหอ", "ธนาคารกสิกรไทย"

  // ใช้เมื่อ type = PROMPTPAY_QR
  qrImageUrl    String?
  qrImagePath   String? // path ใน Supabase Storage — เก็บไว้เพื่อลบไฟล์เก่าตอนแทนที่/ลบรายการ
  qrImageBucket String? // เก็บคู่กับ path แทนการ hardcode ชื่อ bucket (เหมือน WorkSpaces.logoBucket)
  promptPayId   String? // เลขพร้อมเพย์/เบอร์โทร แสดงกำกับใต้ QR (optional)

  // ใช้เมื่อ type = BANK_TRANSFER
  bankName      String?
  accountName   String?
  accountNumber String?

  isActive  Boolean   @default(true)
  sortOrder Int       @default(0) // ลำดับแสดงผล ให้ owner จัดเรียงเองได้
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  deletedAt DateTime?

  @@index([workSpaceId])
  @@schema("billing")
}
```

`prisma/schema/workspaces.prisma` **ไม่ต้องแก้เลย** ในฟีเจอร์นี้ (ดู Decision ข้อ 5) — `WorkSpaces` model
ไม่มี back-reference มาหา `PaymentMethod` เพราะไม่ต้องการ join ข้าม domain แม้แต่ระดับ Prisma schema
ผลคือ Prisma จะไม่สร้าง FK constraint ให้ระดับ DB ด้วย (`workSpaceId` เป็นแค่ค่าที่แอปเก็บไว้เอง ไม่ใช่
foreign key ที่ DB บังคับ referential integrity ให้) — repository ฝั่ง `PaymentMethod` เขียน/อ่านด้วย
`workSpaceId` ตรงๆ ไม่ผ่าน `workspace: {connect: {...}}` แบบที่ repository อื่นๆ ในโปรเจกต์ทำ

ไม่แยก field ตาม type เป็นคนละ table (เช่น `PromptPayChannel` / `BankTransferChannel`) เพราะจำนวน field
ต่อ type น้อย (QR: 4 field, Bank: 3 field) และ list เดียวกันต้อง query/sort/filter ร่วมกันเสมอ (แสดงเป็น
การ์ดเดียวกันในหน้า settings) — เก็บ table เดียวแบบ nullable field ตาม type คล้าย `MeterReading` ที่ใช้
`type: UtilityType` คุม field ที่เกี่ยวข้อง (`prevReading`/`currReading` ใช้กับทุก type เหมือนกัน แต่ที่นี่
ต่างกันตรง field ผูกกับ type จริงๆ — ยอมรับ nullable ได้เพราะ validate ที่ DTO layer ด้วย `superRefine`
อยู่แล้ว)

### โครงสร้าง module — `server/billing/` (เพิ่มของใหม่ ไม่กระทบของเดิม)

```
server/billing/
├── di/paymentMethod.container.ts                                    [ใหม่]
├── domain/
│   ├── entities/paymentMethod.entity.ts                             [ใหม่]
│   ├── repositories/paymentMethod.repository.ts                     [ใหม่: IPaymentMethodRepository]
│   ├── contracts/paymentMethodStorage.repository.ts                 [ใหม่: IPaymentMethodStorageRepository
│   │                                                                        (createSignedUrl + delete)]
│   └── errors/billing.error.ts                                      [แก้: เพิ่ม PaymentMethodNotFoundError,
│                                                                            PaymentMethodSaveError,
│                                                                            PaymentMethodLimitExceededError]
├── applications/
│   ├── dto/paymentMethod.dto.ts                                     [ใหม่]
│   ├── payment-method-create/
│   │   ├── paymentMethodCreate.orchestrator.ts                      [ใหม่]
│   │   └── paymentMethodCreate.usecase.ts                           [ใหม่]
│   ├── payment-method-list/
│   │   ├── paymentMethodList.orchestrator.ts                        [ใหม่]
│   │   └── paymentMethodList.usecase.ts                             [ใหม่]
│   ├── payment-method-update/
│   │   ├── paymentMethodUpdate.orchestrator.ts                      [ใหม่]
│   │   └── paymentMethodUpdate.usecase.ts                           [ใหม่]
│   └── payment-method-delete/
│       ├── paymentMethodDelete.orchestrator.ts                      [ใหม่]
│       └── paymentMethodDelete.usecase.ts                           [ใหม่]
└── infrastructure/
    ├── prisma/paymentMethod.prisma.repository.ts                    [ใหม่]
    └── actions/
        ├── paymentMethodCreate.action.ts                            [ใหม่]
        ├── paymentMethodList.action.ts                              [ใหม่]
        ├── paymentMethodUpdate.action.ts                            [ใหม่]
        └── paymentMethodDelete.action.ts                            [ใหม่]
```

Frontend:

```
app/settings/payment-methods/page.tsx                                [ใหม่: list + add/edit dialog]
components/payment-method/form.tsx                                   [ใหม่: form dialog เลือก type,
                                                                              upload QR หรือกรอกบัญชี]
components/dashboard/sidebar.tsx                                     [แก้: เพิ่ม nav item ใหม่]
```

### Cross-Domain DI — ลบ/อ่าน QR ผ่าน `server/storage` (เหมือน Slip)

`server/billing` (ผู้เรียก) ต้องการแค่ "อัปโหลด/ลบ/ออก signed URL" จาก `server/storage` (เจ้าของ) และต้องรอ
ผลลัพธ์ก่อนถือว่าจบงาน — เข้าเกณฑ์ **Cross-Domain DI Contract แบบ synchronous** เหมือน Slip feature
ทุกประการ ไม่ใช่ Domain Event

```ts
// server/billing/domain/contracts/paymentMethodStorage.repository.ts
export interface IPaymentMethodStorageRepository {
    createSignedUrl(path: string, bucket: string, expiresIn: number): Promise<string>;
    delete(path: string, bucket: string): Promise<void>;
}

// server/billing/di/paymentMethod.container.ts
import {StorageSupabaseRepository} from "@/server/storage/infrastructure/supabase/storage.supabase.repository";

const storageRepo = new StorageSupabaseRepository(); // implements IPaymentMethodStorageRepository
const paymentMethodListOrchestrator = new PaymentMethodListOrchestrator(paymentMethodRepo, storageRepo);
const paymentMethodUpdateOrchestrator = new PaymentMethodUpdateOrchestrator(paymentMethodRepo, storageRepo);
const paymentMethodDeleteOrchestrator = new PaymentMethodDeleteOrchestrator(paymentMethodRepo, storageRepo);
```

**นโยบายเมื่อลบไฟล์เก่า/ไฟล์ที่ถูกลบทั้ง record ล้มเหลว:** เหมือน workspace logo และ Slip ทุกประการ — ห่อ
`storageRepository.delete()` ด้วย `.catch(() => {})` เงียบๆ ไม่ throw ต่อ ไม่ rollback การอัปเดต/ลบ record
(DB คือ source of truth ไฟล์ที่ลบไม่สำเร็จเป็นแค่ orphan file ยอมรับได้)

### Entity behavior (`PaymentMethodEntity`)

```ts
export interface PaymentMethodProps {
    id?: string;
    workSpaceId?: string;
    type: 'PROMPTPAY_QR' | 'BANK_TRANSFER';
    label: string;
    qrImageUrl?: string | null;
    qrImagePath?: string | null;
    qrImageBucket?: string | null;
    promptPayId?: string | null;
    bankName?: string | null;
    accountName?: string | null;
    accountNumber?: string | null;
    isActive: boolean;
    sortOrder: number;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}
```

`create()` เป็น guard พื้นฐานเหมือน `WorkSpaceEntity.create()`/`RoomEntity.create()` (throw `Error` ธรรมดา
ไม่ใช่ `DomainError` — ตามแบบเดิมของ entity ชั้นนี้ที่ validate ค่าที่ "ไม่ควรเกิดขึ้นได้เลย" ถ้า DTO
validate มาก่อนหน้าถูกต้องแล้ว): เช็คว่า `type === 'PROMPTPAY_QR'` ต้องมี `qrImagePath`, และ
`type === 'BANK_TRANSFER'` ต้องมี `bankName` + `accountNumber` — เป็น safety net ชั้นสอง เพราะด่านหลักคือ
zod `superRefine` ที่ DTO (ดูหัวข้อถัดไป) ที่ทำให้ user เห็น validation error บนฟอร์มได้ตรง field

### DTO / Validation (`applications/dto/paymentMethod.dto.ts`)

```ts
export const PaymentMethodTypeSchema = z.enum(['PROMPTPAY_QR', 'BANK_TRANSFER']);

export const PaymentMethodSchema = z.object({
    id: z.string().optional(),
    workSpaceId: z.string().optional(),
    type: PaymentMethodTypeSchema,
    label: z.string().min(1, MessageKeyMap.validate.required),
    qrImageUrl: z.string().optional().nullable(),
    qrImagePath: z.string().optional().nullable(),
    qrImageBucket: z.string().optional().nullable(),
    promptPayId: z.string().optional().nullable(),
    bankName: z.string().optional().nullable(),
    accountName: z.string().optional().nullable(),
    accountNumber: z.string().optional().nullable(),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
}).superRefine((data, ctx) => {
    if (data.type === 'PROMPTPAY_QR' && !data.qrImagePath) {
        ctx.addIssue({code: z.ZodIssueCode.custom, message: MessageKeyMap.validate.required, path: ['qrImagePath']});
    }
    if (data.type === 'BANK_TRANSFER' && !data.bankName) {
        ctx.addIssue({code: z.ZodIssueCode.custom, message: MessageKeyMap.validate.required, path: ['bankName']});
    }
    if (data.type === 'BANK_TRANSFER' && !data.accountNumber) {
        ctx.addIssue({code: z.ZodIssueCode.custom, message: MessageKeyMap.validate.required, path: ['accountNumber']});
    }
});
export type PaymentMethodCommand = z.infer<typeof PaymentMethodSchema>;

export const PaymentMethodFilterSchema = z.object({
    workSpaceId: z.string(),
    type: PaymentMethodTypeSchema.optional(),
    label: z.string().optional(),
});
export const RequestListPaymentMethodSchema = RequestListSchema(PaymentMethodFilterSchema);
export type RequestListPaymentMethodCommand = z.infer<typeof RequestListPaymentMethodSchema>;

export interface IResponseListPaymentMethod extends ResponseListCommand {
    data: PaymentMethodCommand[];
}
```

(ใช้ `DeleteIdCommand`/`DeleteIdSchema` เดิมจาก `server/share` สำหรับ delete action เหมือน
`commonExpenseDeleteAction` ไม่ต้องสร้าง schema ใหม่)

### Repository interface (`domain/repositories/paymentMethod.repository.ts`)

```ts
export interface IPaymentMethodRepository {
    create(data: PaymentMethodEntity): Promise<PaymentMethodEntity | null>;
    findById(id: string, workSpaceId: string): Promise<PaymentMethodEntity | null>;
    list(request: RequestListPaymentMethodCommand): Promise<IResponseListPaymentMethod>;
    update(data: PaymentMethodEntity): Promise<PaymentMethodEntity | null>;
    softDelete(id: string, workSpaceId: string): Promise<PaymentMethodEntity | null>;
    countByWorkSpaceId(workSpaceId: string): Promise<number>; // นับ record ที่ deletedAt = null เท่านั้น — ใช้เช็ค limit 2 รายการตอน create
}
```

### Orchestrator flow ต่อ use-case

- **Create** — validate ผ่าน DTO แล้ว → `repository.countByWorkSpaceId(workSpaceId)` → ถ้า `>= 2` throw
  `PaymentMethodLimitExceededError` (ก่อนเรียก `create` เสมอ — เป็น business rule เดียวที่ฟีเจอร์นี้มี ไม่มี
  เรื่องห้ามชื่อซ้ำเหมือน `CommonExpense`) → ผ่านแล้วค่อย `repository.create(entity)` → ถ้า fail throw
  `PaymentMethodSaveError`
- **List** — `repository.list(command)` → map แต่ละแถวที่ `type === 'PROMPTPAY_QR'` และมี `qrImagePath`
  ให้ `storageRepository.createSignedUrl(qrImagePath, qrImageBucket, 3600)` แทนที่ `qrImageUrl` (เหมือน
  `SlipListOrchestrator`/`WorkSpaceProfileReadOrchestrator` ทุกประการ) แถวที่เป็น `BANK_TRANSFER` ข้ามการ
  เรียก storage ไปเลย (ไม่มีไฟล์ให้ sign)
- **Update** — `repository.findById()` → ไม่เจอ throw `PaymentMethodNotFoundError` → เก็บ
  `previousQrImagePath`/`previousQrImageBucket` ไว้ก่อนแก้ → `repository.update(entity)` → ถ้า
  `previousQrImagePath` มีค่าและต่างจากค่าใหม่ → `storageRepository.delete(...)` แบบ `.catch(() => {})`
  (เหมือน `WorkSpaceProfileUpdateOrchestrator` ทุกประการ — รวมเคสเปลี่ยน type จาก `PROMPTPAY_QR` เป็น
  `BANK_TRANSFER` ด้วย เพราะ `qrImagePath` ใหม่จะเป็น `null` ต่างจากของเดิมเสมอ)
- **Delete (soft)** — `repository.softDelete(id, workSpaceId)` → ไม่เจอ throw
  `PaymentMethodNotFoundError` → ถ้า record ที่ถูกลบมี `qrImagePath` → ลบไฟล์ตาม (เหมือน
  `SlipDeleteOrchestrator` ทุกประการ)

### UI Flow (`app/settings/payment-methods/page.tsx`)

- โครงหน้าเหมือน `app/settings/common-expenses/page.tsx` เป๊ะๆ: fetch-on-flag ผ่าน
  `paymentMethodListAction({skip: 0, take: 1000})`, table (desktop) + card list (mobile), ปุ่ม "เพิ่มช่องทาง
  ใหม่" เปิด `FormDialog`, dropdown menu ต่อแถวมี แก้ไข/ลบ ผ่าน `DeleteDialog`
- ฟอร์มเพิ่ม/แก้ (`components/payment-method/form.tsx`) มี field `type` เป็น toggle/select
  (`PROMPTPAY_QR` / `BANK_TRANSFER`) ที่ซ่อน-โชว์กลุ่ม field ตามที่เลือก (คล้าย conditional field ทั่วไปของ
  react-hook-form: `form.watch('type')` แล้ว render กลุ่ม field ตามเงื่อนไข)
- ช่อง QR ใช้ pattern เดียวกับ `app/settings/information/page.tsx` เป๊ะๆ: เลือกไฟล์ → preview local ด้วย
  `URL.createObjectURL` → ตอนกด "บันทึก" ค่อย
  `storageUploadAction({file, bucket: 'workspace', folder: 'payment-method'})` แล้วเอา `{path, publicUrl}`
  ไปรวมกับ field อื่นเรียก `paymentMethodCreateAction`/`paymentMethodUpdateAction` ในคำขอเดียว (ถ้าไม่
  เปลี่ยนไฟล์ ส่ง `qrImagePath`/`qrImageUrl`/`qrImageBucket` เดิมไปตรงๆ ไม่ upload ซ้ำ)
- เพิ่ม nav item ใหม่ใน `components/dashboard/sidebar.tsx` (ใน `settingsChildren` array) ชี้ไปที่
  `/settings/payment-methods` ใช้ icon `QrCode` จาก `lucide-react`
- ปุ่ม "เพิ่มช่องทางใหม่" ต้อง disable เมื่อ `total >= 2` (แสดง tooltip/ข้อความอธิบายว่าจำกัดสูงสุด 2 ช่องทาง
  ต่อหอพัก) — ป้องกัน UX ที่กดแล้วเจอ error ทันที แม้ backend จะเช็ค `PaymentMethodLimitExceededError`
  เป็นด่านหลักอยู่แล้วก็ตาม
- toast ใช้ `MessageKeyMap.success.save` / `MessageKeyMap.success.delete` / `MessageKeyMap.error.cannotDelete`
  ที่มีอยู่แล้ว ไม่ต้องเพิ่ม key ใหม่ฝั่ง success

## Error Codes ที่จะเพิ่ม (`server/billing/domain/errors/billing.error.ts`)

| Error Class                        | Code                                     | Status |
|--------------------------------------|--------------------------------------------|--------|
| `PaymentMethodNotFoundError`        | `error.billing.paymentMethodNotFound`      | 404    |
| `PaymentMethodSaveError`            | `error.billing.paymentMethodSave`          | 500    |
| `PaymentMethodLimitExceededError`   | `error.billing.paymentMethodLimitExceeded` | 400    |

ต้องเพิ่มคำแปลไทยของ 3 key นี้ใน `messages/locales/th/error/billing.ts` ด้วย (ตาม bug ที่เจอในฟีเจอร์
workspace profile — ถ้าลืมเพิ่มคำแปล จะเห็น raw key แทนข้อความไทยตอน error)

---

## Task Breakdown

### 1. Prisma Schema

- [x] เพิ่ม `enum PaymentMethodType` + `model PaymentMethod` ใน `prisma/schema/billing.prisma`
  (ไม่มี `@relation` ไปหา `WorkSpaces` ตาม Decision ข้อ 5 — `workSpaceId` เป็น scalar column ธรรมดา)
- [x] **ไม่แก้ `prisma/schema/workspaces.prisma`** (ไม่มี back-reference — ตั้งใจตาม Decision ข้อ 5)
- [x] `make migrate-dev name=add-payment-method` (รันโดย user เอง — [[feedback_prisma_migration_commands]])
- [x] `make prisma-generate` (รันโดย user เอง)
- [x] Quality Gates check

### 2. Domain Layer

- [x] สร้าง `PaymentMethodEntity` (`domain/entities/paymentMethod.entity.ts`)
- [x] สร้าง `IPaymentMethodRepository` (`domain/repositories/paymentMethod.repository.ts` — รวม
  `countByWorkSpaceId()` สำหรับเช็ค limit)
- [x] สร้าง `IPaymentMethodStorageRepository` contract (`domain/contracts/paymentMethodStorage.repository.ts`)
- [x] เพิ่ม `PaymentMethodNotFoundError`, `PaymentMethodSaveError`, `PaymentMethodLimitExceededError` ใน
  `domain/errors/billing.error.ts`
- [x] Quality Gates check

### 3. Application Layer + DTO

- [x] สร้าง `PaymentMethodSchema` + list/filter schema ใน `applications/dto/paymentMethod.dto.ts`
- [x] สร้าง `payment-method-create/` (orchestrator + usecase — รวม limit check 2 รายการ/workspace)
- [x] สร้าง `payment-method-list/` (orchestrator + usecase — รวม signed URL mapping)
- [x] สร้าง `payment-method-update/` (orchestrator + usecase — รวม logic ลบ QR เก่า)
- [x] สร้าง `payment-method-delete/` (orchestrator + usecase — รวม logic ลบ QR ตอนลบ record)
- [x] Unit test: `paymentMethodCreate.orchestrator.spec.ts`, `paymentMethodUpdate.orchestrator.spec.ts`,
  `paymentMethodDelete.orchestrator.spec.ts` (mock `IPaymentMethodRepository` +
  `IPaymentMethodStorageRepository`) ครอบคลุม: not found, save fail, limit-exceeded (มี 2 รายการอยู่แล้ว →
  create ที่ 3 ต้อง throw), delete-on-replace, no-delete-when-unchanged,
  delete-failure-doesn't-block-update, type switch (QR → Bank ต้องลบไฟล์เก่าด้วย) — รวม 13 เคส ผ่านทั้งหมด
- [x] Quality Gates check

### 4. Infrastructure Layer

- [x] สร้าง `PaymentMethodPrismaRepository` (`infrastructure/prisma/paymentMethod.prisma.repository.ts`)
- [x] สร้าง `di/paymentMethod.container.ts` (ประกอบ 4 use-case + inject `StorageSupabaseRepository`)
- [x] สร้าง 4 actions ใน `infrastructure/actions/` (`paymentMethodCreate/List/Update/Delete.action.ts`)
  ใช้ `getAuthorizedActionContext(traceId)` ตาม pattern ล่าสุด, `revalidatePath("/settings/payment-methods")`
  หลัง create/update/delete สำเร็จ
- [x] Quality Gates check

### 5. Frontend

- [x] สร้างหน้า `app/settings/payment-methods/page.tsx` (list + add/edit + delete ตาม pattern
  common-expenses)
- [x] สร้าง `components/payment-method/form.tsx` (conditional field ตาม `type`, upload QR ตาม pattern
  `app/settings/information/page.tsx`)
- [x] เพิ่ม nav item ใหม่ใน `components/dashboard/sidebar.tsx` (`settingsChildren` array)
- [x] เพิ่มคำแปล error 3 key ใหม่ใน `messages/locales/th/error/billing.ts`
- [x] Quality Gates check (lint, tsc, test ทั้งหมดผ่าน — `pnpm lint` ไม่มี error ใหม่, `tsc --noEmit` ผ่าน
  หลังรัน migrate + generate, `pnpm test` ผ่าน 230/230)
- [ ] Manual verify ผ่าน UI จริง: เพิ่ม/แก้ไข/ลบช่องทางทั้ง 2 ประเภท, อัปโหลด QR แล้วเห็นรูปจริงหลัง refetch,
  ลบช่องทางแล้วไฟล์หายจาก Supabase Storage bucket `workspace/payment-method/`, ปุ่มเพิ่มถูก disable เมื่อมีครบ
  2 รายการแล้ว, ลองสร้างรายการที่ 3 ผ่าน action ตรงๆ ต้องเจอ `PaymentMethodLimitExceededError`
  (ยังไม่ได้ทดสอบผ่านเบราว์เซอร์จริง — เหลือขั้นตอนนี้ขั้นตอนเดียว)
