# Feature: คิดราคา/ระยะเวลาเมื่ออัปเกรด-ต่ออายุ-ลดระดับแผน (Plan Change Pricing)

> **สถานะ:** ✅ **Implemented (backend + frontend, TDD)** — ทุก layer ตามแผนนี้ทำแล้ว spec เขียนก่อน confirm red แล้วค่อยเขียน
> implementation `pnpm test` 294 files / 1602 tests ผ่าน, `pnpm lint` 0 errors — **ยัง `tsc --noEmit`/`pnpm build` ไม่ผ่านสนิทจนกว่า
> user จะรัน migration + `make prisma-generate`** (error ที่เหลือทั้งหมดอยู่ที่ `tenant.prisma.repository.ts` เพราะอ้างถึง column
> `kind`/`creditAmount`/`fromPlanId`/`fromPeriodEnd`/`fromPlan` ที่ Prisma client ยังไม่รู้จัก) ยังไม่เคยรันกับ DB จริง — ยังไม่ commit
> (แทนที่ Rule N เดิมของ `plan-purchase-admin-confirmation.md` ที่ให้ต่ออายุแผนปัจจุบันได้ "ทุกเมื่อ" ด้วยหน้าต่างต่ออายุ 7 วันแทน)
>
> ต่อจาก `docs/feature/tenant/plan-purchase-admin-confirmation.md` (branch เดียวกัน `feature/biilling/super-admin-confirmation`)

## ✅ คำตอบจาก user (2026-09-27) — ใช้ค่าแนะนำทั้งหมด

1. หน้าต่างต่ออายุ = **7 วัน**
2. ปัดเศษ credit ลงเป็นบาทเต็ม = **ใช่**
3. ห้ามลดระดับแผนจนกว่ารอบที่จ่ายไว้จะสิ้นสุด = **ใช่**

## บริบท/ปัญหา (trace จากโค้ดจริง)

- **วันที่ซื้อใหม่ถูกต่อท้ายวันสิ้นสุดเดิมเสมอ ไม่สนว่าแผนเปลี่ยนไหม** — `approvePlanPurchase`
  (`server/tenant/infrastructure/prisma/tenant.prisma.repository.ts`) เรียก `computeNextPeriodEnd`
  (`server/tenant/domain/services/planPeriod.service.ts`) ต่อท้าย `currentPeriodEnd` เดิม แล้ว set `planId` เป็นแผนใหม่ทันที
  ผลคือเกิดช่องโหว่รายได้ข้ามแผน:
  ซื้อ Basic ฿100 (30 วัน) แล้วซื้อ Starter ฿200 ต่อทันที → ได้ Starter ~60 วันในราคา ฿300 (ราคาจริง ฿400)
  และยิ่งสะสม Basic ไว้หลายรอบก่อนกดอัปเกรดครั้งเดียว ส่วนต่างยิ่งมาก
- **ซื้อแผนที่ถูกกว่า (downgrade) ได้ทันที** — `TenantPlanPurchaseOrchestrator` เช็คแค่ว่าแผนมีอยู่/ซื้อได้/ไม่มีรายการรอตรวจสอบ ไม่เทียบกับแผนปัจจุบันเลย
  ผลคือวันที่ลูกค้าจ่ายไว้กับแผนแพงถูกแปลงเป็นวันของแผนถูก (ลูกค้าเสียเปรียบ) และ limit ห้องถูกตรวจแค่ตอน "สร้างห้อง"
  (`TenantRoomLimitCheckOrchestrator`) ลูกค้าจึงมีห้องเกิน limit ของแผนใหม่แต่เพิ่มไม่ได้ ซึ่งสับสน (การตัด "รองรับ downgrade" ออกจาก scope ตอนแรกทำให้ไม่ได้ *สร้าง*
  ฟีเจอร์นี้ แต่ไม่ได้ *ห้าม*)
- **admin ไม่เห็นบริบท** — แถวรอตรวจสอบไม่บอกว่าเป็นการซื้อใหม่/ต่ออายุ/อัปเกรด แผนเดิมคืออะไร สิ้นสุดเมื่อไร จึงตรวจความถูกต้องของยอดโอนยาก
- ตอนนี้ยอดที่บันทึก (`amount`) = ราคาแผนเต็มเสมอ (`plan.price`) — จะเปลี่ยนเป็น "ยอดที่ต้องโอนจริงหลังหักส่วนลด"

## กติกาธุรกิจ (สูตร)

นิยาม: `r = price ÷ billingPeriodDays` (ราคาต่อวัน), `remainingDays = floor((currentPeriodEnd − now) ÷ 1 วัน)` เฉพาะตอน effective status = `ACTIVE`
และยังไม่เลยวันสิ้นสุด (ช่วงผ่อนผัน `PAST_DUE` ถือว่าเหลือ 0 วัน — วันผ่อนผันไม่ใช่วันที่จ่ายไว้)

จำแนกชนิดของการซื้อ (`kind`) จากแผนปัจจุบัน + สถานะ + แผนปลายทาง:

| สถานการณ์ | kind | ยอดที่ต้องโอน | วันสิ้นสุดใหม่ |
|---|---|---|---|
| ไม่มีเวลาที่จ่ายไว้เหลือ (ทดลองใช้/หมดอายุ/ยกเลิก/ผ่อนผัน) และซื้อแผนใดๆ ที่ไม่ใช่แผนเดิมที่ยังอยู่ในช่วงผ่อนผัน | `NEW` | ราคาเต็ม | วันที่อนุมัติ + `billingPeriodDays` |
| แผนเดิม (ACTIVE หรือ PAST_DUE) และเหลือ ≤ **N วัน** (Q1) หรือเลยวันสิ้นสุดแล้ว | `RENEWAL` | ราคาเต็ม | ต่อท้ายวันสิ้นสุดเดิม (กติกา grace เดิมของ `computeNextPeriodEnd`) |
| แผนเดิม แต่เหลือ > N วัน | — (ปฏิเสธ `PlanRenewalTooEarlyError`) | — | บอกวันที่ที่ต่ออายุได้ |
| แผนอื่นที่ราคา/วัน **สูงกว่า** ขณะยังมีเวลาเหลือ | `UPGRADE` | `ราคาใหม่ − credit` โดย `credit = floor(remainingDays × r_เดิม)` (ปัดลงเป็นบาทเต็ม ถ้า Q2=ใช่) | วันที่อนุมัติ + `billingPeriodDays` ของแผนใหม่ (วันเดิมที่เหลือ **ไม่ต่อท้าย** เพราะถูกหักเป็น credit ไปแล้ว) |
| แผนอื่นที่ราคา/วัน **ต่ำกว่า** ขณะยังมีเวลาเหลือ | — (ปฏิเสธ `PlanDowngradeNotAllowedError` ถ้า Q3=ใช่) | — | ทำได้หลังรอบปัจจุบันสิ้นสุด (กลายเป็น `NEW`) |

ตัวอย่าง (Basic ฿100/30 วัน → r ≈ 3.33, Starter ฿200/30 วัน):

| ตอนนี้ | ซื้อ | credit | โอน | ได้ |
|---|---|---|---|---|
| Basic เหลือ 10 วัน | Starter | ฿33 | ฿167 | Starter 30 วันนับจากวันอนุมัติ |
| Basic เหลือ 30 วัน (เพิ่งซื้อ) | Starter | ฿100 | ฿100 | Starter 30 วัน (จ่ายรวม ฿200 = ราคา Starter 30 วันพอดี → ไม่มีช่องโหว่) |
| Basic เหลือ 5 วัน | Basic | — | ฿100 | +30 วันต่อท้ายเดิม |
| Basic เหลือ 20 วัน | Basic | — | — | ปฏิเสธ "ต่ออายุได้เมื่อเหลือ ≤ 7 วัน (เปิดวันที่ …)" |
| Starter เหลือ 20 วัน | Basic | — | — | ปฏิเสธ "ลดระดับแผนได้หลังสิ้นสุดรอบปัจจุบัน" |
| หมดอายุ/ทดลองใช้ | แผนใดๆ | — | ราคาเต็ม | 30 วันนับจากวันอนุมัติ |

**ข้อจำกัดที่กัน edge case ยอดโอน = 0:** การจำกัดหน้าต่างต่ออายุ (Q1) ทำให้วันที่จ่ายไว้เหลือได้ไม่เกิน ≈ N + 30 วัน จึงหัก credit แล้วยอดยังเป็นบวกสำหรับแผนที่แพงกว่าจริง (ที่ N=7:
เหลือสูงสุด ≈ 37 วัน → credit ≤ ~1.23 เท่าของราคาแผนเดิม) — เผื่อไว้ในโค้ดด้วย: ถ้าคำนวณแล้วยอด ≤ 0 ให้ปฏิเสธ (`PlanChangeNotPayableError`) แทนที่จะปล่อยผ่านโดยไม่ต้องแนบสลิป

## แนวทางแก้ไข

### Schema (migration ใหม่ — user รันเอง)

```prisma
enum PlanPurchaseKind {
  NEW
  RENEWAL
  UPGRADE

  @@schema("tenant")
}

model TenantPlanPurchase {
  // ...field เดิมทั้งหมด (amount = ยอดที่ต้องโอนจริงหลังหัก credit)
  kind          PlanPurchaseKind @default(NEW)
  creditAmount  Decimal          @default(0) @db.Decimal(10, 2) // ส่วนลดจากวันที่เหลือของแผนเดิม (เฉพาะ UPGRADE)
  fromPlanId    String?          // แผนที่ tenant ใช้อยู่ตอน submit (snapshot)
  fromPeriodEnd DateTime?        // วันสิ้นสุดรอบเดิมตอน submit (snapshot)
}
```

แถวเดิม → `kind = NEW`, `creditAmount = 0` (ค่า default) — **รายการที่ค้าง PENDING ตอน deploy จะถูกตีความเป็น `NEW` (นับวันใหม่จากวันอนุมัติ ไม่ต่อท้าย)** จึงควรเคลียร์คิวรอตรวจสอบให้หมดก่อน deploy

### Backend (`server/tenant`)

1. **Domain service ใหม่ `domain/services/planChangePricing.service.ts` (pure function, ไม่ผูก DB)** — รับ
   `{current: {planId, price, periodDays, effectiveStatus, currentPeriodEnd} | null, target: {planId, price, periodDays}, now, renewalWindowDays, roundCreditDown}`
   คืน `{kind, amountDue, creditAmount, remainingDays, newPeriodDays}` หรือ throw error ตามตาราง — เป็นที่เดียวที่มีสูตร (ทดสอบง่าย ไม่ต้อง mock)
2. **Errors ใหม่** (`tenant.error.ts` + messages `messages/key|locales/th/error/tenant.ts`): `PlanRenewalTooEarlyError` (400, พร้อมวันที่เปิดให้ต่ออายุ),
   `PlanDowngradeNotAllowedError` (400), `PlanChangeNotPayableError` (400)
3. **`TenantPlanPurchaseOrchestrator` (submit)** — โหลด summary ของ tenant + ราคาแผนปัจจุบัน (`findSummaryByWorkSpaceId`, `findPlanById`) แล้วเรียก pricing service:
   `amount` ที่บันทึก = `amountDue` (ไม่รับจาก client), บันทึก `kind`/`creditAmount`/`fromPlanId`/`fromPeriodEnd` ลงแถว
4. **`approvePlanPurchase` (repository)** — ใน transaction เดิม: `kind = RENEWAL` → `computeNextPeriodEnd` เหมือนเดิม (ต่อท้าย);
   `NEW`/`UPGRADE` → `now + billingPeriodDays` (ไม่ต่อท้าย); ถ้าแผนของ tenant ตอนอนุมัติไม่ตรงกับ `fromPlanId` ที่ snapshot ไว้ (เปลี่ยนไประหว่างรอ) →
   `PlanChangedSincePurchaseError` (409) ให้ admin ปฏิเสธรายการแทน
5. **Quote (อ่านอย่างเดียว):** use-case/action `tenantPlanQuote` (`getAuthorizedActionContext(traceId)` ไม่ใส่ permission เหมือน read อื่น) รับ `planId` คืน
   `{kind, price, creditAmount, amountDue, newPeriodDays, blockedReason?, opensAt?}` โดยเรียก pricing service ตัวเดียวกับ submit — UI แสดงยอดที่ตรงกับที่ server จะบันทึกเสมอ
6. **Admin list** (`tenant-plan-purchase-review-list`) คืน `kind`, `creditAmount`, `fromPlanName`, `fromPeriodEnd` เพิ่มในแต่ละแถว (ชื่อแผนเดิมได้จาก `fromPlanId`)

### Frontend

- `/settings/plan`: การ์ดแต่ละแผนขอ quote → ปุ่มสะท้อนสถานะ: ซื้อ/ต่ออายุ/อัปเกรด (แสดงยอดหลังหัก credit) หรือ disable พร้อมเหตุผล ("ต่ออายุได้เมื่อเหลือ ≤ 7 วัน (เปิดวันที่ …)",
  "ลดระดับแผนได้หลังสิ้นสุดรอบปัจจุบัน")
- `PurchasePlanDialog`: แสดงรายการคำนวณ (ราคาแผน − ส่วนลดจากวันที่เหลือ = ยอดที่ต้องโอน, วันที่เริ่ม/สิ้นสุดรอบใหม่) แทนข้อความอธิบายทั่วไปที่มีอยู่
- หน้า admin: แสดงชนิด (ซื้อใหม่/ต่ออายุ/อัปเกรด), "Basic (สิ้นสุด 12 ต.ค.) → Starter", ยอดที่ต้องโอน + ส่วนลด ทั้งในตารางและ dialog อนุมัติ

### ไม่ทำ (Non-goals)

คืนเงิน, ลดระดับแผนแบบตั้งเวลา (schedule downgrade ให้มีผลตอนสิ้นรอบอัตโนมัติ), เครดิตคงเหลือสะสมเป็นยอดคงค้าง, ส่วนลด/โปรโมชัน, เปลี่ยนความยาวรอบของแผน, payment gateway

## Tests

### Business rule tests (ออกแบบก่อน — pure function `planChangePricing.service.spec.ts` แบบ table-driven เป็นหลัก)

- **Rule A** — ไม่มีเวลาที่จ่ายไว้เหลือ (ทดลองใช้/หมดอายุ/ยกเลิก/พ้นช่วงผ่อนผัน) → `NEW` ราคาเต็ม, วันสิ้นสุดใหม่ = วันอนุมัติ + รอบของแผน
  → `it('charges the full price and starts a fresh period when no paid time is left')`
- **Rule B** — แผนเดิมภายในหน้าต่างต่ออายุ (เหลือ ≤ N วัน หรือหมดแล้ว/ผ่อนผัน) → `RENEWAL` ราคาเต็ม ต่อท้ายวันเดิมตามกติกา grace;
  เหลือมากกว่า N วัน → `PlanRenewalTooEarlyError` พร้อมวันที่เปิด → `it('only lets the same plan be renewed inside the renewal window')`
- **Rule C** — `UPGRADE`: `credit = floor(remainingDays × oldPrice/oldPeriod)`, `amountDue = newPrice − credit`; ตัวอย่างในตาราง (เหลือ 10 วัน → ฿167, เหลือ 30 วัน → ฿100);
  รอบใหม่นับจากวันอนุมัติ ไม่ต่อท้าย → `it('prices an upgrade as the new price minus the unused value of the old plan')`
- **Rule D** — ไม่มีช่องโหว่ข้ามแผน: ซื้อ Basic ฿100 แล้วอัปเกรด Starter ทันที จ่ายรวม ฿200 ได้ Starter 30 วัน (เท่ากับซื้อ Starter ตรงๆ)
  → `it('leaves no discount to gain by buying a cheap plan and upgrading right away')`
- **Rule E** — ลดระดับแผนขณะยังมีเวลาเหลือ → `PlanDowngradeNotAllowedError`; หลังสิ้นสุดรอบเป็น `NEW` ปกติ → `it('blocks a downgrade while paid time remains and allows it afterwards')`
- **Rule F** — เทียบแผนด้วยราคาต่อวัน (แผนรอบ 365 วันไม่ถูกเทียบด้วยราคารวมผิด) → `it('compares plans by daily rate, not by total price')`
- **Rule G** — `remainingDays` นับเป็นวันเต็ม (floor) และเป็น 0 ในช่วงผ่อนผัน; ปัด credit ลงเป็นบาทเต็มตาม Q2 → `it('counts whole remaining days and gives no credit for grace days')`
- **Rule H** — ยอดคำนวณที่ server เสมอ: client ส่ง `amount`/`kind` มาไม่มีผล และยอด ≤ 0 → `PlanChangeNotPayableError`
  → `it('ignores any amount or kind sent by the client')`, `it('refuses a change that would need no payment')`
- **Rule I** — approve ใช้ `kind` ที่ snapshot: `RENEWAL` ต่อท้าย, `NEW`/`UPGRADE` นับจากวันอนุมัติ ไม่พกวันเดิมไป; แผนของ tenant เปลี่ยนไปจาก `fromPlanId` ระหว่างรอ → ปฏิเสธ
  → `it('starts a fresh period on approval for NEW and UPGRADE and stacks only for RENEWAL')`, `it('refuses to approve when the tenant plan changed since submit')`
- **Rule J** — แถวเก็บ `kind`/`creditAmount`/`fromPlanId`/`fromPeriodEnd` และ audit metadata มีค่าเหล่านี้ (ตรวจสอบย้อนหลังได้ว่าคิดยอดจากอะไร)

### Wiring/plumbing tests

- submit orchestrator ดึง summary + ราคาแผนปัจจุบันแล้วส่งให้ pricing service; บันทึกค่าที่ได้ลง `createPendingPlanPurchase`
- `approvePlanPurchase` (repository): แยกสาขาตาม `kind`; claim แบบมีเงื่อนไข `PENDING` ยังทำงานเหมือนเดิม (2 admin กดพร้อมกัน)
- quote action ใช้ pricing service ตัวเดียวกับ submit (ยอดที่แสดง = ยอดที่บันทึก)
- Component: การ์ดแผนแสดงปุ่ม/ยอด/เหตุผลที่ disable ตาม quote; dialog แสดงรายการคำนวณ; หน้า admin แสดงชนิด + แผนเดิม → ใหม่ + ส่วนลด
- messages: error ใหม่ 3 ตัวมีข้อความภาษาไทย

## Implementation notes (ที่ต่างจาก/เพิ่มเติมจากแผนข้างบน)

- **`evaluatePlanChange()` คืน discriminated union แทนการ throw** — แผนเดิมเขียนว่า pure function "คืน ... หรือ throw error ตามตาราง"
  แต่ implement จริงให้คืน `{allowed:true, kind, amountDue, creditAmount, remainingDays, newPeriodDays}` หรือ
  `{allowed:false, reason:'RENEWAL_TOO_EARLY'|'DOWNGRADE_NOT_ALLOWED'|'NOT_PAYABLE', opensAt?}` แทน — เหตุผล: หน้า quote (อ่านอย่างเดียว)
  ต้องแสดงเหตุผล/วันที่เปิดให้ต่ออายุ **โดยไม่ throw** (throw แล้ว catch เพื่อดึงข้อมูลจาก error กลับมาทำได้แต่เยอะกว่า) ส่วน
  `TenantPlanPurchaseOrchestrator` (submit) เป็นคนแปลง `allowed:false` เป็น `PlanRenewalTooEarlyError`/`PlanDowngradeNotAllowedError`/
  `PlanChangeNotPayableError` เอง — พฤติกรรมที่ผู้ใช้เห็น (error code/ข้อความ) เหมือนแผนเดิมทุกประการ
- **ลำดับเช็ค `PLAN_CHANGED` ใน `approvePlanPurchase`** — อ่านแผนปัจจุบันของ tenant **ก่อน** claim แถวเป็น `APPROVED` (ไม่ใช่หลัง) เพื่อไม่ให้
  แถวค้างเป็น `APPROVED` ทั้งที่ไม่เคย activate tenant จริงถ้าเจอ mismatch — ถ้า mismatch คืน `'PLAN_CHANGED'` โดยไม่แตะแถวเลย (ยังเป็น
  `PENDING` ต่อไปให้ admin ปฏิเสธได้ตามปกติ)
- **`findPlanById` ไม่มี field `name`** ตรวจแล้วพบว่า `TenantPlanQuoteResult` จึงตัด `planName`/`price` ออก คืนแค่ `{planId, quote}` — หน้า
  `/settings/plan` มีชื่อ/ราคาแผนอยู่แล้วจาก `listPurchasablePlans()` ไม่ต้องคืนซ้ำ
- **หน้า `/settings/plan` ยิง `tenantPlanQuoteAction` แยกต่อแผน** (`Promise.all`) หลังได้ผลแผนที่ซื้อได้มา — จำนวนแผนคงที่/น้อย (2-4 แผน)
  ไม่เข้าเกณฑ์ "ต้อง batch" ของ CLAUDE.md; แผนไหน quote พังก็ fail-open (ปุ่มยังกดได้ ให้ server เป็นด่านสุดท้าย)
- **ปุ่มของแผนที่ถูกบล็อก** ยังใช้ label ตามเจตนา (ไม่ใช่ label ว่าง/ทั่วไป): แผนปัจจุบันที่ยังต่ออายุไม่ได้ (`RENEWAL_TOO_EARLY`, เป็นเหตุผล
  บล็อกเดียวที่เกิดกับแผนปัจจุบัน) label ยังเป็น "ต่ออายุแผนนี้" (แค่ disabled) ส่วนแผนอื่นที่บล็อก (`DOWNGRADE_NOT_ALLOWED`/`NOT_PAYABLE`) label
  เป็น "ซื้อแผนนี้" ทั่วไป — เหตุผลเต็มแสดงเป็นบรรทัดเล็กใต้ปุ่ม (`data-testid="plan-blocked-<planId>"`)
- ไฟล์หลักที่เพิ่ม/แก้: `server/tenant/domain/services/planChangePricing.service.ts`,
  `server/tenant/applications/tenant-plan-quote/**`, `server/tenant/infrastructure/actions/tenantPlanQuote.action.ts`,
  `tenant.repository.ts`/`tenant.prisma.repository.ts` (createPendingPlanPurchase/approvePlanPurchase/toPurchaseRecord),
  `tenantPlanPurchase.orchestrator.ts` (submit เรียก pricing), `tenantPlanPurchaseApprove.orchestrator.ts` (PLAN_CHANGED),
  `prisma/schema/tenant.prisma` (enum `PlanPurchaseKind` + 4 คอลัมน์ + FK `fromPlan`),
  `app/(dashboard)/settings/plan/page.tsx` + `PurchasePlanDialog.tsx`,
  `app/(admin)/admin/plan-purchases/plan-purchases-page-client.tsx` (badge ชนิด + บริบทแผนเดิม/ส่วนลด)

## Verification

ผลที่รันแล้วโดย Claude: `pnpm test` ✅ (294 files, 1602 tests), `pnpm lint` ✅ (0 errors) — ต้องรัน migration ก่อน `tsc --noEmit`/`pnpm build`
จะผ่านสนิท (ตรวจแล้วว่า error ที่เหลือทั้งหมดอยู่ที่คอลัมน์ใหม่ใน `tenant.prisma.repository.ts` เท่านั้น)

**ที่ user ต้องทำเอง** (ตาม [[feedback_prisma_migration_commands]]):

1. `make migrate-create name=add-plan-purchase-kind` → `make migrate` → `make prisma-generate`
   - แถว `TenantPlanPurchase` เดิม (ก่อน migration นี้) จะได้ `kind` default เป็น `NEW` และ `fromPlanId`/`fromPeriodEnd` เป็น `null` —
     ถ้ามีแถว `PENDING` ค้างอยู่ตอน deploy โค้ดนี้ แถวนั้นจะถูกตีความเป็น `NEW` ตอน approve (นับรอบใหม่จากวันอนุมัติ ไม่ต่อท้ายวันเดิม แม้จะ
     เคยตั้งใจให้เป็นต่ออายุ) — **แนะนำให้เคลียร์คิว `PENDING` ให้หมดก่อน deploy รอบนี้**
2. `pnpm build` (`tsc --noEmit`)
3. Manual: ซื้อ Basic ครั้งแรก (ตอน trial) → อนุมัติ → พยายามซื้อ Basic ซ้ำทันที (ต้องถูกปฏิเสธ พร้อมวันที่ต่ออายุได้ ถ้าเหลือ > 7 วัน) →
   อัปเกรดเป็น Starter (ยอด = ราคา Starter − ส่วนลดตามวันที่เหลือ, dialog แสดงรายการคำนวณ, admin เห็นชนิด/แผนเดิม/ส่วนลด) → อนุมัติ
   (วันสิ้นสุด = วันอนุมัติ + 30 ไม่ใช่ต่อท้าย) → พยายามลดเป็น Basic ขณะ Starter ยังไม่หมดอายุ (ถูกปฏิเสธพร้อมข้อความอธิบาย) →
   ตั้ง/รอให้วันสิ้นสุดใกล้หมด (≤7 วัน) แล้วต่ออายุแผนเดิม (ต่อท้ายวันเดิมตามกติกา grace เดิม)
4. อัปเดต `plan-purchase-admin-confirmation.md` (Rule N เดิมที่ให้ต่ออายุได้ "เสมอ" ถูกแทนด้วยหน้าต่างต่ออายุแล้วในแผนนี้ — เพิ่ม
   cross-reference ไว้ในเอกสารนั้นด้วย) และ `paid-plan-expiry.md` (กติกาต่ออายุ) ให้ตรงกับโค้ดที่ implement จริง
