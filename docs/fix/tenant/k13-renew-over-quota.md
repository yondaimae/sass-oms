# K13 — tenant ที่หมดอายุและเกินโควตาลดการใช้งานไม่ได้ + การ์ดลดระดับไม่บอกเรื่องโควตา

> **สถานะ: ✅ Implemented (ยังไม่ commit — ผลและ gate ดู `docs/keen/K13-RESULT.md`)** (branch `fix/plan/k13-renew-over-quota` จาก `develop` @ `548208a`, 2026-12-11) — owner อนุมัติ scope ที่เล็กลง
> หลังอ่านแผนฉบับแรก (ฉบับแรกเสนอให้ต่ออายุ/อนุมัติใบเช็คโควตาด้วย — ตัดออก ดู "ทำไม BR-37 คงเดิม")

## บริบท/ปัญหา

**อาการที่ owner เห็น (dev):** หน้า `/settings/plan` การ์ดแผนปัจจุบัน (Starter 20 ห้อง / 1 หอ) กด "ต่ออายุแผนนี้" ได้ทั้งที่ใช้ 145 ห้อง / 4 หอ,
การ์ด Growth/Pro ขึ้น "ใช้งานเกินโควตาของแผนนี้ …" (ถูก), การ์ด Basic ขึ้น "ลดระดับแผนนี้ได้หลังจากรอบปัจจุบันสิ้นสุด" โดยไม่พูดถึงโควตา

### Root cause ที่แท้จริง (owner ยืนยัน) — tenant ที่ EXPIRED ลดการใช้งานไม่ได้

- app-wide gate `server/auth/applications/authorize/authorize.orchestrator.ts:12,51-59` บล็อกทุก permission `add_|change_|delete_` ที่ผูก feature
  เมื่อ tenant `EXPIRED` (trial หมด หรือรอบที่จ่ายพ้นผ่อนผัน 3 วัน `tenantStatusEvaluation.service.ts:7,33-43`)
- `delete_room` → `room_management`, `delete_workspace` → `workspace_management`, `delete_user` → `user_management`
  (`prisma/seed.ts:69-72`, `:99-102`, `:209-212`) จึงถูกบล็อกทั้ง 3 ตัว — action ที่ใช้: `roomDelete.action.ts:13`, `workspaceDelete.action.ts:12`,
  `userRemove.action.ts:12`
- ทางออกจาก `EXPIRED` คือซื้อแผน (`purchase_plan` ไม่ผูก feature จึงผ่าน gate) แต่การซื้อเช็คโควตาของแผนเป้าหมาย (BR-37
  `tenantPlanPurchase.orchestrator.ts:68-73`) → tenant ที่ใช้เกินแผนเล็กทำได้อย่างเดียวคือซื้อแผนใหญ่ ลดห้องเพื่อซื้อแผนที่พอดีไม่ได้
- **เกิดบ่อย:** FreeTrial ไม่จำกัดห้อง (`docs/feature/tenant/plan-subscription-trial.md`) — trial ที่สร้าง 30 ห้องแล้วหมดอายุ ซื้อ Basic (10)
  หรือ Starter (20) ไม่ได้ และลบห้องให้เหลือ 20 ก็ไม่ได้ — ถูกบังคับซื้อ Growth
- หน้าแผนแสดงตาม quote ของ server ล้วนๆ (`page.tsx:27-34`, `plan-page-client.tsx:184-194`) — ข้อความเกินโควตาทำงานกับการ์ดไหนก็ได้อยู่แล้ว
  (`plan-page-client.tsx:57-60`)

### การ์ดลดระดับไม่บอกเรื่องโควตา

- `tenantPlanQuote.orchestrator.ts:60` เช็คโควตาเฉพาะ quote ที่ `allowed && kind !== 'RENEWAL'` — ระหว่างที่ยังมีวันที่จ่ายไว้ แผนที่ถูกกว่าได้
  `DOWNGRADE_NOT_ALLOWED` (`planChangePricing.service.ts:78-80`) จึงไม่เคยถูกเช็คโควตา → การ์ด Basic สัญญาว่า "ลดระดับได้หลังรอบสิ้นสุด"
  ทั้งที่พอรอบสิ้นสุด (กลายเป็น `NEW` `:72-74`) ก็ยังซื้อไม่ได้เพราะเกินโควตา

### ทำไม BR-37 คงเดิม (ต่ออายุแผนเดิมไม่เช็คโควตา)

owner ตัดสินใจคงไว้: ต่ออายุไม่ใช่การเปลี่ยนแผน และการเกินโควตาของแผนปัจจุบันเกิดจากทางที่ไม่ใช่ความผิดลูกค้า (trial ไม่จำกัดห้อง, ปรับโควตาแผน,
override ที่แอดมินถอด) — บล็อกการต่ออายุจะล็อกลูกค้าที่จ่ายเงินอยู่ออกจนหมดอายุ การเพิ่มเกินโควตาถูกกันอยู่แล้วที่ BR-12
(`tenantLimitEvaluation.service.ts:28-31`) test ที่ล็อกกติกานี้คงไว้: `tenantPlanQuote.orchestrator.spec.ts:50`,
`tenantPlanPurchase.orchestrator.spec.ts:113` — การ์ด Starter ที่ owner เห็นจึงยังกด "ต่ออายุแผนนี้" ได้ (ตั้งใจ)

**ตัดออกจาก scope:** เช็คโควตาซ้ำตอนแอดมินอนุมัติใบ (AL-03 ยังอยู่ใน backlog), แก้ข้อมูล/spec E2E ซื้อแผน (K15), ไม่แตะ
`TenantPlanPurchaseOrchestrator` และ logic หน้าแผน

### Rule 1 (cache)

ไม่เพิ่ม cache — `checkExpired` อ่าน DB ทุก request (`tenantExpiry` ไม่อยู่ใน `ALLOWED_IMMUTABLE_CACHES`), `PlanQuotaFitChecker` นับสด
(`planQuotaFit.checker.ts:7`) — *ถ้า replica อื่นเสิร์ฟค่าเก่า 5 นาที?* ไม่มีค่าที่ cache ในเส้นทางนี้: ลบห้องบน replica A แล้วเปิดหน้าแผนบน replica B
นับห้องใหม่จาก DB ทันที

## แนวทางแก้ไข

### Backend — auth (`authorize.orchestrator.ts`)

```ts
// K13 — ลดการใช้งานให้กลับเข้าโควตาต้องทำได้เสมอ แม้ tenant หมดอายุ (ไม่งั้นซื้อแผนที่พอดีไม่ได้) — ข้ามแค่ expired check
// RBAC (hasPermission) ยังบังคับ และ guard ของแต่ละ action (เช่น ลบหอที่ active อยู่ไม่ได้) ยังทำงานตามเดิม
const EXPIRED_ALLOWED_REDUCTIONS: readonly string[] = ['delete_room', 'delete_workspace', 'delete_user'];

if (TENANT_GATED_PERMISSION_PATTERN.test(requiredPermission) && !EXPIRED_ALLOWED_REDUCTIONS.includes(requiredPermission)) { ... }
```
allowlist คงที่ — `add_*`/`change_*` และ `delete_*` อื่น (เช่น `delete_billing`, `delete_setting`) ยังถูกบล็อกเมื่อ `EXPIRED`

### Backend — tenant (`tenantPlanQuote.orchestrator.ts:58-61`)

เช็คโควตาเพิ่มกรณี `DOWNGRADE_NOT_ALLOWED` (RENEWAL ยังไม่เช็ค — BR-37):

```ts
const checksQuota = priceQuote.allowed ? priceQuote.kind !== 'RENEWAL' : priceQuote.reason === 'DOWNGRADE_NOT_ALLOWED';
```
เกิน → `OVER_QUOTA` พร้อม overages (การ์ดขึ้นข้อความเกินโควตา); พอดี → `DOWNGRADE_NOT_ALLOWED` เหมือนเดิม — purchase ไม่ต้องแก้: ระหว่างรอบยังโยน
`PlanDowngradeNotAllowedError` อยู่แล้ว และหลังรอบหมดเป็น `NEW` ที่เช็คโควตาอยู่แล้ว

### Frontend

- `components/tenant/tenant-notice.tsx:42,50` — ข้อความ banner `EXPIRED`/ผ่อนผันบอกว่า "ลบข้อมูลไม่ได้" ซึ่งไม่จริงแล้ว เปลี่ยนเป็นบอกว่ายังลบห้อง หอ
  หรือผู้ใช้ได้ (ลูกค้ารู้ทางกลับเข้าโควตา)
- หน้าแผน: ไม่แก้ logic

### Docs

`docs/feature/tenant/app-wide-expired-gating.md` — ขอบเขตการ block + ตารางสถานะ: ยกเว้นการลด 3 ตัว

## Tenant ที่เกินโควตาวันนี้ — SQL อ่านอย่างเดียวให้ owner (prod)

id/จำนวนเท่านั้น ไม่มีชื่อ/อีเมล — กติกาโควตาตรงกับ `findPlanLimitsForTenant` (override ก่อนโควตาแผน), สถานะตรงกับ `evaluateTenantEffectiveStatus`
(ทดสอบรันบน dev 2026-12-11 ผ่าน)

```sql
BEGIN TRANSACTION READ ONLY;

-- Q1: จำนวน tenant ที่เกินโควตาแผนปัจจุบัน แยกตามแผน + สถานะจริง
WITH usage AS (
    SELECT t.id AS tenant_id, t."planId" AS plan_id, t.status::text AS status, t."trialEndsAt" AS trial_ends_at,
           t."currentPeriodEnd" AS period_end,
           (SELECT count(*) FROM rooms."Room" r WHERE r."tenantId" = t.id AND r."deletedAt" IS NULL) AS rooms,
           (SELECT count(*) FROM tenant."WorkSpaces" w WHERE w."tenantId" = t.id AND w."deletedAt" IS NULL) AS workspaces,
           (SELECT count(DISTINCT m."profileId") FROM users."Membership" m WHERE m."tenantId" = t.id AND m."deletedAt" IS NULL) AS users
    FROM tenant."Tenant" t
    WHERE t."deletedAt" IS NULL
),
checked AS (
    SELECT u.*,
           COALESCE((SELECT o.value FROM tenant."TenantFeatureOverride" o WHERE o."tenantId" = u.tenant_id AND o."featureKey" = 'room_management' AND o."deletedAt" IS NULL),
                    (SELECT fl.value FROM tenant."FeatureLimit" fl WHERE fl."planId" = u.plan_id AND fl."featureKey" = 'room_management' AND fl."deletedAt" IS NULL)) AS room_limit,
           COALESCE((SELECT o.value FROM tenant."TenantFeatureOverride" o WHERE o."tenantId" = u.tenant_id AND o."featureKey" = 'workspace_management' AND o."deletedAt" IS NULL),
                    (SELECT fl.value FROM tenant."FeatureLimit" fl WHERE fl."planId" = u.plan_id AND fl."featureKey" = 'workspace_management' AND fl."deletedAt" IS NULL)) AS workspace_limit,
           COALESCE((SELECT o.value FROM tenant."TenantFeatureOverride" o WHERE o."tenantId" = u.tenant_id AND o."featureKey" = 'user_management' AND o."deletedAt" IS NULL),
                    (SELECT fl.value FROM tenant."FeatureLimit" fl WHERE fl."planId" = u.plan_id AND fl."featureKey" = 'user_management' AND fl."deletedAt" IS NULL)) AS user_limit,
           CASE
               WHEN u.status = 'TRIALING' THEN CASE WHEN u.trial_ends_at IS NOT NULL AND u.trial_ends_at < now() THEN 'EXPIRED' ELSE 'TRIALING' END
               WHEN u.status IN ('ACTIVE', 'PAST_DUE') AND u.period_end IS NOT NULL AND now() >= u.period_end + interval '3 days' THEN 'EXPIRED'
               WHEN u.status IN ('ACTIVE', 'PAST_DUE') AND u.period_end IS NOT NULL AND now() > u.period_end THEN 'PAST_DUE'
               ELSE u.status
           END AS effective_status
    FROM usage u
),
flagged AS (
    SELECT c.*,
           (c.room_limit IS NOT NULL AND c.rooms > c.room_limit) AS over_rooms,
           (c.workspace_limit IS NOT NULL AND c.workspaces > c.workspace_limit) AS over_workspaces,
           (c.user_limit IS NOT NULL AND c.users > c.user_limit) AS over_users
    FROM checked c
)
SELECT plan_id, effective_status,
       count(*) AS tenants,
       count(*) FILTER (WHERE over_rooms OR over_workspaces OR over_users) AS over_quota,
       count(*) FILTER (WHERE over_rooms) AS over_rooms,
       count(*) FILTER (WHERE over_workspaces) AS over_workspaces,
       count(*) FILTER (WHERE over_users) AS over_users
FROM flagged
GROUP BY plan_id, effective_status
ORDER BY plan_id, effective_status;

ROLLBACK;
```

FreeTrial ไม่มี FeatureLimit ห้อง (ไม่จำกัด) จึงไม่โผล่ใน Q1 แม้มีหลายร้อยห้อง — trial ที่หมดอายุจะไปเจอโควตาตอนเลือกแผนที่ซื้อ

**หลังแก้ tenant เหล่านี้เป็นอย่างไร:** ใช้แอปได้ตามสถานะเดิม (K13 ไม่ล็อกอะไรเพิ่ม) — `ACTIVE`/`PAST_DUE` เหมือนเดิมทุกอย่าง (เพิ่มเกินโควตาไม่ได้อยู่แล้ว,
ต่ออายุแผนเดิมได้ตาม BR-37); `EXPIRED` ยังดูข้อมูลได้และ **ลบห้อง หอ (ที่ไม่ใช่หอที่เปิดอยู่) และผู้ใช้ได้แล้ว** → การ์ดแผนที่เล็กกว่าเปลี่ยนจาก
"ใช้งานเกินโควตา…" เป็นกดซื้อได้ทันทีที่พอดี (นับสด) — ถ้าใหญ่เกิน Pro (100 ห้อง / 5 หอ / 10 ผู้ใช้) ทางเดียวคือลด หรือ owner ตั้ง
`TenantFeatureOverride` ให้ (งานมือ)

> หมายเหตุ dev: `FeatureLimit` ของ `Reference` บน dev มีแค่ `user_management = 3` ไม่ตรง `prisma/planCatalog.ts:53-63` — นอก scope K13

## Tests

### Business rule tests

**Rule A — tenant ที่หมดอายุลบห้อง หอ และผู้ใช้ที่ตัวเองมีสิทธิ์ได้** (`authorize.orchestrator.spec.ts`)
- `it('K13 Rule A: an expired tenant can delete rooms, workspaces and members its role has permission for')` (each `delete_room`/`delete_workspace`/`delete_user`)
- `it('K13 Rule A: RBAC still applies — an expired tenant without the delete permission is denied')`

**Rule B — tenant ที่หมดอายุยังเพิ่ม/แก้ข้อมูล feature ไม่ได้** (`authorize.orchestrator.spec.ts`)
- `it('K13 Rule B: an expired tenant is still blocked from adding or changing feature data, and from other deletes')`
  (`add_room`, `change_room`, `add_workspace`, `change_user`, `add_billing`, `delete_billing`, `delete_setting`)

**Rule C — trial ที่หมดอายุและเกินโควตา Starter ลบห้องจนพอดีแล้วซื้อ Starter ได้** (`flows/k13ExpiredOverQuota.spec.ts` — ข้าม auth + rooms + tenant
ด้วย orchestrator จริง + repo ในหน่วยความจำ วางนอก `server/` เพราะ ddd-boundaries ห้าม spec ใน domain import ข้าม domain)
- `it('K13 Rule C: an expired trial over Starter quota deletes rooms until it fits, then Starter is quoted and an order is issued')`

**Rule D — การ์ดแผนที่ถูกกว่าบอกเรื่องโควตา** (`tenantPlanQuote.orchestrator.spec.ts`)
- `it('K13 Rule D: a cheaper plan the tenant is over is quoted OVER_QUOTA with the overages while paid time remains')`
- `it('K13 Rule D: a cheaper plan that fits keeps DOWNGRADE_NOT_ALLOWED')`
- คงไว้: `:50` `'BR-37: the current plan stays renewable even when usage is over its quota'`

**Rule E — banner บอกว่ายังลบได้** (`components/tenant/tenant-notice.spec.tsx`)
- `it('K13 Rule E: the expired notice says rooms, workspaces and members can still be deleted')`

### Wiring/plumbing tests
- `it('K13: the reduction allowlist skips the feature-key lookup and the expiry check')` (`findPermissionFeatureKey`/`checkExpired` ไม่ถูกเรียก)
- `it('K13: asks the quota checker with the tenant and the cheaper plan id when the downgrade is blocked by timing')`

## Verification

`pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e` (เต็ม — `planPurchase.e2e-spec.ts` ล้มอยู่แล้ว
รอ K15) — E2E ใหม่: ไม่มี fixture tenant ที่หมดอายุ (ดู `docs/keen/K13-RESULT.md`) — manual checklist ใน `docs/keen/K13-RESULT.md`
