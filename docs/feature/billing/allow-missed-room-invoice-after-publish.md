# อนุญาตให้สร้าง Invoice ห้องที่ตกหล่นได้ แม้ BillingCycle จะ publish/mark paid ไปแล้ว

> **สถานะ:** ✅ Implemented

## บริบท/ปัญหา

User report: เลือกห้องไม่ครบตอนสร้างรอบบิล (BillingCycle) แล้ว publish รอบไปแล้ว จากนั้นพบว่าห้องที่ตกหล่น (หรือ
ห้องใหม่ที่เพิ่งเพิ่มเข้ามา) **ไม่มีทางสร้าง invoice ย้อนหลังเข้ารอบเดิมได้อีกเลย** — ต้องรอรอบบิลถัดไปเท่านั้น

### Root cause จริง — เป็น guard ที่ตั้งใจไว้ แต่ policy ไม่ตรงกับ target user แล้ว

`InvoiceBatchCreateOrchestrator.execute()` (`server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator.ts:46-48`):

```ts
if (cycle.status !== 'DRAFT') {
    throw new BillingCycleNotDraftError();
}
```

guard นี้ถูกใส่มาตั้งแต่แรกเพื่อกัน "dead-end button" (ดู
`docs/fix/billing/generate-bar-hidden-after-cycle-exists.md` Rule D/E ที่ทำให้ frontend ซ่อนปุ่ม "สร้าง
Invoice" ทันทีที่ cycle ไม่ใช่ DRAFT อีกต่อไป — `app/(dashboard)/billing/billingGenerateBar.ts:6-9` ปัจจุบัน)
เป็น **cycle-level lock** ที่บล็อกทุกห้องรวมกันทันทีที่ cycle ขยับสถานะ ไม่ว่าห้องนั้นจะเคยมี invoice หรือยัง

แต่เมื่อเทียบกับ feature "แก้ไข invoice หลัง publish" ที่มีอยู่แล้ว
(`server/billing/applications/invoice-item-revise/invoiceItemRevise.orchestrator.ts:32-36`):

```ts
// guard บน Invoice.status โดยตรง (ไม่ใช่ BillingCycle.status) — ห้องนี้อาจถูก mark paid
// แยกจากห้องอื่นในรอบเดียวกัน
if (invoice.status === 'PAID') throw new InvoiceRevisionLockedError();
```

จะเห็นว่า policy ที่ codebase ใช้จริงสำหรับ "แก้ไขข้อมูลหลัง publish" คือ **lock ระดับ invoice ต่อห้อง ไม่ใช่
ระดับ cycle** — PUBLISHED ยังแก้ได้ เหลือแค่ PAID (ต่อห้อง) ที่ hard-block นอกจากนี้
`appendInvoicesToCycle()` (`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:283-311`)
สร้าง invoice ใหม่เป็น `status: 'DRAFT'` เสมอโดยไม่สนใจ `cycle.status` ของ parent เลย และคำนวณ
`cycle.totalAmount` ใหม่จาก invoice ทั้งหมดทุกครั้งอยู่แล้ว (ไม่ได้ผูกกับสมมติฐานว่า cycle ต้องเป็น DRAFT ถึงจะ
recalculate ถูก) — เท่ากับ **โครงสร้างข้อมูลรองรับการเพิ่ม invoice เข้ารอบที่ publish/paid ไปแล้วอยู่แล้ว
ทางเทคนิค** สิ่งเดียวที่ปิดกั้นอยู่คือ guard บรรทัดเดียวนี้

### การตัดสินใจเชิงนโยบาย (คุยกับ user แล้ว)

Target customer ตั้งแต่หอพักขนาดเล็กถึงใหญ่ เน้นใช้งานง่าย — audit trail (มีอยู่แล้ว) ทำหน้าที่เป็นกลไก
accountability แทนการเพิ่ม workflow gate ใหม่ (เช่น "reopen cycle" ก่อนค่อยเพิ่มห้อง) จึงตัดสินใจ **relax guard
นี้ทิ้งไปเลย แทนที่จะเพิ่ม state transition ใหม่** — ให้ตรงกับ pattern ที่มีอยู่แล้วใน invoice-item-revise (lock
ที่ resource ที่ขาด ไม่ใช่ที่ parent lifecycle) เพื่อ:

- ใช้งานง่าย — staff กดปุ่ม "สร้าง Invoice" ห้องที่ตกหล่นได้ทันทีโดยไม่ต้องเข้าใจ concept "reopen รอบบิล"
- ไม่เพิ่ม state transition/guard ใหม่ที่ต้อง design/test เพิ่ม
- Audit log (`InvoiceBatchCreate` action, มีอยู่แล้วใน `invoiceBatchCreate.usecase.ts:22-36`) บันทึก
  `actorId`/`ip`/`userAgent`/`input`/`result` ของทุกครั้งที่เพิ่ม invoice อยู่แล้ว — เพียงพอสำหรับ
  traceability โดยไม่ต้องมี approval gate เพิ่ม
- ไม่เพิ่ม badge/indicator พิเศษบน invoice ที่ถูกเพิ่มภายหลัง (ตามที่คุยกัน — ถ้าลูกค้าหอใหญ่ขอเพิ่มทีหลังค่อย
  พิจารณา ไม่ทำล่วงหน้า)

Eligibility filter เดิม (`eligibleRoomIds` — เช็คว่าห้องมี invoice ในรอบนี้แล้วหรือยัง ผ่าน
`invoiceRepository.findByRoomAndCycle`) **ยังคงเป็น gate เดียวที่เหลืออยู่** — ห้องที่มี invoice อยู่แล้วในรอบ
นี้ (ไม่ว่า invoice จะ DRAFT/PUBLISHED/PAID) จะไม่ถูกแตะหรือสร้างซ้ำ ไม่ว่า cycle.status จะเป็นอะไรก็ตาม — งาน
นี้เพิ่ม invoice ใหม่ให้ห้องที่ **ไม่เคยมี invoice ในรอบนี้เลย** เท่านั้น ไม่กระทบ invoice ที่มีอยู่แล้วแม้แต่
รายการเดียว

## แนวทางแก้ไข

### 1. Backend — `server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator.ts`

ลบ guard ทิ้งทั้งบล็อก:

```ts
// ลบทิ้ง
if (cycle.status !== 'DRAFT') {
    throw new BillingCycleNotDraftError();
}
```

ลบ import `BillingCycleNotDraftError` ออกจากไฟล์นี้ด้วย (ยังใช้อยู่ใน
`billingCyclePublish.orchestrator.ts` — ไม่ต้องแตะ error class เอง) โค้ดที่เหลือ (`findOrCreateForPeriod` →
`eligibleRoomIds` filter → `fetchGenerationDataForRooms` → `appendInvoicesToCycle`) ไม่ต้องเปลี่ยนเลย เพราะ
รองรับ flow นี้อยู่แล้วตามที่ trace มาข้างต้น

### 2. Frontend — `app/(dashboard)/billing/billingGenerateBar.ts`

ตัดพารามิเตอร์ `cycleStatus` ทิ้ง เหลือแค่เงื่อนไขเดียว (มี eligible room เหลือไหม):

```ts
export function shouldShowGenerateBar(eligibleRoomCount: number): boolean {
    return eligibleRoomCount > 0;
}
```

Call site เดียวที่เรียกฟังก์ชันนี้ — `app/(dashboard)/billing/components/BillingPageClient.tsx`:

```diff
- {shouldShowGenerateBar(eligibleIds.size, existingCycle?.status) && (
+ {shouldShowGenerateBar(eligibleIds.size) && (
```

### 3. เอกสารเดิมที่ policy เปลี่ยน

เพิ่มหมายเหตุท้าย `docs/fix/billing/generate-bar-hidden-after-cycle-exists.md` (ไม่แก้เนื้อหาเดิม — เอกสารนั้น
ยังถูกต้องตามที่ implement ไว้ ณ ตอนนั้น) ชี้ไปที่เอกสารนี้ว่า Rule D/E ถูก supersede แล้วตาม policy ใหม่ กัน
คนอ่านย้อนหลังสับสนว่า policy ปัจจุบันยังบล็อกอยู่

## Tests

### Business rule tests

- **Rule A** — `it('creates invoices for eligible rooms even when the cycle status is PUBLISHED')`:
  mock `findOrCreateForPeriod` คืน cycle ที่ `status: 'PUBLISHED'`, ห้องที่ยังไม่มี invoice ในรอบนี้ → ต้อง
  ไม่ throw และ `appendInvoicesToCycle` ต้องถูกเรียก (แทนที่ test เดิม `'throws BillingCycleNotDraftError
  when cycle status is PUBLISHED'` ที่บล็อกพฤติกรรมนี้อยู่)
- **Rule B** — `it('creates invoices for eligible rooms even when the cycle status is PAID')`: เหมือน Rule A
  แต่ cycle status เป็น `'PAID'` (แทนที่ test เดิม `'throws BillingCycleNotDraftError when cycle status is
  PAID'`)
- **Rule C (คงเดิม, ต้องไม่ regress)** — eligibility filter ยังทำงานถูกต้องไม่ว่า cycle status จะเป็นอะไร:
  ห้องที่มี invoice ในรอบนี้อยู่แล้ว (ไม่ว่า invoice นั้นจะ status ใด) ต้องไม่ถูกส่งเข้า
  `fetchGenerationDataForRooms`/`appendInvoicesToCycle` ซ้ำ — test ที่มีอยู่แล้ว 3 ข้อใน describe
  `'eligible room filtering'` (บรรทัด 243-280) ยังคงอยู่ครบ ไม่ต้องแก้ (สร้างด้วย cycle status DRAFT อยู่แล้ว
  แต่ logic การกรองไม่ขึ้นกับ cycle status เลย จึงยัง cover ได้เหมือนเดิม)

### Wiring/plumbing tests

- `app/(dashboard)/billing/billingGenerateBar.spec.tsx` — ปรับให้ตรงกับ signature ใหม่ (ตัด `cycleStatus`
  parameter):
  - **Rule A'** (รวม Rule A/B เดิม) — `it('shows the generate bar whenever eligible rooms remain, regardless
    of cycle status')`: `shouldShowGenerateBar(1)` → `true` (ไม่ต้องส่ง cycle status อีกต่อไป เพราะไม่มีผลแล้ว)
  - **Rule B'** (เดิมคือ Rule C) — `it('hides the generate bar when there are no eligible rooms left')`:
    `shouldShowGenerateBar(0)` → `false`
  - ลบ Rule D/E เดิมทิ้ง (เคย assert ว่าซ่อนปุ่มตอน PUBLISHED/PAID — พฤติกรรมนี้ถูกยกเลิกแล้วตามงานนี้)
- ไม่ต้องเพิ่ม wiring test ใหม่ให้ `BillingPageClient.tsx` — เปลี่ยนแค่ argument ที่ส่งเข้า
  `shouldShowGenerateBar()` จุดเดียว ความเสี่ยงต่ำ, ครอบด้วย manual verify

## Verification

1. `pnpm exec vitest run` ผ่านทั้งหมด (รวม test ที่แก้ใน `invoiceBatchCreate.orchestrator.spec.ts` และ
   `billingGenerateBar.spec.tsx`)
2. `pnpm exec tsc --noEmit` ไม่มี error ใหม่
3. `pnpm exec eslint` ไฟล์ที่แก้ ไม่มี error ใหม่
4. Manual บน `pnpm dev`: สร้าง BillingCycle เลือกไม่ครบทุกห้อง → publish cycle → กลับไปหน้า billing เห็นปุ่ม
   "สร้าง Invoice" ยังโผล่อยู่สำหรับห้องที่เหลือ → เลือกห้องที่เหลือ กดสร้าง → invoice ห้องนั้นถูกเพิ่มเข้า
   cycle เดิม (ไม่ error, ไม่สร้าง cycle ใหม่) → cycle ยังคงเป็น PUBLISHED เหมือนเดิม (ไม่ถูกดันกลับ DRAFT) →
   ทำซ้ำกับ cycle ที่ mark paid ไปแล้ว (bulk mark paid ทุกห้อง) แล้วเพิ่มห้องที่ตกหล่นเข้าไป → invoice ใหม่ต้อง
   เป็น DRAFT (ยังไม่ได้จ่าย) แม้ cycle level จะเป็น PAID (ยังไม่ได้ทำ — pending manual verify)

## สรุปผลการ implement

ทำตามแผนทุกจุด เดินตาม TDD จริง (แก้ spec เดิมให้ assert พฤติกรรมใหม่ก่อน ยืนยัน red ก่อน implement):

1. **`invoiceBatchCreate.orchestrator.spec.ts`** — แทนที่ describe block `'cycle status guard'` (2 test เดิมที่
   assert ว่า throw `BillingCycleNotDraftError` ตอน PUBLISHED/PAID) ด้วย `'cycle status no longer blocks new
   invoice creation'` (2 test ใหม่ที่ assert ว่าไม่ throw และ `appendInvoicesToCycle` ถูกเรียก) — ยืนยัน red
   ก่อน (`AssertionError: promise rejected "BillingCycleNotDraftError..." instead of resolving`)
2. **`billingGenerateBar.spec.tsx`** — เขียน test ชั่วคราวด้วย signature เดิม (`shouldShowGenerateBar(2,
   'PUBLISHED')` ต้องเป็น `true`) เพื่อยืนยัน red ก่อน (`expected false to be true`) แล้วค่อย implement +
   ปรับ test file รอบสุดท้ายให้ตรงกับ signature ใหม่ (ตัด `cycleStatus` parameter ทิ้งทั้งหมด เหลือ 2 test:
   Rule A' "แสดงเมื่อมี eligible room" + Rule B' "ซ่อนเมื่อไม่มี eligible room")
3. `invoiceBatchCreate.orchestrator.ts` — ลบ guard `if (cycle.status !== 'DRAFT') throw
   BillingCycleNotDraftError()` และ import ที่ไม่ใช้แล้ว
4. `billingGenerateBar.ts` — ตัด parameter `cycleStatus` ทิ้ง เหลือ `shouldShowGenerateBar(eligibleRoomCount):
   boolean { return eligibleRoomCount > 0; }`
5. `BillingPageClient.tsx` — แก้ call site จุดเดียวให้ตรงกับ signature ใหม่
6. เพิ่มหมายเหตุ supersede ท้าย `docs/fix/billing/generate-bar-hidden-after-cycle-exists.md` ตามแผน

ไม่มีจุดไหนต้องปรับ design จากแผนเดิมระหว่าง implement — ทุกอย่างตรงตามที่ trace ไว้ตั้งแต่ต้น

### ผลการรัน Quality Gates

- `pnpm exec vitest run` — 147 test files / 786 tests ผ่านทั้งหมด (786 = 789 เดิม − 2 test cycle-status-guard
  เดิม + 2 test ใหม่ − 3 test billingGenerateBar เดิม (Rule A/B/D/E ถูกรวม/ตัดเหลือ Rule A'/B') + ... สุทธิ
  ลดลง 3 เพราะ billingGenerateBar จาก 5 test เหลือ 2 test)
- `pnpm exec tsc --noEmit` — ไม่มี type error ใหม่ (27 error เดิมเป็น baseline เดิมทั้งหมด ไม่มีรายการไหนพาดพิง
  ถึงไฟล์ที่แก้ในงานนี้)
- `pnpm exec eslint` (ไฟล์ที่แก้ทั้งหมด) — 0 error, 1 warning เดิม (`react-hooks/exhaustive-deps` ที่
  `previewRoom` — pre-existing ไม่ใช่ regression)

### ยังไม่ได้ทำ

Manual verification (ข้อ 4 ใน Verification) — ยังไม่ได้ทดสอบจริงบน `pnpm dev` ว่า flow เพิ่มห้องที่ตกหล่นเข้า
cycle ที่ publish/paid แล้วทำงานถูกต้องแบบ end-to-end
