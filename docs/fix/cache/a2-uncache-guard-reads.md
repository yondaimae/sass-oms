# A2: guard ต้องไม่อ่านค่าผ่าน cache ที่ไม่แชร์ระหว่าง replica

> **สถานะ:** ✅ Implemented (2026-10-03) — เหลือ review ของผู้ใช้ก่อน commit — branch `fix/cache/a2-uncache-guard-reads` แตกจาก `develop`
>
> ที่มา: ข้อ A2 ของ `docs/release/production-readiness-2026-10-03.md` — ผู้ใช้เลือก (2026-10-03): **ไม่ cache ค่าที่ guard ใช้** (ไม่เพิ่ม Redis,
> คง 2 replica)

## บริบท/ปัญหา

- production รัน 2 replica (`docker-compose.yml`: `web-1`/`web-2` หลัง Caddy round-robin) — `unstable_cache` เก็บแยกต่อ instance และ
  `revalidateTag`/`updateTag` ล้างได้แค่ instance ที่รับ request นั้น (ไม่มี `cacheHandler` กลาง) → อีก replica เห็นค่าเก่าได้จนหมดอายุ
- cache ที่มีอยู่ 4 ตัว — trace ผู้ใช้ทุกตัวแล้ว:

| cache (อายุ) | อยู่ที่ | ผู้ใช้ | ใช้ตัดสินอะไร |
|---|---|---|---|
| `billing-config` (300s) | `CachedBillingConfigReader` ใน **2 container** | (1) `billingConfig.container` → `billingConfigReadAction` → หน้า meter-record (banner + ปิดปุ่มบันทึก), `billing/report` (แนวกระดาษ) (2) **`billingConfigPublic.container` → `MeterRecordCreateOrchestrator` (meter)** | (1) แสดงผล (2) **guard: ห้ามบันทึกมิเตอร์ก่อนวันตัดรอบ (`MeterRecordCutOffDayError`)** |
| `workspace-profile` (300s) | `CachedWorkSpaceProfileReader` | หน้า settings/information, ส่วนหัว/ใบแจ้งหนี้ | แสดงผล |
| `onboarding-checklist` (300s) | `CachedOnboardingChecklistReader` | checklist บน dashboard | แสดงผล |
| `workspace-tenant` (1 วัน) | `WorkSpacePrismaRepository.findTenantIdById` | `AuthorizeOrchestrator` | tenantId ของ workspace — **ไม่เคยเปลี่ยน** (ไม่มีโค้ดย้าย workspace ข้าม tenant) ค่าที่ cache จึงไม่มีทางเก่า |

- **guard ที่อ่านผ่าน cache มีจุดเดียว:** meter อ่าน `cutOffDay` ผ่าน `BillingConfigPublicService` ซึ่ง container ห่อด้วย cache (ย้ายมาจาก
  orchestrator ใน phase 6 เพื่อคงพฤติกรรมเดิม) — แก้วันตัดรอบที่ replica หนึ่ง อีก replica ยังอนุญาต/ปฏิเสธการบันทึกมิเตอร์ด้วยวันเก่าได้ถึง 5 นาที
- guard อื่นของ billing อ่านสดอยู่แล้ว: `InvoiceBatchCreate`/`InvoiceRegenerate` (`BillingConfigPrismaRepository` ตรง), การล็อกวันตัดรอบ
  (`billingConfigUpdate`), `MeterEditableGuardService` (`findCycleStatus` ไม่ cache)
- ไม่มี state ในหน่วยความจำอื่นที่ต้องแชร์ (ตรวจ `server/` แล้วเจอแค่ `Set` ค่าคงที่) — rate limit เก็บใน DB, event bus ส่งงานในโปรเซสเดียวกับ request

> **Addendum (2026-11-19):** การตัดสินใจ "คง cache ของหน้าจอ" (billing-config ฝั่งหน้าจอ, workspace-profile, onboarding-checklist) ด้านล่าง
> **ถูกยกเลิก** — ทั้ง 3 ตัวกำหนด flow ของผู้ใช้/แตะ billing จริง (ลูกค้าติดหน้าตั้งค่าครั้งแรกบน prod) จึงเอา cache ออกหมด เหลือแค่
> `workspace-tenant` ที่ค่าไม่เปลี่ยน ดู `docs/fix/cache/onboarding-checklist-stale-across-replicas.md`

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| guard ของ meter | `billingConfigPublic.container` ส่ง **repository ตรง** (ไม่ห่อ `CachedBillingConfigReader`) — meter เห็นวันตัดรอบล่าสุดเสมอ ทุก replica |
| หน้าจอที่แสดง billing config | คง cache ไว้ (`billingConfig.container`) — banner บนหน้า meter อาจค้างได้ถึง 5 นาทีบนอีก replica แต่การบันทึกจริงถูกตัดสินด้วยค่าสดที่ server |
| workspace profile / checklist | คง cache (แสดงผลล้วน) — ยอมรับว่าหลังแก้ อาจเห็นค่าเก่าได้ถึง 5 นาทีถ้า request ถัดไปไปอีก replica (ผู้ใช้เลือกทางนี้แทน Redis) |
| `workspace-tenant` | คงไว้ — ค่าไม่เปลี่ยน |
| กันกลับมา | กติกา: **Public Service ห้ามห่อ cache** (ผู้เรียกข้าม domain มักใช้ค่าตัดสินใจ เจ้าของข้อมูลไม่รู้ว่าเขาใช้ทำอะไร) — architecture test สแกน `server/*/di/*Public.container.ts` ห้ามมี `Cached` reader + CLAUDE.md |

## แนวทางแก้ไข

- `server/billing/di/billingConfigPublic.container.ts`: `new BillingConfigReadOrchestrator(billingConfigRepository)` (ตัด `CachedBillingConfigReader` + import)
- `architecture/publicServiceCache.spec.ts` (ใหม่): ไม่มีไฟล์ `*Public.container.ts` ไหนใช้ class ชื่อขึ้นต้น `Cached`
- CLAUDE.md (กติกา cache ใน infrastructure ที่เพิ่มใน phase 6): เพิ่มว่า production มี 2 replica cache ไม่แชร์ — ห้าม cache ค่าที่ guard ใช้ตัดสินใจ และ
  Public Service ห้ามห่อ cache
- `docs/release/production-readiness-2026-10-03.md`: A2 → ✅

## Tests

### Business rule tests

- **Rule A — meter ตัดสินวันตัดรอบด้วยค่าล่าสุดเสมอ** — `billingConfigPublic.container.spec.ts` (เดิมเป็น `meter still reads the billing config through
  the cache` ซึ่งล็อกพฤติกรรมที่ผิดไว้ — เปลี่ยนเป็น):
  `it('meter reads the billing config fresh on every call, never through the per-instance cache')` — เรียก 2 ครั้ง repository ถูกอ่าน 2 ครั้ง และ
  `unstable_cache` ไม่ถูกเรียก — `it('meter sees a changed cut-off day on the very next call')` (repository คืนค่าใหม่ในครั้งที่ 2 → ได้ค่าใหม่)
- **Rule B — หน้าจอยังใช้ cache เดิม** — `billingConfig.container.spec.ts` (ใหม่): `it('the billing config read action still goes through the cache')`
- **Rule C — กันกลับมา** — `architecture/publicServiceCache.spec.ts`: `it('no Public Service wraps a cache')` + test ของตัวตรวจ

### Wiring/plumbing tests

- test ของ cache decorator ทั้ง 3 ตัวยังผ่าน (ไม่ได้แก้)

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm test:e2e` (warm `pnpm dev` ก่อน) — ไม่มี schema/migration
2. Manual (ถ้ารัน 2 replica ได้ เช่น `docker compose up`): เปลี่ยนวันตัดรอบ → บันทึกมิเตอร์ทันทีหลายครั้ง (สลับ replica) → ผลตามวันใหม่ทุกครั้ง

## ผลการ implement

ทำตามแผน — `billingConfigPublic.container.ts` ส่ง repository ตรง (ตัด `CachedBillingConfigReader`), `architecture/publicServiceCache.ts` + spec,
CLAUDE.md (กติกา cache ไม่แชร์ระหว่าง replica), `production-readiness-2026-10-03.md` (A1 + A2 → ✅)

**TDD:** red ก่อนแก้ — Rule A (`unstable_cache` ถูกเรียก 2 ครั้ง) และ Rule C (ชี้ `billingConfigPublic.container.ts: wraps CachedBillingConfigReader`)
→ green — `meter sees a changed cut-off day on the very next call` เขียวตั้งแต่แรกเพราะ mock ของ `unstable_cache` แค่ส่งต่อ ไม่ได้เก็บค่าจริง
(test ที่จับปัญหาได้จริงคือข้อแรก) — Rule B เขียวตั้งแต่แรก (คุมว่าหน้าจอยังใช้ cache)

**ผล:** `tsc --noEmit` 0 error, `pnpm lint` 0 error, `pnpm test` 386 files / 2181 tests, `pnpm test:int` 39/39, `pnpm test:e2e` 13 passed, 1 skipped

