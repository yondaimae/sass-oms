# ปรับราคาแผนก่อน launch (charm pricing — 6 พ.ย. 2569)

> **Status: ✅ Implemented** — branch `feat/plan-price-charm` 6 พ.ย. 2569 (commit แล้ว 7 พ.ย. 2569 — ยังไม่ merge) — user approve D1–D3 ตามที่เสนอ
> ยังต้องรัน `prisma/update-plan-prices-2026-11.ts` ต่อ env (user รันเอง) — dry-run บน dev: 4 แผนเปลี่ยน, ใบค้าง 0, tenant ที่ล็อกราคาสูงกว่า 1 (Starter)

## บริบท/ปัญหา

ตัดสินใจราคา 6 พ.ย. 2569 ("Plan A"): ราคาลงท้าย 9 ต่ำกว่าเดิมเล็กน้อย โควตาไม่เปลี่ยน Free Trial/Reference ไม่เปลี่ยน

| แผน | รายเดือน (เดิม → ใหม่) | รายปี (เดิม → ใหม่, = รายเดือน × 10) | ห้อง | หอ | ผู้ใช้ |
|---|---|---|---|---|---|
| Basic | 120 → 99 | 1,000 → 990 | 10 | 1 | 3 |
| Starter | 240 → 199 | 2,000 → 1,990 | 20 | 1 | 3 |
| Growth | 540 → 499 | 4,500 → 4,990 | 50 | 2 | 5 |
| Pro | 950 → 899 | 7,900 → 8,990 | 100 | 5 | 10 |

### ราคาอยู่ที่ไหนบ้าง (trace จากโค้ดจริง)

**แหล่งความจริงตอนรัน = แถว `Plan.price` ใน DB** (`prisma/schema/tenant.prisma:15`) — ทุก flow ซื้อ/quote/อัปเกรดอ่านจาก DB:
`tenantPlanPurchase.orchestrator.ts:35` (`findPlanById`), `tenantPlanQuote.orchestrator.ts:54`, หน้า `/settings/plan` ผ่าน
`tenantPlanListAction` → `listPurchasablePlans()` (`tenant.prisma.repository.ts:449`), แจ้งเตือนแอดมินใช้ `event.amount` ของใบสั่งซื้อ
(`planPurchaseSubmitted.handler.ts:34`), หน้าแอดมินใช้ `amount` ของใบ

| ที่ | ประเภท | ทำอะไร |
|---|---|---|
| `prisma/planCatalog.ts:29-32` (`PAID_PLANS`) | ต้นทางของ seed (ใช้โดย `prisma/seed.ts:8` และ `prisma/seed-tenant-plans-phase1.ts`) | แก้ราคา 4 แถว |
| `prisma/seed.ts` | seed DB ใหม่ | ไม่ต้องแก้ (อ่านจาก `planCatalog.ts`) |
| `prisma/seed-tenant-plans-phase1.ts` | สคริปต์ DB เดิม (upsert ราคา+feature+limit) | ไม่แก้ — คอมเมนต์บรรทัด 2 เป็นประวัติ 100→120; สคริปต์ใหม่แยก (ด้านล่าง) |
| **`app/(dashboard)/(protected)/help/page.tsx:787-790`** | ⚠️ **hardcode ราคาใน UI** | เปลี่ยนให้ดึงจาก DB (D2) |
| `app/(dashboard)/(protected)/help/page.tsx:773` | ⚠️ ข้อความเก่า "ทดลองใช้ฟรี 30 วัน (ไม่จำกัดจำนวนห้อง)" — trial จำกัด 100 ห้องแล้ว (APP-17) | แก้ข้อความไปด้วย (D2) |
| อีเมล/แจ้งเตือน (`server/notification/**`) | ใช้ยอดของใบสั่งซื้อ | ไม่มี hardcode |
| หน้าแอดมิน (`app/(admin)/**`) | ใช้ยอดของใบสั่งซื้อ | ไม่มี hardcode |
| Landing page | ไม่อยู่ใน repo นี้ (LP-05 ยังไม่ทำ) | — |
| `prisma/planCatalog.spec.ts:24-27,79` | test ของ catalog | อัปเดตตัวเลข |
| `server/tenant/domain/services/phase1BusinessRules.spec.ts:21-22,127` | test กติกาที่อ้างแผนจริง | อัปเดตเป็นราคาใหม่ |
| fixture อื่น (`order-page-client.spec.tsx`, `tenantPlanPurchaseRead/SlipAttach.orchestrator.spec.ts`, `tenant.prisma.repository.spec.ts`, `tenantPlanOrder.prisma.repository.int-spec.ts` (สร้างแผนทดสอบเอง), `PlatformPaymentChannel.spec.tsx`, `e2e/support/planPurchaseGuard.spec.ts`) | ตัวเลขสมมติ ไม่ผูกกับ catalog | ไม่แก้ |
| E2E `e2e/plan-purchase/planPurchase.e2e-spec.ts` | อ่านยอดจากหน้าจอ ไม่ hardcode | ไม่แก้ |
| docs: `docs/backlog/backlog.md` (Pricing, APP-02), `docs/business-rules.md:39-42`, `docs/Business Rules CodeNormal Dorm (Phase 1 เปิดขาย).md:54-57`, `docs/feature-overview.md:38-41`, `docs/manual/user-manual.md:371-374` | doc ที่ยังใช้งาน | อัปเดตตาราง (D3) |
| `docs/feature/launch/phase1-sales-launch.md:195-198` | plan doc ของ APP-03 (ประวัติ) | ไม่แก้ตาราง เพิ่ม addendum 1 บรรทัดชี้มาที่นี่ (D3) |

### รายปี (APP-02)

ยังไม่มี — ไม่มี model `PlanPrice` ทุกแผนเป็นรอบ 30 วัน (`planCatalog.spec.ts:92` บังคับไว้) APP-02 สถานะ "รอทำ" → **ไม่สร้างตอนนี้**
บันทึกตัวเลขรายปีใหม่ใน backlog (ตาราง Pricing + APP-02) เท่านั้น

### ใบสั่งซื้อที่ค้างอยู่ (PENDING/AWAITING_PAYMENT) — วันนี้เกิดอะไรขึ้น

ใบสั่งซื้อ **เก็บยอดของตัวเอง ไม่อ้างราคาแผนสด**: `TenantPlanPurchase.amount` (ยอดโอน), `listPrice` (ราคาเต็ม snapshot), `creditAmount`,
`billingPeriodDays` (`tenant.prisma:165-181`) เขียนตอนออกใบที่ `tenantPlanPurchase.orchestrator.ts:73-85`

- ใบที่ออกก่อนรันสคริปต์ยังเป็น 120/240/… — ลูกค้าโอนยอดนั้น แอดมินอนุมัติยอดนั้น
- อนุมัติแล้ว `Tenant.planPrice = purchase.listPrice` (`tenant.prisma.repository.ts:343`, BR-14 ล็อกราคา) → ลูกค้าคนนั้นถูกล็อกที่ราคาเดิม (แพงกว่า) ดู D1
- ลูกค้ายกเลิกใบเดิมแล้วออกใบใหม่ได้ (ใบใหม่ใช้ราคาใหม่) — ใบที่ยังไม่แนบสลิปหมดอายุเองตาม `orderExpiresAt`
- สคริปต์ dry-run จะรายงาน**จำนวน**ใบที่ค้างอยู่และจำนวน tenant ที่ล็อกราคาสูงกว่าราคาใหม่ (ไม่แก้แถวเหล่านี้)

### ⚠️ D1 — ราคาล็อก (BR-14) กับการ "ลด" ราคา

`evaluatePlanChange()` ต่ออายุด้วย `paidPrice = lockedPrice ?? price` (`planChangePricing.service.ts:57,64`) — BR-14 ออกแบบไว้กัน**ขึ้น**ราคา
("ลูกค้าเดิมคงราคาเดิม ห้ามขึ้นราคาย้อนหลัง" — backlog Pricing) แต่พอ**ลด**ราคา ลูกค้าเดิมที่ล็อก 120 จะต่ออายุที่ 120 ขณะที่ลูกค้าใหม่จ่าย 99

**เสนอ:** ราคาต่ออายุ = `min(lockedPrice, ราคาปัจจุบัน)` — ล็อกคุ้มครองแค่ขาขึ้น; ส่วนลดอัปเกรดยังคิดจาก `paidPrice` (ราคาที่จ่ายจริง) เหมือนเดิม
และใบต่ออายุบันทึก `listPrice` = ยอดที่จ่ายจริง → อนุมัติแล้วล็อกที่ราคาต่ำกว่าต่อไป (ไม่ต้อง backfill `Tenant.planPrice`)

## แนวทางแก้ไข

### 1. Catalog + seed (DB ใหม่)
- `prisma/planCatalog.ts` — ราคา 99/199/499/899 และคอมเมนต์บรรทัด `price` อ้าง doc นี้ (`seed.ts` ไม่ต้องแก้)

### 2. สคริปต์อัปเดตแถวเดิม `prisma/update-plan-prices-2026-11.ts` (user รันเอง)
- อ่านราคาจาก `PAID_PLANS` (ที่เดียวกับ seed) — แก้**เฉพาะ** `Plan.price` ไม่แตะโควตา/feature/แผนอื่น
- logic แยกเป็น pure function `prisma/planPriceUpdate.ts`:
  ```ts
  export function planPriceChanges(rows: {id: string; price: number}[], catalog: {id: string; price: number}[]):
      {id: string; from: number | null; to: number}[] // เฉพาะแผนที่ราคาต่าง; from = null ถ้าไม่มีแถว (รายงานว่าไม่พบ ไม่สร้าง)
  ```
- `--dry-run` พิมพ์ `Basic: 120 -> 99` ต่อแผน + จำนวนใบสั่งซื้อที่ค้าง + จำนวน tenant ที่ล็อกราคาสูงกว่าราคาใหม่ (counts เท่านั้น) — ไม่เขียน
- รันจริง: `update` ทีละแผนเฉพาะที่ต่าง (idempotent — รันซ้ำได้ "ไม่มีอะไรเปลี่ยน") แล้วอ่านกลับยืนยัน, แผนในแคตตาล็อกที่ไม่มีแถวใน DB → exit 1 ให้รัน seed ก่อน
- รัน: `make update-plan-prices ENV=<env>` (dry-run) แล้ว `APPLY=1` — ดู "Data scripts" ใน `docs/deploy/production-runbook.md` (เดิม `pnpm exec tsx … --dry-run`)

### 3. Backend — ราคาต่ออายุ (D1)
- `planChangePricing.service.ts` — `renewalPrice = withinGrace ? Math.min(paidPrice, target.price) : target.price`

### 4. Frontend — หน้าช่วยเหลือ (D2)
- `help/page.tsx` เป็น `"use client"` ทั้งไฟล์ → แยกเป็น `page.tsx` (Server Component, SSR-first) เรียก `tenantPlanListAction()`
  แล้วส่ง `plans` เข้า `help-page-client.tsx` (เนื้อหาเดิมย้ายมา) — ตารางแผน render จาก `plans` (ชื่อ, `price` แสดงแบบ `toLocaleString('th-TH')` บาท, limits)
  ถ้า action error แสดงข้อความ "ดูราคาล่าสุดที่หน้าแผนการใช้งาน" แทนตาราง (ไม่ใส่ตัวเลข fallback)
- แก้ข้อความ trial เป็น "ทดลองใช้ฟรี 30 วัน (สูงสุด 100 ห้อง)"

### 5. Docs (D3)
- `docs/backlog/backlog.md` — ตาราง Pricing ใหม่ + หมายเหตุ (ภาษาไทย):
  > ปรับ 6 พ.ย. 2569 ก่อน launch: ราคาแบบ charm pricing (ลงท้ายด้วย 9) ต่ำลงเล็กน้อยเพื่อให้ลูกค้ากลุ่มแรกตัดสินใจง่ายขึ้น
  > ข้อความขาย: "เริ่มต้น 99 บาท" / "ไม่ถึง 10 บาทต่อห้อง" รายปียังเป็น "จ่าย 10 ได้ 12" ราคาเดิม: 120/240/540/950 (รายปี 1,000/2,000/4,500/7,900)
- APP-02 — ระบุราคารายปี 990/1,990/4,990/8,990 ในขอบเขต
- ตารางใน `business-rules.md`, `Business Rules … (Phase 1 เปิดขาย).md`, `feature-overview.md`, `user-manual.md` → ราคาใหม่
- `phase1-sales-launch.md` — addendum ชี้มาที่ doc นี้ (ตารางเดิมคงไว้เป็นประวัติ)

## Tests

### Business rule tests
- **Rule A — ราคาแผนตามที่ตัดสินใจ, โควตาไม่เปลี่ยน** (`prisma/planCatalog.spec.ts`)
  - `it('Rule A: prices the paid plans at 99/199/499/899 baht per 30 days')`
  - คง test โควตาเดิม (10/20/50/100 ห้อง ฯลฯ) ไว้ให้ผ่านโดยไม่แก้
- **Rule B — อัปเกรดกลางรอบด้วยราคาใหม่ ส่วนลดปัดลงเป็นบาทเต็ม** (`planChangePricing.service.spec.ts`)
  - `it('Rule B: upgrades Basic 99 to Starter 199 with 15 days left as 199 minus a 49 baht credit (49.5 rounded down) = 150')`
  - `it('Rule B: credits the full 99 when upgrading Basic to Starter on day one, so the customer pays exactly 100')`
- **Rule C — ราคาลดแล้วลูกค้าที่ล็อกราคาเดิมไม่จ่ายแพงกว่าลูกค้าใหม่ (D1)** (`planChangePricing.service.spec.ts`)
  - `it('Rule C: renews a customer locked at 120 at the new lower price 99')`
  - `it('Rule C: renews at the lower new price while past due inside the grace period too')`
  - ขาขึ้นราคาครอบโดย test BR-14 เดิม (ไม่แก้)
  - `it('Rule C: still credits an upgrade from the price actually paid (locked 120), not the new list price')`
- **Rule D — ใบสั่งซื้อที่ออกไปแล้วคงยอดเดิม** (`tenantPlanOrder.prisma.repository.int-spec.ts`)
  - ครอบแล้วโดย test เดิม `Rule H: changing Plan.price after issue does not change the issued order amount` — ไม่เพิ่ม test ซ้ำ
- **Rule E — สคริปต์รันซ้ำได้ แก้แค่ราคา** (`prisma/planPriceUpdate.spec.ts`)
  - `it('Rule E: lists old -> new price only for plans whose price differs')`
  - `it('Rule E: plans no change when every plan already has the catalog price')`
  - `it('Rule E: reports a catalog plan missing from the database instead of creating it')`

### Wiring/plumbing tests
- `phase1BusinessRules.spec.ts` — เปลี่ยนค่าคงที่ STARTER/GROWTH เป็น 199/499 แล้วคำนวณตัวเลขในคอมเมนต์/expect ใหม่
- หน้าช่วยเหลือ — `help-page-client.spec.tsx`: `it('renders the plan table from the plans passed in (no hardcoded prices)')`,
  `it('shows a pointer to the plan page instead of a table when plans are unavailable')`

## Verification
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e` (แตะหน้า help)
- user รันต่อ env: `make update-plan-prices ENV=<env>` → `APPLY=1` → CLI dry-run ซ้ำให้ ต้องได้ "ไม่มีอะไรเปลี่ยน"
- manual: `/settings/plan` แสดง 99/199/499/899, quote อัปเกรด Basic→Starter, หน้า `/help` ตารางตรงกับ DB

## สิ่งที่เปลี่ยนระหว่าง implement
- Rule B ทั้ง 2 ข้อผ่านตั้งแต่ก่อนแก้โค้ด (สูตรเดิมรองรับราคาใหม่อยู่แล้ว) — เก็บไว้เป็น regression test ของราคาใหม่
- `planPriceChanges()` คืน `{changes, missing}` (แผนที่ไม่มีแถวใน DB รายงานแยก สคริปต์ exit 1) แทนการใส่ `from: null`
- หัวตารางหน้าช่วยเหลือแสดงรอบจากข้อมูล (`แผน (30 วัน)`) เมื่อทุกแผนรอบเดียวกัน, โควตา null แสดง "ไม่จำกัด"
- ตาราง/คอมเมนต์ BR-14 ใน `docs/Business Rules … (Phase 1 เปิดขาย).md`, addendum ใน `docs/fix/business-rules/phase1-br-fixes.md` และคอมเมนต์ `Tenant.planPrice` ใน `tenant.prisma` (คอมเมนต์อย่างเดียว ไม่มี migration)
