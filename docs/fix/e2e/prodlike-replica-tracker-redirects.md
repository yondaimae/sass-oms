# K20 · prod-like gate ล้มเพราะ ReplicaTracker นับ replica จาก response สุดท้ายอย่างเดียว

> **Status:** ✅ Implemented (2026-12-12, ยังไม่ commit) — `make e2e-prodlike` ผ่าน 16/16 ผลดู `docs/keen/K20-RESULT.md`
> Branch `fix/e2e/prodlike-replica-tracker-redirects` · แก้เฉพาะ test (ไม่มีโค้ดแอป) · วันที่ 2026-12-12

## บริบท/ปัญหา

`e2e/prodlike/onboardingAcrossReplicas.e2e-spec.ts` "Rule R2: after skipping the payment step…" ล้มทุกครั้งที่ warm-up:
`warm-up: requests must reach both web-1 and web-2` — เห็นแค่ `["web-1"]`

Root cause (ยืนยันจาก trace ของรอบ 2026-12-12):

- ช่วง warm-up `/meter-record` → 307 `/settings` → 307 `/settings/payment-methods` → 200
- `ReplicaTracker.visit()` (`e2e/support/replicas.ts`) อ่าน `X-Served-By` จาก **response สุดท้าย** ของ `page.goto()` เท่านั้น
- ทุก visit ยิง request ผ่าน Caddy `round_robin` จำนวนเท่ากัน → document สุดท้ายตกที่ `web-1` ทุกครั้ง ทั้งที่ trace แสดงว่า `web-2`
  ตอบ redirect `/settings` และ POST ของ payment-methods ทุก visit และทั้ง 2 replica ตัดสินตรงกันว่าขั้นช่องทางชำระเงินยังขาด
  → แอปถูก แต่ tracker นับ replica ขาดเมื่อ visit มี redirect
- request "shift" (`/favicon.ico`) ไม่ช่วย — favicon ไม่ผ่าน proxy matcher จึงไม่มี header ให้เห็น และความยาว redirect chain คงที่ ทำให้ parity
  ของ document สุดท้ายไม่เปลี่ยน

## แนวทางแก้ไข

Test-only (`e2e/support/`):

1. **`replicaTracking.ts` (ใหม่, ไม่ import Playwright)** — logic ล้วนที่ unit test ได้:
   - `VisitRecord = {hops: DocumentHop[]}` — ทุก document response ใน redirect chain (`{url, status, replica}`) ตัวสุดท้าย = หน้าที่แสดง
   - `ReplicaScope`: `'any-document'` (warm-up — replica ไหนก็ได้ที่ตอบ document ใน chain นับ เพราะทุก hop อ่านสถานะ onboarding/ค่าเข้า cache)
     และ `'final-document'` (reload — ต้องพิสูจน์ว่าทั้ง 2 replica render หน้าสุดท้าย ไม่ลดความเข้ม)
   - `replicasSeen`, `shouldKeepVisiting({min, max})` (ครบ `min` แล้วยังไม่เห็นทั้งคู่ → ไปต่อจนถึง `max`), `missingReplicasMessage`
     (ข้อความ fail แสดง replica ของทุก request ทุก visit)
2. **`replicas.ts`** — `ReplicaTracker(scope)`:
   - `visit()` เดิน `response.request().redirectedFrom()` เก็บทุก hop; `Visit.replica` ยังเป็น replica ของ document สุดท้าย (ความหมายเดิม)
   - `visitUntilBoth(page, path, onVisit, {min, max})` — visit อย่างน้อย `min` ครั้ง แล้วไปต่อ (พร้อม shift เดิม) จนเห็นทั้ง 2 replica ตาม scope
     หรือถึง `max` — header ไม่ถูกคาดหวัง (baseline image) = `min` ครั้งพอดี
   - `expectBothReplicas(label)` ใช้ scope ของ tracker
   - cap: warm-up `WARM_UPS=4 → WARM_UP_MAX=12`, reload `RELOADS=10 → RELOAD_MAX=14` (ใน timeout 180s ของ spec)
3. **spec ทั้ง 3 ไฟล์ใน `e2e/prodlike/`** (onboarding, cutOffDay, workspaceProfile) — warm-up ใช้ `any-document`, reload ใช้ `final-document`
   ผ่าน `visitUntilBoth`; check ของแต่ละ reload ยังรันทุกครั้ง (รวมครั้งที่เกิน 10)

## Tests

### Business rule tests (`e2e/support/replicaTracking.spec.ts`)

- **Rule A** — visit ผ่านไม่ได้/ล้มไม่ได้ด้วยโชคของ round_robin:
  - `it('counts every replica in a redirect chain during warm-up')` — final เป็น web-1 ทุก visit แต่ hop กลางเป็น web-2 → เห็นทั้งคู่
  - `it('reload scope counts only the replica that served the final page')` — hop กลาง web-2 ไม่นับใน `final-document`
- **Rule B** — ไม่ลดความเข้ม, fail อย่างมีข้อมูล:
  - `it('keeps visiting past the minimum until both replicas are seen, up to the cap')`
  - `it('stops at the minimum when both replicas are already seen or the header is not expected')`
  - `it('after the cap with one replica, the failure lists the replica of every request')`

### Wiring/plumbing tests

- `Visit.replica` = replica ของ document สุดท้าย (ใช้ใน `ReloadCheck`) — ครอบด้วย `finalReplica` ใน spec เดียวกัน
- จริงบน stack: `caffeinate -i make e2e-prodlike`

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`
- `caffeinate -i make e2e-prodlike` — ทุก prodlike test ผ่าน พร้อมจำนวน reload ต่อ replica

## ผลจริง (2026-12-12)

- unit: `e2e/support/replicaTracking.spec.ts` 9 ข้อ — red (ไม่มี module) → green; `pnpm lint`, `tsc --noEmit`, `pnpm test` (3913) ผ่าน
- `caffeinate -i make e2e-prodlike` ผ่าน 16/16 — warm-up ของ onboarding Rule R2 ยังเห็น document สุดท้ายเป็น `web-1×4` เหมือนเดิม (ยืนยัน root cause)
  แต่ผ่านเพราะนับ `web-2` จาก redirect `/settings`; ไม่มี spec ไหนต้อง visit เกินจำนวนขั้นต่ำ
- หมายเหตุ: `/favicon.ico` (shift) ผ่าน Caddy ไปถึง replica แต่ไม่มี `X-Served-By` เพราะ proxy matcher ไม่ครอบ — ไม่ได้แก้ในงานนี้
