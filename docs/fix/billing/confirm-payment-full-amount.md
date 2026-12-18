# ยืนยันการชำระต้องได้ยอดครบ + ยืนยันชำระรายห้องแบบไม่มีสลิป (release v0.10.0 ข้อ 3)

> **สถานะ:** ✅ Implemented 2026-11-30 (ยังไม่ commit) — gates ผ่าน: lint, tsc, test 3734, test:int (invoiceConfirmPayment 6/6; tenantPlanOrder flaky ตอนรันรวม ผ่านเมื่อรันเดี่ยว), build, e2e (billing ครบ; planPurchase flaky ครั้งแรก รันซ้ำ 6/6) — branch `fix/billing/confirm-payment-full-amount` — ทางที่ user เลือก 2026-11-30: ทาง A + ยืนยันในทรานแซกชันเดียว
> + เมนู "ทำเครื่องหมายว่าชำระแล้ว (ไม่มีสลิป)" รายห้อง · โหมดผ่อนชำระ → backlog AL-30
> ที่มา: `docs/fix/billing/rate-snapshot-partial-payment-report.md` (ข)

## บริบท/ปัญหา

- `ConfirmPaymentDialog.tsx:51-66` อัปโหลดสลิป → `slipCreateAction` → `invoiceMarkPaidAction` **ทุกครั้ง** ไม่ว่าจำนวนเงินเท่าไร → บิล 5,000 ที่ได้สลิป 3,000
  เป็น `PAID`, รายงานนับชำระแล้ว 5,000, ค้างชำระ (I8) ไม่นับบิลนี้
- 2 action แยกจาก browser: สลิปถูกบันทึกแล้วแม้ mark paid ล้ม
- `invoice.prisma.repository.ts#markPaid` เปิด `$transaction` ของตัวเอง → ใช้ใน Unit of Work ร่วมกับการบันทึกสลิปไม่ได้;
  การปิดรอบ (ทุกบิลชำระแล้ว → รอบเป็น `PAID`) ทำนอก transaction (`invoiceMarkPaid.orchestrator.ts:20-25`) และ 2 ห้องที่ยืนยันพร้อมกันต่างนับเห็นอีกห้องยังไม่ชำระ
  → รอบค้าง `PUBLISHED` ทั้งที่ทุกบิลชำระแล้ว
- `slipUpdate.orchestrator.ts` (แทนที่สลิป) แก้ยอดสลิปของบิลที่ชำระแล้วให้ต่ำกว่ายอดบิลได้
- ทางเดียวที่ทำเครื่องหมายชำระแบบไม่มีสลิป (เงินสด) คือปุ่มยืนยันทั้งรอบ ซึ่งทำทุกบิลในเดือน — ไม่มีแบบรายห้อง

## แนวทางแก้ไข

### Backend (billing)

1. **`PaymentAmountBelowTotalError`** (`error.billing.paymentAmountBelowTotal`, 400) — ข้อความไทยบอกให้ยืนยันเมื่อได้รับครบ และชี้ทางผ่อนชำระ
2. **`domain/services/paymentAmount.policy.ts#isBelowBillTotal(amount, grandTotal)`** — เทียบหลัง `roundMoney(…, 2)`; ยอดมากกว่าบิลรับได้ (โอนเกิน/ปัดเศษ)
3. **`invoice.prisma.repository.ts#markPaid`** — ไม่เปิด `$transaction` เอง (ผู้เรียกเปิดผ่าน Unit of Work):
   lock แถว `BillingCycle` (`FOR UPDATE` — ลำดับ lock รอบ→บิล เหมือน `markAllWithStatus`) → `updateMany` แบบมีเงื่อนไข `status: PUBLISHED`
   (0 แถว = `null`) → event `INVOICE_MARK_PAID` → ถ้าไม่เหลือบิลที่ยังไม่ชำระ: รอบเป็น `PAID` + event `MARK_PAID`
4. **`invoice-confirm-payment/`** (ใหม่) — orchestrator: บิลมีจริง → `PUBLISHED` → path สลิปของหอนี้ → ยอด ≥ ยอดบิล → `markPaid` → สร้างสลิป;
   use case รันใน `IUnitOfWork` เดียว (ล้มตรงไหน = ไม่มีอะไรถูกบันทึก) + audit log
5. **`InvoiceMarkPaidUseCase`** → รันใน Unit of Work; orchestrator เหลือแค่เรียก `markPaid` (ปิดรอบย้ายเข้า repository) — action เดิม `change_billing`
6. **`SlipUpdateOrchestrator`** — ถ้าส่งยอดใหม่มาและต่ำกว่ายอดบิล → `PaymentAmountBelowTotalError`
7. **`invoiceConfirmPayment.action.ts`** (ใหม่) — `getAuthorizedActionContext(traceId, 'change_billing')` (เปลี่ยนสถานะบิล), schema เดียวกับ `SlipCreateSchema`,
   ล้มเหลว → ลบไฟล์สลิปที่อัปโหลดแล้ว (แบบเดียวกับ `slipCreateAction`)
   - `slipCreateAction` ไม่มี UI เรียกแล้ว คงไว้ (มี permission `add_billing` อยู่แล้ว ไม่เปลี่ยนสถานะบิล — BR-64)

### Frontend

- `ConfirmPaymentDialog` — เรียก `invoiceConfirmPaymentAction` ครั้งเดียวหลังอัปโหลด; ยอด < ยอดบิล → ข้อความเตือนใต้ช่องและไม่ส่ง
- `RoomActionsMenu` — บิล `PUBLISHED`: เมนู **"ทำเครื่องหมายว่าชำระแล้ว (ไม่มีสลิป)"** → `MarkPaidWithoutSlipDialog` (ยืนยัน) → `invoiceMarkPaidAction`
- คู่มือ 7.4 — ยอดต้องครบ; ตกลงผ่อนชำระ/จ่ายเงินสดรายห้อง → ใช้เมนูใหม่เมื่อได้รับครบ

## Tests

### Business rule tests

- **Rule A — ยืนยันชำระด้วยยอดไม่ครบไม่ได้:** `it('Rule A: refuses a payment below the bill total and records nothing')`,
  `it('Rule A: accepts the exact total and an overpayment')`, `it('Rule A: compares in satang (5000.004 counts as 5000)')`
- **Rule B — สลิปกับสถานะไปด้วยกัน:** `it('Rule B: marks the bill paid before saving the slip, both through the same transaction')`,
  `it('Rule B: saves no slip when the bill stopped being payable in the meantime')`, use case: ทั้งหมดรันใน `runInTransaction` เดียว
- **Rule C — ยืนยันได้เฉพาะบิลที่เผยแพร่แล้ว + สลิปของหอนี้:** ร่าง/ชำระแล้ว/ไม่พบ/path หออื่น → error และไม่บันทึกอะไร
- **Rule D — ห้องสุดท้ายที่ชำระปิดรอบ (DB):** `markPaid` ห้องสุดท้าย → รอบ `PAID` + event `MARK_PAID`; ยังเหลือห้อง → รอบคง `PUBLISHED`;
  บิลที่ไม่ใช่ `PUBLISHED`/หออื่น → `null` ไม่เปลี่ยนอะไร
- **Rule E — แทนที่สลิปลดยอดต่ำกว่ายอดบิลไม่ได้:** `SlipUpdateOrchestrator`
- **Rule F — ชำระรายห้องแบบไม่มีสลิป:** เมนูแสดงเฉพาะบิล `PUBLISHED`; dialog ยืนยัน → `invoiceMarkPaidAction(invoiceId)` ครั้งเดียว
- **Rule G — dialog ยืนยันชำระ:** ยอดต่ำกว่าบิล → แสดงคำเตือน ไม่เรียก action; ยอดครบ → `invoiceConfirmPaymentAction` ครั้งเดียว ไม่เรียก `invoiceMarkPaidAction`/`slipCreateAction`

### Wiring/plumbing tests

- `InvoiceConfirmPaymentUseCase` — factory ได้ `tx`, audit success/fail + re-throw
- `InvoiceMarkPaidUseCase` — รันใน Unit of Work
- E2E `billing.e2e-spec.ts` Rule D — กรอกยอดไม่ครบเห็นคำเตือนก่อน แล้วยืนยันยอดเต็มผ่าน

## Verification

`pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm test:int` · `pnpm build` · `pnpm test:e2e` (แตะ UI)

Manual: บิลเผยแพร่แล้ว → ยืนยันด้วยยอดต่ำกว่าบิล (เห็นคำเตือน ส่งไม่ได้) → ยอดเต็ม (ชำระแล้ว) → ห้องอื่นใช้ "ทำเครื่องหมายว่าชำระแล้ว (ไม่มีสลิป)" → ห้องสุดท้ายชำระแล้วรอบเป็นชำระแล้ว

## เพิ่มเติม — แทนที่สลิปบนบิลที่ชำระแบบไม่มีสลิป (Rule H, 2026-11-30)

- เดิมรายงานว่า `ReplaceSlipDialog` crash — trace ซ้ำแล้ว **ไม่ crash**: `handleSubmit` คืนก่อนเมื่อไม่มีสลิป และแสดง "ไม่พบข้อมูลสลิปสำหรับห้องนี้"
  แต่ข้อความไม่บอกเหตุผล และเมื่อ `slipListAction` ล้มก็ขึ้นข้อความเดียวกัน
- ปัญหาจริงอยู่ฝั่ง server: `SlipUpdateOrchestrator.deleteSlip` (ลบไฟล์ใหม่เมื่ออัปเดตล้มเหลว) ลบ `slipPath` ที่ client ส่งมา**โดยไม่ตรวจ** —
  path ของหออื่น (ล้มด้วย `SlipPathInvalidError`) หรือ path ของสลิปปัจจุบันถูกลบได้
- แก้: dialog — ไม่มีสลิป → "บิลนี้บันทึกว่าชำระแล้วโดยไม่มีสลิป" (ไม่มีช่องอัปโหลด/ปุ่ม), โหลดล้ม → "โหลดข้อมูลสลิปไม่สำเร็จ…";
  `deleteSlip` ลบเฉพาะ path ในโฟลเดอร์ของหอนี้ที่ไม่ใช่ไฟล์ที่สลิปใช้อยู่ — ไฟล์ที่อัปโหลดแล้วอัปเดตล้ม (เช่น ยอดต่ำกว่าบิล) ยังถูกลบเหมือนเดิม
- ไม่ซ่อนเมนู: แถวห้องไม่มีข้อมูลว่ามีสลิปไหม (ต้องเพิ่ม query) — dialog ไม่ให้อัปโหลดอยู่แล้ว จึงไม่มีไฟล์ค้าง
- Tests: `ReplaceSlipDialog.spec.tsx` (Rule H ×2), `slipUpdate.orchestrator.spec.ts` (Rule H ×3)
