# Fix: หน้า Billing Report ไม่แสดงสลิปการโอนเงินของแต่ละใบแจ้งหนี้

> **สถานะ:** ✅ Implemented (2026-09-22) — `pnpm lint`/`pnpm build`/`pnpm test` ผ่านทั้งหมด (1292/1292)

## บริบท/ปัญหา

Root cause (trace จากโค้ดจริง):

1. เมื่อผู้ใช้ยืนยันการชำระเงินที่หน้า `/billing` (operational page) ผ่าน
   `ConfirmPaymentDialog.tsx` (`app/(dashboard)/(protected)/billing/components/ConfirmPaymentDialog.tsx:50-65`)
   flow จะยิง 3 server action เรียงกัน: `storageUploadAction` → `slipCreateAction` → `invoiceMarkPaidAction`
   ผลคือมี record ใน model `Slip` (`prisma/schema/billing.prisma:256-272`, field `invoiceId`, `slipUrl`
   (เป็น storage path ไม่ใช่ public URL ตรงๆ), `amount`, `paymentDate`, `note`) ผูกกับ `Invoice` แบบ
   one-to-many
2. หน้า `/billing/report` (`app/(dashboard)/(protected)/billing/report/page.tsx`) ไม่มี use-case/repository
   ของตัวเอง — ใช้ `billingCycleAction` ซ้ำ ซึ่งสุดท้ายเรียก
   `BillingCycleOrchestrator.execute()` (`server/billing/applications/billing-cycle/billingCycle.orchestrator.ts:19-108`)
   orchestrator ตัวนี้ประกอบ `IResponseInvoiceDetail[]` จากแค่ 3 แหล่งข้อมูล: `BillingCyclePrismaRepository
   .findByMonth()` (`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:22-33`, query
   `include: {invoices: {include: {items: true}}}` — **ไม่ join `Slip` เลย**), `roomPublicService()`, และ
   `meterReadingPublicService()`
3. DTO `IResponseInvoiceDetail` (`server/billing/applications/dto/billingCycle.dto.ts:70-80`) จึงไม่มี field
   ที่เกี่ยวกับสลิปอยู่เลย และ `BillingReportRoomCard.tsx`
   (`app/(dashboard)/(protected)/billing/report/components/BillingReportRoomCard.tsx`) ก็ไม่มีส่วนแสดง
   รูปสลิป/ลิงก์สลิปใดๆ ทั้งไฟล์ — แสดงแค่ status badge/meter table/invoice items/grand total

สรุป: สลิปถูกอัปโหลดและเก็บจริง แต่ไม่มี code path ไหนดึงมันมาแสดงในหน้า report เลย — เป็น gap ของ "ไม่เคย
ต่อสาย" ไม่ใช่ bug ในฟีเจอร์อัปโหลดสลิป

**Confirm กับ user แล้ว (2026-09-22):**

- แสดงเป็น **thumbnail + คลิกเพื่อดูรูปเต็ม** ต่อใบแจ้งหนี้ (ยังไม่มี pattern "คลิกดูรูปเต็ม" อยู่แล้วในโปรเจกต์
  — `ConfirmPaymentDialog`/`ReplaceSlipDialog` แสดงแค่ `<img>` ตรงๆ ไม่มี enlarge dialog ต้องสร้างใหม่)
- ถ้า invoice มีหลายสลิป (เช่นถูก replace ผ่าน `ReplaceSlipDialog`) ให้แสดง **สลิปล่าสุดเท่านั้น**
- **ไม่แตะ export (CSV/PDF)** ในรอบนี้ — ทำแค่ UI ของหน้า report

**Design revision หลัง discuss เรื่อง performance (2026-09-22):** ดราฟต์แรกจะ sign URL ทีละสลิปด้วย
`Promise.all` ของ `createSignedUrl` เดี่ยวๆ (ตาม pattern เดิมใน `SlipListOrchestrator`) ซึ่งกลายเป็น **N
network round-trip ไป Supabase Storage ต่อการโหลดหน้า report 1 ครั้ง** (N = จำนวนใบแจ้งหนี้ที่มีสลิปในรอบบิลนั้น
อาจถึงหลักร้อยห้อง) มีปัญหา 3 อย่าง: (1) latency ของหน้าขึ้นกับจำนวนห้อง, (2) `Promise.all` fail ทั้งก้อนถ้า
สลิปแค่ 1 ใบ sign ไม่ผ่าน (เช่น network blip ชั่วคราว) ทั้งที่ห้องอื่นไม่เกี่ยวข้อง, (3) หลายคนเปิด report
พร้อมกัน = โหลด Supabase Storage API ซ้ำๆ โดยไม่มี cache เลย (signed URL อายุ 1 ชม.) — แก้โดยเพิ่ม batch
signed-url API ที่ storage layer แทน (ดู "แนวทางแก้ไข" ข้อ 1-2) ให้เป็น **1 HTTP call ต่อการโหลด report 1 ครั้ง**
ไม่ว่าจะมีกี่สลิปก็ตาม, แล้ว correlate ผลลัพธ์กลับด้วย natural key (`path`) ไม่ใช่ array order, และ per-path error
ไม่ทำให้ทั้งหน้า fail

## แนวทางแก้ไข

### 1. Storage domain — เพิ่ม batch signed-url API (`server/storage/`)

Supabase JS SDK มี `createSignedUrls(paths: string[], expiresIn)` (พหูพจน์) ที่ยิง HTTP call เดียวขอ signed URL
หลายไฟล์พร้อมกัน คืนผลลัพธ์เป็น array ที่แต่ละ item มี `path`/`signedUrl`/`error` ของตัวเอง — โค้ดปัจจุบันไม่เคย wrap
method นี้เลย (`StorageSupabaseRepository` มีแค่ `createSignedUrl` เดี่ยว) ต้องเพิ่มใหม่:

**`server/storage/domain/repositories/storage.repository.ts`** — เพิ่มลง `IStorageRepository`:

```ts
export interface StorageSignedUrlResult {
    path: string;
    signedUrl: string | null; // null = sign ไฟล์นี้ไม่สำเร็จ (เช่นไฟล์หาย) แต่ path อื่นใน batch เดียวกันยัง OK
}

export interface IStorageRepository {
    // ...เดิม
    createSignedUrls(paths: string[], bucket: string, expiresIn: number): Promise<StorageSignedUrlResult[]>;
}
```

**`server/storage/infrastructure/supabase/storage.supabase.repository.ts`** — implement โดยเรียก Supabase
plural endpoint ครั้งเดียว ไม่ throw ทั้งก้อนถ้าบาง path error (ต่างจาก `createSignedUrl` เดี่ยวที่ throw
`StorageUploadError()` — ที่นี่ต้อง degrade เป็น `signedUrl: null` ต่อ path แทน เพื่อไม่ให้สลิปใบเดียวพังทั้ง batch):

```ts
async createSignedUrls(paths: string[], bucket: string, expiresIn: number): Promise<StorageSignedUrlResult[]> {
    if (paths.length === 0) return [];
    const {data, error} = await supabaseAdmin.storage.from(bucket).createSignedUrls(paths, expiresIn);
    if (error || !data) throw new StorageUploadError(); // ทั้ง batch call ยิงไม่ถึง Supabase เลย ถือเป็น error จริง
    return data.map((item) => ({path: item.path ?? '', signedUrl: item.error ? null : item.signedUrl}));
}
```

> หมายเหตุ: `createSignedUrl` เดี่ยว (ที่ `SlipListOrchestrator` ใช้อยู่) **ไม่แตะ ไม่เปลี่ยน** — ยังคง throw
> ทั้งก้อนเหมือนเดิมเพราะ scope การใช้งานเดิมคือ "สลิปของ 1 invoice" (1-3 แถว) ซึ่งยอมรับพฤติกรรมเดิมได้อยู่แล้ว

### 2. Storage application layer — use-case ใหม่สำหรับ batch signing

ตาม pattern "ทุก method บน Public Service ต้องผ่าน UseCase เสมอ" สร้างคู่ orchestrator/usecase ใหม่ (มิเรอร์
`storage-create-signed-url/` ที่มีอยู่แล้ว):

- `server/storage/applications/storage-create-signed-urls/storageCreateSignedUrls.orchestrator.ts`
  ```ts
  export class StorageCreateSignedUrlsOrchestrator {
      constructor(private readonly storageRepository: IStorageRepository) {}
      execute(paths: string[], bucket: string, expiresIn: number) {
          return this.storageRepository.createSignedUrls(paths, bucket, expiresIn);
      }
  }
  ```
- `server/storage/applications/storage-create-signed-urls/storageCreateSignedUrls.usecase.ts` — มิเรอร์
  `StorageCreateSignedUrlUseCase` เป๊ะๆ (audit log `action: 'StorageCreateSignedUrls'`), รับ
  `StorageCreateSignedUrlsCommand {paths: string[]; bucket: string; expiresIn: number}`

**`server/storage/infrastructure/services/storagePublic.service.ts`** — เพิ่ม method `createSignedUrls` เข้า
`StoragePublicService` (inject `StorageCreateSignedUrlsUseCase` เพิ่มใน constructor), แล้วเพิ่ม method นี้เข้า
`ISlipStorageRepository` (`server/billing/domain/contracts/slipStorage.repository.ts`) ด้วย

**`server/storage/di/storagePublic.container.ts`** — wire `StorageCreateSignedUrlsUseCase` เพิ่มเข้า
`storagePublicService()`

### 3. Domain — `server/billing/domain/repositories/slip.repository.ts`

เพิ่ม method ใหม่ใน `ISlipRepository` สำหรับดึง "สลิปล่าสุดต่อใบแจ้งหนี้" แบบ batched ข้าม invoice หลายใบในครั้งเดียว
(ตาม batch-writes convention ของโปรเจกต์ — จำนวนใบแจ้งหนี้ต่อรอบบิลไม่มี cap ตายตัว อาจถึงหลักร้อยห้อง จึงห้าม loop
เรียก `findById`/`list` ทีละใบ):

```ts
export interface ISlipRepository {
    // ...เดิม
    findLatestByInvoiceIds(invoiceIds: string[], workSpaceId: string): Promise<SlipEntity[]>;
}
```

คืนค่า "1 slip ต่อ 1 invoiceId" (ตัวล่าสุดตาม `createdAt`) — correlate กลับไปหา invoice เดิมด้วย natural key
`invoiceId` ที่อยู่บน `SlipEntity` อยู่แล้ว ไม่ต้องพึ่ง order ของผลลัพธ์

### 4. Infrastructure — `server/billing/infrastructure/prisma/slip.prisma.repository.ts`

ใช้ Prisma `distinct` ร่วมกับ `orderBy` (Postgres รองรับ `DISTINCT ON` ผ่าน `distinct` ของ Prisma) เพื่อดึง "แถวล่าสุด
ต่อ `invoiceId`" ใน query เดียว ไม่ต้อง fetch ทั้งหมดมา reduce เองใน JS:

```ts
public async findLatestByInvoiceIds(invoiceIds: string[], workSpaceId: string): Promise<SlipEntity[]> {
    if (invoiceIds.length === 0) return [];
    const rows = await this.client.slip.findMany({
        where: {
            invoiceId: {in: invoiceIds},
            deletedAt: null,
            invoice: {deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
        },
        orderBy: {createdAt: 'desc'},
        distinct: ['invoiceId'],
    });
    return rows.map(r => this.toDomain(r));
}
```

`where.invoice.cycle.workSpaceId` กัน slip ข้าม workspace หลุดมา (มาตรฐานเดียวกับ `list()` เดิมที่มีอยู่แล้วที่
`server/billing/infrastructure/prisma/slip.prisma.repository.ts:35-41`)

### 5. DTO — `server/billing/applications/dto/billingCycle.dto.ts`

เพิ่ม type และ field ใหม่บน `IResponseInvoiceDetail`:

```ts
export interface IResponseInvoiceSlip {
    id: string;
    slipUrl: string; // signed URL พร้อมใช้แสดงผล
    amount: number;
    paymentDate: Date;
    note?: string;
}

export interface IResponseInvoiceDetail {
    // ...เดิม
    slip?: IResponseInvoiceSlip | null;
}
```

### 6. Orchestrator — `server/billing/applications/billing-cycle/billingCycle.orchestrator.ts`

รับ dependency เพิ่ม 2 ตัวผ่าน constructor: `ISlipRepository` (ของ billing domain เอง ไม่ใช่ cross-domain
เพราะ `Slip` อยู่ใน `server/billing` อยู่แล้ว) และ `ISlipStorageRepository` (ต้องผ่าน `storagePublicService()`
เพราะ implementation จริงอยู่ที่ `server/storage` — ตัวเดียวกับที่ `slip.container.ts` ใช้อยู่แล้ว)

หลังสร้าง `invoiceRows` แล้ว เก็บ id ของใบแจ้งหนี้ที่มีจริง ไป fetch สลิปแบบ batched ครั้งเดียว แล้ว sign URL
**ทั้งหมดในครั้งเดียว** ด้วย `createSignedUrls` (batch ใหม่จากข้อ 1-2) แทนการ `Promise.all` ทีละ path —
**correlate ผลลัพธ์กลับด้วย `path` (natural key) ไม่ใช่ array index/order** เพราะไม่มีการรับประกันว่า Supabase
คืนผลตามลำดับ input เป๊ะ:

```ts
const SIGNED_URL_EXPIRES_IN = 3600;

const invoiceIds = invoiceRows.map(r => r.id).filter((id): id is string => !!id);
const slips = invoiceIds.length > 0
    ? await this.slipRepository.findLatestByInvoiceIds(invoiceIds, workSpaceId)
    : [];

// 1 HTTP call เดียวขอ signed url ของทุกสลิปในรอบบิลนี้ — ไม่ใช่ N call ต่อสลิป
const signedResults = slips.length > 0
    ? await this.storageRepository.createSignedUrls(slips.map(s => s.slipUrl), 'slips', SIGNED_URL_EXPIRES_IN)
    : [];

// correlate ด้วย path (natural key) — ไม่ใช้ index ของ signedResults ตรงๆ เพราะไม่รับประกัน order
const signedUrlByPath = new Map(signedResults.map(r => [r.path, r.signedUrl]));

// slip ที่ sign ไม่สำเร็จ (signedUrl === null) → ถือว่าไม่มีสลิปให้แสดง ไม่ throw ไม่ทำให้ invoice อื่น
// หรือทั้งหน้า report พังไปด้วย
const slipByInvoiceId = new Map(
    slips
        .map((slip): [string, IResponseInvoiceSlip] | null => {
            const signedUrl = signedUrlByPath.get(slip.slipUrl);
            if (!signedUrl) return null;
            return [slip.invoiceId, {
                id: slip.id!,
                slipUrl: signedUrl,
                amount: slip.amount,
                paymentDate: slip.paymentDate,
                note: slip.note,
            }];
        })
        .filter((entry): entry is [string, IResponseInvoiceSlip] => entry !== null),
);

// ต่อท้ายตอนสร้างแต่ละ IResponseInvoiceDetail:
slip: invoice ? (slipByInvoiceId.get(invoice.id!) ?? null) : undefined,
```

### 7. DI — `server/billing/di/billing.container.ts`

Wire เพิ่ม `new SlipPrismaRepository(prisma)` และ `storagePublicService()` เข้า `BillingCycleOrchestrator`
constructor (import `storagePublicService` จาก `server/storage/di/storagePublic.container.ts` — ตัวเดียวกับที่
`slip.container.ts` import อยู่แล้ว)

### 8. Frontend — `BillingReportRoomCard.tsx`

เพิ่มส่วนแสดงสลิปใน `AccordionContent` (หลัง meter table, ก่อนหรือหลัง line items ก็ได้ — วางไว้บนสุดของ
content ให้เห็นง่ายว่า "จ่ายแล้วมีหลักฐาน") แสดงเมื่อ `invoice.slip` ไม่ null:

- thumbnail: `<img src={invoice.slip.slipUrl} className="h-16 w-16 rounded object-cover cursor-pointer" onClick={...}/>`
- คลิกแล้วเปิด `Dialog` (จาก `@/components/ui/dialog`, pattern เดียวกับ `ConfirmPaymentDialog`) แสดงรูปขนาดเต็ม
  พร้อม `amount`/`paymentDate`/`note` — ต้อง track state (`selectedSlipUrl` หรือคล้ายกัน) ใน parent
  (`BillingReportRoomCard` เอง พอ ไม่ต้องยกไป page level เพราะ dialog เป็นแค่ overlay ต่อ card)
- ไม่มีสลิป (`invoice.slip == null`) → ไม่ต้องแสดงอะไรเพิ่ม (ไม่ใช่ error state ที่ต้องมี placeholder เพราะ
  invoice ที่ยังไม่ได้ mark paid หรือ sign url ไม่สำเร็จ ก็ไม่มีสลิปเป็นปกติ)

## Tests

### Business rule tests

- **Rule A** — ใบแจ้งหนี้ที่มีสลิปบันทึกไว้ ต้องได้ `slip` field กลับมาพร้อม signed URL/amount/paymentDate
  ที่ตรงกับสลิปนั้น (`BillingCycleOrchestrator` test: mock `slipRepository.findLatestByInvoiceIds` คืน 1 slip,
  mock `storageRepository.createSignedUrls` คืน 1 ผลลัพธ์ที่ตรง path, assert ผลลัพธ์ `invoiceRows` มี field
  `slip` ตรงกัน)
- **Rule B** — ใบแจ้งหนี้ที่ถูก replace สลิป (มีหลายแถวใน DB) ต้องได้ **สลิปล่าสุดเท่านั้น** กลับมา (integration
  test ที่ `slip.prisma.repository.spec.ts`: insert 2 slips ให้ invoice เดียวกันคนละเวลา, assert
  `findLatestByInvoiceIds` คืนแค่ตัวที่ `createdAt` ล่าสุด)
- **Rule C** — ใบแจ้งหนี้ที่ไม่มีสลิปเลย ต้องได้ `slip: null` โดยไม่ throw (orchestrator test)
- **Rule D** — ห้องที่ยังไม่มีใบแจ้งหนี้ (`invoice.id` เป็น `undefined`) ต้องไม่ถูกส่ง id เข้า
  `findLatestByInvoiceIds` เลย (assert mock ถูกเรียกด้วย array ที่ไม่มี id ของห้องนั้น)
- **Rule E** — `findLatestByInvoiceIds` ต้อง scope ด้วย `workSpaceId` ไม่ให้สลิปข้าม workspace หลุดมา แม้ invoiceId
  จะตรงกันโดยบังเอิญ (integration test: 2 workspace, invoice คนละ workspace, assert query ไม่ cross)
- **Rule F** — ถ้า `createSignedUrls` คืน `signedUrl: null` ให้บาง path (sign ไฟล์นั้นไม่สำเร็จ) invoice ที่ตรง
  กับ path นั้นต้องได้ `slip: null` (ไม่ throw, ไม่กระทบ invoice อื่นที่ sign สำเร็จ) — orchestrator test ที่ mock
  `createSignedUrls` คืนผลลัพธ์ผสม (บาง path `signedUrl` มีค่า, บาง path เป็น `null`)
- **Rule G** — batch signed-url ต้อง correlate กลับด้วย `path` ไม่ใช่ index/order — orchestrator test ที่ mock
  `createSignedUrls` คืนผลลัพธ์ใน **ลำดับที่สลับกับ input** (จำลองว่า Supabase ไม่รับประกัน order) แล้ว assert ว่า
  แต่ละ invoice ยังได้ signed URL ที่ถูกต้องตรงกับสลิปของตัวเอง ไม่ใช่ของ invoice อื่น

### Wiring/plumbing tests

- `BillingCycleOrchestrator` เรียก `slipRepository.findLatestByInvoiceIds` ด้วย invoice ids ที่ถูกต้องครบ
  (unit test, mock repository)
- `BillingCycleOrchestrator` เรียก `storageRepository.createSignedUrls` **ครั้งเดียว** (ไม่ใช่ loop) ด้วย
  `bucket: 'slips'`, `expiresIn: 3600`, และ array ของทุก `slipUrl` path ที่พบ (unit test, mock storage
  repository — assert `toHaveBeenCalledTimes(1)`)
- `StorageSupabaseRepository.createSignedUrls` เรียก Supabase `createSignedUrls` (พหูพจน์) ครั้งเดียวด้วย
  paths ทั้งหมด และ map ผลลัพธ์ต่อ path ถูกต้อง รวมถึง per-path error → `signedUrl: null` (unit/integration
  test มิเรอร์ `createSignedUrl` เดี่ยวเดิม)
- `BillingReportRoomCard` render thumbnail element เมื่อ `invoice.slip` มีค่า และไม่ render เมื่อเป็น `null`/
  `undefined` (component test, Testing Library)
- คลิก thumbnail แล้ว dialog เปิดพร้อมรูปเต็ม (component test)

## Verification

1. `pnpm lint` ผ่านไม่มี error ใหม่
2. `pnpm build` (หรือ `tsc --noEmit`) ผ่าน
3. `pnpm test` ผ่านทั้งหมด (unit: storage repository/orchestrator/usecase, billing orchestrator, billing
   repository; integration: slip.prisma.repository; component: BillingReportRoomCard)
4. Manual verification: เปิด `/billing` ยืนยันการชำระเงินห้องหนึ่งพร้อมอัปโหลดสลิป → ไปหน้า `/billing/report`
   เดือน/รอบเดียวกัน → ต้องเห็น thumbnail สลิปในการ์ดห้องนั้น คลิกแล้วเห็นรูปเต็ม → ห้องที่ยังไม่จ่ายต้องไม่มี
   thumbnail ใดๆ → เปิด network tab ยืนยันว่ามี request ไป Supabase signed-url endpoint **แค่ 1 ครั้ง** ต่อการโหลด
   หน้า report ไม่ว่าจะมีกี่ห้องที่จ่ายแล้วก็ตาม
