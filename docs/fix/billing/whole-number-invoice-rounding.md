# Fix: ยอดรวมใบแจ้งหนี้ (grandTotal/totalAmount) ต้องปัดเป็นจำนวนเต็มตอนจบเท่านั้น ไม่ปัด 2 ตำแหน่งระหว่างทาง

> **สถานะ:** ✅ **Implemented** — ตาม TDD (เขียน spec ก่อน confirm red แล้วค่อยแก้โค้ดให้ผ่าน) ตามแผนเดิมทุกจุด
> ไม่มีการปรับดีไซน์ระหว่างทาง — สรุปผลทดสอบอยู่ท้ายเอกสาร (หัวข้อ "สรุปผลการ implement")
>
> **อัปเดต 2 พ.ย. 2569:** วิธีปัดยอดรวมเปลี่ยนจากปัดไปบาทที่ใกล้ที่สุด (`roundMoney(…, 0)`) เป็น**ปัดลงเสมอ** (`floorBaht`) —
> ดู `docs/fix/billing/floor-invoice-total.md` (กติกา "ปัดครั้งเดียวที่ยอดรวม" ของเอกสารนี้ยังใช้อยู่)

## บริบท/ปัญหา

ผู้ใช้กำหนด business rule ใหม่สำหรับการคำนวณเงินทั้งระบบ:

1. **Intermediate calculations** (หน่วยมิเตอร์, ราคาต่อหน่วย, ส่วนลด, prorated amount ฯลฯ) ต้องคำนวณด้วยความละเอียด
   **2 ตำแหน่งทศนิยม** เพื่อกันความคลาดเคลื่อนสะสม
2. **Final rounding** เป็นจำนวนเต็ม (0 ทศนิยม) เกิดขึ้น**ครั้งเดียวตอนจบ**เมื่อสร้างยอดรวมใบแจ้งหนี้สุดท้ายเท่านั้น

### Trace สถานะปัจจุบันจากโค้ดจริง

**จุดที่ทำถูกอยู่แล้ว (ไม่ต้องแก้):** ยอดต่อรายการมิเตอร์ (`MeterReading.totalAmount`) คำนวณและปัด 2 ตำแหน่งที่จุดเดียว
ตั้งแต่ต้นทาง — `server/meter/domain/entities/meterRecord.entity.ts:104` และ
`server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts:61`:
`Math.round((currReading - prevReading) * unitPrice * 100) / 100` — ตรงกับกติกาข้อ 1 อยู่แล้ว

**จุดที่ผิดกติกา — ยอดรวมสุดท้ายปัดแค่ 2 ตำแหน่ง ไม่ใช่จำนวนเต็ม:**

| ไฟล์ | บรรทัด | ตัวแปร | โค้ดปัจจุบัน |
|---|---|---|---|
| `server/billing/domain/services/billingCalculation.service.ts` | 150 | `grandTotal` (ตอน generate ครั้งแรก) | `Math.round(sum * 100) / 100` |
| `server/billing/infrastructure/prisma/invoice.prisma.repository.ts` | 239 | `grandTotal` (หลัง Edit Invoice revise) | `Math.round(sum * 100) / 100` |
| `server/billing/infrastructure/prisma/invoice.prisma.repository.ts` | 245 | `BillingCycle.totalAmount` (sum invoice หลัง revise) | `Math.round(sum * 100) / 100` |
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` | 237 | `totalAmount` (persistGeneration) | `Math.round(sum * 100) / 100` |
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` | 309 | `totalAmount` (appendInvoicesToCycle) | `Math.round(sum * 100) / 100` |
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` | 563 | `grandTotal` (updateBillingCycle, meter revise path) | `Math.round(sum * 100) / 100` |
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` | 570 | `totalAmount` (updateBillingCycle) | `Math.round(sum * 100) / 100` |

**จุดที่ไม่ใช่ "การคำนวณ" แต่เป็น input ของผู้ใช้ตรงๆ — ปัดไม่สม่ำเสมอ:** `adjustment`/`specialCharge`/
`commonExpense`/`roomSubscription` เป็นค่าที่ผู้ใช้กรอกเองแล้วรวมเข้า `grandTotal` ตรงๆ ไม่ผ่านการคำนวณใดๆ
(`billingCalculation.service.ts:104-148`) วันนี้:

- `commonExpenseCreate/Update.action.ts`, `roomSubscriptionCreate/Update.action.ts` (4 ไฟล์) ปัด
  `command.amount` เป็น **4 ตำแหน่งทศนิยม** (`Math.round(x * 10000) / 10000`)
- `adjustmentCreate/Update.action.ts`, `specialChargeCreate/Update.action.ts` (4 ไฟล์) **ไม่ปัดเลย** —
  ส่ง `command.amount` ตรงจาก zod เข้า entity เลย

### การตัดสินใจร่วมกับผู้ใช้ (ยืนยันแล้วก่อนเขียนแผนนี้)

1. เฉพาะ **ยอดรวมสุดท้าย** (`Invoice.grandTotal`, `BillingCycle.totalAmount`) ปัดเป็นจำนวนเต็ม — รายการย่อยแต่ละ
   บรรทัด (ค่าเช่า, ค่ามิเตอร์, ส่วนลด, ค่าธรรมเนียม ฯลฯ) **ยังคงแสดง/เก็บที่ 2 ทศนิยมเหมือนเดิม** ยอมรับว่าผลรวมของ
   รายการย่อยกับยอดรวมที่แสดงอาจต่างกันได้ไม่กี่สตางค์ (พฤติกรรมมาตรฐานของการปัดยอดรวมครั้งเดียวตอนจบ)
2. Input ของ `adjustment`/`specialCharge`/`roomSubscription`/`commonExpense` ปรับให้ปัด **2 ทศนิยม** ให้ตรงกัน
   ทั้งหมด (จากที่ 2 domain ปัด 4 ตำแหน่งอยู่ และอีก 2 domain ไม่ปัดเลย)
3. กติกาใหม่นี้ใช้กับ**ใบแจ้งหนี้ที่ generate ใหม่/แก้ไขใหม่เท่านั้น** — ไม่ backfill ใบแจ้งหนี้เดิมที่มีอยู่แล้ว
   (ไม่ว่าสถานะใด) กันความเสี่ยงเปลี่ยนยอดที่อาจแสดงให้ผู้เช่าเห็น/จ่ายไปแล้ว

## แนวทางแก้ไข

### 1. เพิ่ม shared helper รวมจุด rounding เดียว — `server/share/libs/money.ts`

วันนี้ `Math.round(x * 100) / 100` ถูก copy อยู่ 9 จุดกระจายทั่ว billing/meter domain (ตารางด้านบน + meter entity/
orchestrator) — การเปลี่ยนกติกาครั้งนี้เป็นโอกาสรวมเป็น helper เดียวที่ test ได้อิสระ ไม่ต้องพึ่ง DB/mock อะไรเลย
กันไม่ให้มีจุดไหน "ลืมปัด" หรือปัดผิดหลักอีกในอนาคต:

```ts
// server/share/libs/money.ts
/**
 * ปัดจำนวนเงินไปที่จำนวนตำแหน่งทศนิยมที่ระบุ — จุดเดียวที่ทั้งระบบใช้ปัดเงิน (ห้าม Math.round(x*100)/100
 * กระจายอยู่ที่อื่นอีก) decimals: 0 = ปัดเป็นจำนวนเต็ม (ยอดรวมสุดท้าย), 2 = ปัด 2 ตำแหน่ง (ค่าที่คำนวณระหว่างทาง)
 */
export function roundMoney(value: number, decimals: number): number {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
}
```

### 2. Final rounding — เปลี่ยนจาก `roundMoney(x, 2)` เป็น `roundMoney(x, 0)` ที่ 7 จุดตามตาราง

`billingCalculation.service.ts:150`, `invoice.prisma.repository.ts:239,245`,
`billingCycle.prisma.repository.ts:237,309,563,570` — แทนที่ `Math.round(sum * 100) / 100` ด้วย
`roundMoney(sum, 0)` ทุกจุด (import จาก `@/server/share/libs/money`)

### 3. Intermediate rounding — คงที่ 2 ตำแหน่งแต่เปลี่ยนไปใช้ helper กลาง (ไม่เปลี่ยนพฤติกรรม)

`meterRecord.entity.ts:104`, `meterRecordCreate.orchestrator.ts:61` — แทนที่ `Math.round(x * 100) / 100` ด้วย
`roundMoney(x, 2)` (ค่าที่ได้เหมือนเดิมทุกกรณี แค่รวมจุด rounding เป็นที่เดียว)

### 4. Input normalization — ทำให้ 4 domain ปัด 2 ตำแหน่งเหมือนกันหมด

- `commonExpenseCreate/Update.action.ts`, `roomSubscriptionCreate/Update.action.ts` (4 ไฟล์): เปลี่ยน
  `Math.round(command.amount * 10000) / 10000` → `roundMoney(command.amount, 2)`
- `adjustmentCreate/Update.action.ts`, `specialChargeCreate/Update.action.ts` (4 ไฟล์): เพิ่ม
  `const amount = roundMoney(command.amount, 2);` ก่อน `.parseAsync(...)` แล้วส่ง `amount` เข้าไปแทน
  `command.amount` ตรงๆ (pattern เดียวกับ `commonExpenseCreate.action.ts` ที่มีอยู่แล้ว)

ไม่ต้องแก้ Prisma schema (ทุกคอลัมน์เป็น `Decimal(12,2)` อยู่แล้ว รองรับทั้งค่าที่มีทศนิยมและจำนวนเต็ม) และไม่ต้อง
แก้ interface/DTO ใดๆ เพราะ type ของทุกฟิลด์ยังเป็น `number` เหมือนเดิม

## Tests

### Business rule tests (ต้องเขียน/ผ่านก่อนกลุ่มอื่น)

**Rule A — `roundMoney()` ต้องปัดถูกต้องทั้ง 2 โหมด (0 และ 2 ทศนิยม) รวมถึงค่าติดลบ (ส่วนลด)**

`server/share/libs/money.spec.ts` (ใหม่):

- `it('rounds to 2 decimal places when decimals=2')` — `roundMoney(45.666, 2)` → `45.67`
- `it('rounds to a whole number when decimals=0')` — `roundMoney(5123.456, 0)` → `5123`
- `it('rounds negative values correctly (discounts)')` — `roundMoney(-45.666, 2)` → `-45.67`,
  `roundMoney(-5123.5, 0)` → `-5123`
- `it('does not alter a value that already has the target precision')` — `roundMoney(100, 0)` → `100`,
  `roundMoney(45.50, 2)` → `45.5`
- `it('rounds a .5 tie up to the next whole number (documents existing Math.round tie-break behavior)')` —
  `roundMoney(2.5, 0)` → `3` (ล็อกพฤติกรรมเดิมของ `Math.round` ไว้ตรงๆ ไม่ให้เปลี่ยนโดยไม่ตั้งใจถ้ามีคนแก้
  implementation ในอนาคต)

**Rule B — `BillingCalculationService.calculate()` ต้องปัด `grandTotal` เป็นจำนวนเต็ม ไม่ใช่ 2 ทศนิยม**

`server/billing/domain/services/billingCalculation.service.spec.ts` (แก้ไฟล์เดิม — มี spec นี้อยู่แล้วแต่ต้องปรับ
ให้ตรงกติกาใหม่):

- **แก้เทสเดิม** `it('rounds grandTotal to 2 decimal places', ...)` (บรรทัด 54-61 เดิม) → เปลี่ยนชื่อเป็น
  `it('rounds grandTotal to the nearest whole number, not 2 decimal places')` และเปลี่ยน expectation จาก
  `5123.46` เป็น `5123` (5000 + 123.456 = 5123.456 → ปัดเป็นจำนวนเต็ม)
- `it('keeps item-level amounts at their original precision — only grandTotal is rounded to a whole number')`
  — ใช้ input เดียวกับเทสข้างบน ตรวจว่า `result[0].items.find(i => i.category === 'UTILITY')!.amount` ยังเป็น
  `123.456` เดิม (ไม่ถูกปัดที่ระดับ item)
- `it('rounds a grandTotal with a .5 fraction up to the next whole number')` — สร้าง input ที่ sum ได้ `x.5`
  พอดี (เช่น baseRent 5000 + meterReading 0.5) ตรวจว่า `grandTotal` เป็น `5001`
- `it('rounds correctly when DISCOUNT adjustments push the sum into fractional territory')` — เช่น baseRent
  5000, adjustment DISCOUNT amount 123.45 → sum 4876.55 → ตรวจว่า `grandTotal` เป็น `4877`

**Rule C — Input ของ adjustment/specialCharge/commonExpense/roomSubscription ต้องปัด 2 ตำแหน่งเหมือนกันหมด
ก่อนเข้า entity (ไม่ใช่ 4 ตำแหน่งหรือไม่ปัดเลยแบบวันนี้)**

ทดสอบระดับ action ตรงๆ ยาก (ผูกกับ `getRequestMeta`/`cookies`/Supabase) — ทดสอบผ่านการเรียก `roundMoney`
โดยตรงเพียงพอ (Rule A ครอบคลุมแล้ว) เพิ่มแค่ manual verification ในหัวข้อ Verification ด้านล่างสำหรับ 8 action
ไฟล์นี้แทน (เขียน unit test ให้ 8 action ไฟล์ที่ผูกกับ Next.js server context ไม่คุ้มค่าเทียบกับ manual check —
ตรงกับ Testing Strategy "เน้นคุณค่า" ในหัวข้อ Testing Strategy ของ CLAUDE.md)

### Wiring / plumbing tests

ไม่มีเพิ่มเติม — การเปลี่ยนแปลงในไฟล์ repository (`invoice.prisma.repository.ts`, `billingCycle.prisma.repository.ts`)
เป็นแค่เปลี่ยน factor ของ rounding ในบรรทัดเดิม ไม่เปลี่ยน signature/behavior อื่นใด และตาม convention ของโปรเจกต์
(ดู `adjustment.prisma.repository.spec.ts` เป็นตัวอย่าง) repository ที่ทำ integration test จริงจะทดสอบผ่าน DB จริง
ไม่ใช่ unit test แยกจุด rounding ภายใน — พึ่ง Rule A (unit test บริสุทธิ์ของ `roundMoney`) + Rule B (unit test ของ
`BillingCalculationService` ที่ใช้ helper เดียวกัน) + manual verification (ข้อ 2-3 ด้านล่าง) ครอบคลุมความถูกต้อง
เพียงพอแล้ว

## Verification

1. `pnpm lint`, `tsc --noEmit` (หรือ `pnpm build`), `pnpm test` — ต้องผ่านทั้งหมด ไม่มี error/warning ใหม่
2. Manual: generate billing cycle ใหม่ให้ห้องที่มีค่ามิเตอร์ + subscription + adjustment(discount) ที่รวมกันแล้ว
   ได้ทศนิยม (เช่น 4876.55) → ยืนยันว่า `Invoice.grandTotal` ที่บันทึกลง DB เป็นจำนวนเต็ม (4877) แต่รายการย่อย
   ในหน้า preview/print ยังแสดงทศนิยม 2 ตำแหน่งตามเดิม
3. Manual: บันทึก common expense/room subscription/adjustment/special charge ด้วยจำนวนเงินที่มีทศนิยมเกิน 2
   ตำแหน่ง (เช่น กรอก `123.456`) → ยืนยันว่าค่าที่บันทึกจริงถูกปัดเหลือ 2 ตำแหน่ง (`123.46`) ทั้ง 4 domain
   เหมือนกัน
4. Manual regression: เปิดใบแจ้งหนี้เก่าที่ generate ไว้ก่อนแก้ (มี `grandTotal` เป็นทศนิยมอยู่แล้ว) → ยืนยันว่า
   ยอดเดิมไม่เปลี่ยน (ไม่มี backfill ตามข้อตกลง)

## สรุปผลการ implement

ทำครบตาม TDD — เขียน `server/share/libs/money.spec.ts` (ใหม่ 5 เทส) และแก้ 1 เทสเดิม + เพิ่ม 3 เทสใหม่ใน
`server/billing/domain/services/billingCalculation.service.spec.ts` ก่อน รันแล้วยืนยัน red จริง (`money.spec.ts`
fail เพราะยังไม่มี `money.ts`, อีก 3 เทสใหม่ fail เพราะ implementation ยังปัด 2 ตำแหน่งอยู่) จากนั้นสร้าง
`roundMoney()` แล้วสลับทุกจุด `Math.round(x * 100) / 100` ที่กระจายอยู่ 9 จุดเดิมมาเรียก helper กลางนี้แทน — final
total 7 จุดเปลี่ยนเป็น `roundMoney(x, 0)`, meter calc 2 จุดเปลี่ยนเป็น `roundMoney(x, 2)` (พฤติกรรมเดิมทุกประการ
แค่รวมจุด), และเพิ่ม/แก้การปัด input เป็น `roundMoney(amount, 2)` ใน 8 action ไฟล์ (adjustment/specialCharge/
commonExpense/roomSubscription × create/update) รันซ้ำ — ผ่านครบทุกเทส

- `pnpm vitest run server/share/libs/money.spec.ts server/billing/domain/services/billingCalculation.service.spec.ts`
  → **21/21 ผ่าน**
- `pnpm vitest run` (ทั้งโปรเจกต์) → **910 tests / 170 test files ผ่านทั้งหมด** (เพิ่มจาก 902/169 เดิม — +8 เทสใหม่)
- `tsc --noEmit` → ไม่มี error ใหม่จากไฟล์ที่แก้ในงานนี้เลย (ยืนยันด้วย `git status` ว่า error ที่เหลือทั้งหมดอยู่ใน
  ไฟล์ที่ session นี้ไม่ได้แตะเลย — เป็น baseline เดิมของ repo)
- `pnpm lint` (เฉพาะไฟล์ที่แก้) → มีแค่ 1 warning เดิม (`roomCount` unused param ใน
  `billingCalculation.service.ts` — มีอยู่ก่อนแก้แล้ว ไม่เกี่ยวกับงานนี้) ไม่มี error ใหม่

**ไฟล์ที่แก้/เพิ่มทั้งหมด:**

ใหม่: `server/share/libs/money.ts` (+ `.spec.ts`)

แก้ (final rounding → whole number):
`server/billing/domain/services/billingCalculation.service.ts` (+ `.spec.ts`),
`server/billing/infrastructure/prisma/invoice.prisma.repository.ts`,
`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts`

แก้ (intermediate rounding → ใช้ helper กลาง ไม่เปลี่ยนพฤติกรรม):
`server/meter/domain/entities/meterRecord.entity.ts`,
`server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`

แก้ (input normalization → 2 ทศนิยมเหมือนกันทั้ง 4 domain):
`server/billing/infrastructure/actions/{adjustment,specialCharge,commonExpense,roomSubscription}{Create,Update}.action.ts`
(8 ไฟล์)

**ยังไม่ได้ทำ:** manual verification จริงในเบราว์เซอร์ (ข้อ 2-4 ใน Verification ด้านบน) — ยังไม่ได้รันเพื่อยืนยัน
end-to-end
