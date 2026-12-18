# ยอดชำระของบิลปัดลงเป็นบาทเต็มเสมอ (floor) แทนการปัดไปบาทที่ใกล้ที่สุด

> **สถานะ:** ✅ Implemented (branch `fix/floor-invoice-total`, 2 พ.ย. 2569) — ยังไม่ commit รอ user review

## บริบท/ปัญหา

ตอนนี้ยอดชำระ (`Invoice.grandTotal`) = ผลรวมรายการ แล้ว**ปัดไปบาทที่ใกล้ที่สุด** (`Math.round`) — ผู้เช่าอาจจ่ายมากกว่าผลรวมรายการได้ถึง 0.50 บาท
(5,218.50 → 5,219) กติกาใหม่: **ปัดลงเป็นบาทเต็มเสมอ** ยอดชำระไม่เกินผลรวมรายการ (6,543.82 → 6,543, 5,218.38 → 5,218)

**จุดที่ปัดยอดชำระ (ทั้ง 3 จุดใช้ `roundMoney(sum, 0)` จาก `server/share/libs/money.ts:5-8` = `Math.round`):**

| ไฟล์:บรรทัด | เมื่อไร |
|---|---|
| `server/billing/domain/services/billingCalculation.service.ts:155` | สร้างบิล / preview / ตรวจบิลร่างที่ข้อมูลเก่า (ทุก path ที่คำนวณบิลจากต้นทางใช้ service นี้) |
| `server/billing/infrastructure/prisma/invoice.prisma.repository.ts:262` | หลังแก้บิล (Edit Invoice → `reviseItems`) |
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts:494` | `updateBillingCycle` (ไม่มีที่เรียกแล้ว — AL-09 แต่แก้ให้ตรงกันกันถูกเอากลับมาใช้) |

**ไม่ต้องแก้:** ยอดรวมรอบ (`BillingCycle.totalAmount` — `billingCycle.prisma.repository.ts:111,177,232,501`, `invoice.prisma.repository.ts:147,269`)
เป็นผลรวมของ `grandTotal` ที่เป็นบาทเต็มอยู่แล้ว `roundMoney(…, 0)` แค่กันเศษ float — คงไว้

**หน้าเว็บ:** แถว "ปัดเศษ" บนใบแจ้งหนี้ = `grandTotal − Σ รายการ` (`app/(dashboard)/(protected)/billing/components/tenantInvoiceView.ts:92`)
แสดงเมื่อไม่เป็น 0 (`TenantInvoice.tsx:120`) — ไม่ต้องแก้ logic หลังเปลี่ยนจะติดลบเสมอ (`-0.82`) หรือไม่แสดงเมื่อยอดลงตัว
ข้อความท้ายใบ `TenantInvoice.tsx:157` "ยอดรวมปัดเป็นจำนวนเต็มบาท" ต้องแก้ · BR doc `docs/business-rules.md:169` ต้องแก้

**กับดัก float:** `Math.floor` ตรงๆ บนผลรวม float ผิดได้ — `0.1 + 0.57 + 0.33` = `0.9999999999999999` → floor = 0 (ควรเป็น 1)
รายการเก็บ 2 ตำแหน่ง (Decimal) จึงต้องปัดผลรวมเป็น 2 ตำแหน่งก่อนแล้วค่อย floor

## แนวทางแก้ไข

### Shared — `server/share/libs/money.ts`

```ts
// ยอดชำระของบิล: ปัดลงเป็นบาทเต็มเสมอ (ไม่เกินผลรวมรายการ) — ปัด 2 ตำแหน่งก่อนกันเศษ float (0.1 + 0.57 + 0.33 = 0.99999…)
export function floorBaht(value: number): number {
    return Math.floor(roundMoney(value, 2));
}
```

ยอดติดลบ (ส่วนลดเกินยอดบิล — เกิดยาก) ปัดลงตาม `Math.floor` (−10.50 → −11) ผู้เช่าไม่จ่ายเกินผลรวมรายการเช่นกัน

### Backend — billing

- `billingCalculation.service.ts:155` → `floorBaht(items.reduce(...))` (อัปเดต comment)
- `invoice.prisma.repository.ts:262` → `floorBaht(itemsSum._sum.amount?.toNumber() ?? 0)`
- `billingCycle.prisma.repository.ts:494` → `floorBaht(...)`

### Frontend

- `TenantInvoice.tsx:157` → "… · ยอดรวมปัดลงเป็นจำนวนเต็มบาท"
- แถว "ปัดเศษ" คงเดิม (แสดง `-0.82`)

### Docs

- `docs/business-rules.md:169` → "**ปัดลงเป็นจำนวนเต็มบาทครั้งเดียวที่ยอดรวม** (ยอดชำระไม่เกินผลรวมรายการ — `floorBaht`)"
- `docs/fix/billing/whole-number-invoice-rounding.md` → หมายเหตุท้ายสถานะว่าวิธีปัดเปลี่ยนเป็นปัดลงแล้ว ชี้มาที่เอกสารนี้

### บิลที่มีอยู่แล้ว (ไม่ backfill)

- **บิลที่เผยแพร่/ชำระแล้ว:** ยอดเดิมไม่เปลี่ยน (ไม่มี migration) — เปลี่ยนเฉพาะเมื่อแก้ผ่าน Edit Invoice (คำนวณใหม่ด้วยการปัดลง)
- **บิลร่าง:** ตัวตรวจบิลร่างที่ข้อมูลเก่า (`invoiceStaleDraft.service.ts:20`) เทียบ `grandTotal` กับยอดที่คำนวณใหม่ — บิลร่างที่ปัดขึ้นไว้
  (เช่น 6,544) จะขึ้นแถบ "สร้างบิลร่างใหม่" แล้วได้ยอดปัดลง เป็นพฤติกรรมที่ต้องการ ไม่ต้องแก้

## Tests

### Business rule tests

**Rule A — ปัดลงเป็นบาทเต็มเสมอ** (`server/share/libs/money.spec.ts` `floorBaht`)
- `it('rounds 6,543.82 down to 6,543')`
- `it('rounds 5,218.38 down to 5,218')`
- `it('rounds .50 and .99 down, never up')` (5,218.50 → 5,218, 0.99 → 0)
- `it('keeps an exact whole total unchanged')` (6,543.00 → 6,543)
- `it('does not lose a baht to float noise — 0.1 + 0.57 + 0.33 is 1')`
- `it('rounds a negative total down too (-10.50 → -11)')`

**Rule B — ยอดชำระตอนสร้างบิลไม่เกินผลรวมรายการ** (`billingCalculation.service.spec.ts` — แทน test เดิมที่ปัดขึ้น)
- `it('floors grandTotal — 6,543.82 of items is a 6,543 bill')`
- `it('floors grandTotal — 5,218.38 of items is a 5,218 bill')`
- `it('floors a .5 fraction instead of rounding it up')` (เดิม 5,000.5 → 5,001 เปลี่ยนเป็น 5,000)
- `it('floors after a discount — 4,876.55 is a 4,876 bill')` (เดิม → 4,877)
- `it('keeps an exact whole total unchanged')`
- (คงเดิม) `it('keeps item-level amounts at their original precision …')`

**Rule C — แก้บิลแล้วยอดชำระปัดลงเหมือนกัน** (`invoice.prisma.repository.spec.ts`)
- `it('Rule D: floors grandTotal after revising items — 6,543.82 becomes 6,543')` (ใช้ 6,543.82 แทน 5,218.38 เพราะ .38 ปัดไปใกล้สุดก็ได้ 5,218
  เหมือนกัน test จึงไม่แยกกติกาเก่า/ใหม่)

**Rule D — ใบแจ้งหนี้ผู้เช่าแสดงส่วนที่ปัดลง** (`tenantInvoiceView.spec.ts`, `TenantInvoice.spec.tsx`)
- `it('shows rounding -0.82 for a 6,543.82 bill paid as 6,543')`
- (เดิม) `it('adds a rounding line of grandTotal minus active items: 5,218.38 → -0.38')`
- `it('rounds down a bill that used to round up: 4,222.58 → 4,222, rounding -0.58')` (แทน test เดิมที่ปัดขึ้น +0.42)
- `it('shows no rounding line when the items add up to whole baht')`
- `it('explains in the footer that the total is rounded down to whole baht')`

### Wiring/plumbing tests

- `billingCycle.updateBillingCycle.spec.ts`: `grandTotal` ปัดลง (6,543.82 → 6,543)
- `invoiceStaleDraft.service.spec.ts`: บิลร่างที่ปัดขึ้นไว้ (6,544) เทียบกับยอดใหม่ (6,543) → นับเป็นข้อมูลเก่า
- spec เดิมที่คาดว่าปัดขึ้น ปรับตามกติกาใหม่ (ไม่ลบ test)

## ผลข้างเคียงที่เจอระหว่าง implement

`pnpm test:int` พบว่า `server/billing/infrastructure/prisma/draftFreshFromSource.int-spec.ts` fail 6 ข้อ**บน develop อยู่แล้ว** (ไม่เกี่ยวกับการปัดเศษ)
— มาจาก `docs/fix/billing/record-and-bill-after-cutoff.md` (`fc0a6c5`): test ออกบิลเดือน ต.ค. 2032 (เดือนอนาคตไกลตาม convention ของ int test)
ด้วยตัดรอบวันที่ 1 กติกาเดิมดูแค่ "วันนี้ ≥ 1" จึงผ่านเสมอ กติกาใหม่ปฏิเสธเดือนอนาคตถูกต้องแล้ว — แก้ที่ test: ตั้ง "วันนี้" (เฉพาะ `Date`
timer จริง) เป็น 5 พ.ย. 2032 ทั้งไฟล์ ไม่แก้โค้ด

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`
- `pnpm test:e2e` (ใบแจ้งหนี้/บิล) — warm `pnpm dev` ก่อน
- Manual: บิลที่ผลรวมรายการ 6,543.82 → ยอดชำระ 6,543.00, แถว "ปัดเศษ -0.82", QR พร้อมเพย์ 6,543.00; บิลยอดลงตัวไม่มีแถวปัดเศษ
