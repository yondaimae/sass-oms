# Security review — flow ซื้อแผน (APP-18/APP-01)

> **Status: ✅ Implemented (#1, #2, #3)** — branch `fix/plan-purchase-security`, 23 ต.ค. 2569
> ขอบเขตที่ review: action ฝั่ง owner/แอดมินของการซื้อแผน, อัปโหลด/แนบสลิป, repository ที่เขียนสถานะใบ, ช่องทางรับเงินของแพลตฟอร์ม

## บริบท/ปัญหา

### #1 (Medium) — แนบสลิปไม่สำเร็จแล้ว action ลบไฟล์ตาม path ที่ client ส่งมาโดยไม่เช็คเจ้าของ
- `tenantPlanPurchaseSlipAttach.action.ts` (เดิม) `catch` ทุก error แล้ว `storageRepository.delete(newCommand.slipPath, PLATFORM_SLIP_BUCKET)` ด้วย service role
- เช็คเจ้าของ path (`plan-purchases/<workspace ผู้เรียก>/`) อยู่ใน orchestrator — แต่ตอนเช็คนั้น throw, action ก็ยังลบ path นั้นอยู่ดี
- ผลคือ owner คนไหนก็ได้ส่ง `purchaseId` มั่วๆ + `slipPath` ที่เลือกเอง → ไฟล์ใน bucket ถูกลบ:
  สลิปของ tenant อื่นต้องรู้ path ก่อน (ชื่อไฟล์สุ่ม ~41 bit + timestamp ไม่ถูกเปิดเผยข้าม tenant — ทำได้ยาก) แต่**สลิปเก่าของตัวเอง**
  (หลักฐานการชำระของใบที่อนุมัติแล้ว / สลิปปลอมที่ถูกตีกลับและเก็บไว้เป็นหลักฐาน) ลบได้จริง

### #2 (Low) — เช็ค "1 ใบค้างต่อบัญชี" แล้วค่อยสร้างใบ ไม่อยู่ใน transaction เดียว
- `tenantPlanPurchase.orchestrator.ts` `hasOpenPlanPurchase` → `createPlanOrder` — กดยืนยันพร้อมกัน 2 ครั้งได้ใบค้าง 2 ใบ
- ไม่มีเงินหาย: ถ้าจ่ายทั้ง 2 ใบ ใบอัปเกรดใบที่ 2 อนุมัติไม่ได้ (`PLAN_CHANGED`) ต้องตีกลับ + คืนเงินเอง

### #3 (Low) — ข้อความอิสระไม่มีเพดานความยาว
- `note` ของสลิป (owner) และ `reason` ที่ปฏิเสธ (แอดมิน) — ไปอยู่ใน DB, หน้าแอดมิน, อีเมลแจ้งเตือน (React escape แล้ว ไม่ใช่ XSS แค่ข้อมูลบวม)

## แนวทางแก้ไข

### #1
- ย้ายการลบไปที่ `TenantPlanPurchaseSlipAttachOrchestrator` (inject `IStorageRepository` ของ tenant contract) — ลบเฉพาะเมื่อ:
  1. path ผ่านเช็คเจ้าของแล้ว (เช็คไม่ผ่าน = throw ทันที ไม่ลบอะไร)
  2. การแนบล้มเหลวหลังจากนั้น (ไม่พบใบ/หมดอายุ/สถานะเปลี่ยน/แพ้ race)
  3. ไม่มีใบไหนอ้างถึงไฟล์นี้ — repository ใหม่ `isPlanPurchaseSlipReferenced(slipPath)` (นับทุกสถานะ รวมใบที่ยกเลิก/ลบแล้ว)
- ลบไม่สำเร็จไม่กลบ error เดิม
- action ไม่ลบอะไรเองแล้ว

### #2
- `createPlanOrder(workSpaceId, props, now)` ทำใน transaction เดียว: `pg_advisory_xact_lock(hashtext('plan-order:' + tenantId))` →
  นับใบค้างซ้ำ (`countOpenPlanPurchases` ตัวเดียวกับ `hasOpenPlanPurchase`) → มีแล้วคืน `'OPEN_EXISTS'` ไม่สร้าง / ไม่มีก็สร้าง
  (partial unique index ใช้ไม่ได้ เพราะใบที่หมดอายุยังเป็น `AWAITING_PAYMENT`)
- orchestrator คงเช็ค `hasOpenPlanPurchase` ไว้เป็น fail-fast ก่อนคำนวณราคา แล้วแปลง `'OPEN_EXISTS'` เป็น `TenantPlanPurchasePendingExistsError`
  (ข้อความเดียวกับเดิม) — ใช้ `now` ตัวเดียวกันทั้ง 2 จุด
- repository ที่สร้างด้วย tx ของผู้เรียก (integration test) ใช้ tx นั้นต่อ ไม่เปิด transaction ซ้อน (`inTransaction`)
- ต้นทุน: lock ระดับ tenant บล็อกเฉพาะคำขอออกใบของ tenant เดียวกันที่มาพร้อมกัน (แทบไม่เกิด) เพิ่ม 1 round trip ต่อการออกใบ ไม่กระทบ query อื่น
  และ lock ปล่อยเองเมื่อ transaction จบ

### #3
- `PLAN_PURCHASE_TEXT_MAX = 500` — `note` (`.trim().max(500)`), `reason` (`.min(1).max(500)`) ข้อความ `validate.textMaxLength`
- UI ใส่ `maxLength` ที่ช่องหมายเหตุ (`OrderSlipForm`) และช่องเหตุผล (หน้าแอดมิน)

## Tests

### Business rule tests
- `tenantPlanPurchaseSlipAttach.orchestrator.spec.ts`
  - `Rule I: slip path from another workspace is rejected` — เพิ่ม: ไม่ลบไฟล์
  - `deletes the caller's own unreferenced upload when attaching fails` (หมดอายุ / ไม่พบใบ / แพ้ race)
  - `never deletes an own slip that an order already references (evidence of a past payment)`
  - `keeps the original error when the cleanup itself fails`
  - `does not delete anything when the slip is attached`
- `tenantPlanOrder.prisma.repository.int-spec.ts` — `knows whether a slip path is referenced by any order, including canceled ones`
- `tenantPlanPurchase.dto.spec.ts` — note/reason ไม่เกิน 500 ตัวอักษร, reason ยังบังคับ
- `tenantPlanPurchase.orchestrator.spec.ts` — `Rule B: a concurrent request that already opened an order wins — this one is refused`
- `tenantPlanOrder.prisma.repository.int-spec.ts` — `Rule E: refuses to create a second order while one is open, and allows it once that one has expired`
  (ทดสอบใน transaction ที่ rollback — ตรวจซ้ำ+lock ทำงานจริงกับ Postgres แต่ไม่ได้ยิง 2 connection พร้อมกัน เพราะ integration test ห้าม commit ข้อมูล)

### Wiring/plumbing tests
- `tenantPlanPurchase.action.spec.ts` — `never deletes the client-supplied path itself when the attach is refused` (แทน test เดิมที่ยืนยันพฤติกรรมที่มีช่องโหว่)
- `tenant.prisma.repository.spec.ts` — lock ก่อนตรวจซ้ำ (ลำดับ), `OPEN_EXISTS` ไม่สร้าง, เปิด transaction เองเมื่อได้ client ระดับบน
- `tenantPlanPurchase.orchestrator.spec.ts` — ส่ง `now` ตัวเดียวกับที่ใช้เช็คเข้า `createPlanOrder`

## Verification
- `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` (2575) · `pnpm test:int` (74) · `pnpm build` — ผ่านทั้งหมด

## ตรวจแล้วไม่พบปัญหา
- อ่าน/ยกเลิก/ดูสลิปของ owner scope ด้วย tenant ใน query (ใบของ tenant อื่น = 404) และต้องมี `purchase_plan`
- action แอดมินทั้ง 5 ตัวเรียก `getPlatformAdminContext()`
- ยอดเงิน/ส่วนลด/ชนิด/วันหมดอายุคำนวณฝั่ง server — client ส่งแค่ `planId`; เช็ค `isPurchasable`
- อัปโหลด: bucket/folder จาก allowlist, workspace มาจาก session
- เปลี่ยนสถานะทุกจุดเป็น `updateMany` แบบมีเงื่อนไข (race มีผู้ชนะคนเดียว), แนบหลังหมดอายุถูกกันใน update เดียวกัน
- ลิงก์ LINE OA รับเฉพาะ `https://` (ไม่มี `javascript:`), signed URL ของสลิปอายุ 5 นาที + audit log
