# Feature: Cache `billingConfigReadAction` ด้วย Next.js `unstable_cache`

> **สถานะ:** ✅ **Implemented** — ตาม TDD ทุกจุด (เขียน spec ก่อน confirm red แล้วค่อย implement ให้ผ่าน)
> ตรงตามแผนเดิม 100% ไม่มีจุดปรับดีไซน์ระหว่างทาง — สรุปผลทดสอบทั้งหมดอยู่ท้ายเอกสาร (หัวข้อ "สรุปผลการ implement")

## บริบท/ปัญหา

`billingConfigReadAction` (`server/billing/infrastructure/actions/billingConfigRead.action.ts:12`) อ่าน
`cutOffDay`/`invoiceOrientation` แถวเดียวของ workspace ถูกเรียกแยกกัน **3 จุด** จาก client component คนละ
หน้า ทุกครั้งที่หน้านั้น mount:

- `app/(dashboard)/billing/page.tsx:111` — 1 ใน 5 action ของ `Promise.all` ตอน mount
- `app/(dashboard)/billing/report/page.tsx:34` — เรียกเดี่ยวใน `useEffect`
- `app/(dashboard)/meter-record/page.tsx:77` — 1 ใน 3 action ของ `Promise.all` ตอน mount

ข้อมูลที่อ่าน (`cutOffDay`, `invoiceOrientation`) เปลี่ยนเฉพาะตอน admin แก้ผ่าน
`billingConfigCreate`/`Update`/`Delete` action เท่านั้น (rare, admin-driven) — เหมาะกับการ cache เหมือน
`workSpaceProfileRead` (`docs/feature/workSpace/cache-workspace-profile-read.md`) แต่มี 2 จุดที่ trace
เจอจากโค้ดจริงแล้วต้องออกแบบเผื่อไว้

### ข้อจำกัดที่ 1 — `findByWorkSpaceId` เป็น method ที่ใช้ร่วมกันระหว่าง read กับ mutation/consumer orchestrators อื่นอีก 5 ตัว

`IBillingConfigRepository.findByWorkSpaceId()` (`server/billing/domain/repositories/billingConfig.repository.ts:16`)
ถูกเรียกจาก:

| Orchestrator | ไฟล์ | รับ repository ยังไง | ใช้ทำอะไร |
|---|---|---|---|
| `BillingConfigReadOrchestrator` | `billing-config/billingConfigRead.orchestrator.ts:10` | inject `IBillingConfigRepository` ตรงๆ | อ่านอย่างเดียว — **orchestrator เป้าหมายที่จะ cache** |
| `BillingConfigUpdateOrchestrator` | `billing-config/billingConfigUpdate.orchestrator.ts:17` | inject `IBillingConfigRepository` ตรงๆ | `findByWorkSpaceId` → เทียบ `existing.cutOffDay` กับค่าใหม่เพื่อเช็ค safety lock (`BillingConfigCutoffDayLockedError`) → `update()` |
| `InvoiceBatchCreateOrchestrator` | `invoice-batch-create/invoiceBatchCreate.orchestrator.ts:24` | inject `IBillingConfigRepository` ตรงๆ | อ่าน `cutOffDay` อย่างเดียว |
| `BillingCyclePeriodPreviewOrchestrator` | `billing-cycle-period-preview/billingCyclePeriodPreview.orchestrator.ts:19` | inject `IBillingConfigRepository` ตรงๆ | อ่าน `cutOffDay` อย่างเดียว |
| `InvoiceRegenerateOrchestrator` | `invoice-regenerate/invoiceRegenerate.orchestrator.ts:27` | inject `IBillingConfigRepository` ตรงๆ | อ่าน `cutOffDay` อย่างเดียว |
| `MeterRecordCreateOrchestrator` (**cross-domain**, `server/meter`) | `meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts:33` | inject **`BillingConfigPublicService`** ผ่าน `billingConfigPublicService()` | อ่าน `cutOffDay` อย่างเดียว |

4 orchestrator แรก (`BillingConfigUpdateOrchestrator`/`InvoiceBatchCreateOrchestrator`/
`BillingCyclePeriodPreviewOrchestrator`/`InvoiceRegenerateOrchestrator`) inject
`IBillingConfigRepository` (คือ `BillingConfigPrismaRepository`) **ตรงๆ ผ่าน DI container**
(`server/billing/di/billingConfig.container.ts:32-40`) ไม่ได้ผ่าน `BillingConfigReadOrchestrator` เลย —
ถ้า cache เฉพาะในขอบเขตของ `BillingConfigReadOrchestrator.execute()` (ไม่แตะ
`IBillingConfigRepository`/`BillingConfigPrismaRepository`/DI container) **ทั้ง 4 ตัวนี้จะไม่ถูกกระทบเลย**
— โดยเฉพาะ `BillingConfigUpdateOrchestrator` ที่ใช้ผลลัพธ์ของ `findByWorkSpaceId` ไปเทียบค่าเพื่อ decision
ทาง business rule (safety lock) ถ้า cache ตรงนี้แล้วได้ค่าเก่ามาเทียบจะพังทันที (ยืนยันว่าต้องคง pattern
เดิมที่ใช้ในงาน `workSpaceProfileRead`: **ห้าม cache ที่ repository/interface/DI level**)

**จุดที่ต้องระวังเป็นพิเศษ (ต่างจากงาน `workSpaceProfileRead` ที่ไม่มีเคสนี้):**
`BillingConfigPublicService.findByWorkSpaceId()` (`server/billing/infrastructure/services/billingConfigPublic.service.ts:21-24`)
— Public Service ที่ domain `meter` ใช้ข้าม domain — **ไม่ได้เรียก repository ตรงๆ แต่เรียก
`BillingConfigReadUseCase.handle()` ซึ่งห่อ `BillingConfigReadOrchestrator.execute()` ตัวเดียวกับที่จะ cache
ในงานนี้เป๊ะ** (`billingConfigPublic.service.ts:23`) หมายความว่า `MeterRecordCreateOrchestrator` (ตอนบันทึก
ค่ามิเตอร์ ต้องรู้ `cutOffDay` เพื่อคำนวณช่วงรอบบิลที่ reading นี้เป็นของ) **จะได้รับผลจาก cache นี้ไปด้วย** —
ยอมรับได้เพราะ:
1. `cutOffDay` เปลี่ยนน้อยมาก (admin-driven) และมี safety lock กันเปลี่ยนหลังออกบิลไปแล้วอยู่แล้ว
   (`BillingConfigUpdateOrchestrator` ด้านบน)
2. Invalidation ที่จะเพิ่มในงานนี้ (ข้อ 2 ด้านล่าง) ครอบคลุมทั้ง 3 action ที่ mutate billing config
   (`Create`/`Update`/`Delete`) ครบอยู่แล้ว — `meter` domain เองไม่มี action ไหนที่ mutate billing config
   จึงไม่ต้องเพิ่มจุด invalidate ใหม่ฝั่ง `meter` เลย

### ข้อจำกัดที่ 2 — ไม่มี time-limited value ปนอยู่ (ต่างจาก signed URL ของ workspace logo)

`BillingConfigReadOrchestrator.execute()` คืนแค่ `{cutOffDay, invoiceOrientation}` ล้วนๆ ไม่มี signed
URL หรือค่าที่หมดอายุปนมาเลย — cache ทั้งผลลัพธ์เป็นก้อนเดียวได้ตรงๆ ไม่ต้องแยกส่วนเหมือนงาน
`workSpaceProfileRead` (เคสเดียวกับที่ `onboardingChecklistRead` เพิ่งทำไป)

**หมายเหตุนอกสโคป (ไม่แก้ในงานนี้):** `execute()` มี `if (!res) throw new Error("Billing config does not
exist")` (`billingConfigRead.orchestrator.ts:11-13`) แต่ `BillingConfigPrismaRepository.findByWorkSpaceId()`
(`infrastructure/prisma/billingConfig.prisma.repository.ts:74-81`) ไม่เคย return `null`/`undefined` จริง —
ถ้าไม่เจอ config จะ fallback เป็น `{cutOffDay: 0, invoiceOrientation: 'PORTRAIT'}` เสมอ ทำให้ branch throw
เป็น dead code ในทางปฏิบัติ — เป็น pre-existing quirk ที่ไม่เกี่ยวกับงาน cache นี้ ไม่แก้ตอนนี้

## แนวทางแก้ไข

### 1. `applications/billing-config/billingConfigRead.orchestrator.ts` — cache ผลลัพธ์ทั้งก้อนด้วย `unstable_cache`

```ts
import {unstable_cache} from "next/cache";

const CACHE_SAFETY_NET_SECONDS = 300; // fallback เผื่อ updateTag จุดใดจุดหนึ่งพลาด ไม่ใช่กลไก invalidate หลัก

export class BillingConfigReadOrchestrator {
    constructor(private readonly billingConfigRepo: IBillingConfigRepository) {
    }

    async execute(workSpaceId: WorkSpaceIdCommand): Promise<{ cutOffDay: number; invoiceOrientation: InvoiceOrientationType }> {
        const getCachedBillingConfig = unstable_cache(
            async (id: string) => this.billingConfigRepo.findByWorkSpaceId(id),
            [`billing-config-${workSpaceId}`],
            {tags: [`billing-config:${workSpaceId}`], revalidate: CACHE_SAFETY_NET_SECONDS},
        );

        const res = await getCachedBillingConfig(workSpaceId);
        if (!res) {
            throw new Error("Billing config does not exist");
        }
        return res;
    }
}
```

**ไม่แก้:** `IBillingConfigRepository`, `BillingConfigPrismaRepository`, `di/billingConfig.container.ts`,
`BillingConfigUpdateOrchestrator`, `InvoiceBatchCreateOrchestrator`, `BillingCyclePeriodPreviewOrchestrator`,
`InvoiceRegenerateOrchestrator` — ตามข้อจำกัดที่ 1

### 2. เพิ่ม cache invalidation ในทุก action ที่ mutate billing config — **3 action ทั้งหมด** (ต่างจาก onboarding-checklist ที่ข้าม Update)

ต่างจากงาน `onboardingChecklistRead` (ที่ Update ไม่กระทบ exists/count เลยข้าม) งานนี้ **Update ก็ต้อง
invalidate ด้วย** เพราะเปลี่ยนค่า `cutOffDay`/`invoiceOrientation` ตรงๆ:

- `infrastructure/actions/billingConfigCreate.action.ts:19` — มี `updateTag(\`onboarding-checklist:${workSpaceId}\`)`
  อยู่แล้วจากงานก่อนหน้า เพิ่ม tag ที่สองต่อท้าย
- `infrastructure/actions/billingConfigDelete.action.ts:16` — เหมือนกัน เพิ่ม tag ที่สองต่อท้ายของเดิม
- `infrastructure/actions/billingConfigUpdate.action.ts:19` — **ปัจจุบันไม่มี `updateTag` เลย
  (มีแค่ `revalidatePath`)** เพิ่มใหม่

```ts
// billingConfigCreate.action.ts / billingConfigDelete.action.ts — เพิ่มต่อจาก updateTag เดิม
updateTag(`onboarding-checklist:${workSpaceId}`);
updateTag(`billing-config:${workSpaceId}`);

// billingConfigUpdate.action.ts — เพิ่มใหม่ทั้งหมด (import updateTag เพิ่มจาก next/cache)
revalidatePath("/settings/billing-config");
updateTag(`billing-config:${workSpaceId}`);
```

### 3. ไม่ย้าย fetch location

ต่างจาก `workSpaceProfileRead`/`onboardingChecklistRead` ที่ย้าย fetch ไปรวมที่
`app/(dashboard)/layout.tsx` — 3 หน้าที่เรียก action นี้ (`billing`, `billing/report`, `meter-record`) ไม่ได้
แชร์ layout เฉพาะสำหรับข้อมูลนี้ และแต่ละหน้าดึงคู่กับ list อื่นที่เป็น page-specific data (room subscription,
utility setting, meter record ฯลฯ) อยู่แล้วใน `Promise.all` เดิม — งานนี้จึงแค่ cache การอ่านที่ orchestrator
เท่านั้น ไม่แตะ frontend เลยสักไฟล์

## Tests

### Business rule tests (ต้องผ่านก่อนกลุ่มอื่น)

ทั้งหมดอยู่ใน `server/billing/applications/billing-config/billingConfigRead.orchestrator.spec.ts` (ไฟล์มี
อยู่แล้ว — เพิ่ม test ใหม่ต่อจากของเดิม) mock `next/cache` แบบเดียวกับ 2 งานก่อนหน้า:
`vi.mock('next/cache', () => ({unstable_cache: vi.fn((fn) => fn)}))`

**Rule A — ผลลัพธ์ที่ cache ต้องตรงกับพฤติกรรมเดิมทุกประการ**

- เทสเดิมที่มีอยู่แล้ว (`passes through invoiceOrientation from the repository unchanged`) ต้องผ่านต่อโดย
  ไม่แก้ assertion เดิมเลย

**Rule B — Cache ต้อง scope แยกตาม `workSpaceId` เสมอ ห้ามรั่วข้าม tenant**

- `it('keys and tags the cache with the given workSpaceId')` — spy `unstable_cache` ตรวจ
  `keyParts`/`options.tags` ของ `execute('ws-1')` vs `execute('ws-2')` ต้องต่างกัน — pattern เดียวกับ Rule
  C ของงาน `workSpaceProfileRead` และ Rule B ของงาน `onboardingChecklistRead`

### Wiring / plumbing tests

ไม่มีการเพิ่ม spec ระดับ action สำหรับ `updateTag` ใน 3 action ที่แก้ (สอดคล้อง convention เดิม — ไม่มี
`.action.spec.ts` ไฟล์ไหนในระบบเลย) รวมถึงไม่แก้ `billingConfigPublic.service.spec.ts` เพราะ interface ของ
`BillingConfigPublicService.findByWorkSpaceId()` ไม่เปลี่ยน (ยังเรียก `billingConfigReadUseCase.handle()`
เหมือนเดิมทุกอย่าง — การ cache อยู่ในชั้น orchestrator ที่ลึกกว่านั้น)

## Verification

1. `pnpm lint`, `tsc --noEmit` (หรือ `pnpm build`), `pnpm test` — ต้องผ่านทั้งหมด (spec ใหม่ตาม Rule B +
   เทสเดิมต้องไม่ regress)
2. Manual — เปิด `/billing`, `/billing/report`, `/meter-record` สลับกันหลายรอบ สังเกต query log ของ
   Postgres (หรือ `console.log` ชั่วคราวใน `BillingConfigPrismaRepository.findByWorkSpaceId`) ยืนยันว่าไม่
   ยิง query ใหม่ทุกครั้งอีกต่อไปภายในช่วง TTL
3. Manual — แก้ `cutOffDay`/`invoiceOrientation` ผ่าน `/settings/billing-config` (update), ลบแล้วสร้างใหม่
   (delete + create) แล้วเช็คว่า 3 หน้าที่เปิดอยู่เห็นค่าที่อัปเดตทันทีเมื่อ refetch (ไม่ต้องรอ 300 วินาที)
4. Manual — บันทึกค่ามิเตอร์ผ่าน `/meter-record` ทันทีหลังแก้ `cutOffDay` เช็คว่า
   `MeterRecordCreateOrchestrator` (ผ่าน `BillingConfigPublicService`) เห็นค่า `cutOffDay` ใหม่ ไม่ใช้ค่า
   cache เก่าข้าม domain

## สรุปผลการ implement

ทำครบตาม TDD ทุกจุด — เพิ่มเทสใหม่ 1 ตัว (Rule B: cache key/tag ผูกกับ `workSpaceId`) ลงในไฟล์ spec เดิม
ของ orchestrator นี้ (`billingConfigRead.orchestrator.spec.ts`, ของเดิมมี 1 เทสอยู่แล้วซึ่งผ่านทันทีเพราะ
พฤติกรรมเดิมถูกอยู่แล้วโดยบังเอิญ) ยืนยัน red ก่อน (`1 failed | 1 passed`, `unstable_cache` ยังไม่ถูกเรียกใน
โค้ดเดิม) แล้ว implement `unstable_cache` ให้ผ่านครบทั้ง 2 เทส — ไม่มีจุดปรับดีไซน์ระหว่างทางเลย ตรงตามแผน
100%

ผลทดสอบสุดท้าย:

- `pnpm vitest run` → **144 test files / 783 tests ผ่านทั้งหมด** (รวม 1 เทสใหม่ของงานนี้ บวกจาก baseline
  782 เทสเดิม)
- `tsc --noEmit` → ไม่มี error ใหม่จากไฟล์ที่แก้ในงานนี้เลย
- `pnpm lint` → ไฟล์ที่แก้/เพิ่มทั้งหมดในงานนี้ (5 ไฟล์ด้านล่าง) ไม่มี error/warning ใหม่เลย

**ไฟล์ที่แก้/เพิ่มทั้งหมด:**

- `server/billing/applications/billing-config/billingConfigRead.orchestrator.ts` — cache ผลลัพธ์ทั้งก้อน
  ด้วย `unstable_cache`, key/tag ผูกกับ `workSpaceId`
- `server/billing/applications/billing-config/billingConfigRead.orchestrator.spec.ts` — เพิ่ม Rule B
  (cache scoping) ต่อจากเทสเดิม
- `server/billing/infrastructure/actions/billingConfigCreate.action.ts`,
  `billingConfigDelete.action.ts` — เพิ่ม `updateTag(\`billing-config:${workSpaceId}\`)` เป็น tag ที่สอง
  ต่อจาก `updateTag(\`onboarding-checklist:${workSpaceId}\`)` เดิม
- `server/billing/infrastructure/actions/billingConfigUpdate.action.ts` — เพิ่ม `updateTag` ใหม่ทั้งหมด
  (import จาก `next/cache` เพิ่ม, ก่อนหน้านี้ไม่มี `updateTag` เลย มีแค่ `revalidatePath`)

**ไม่แตะ:** `IBillingConfigRepository`, `BillingConfigPrismaRepository`, `di/billingConfig.container.ts`,
`BillingConfigUpdateOrchestrator`, `InvoiceBatchCreateOrchestrator`, `BillingCyclePeriodPreviewOrchestrator`,
`InvoiceRegenerateOrchestrator`, `BillingConfigPublicService`, frontend ทั้ง 3 หน้า (`billing`,
`billing/report`, `meter-record`) — ตามแผนเดิม

**ยังไม่ได้ทำ:** manual verification จริงในเบราว์เซอร์ (ข้อ 2-4 ใน Verification ด้านบน) — ต้องรัน dev
server และ login จริงเพื่อสังเกต query log/ทดสอบ update-then-refetch/ทดสอบ cross-domain กับ meter-record
ยังไม่ได้รันเพื่อยืนยัน end-to-end
