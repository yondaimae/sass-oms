# K13 RESULT · Expired tenants can reduce usage; cheaper-plan card shows quota

> Branch `fix/plan/k13-renew-over-quota` (cut from `develop` @ `548208a`). **Nothing committed, pushed or merged.**
> Plan: `docs/fix/tenant/k13-renew-over-quota.md`. Date: 2026-12-11.
> No schema, migration, data or cache change (Rule 1). BR-37 is unchanged: renewing the current plan is still not blocked by quota.

## What changed

| Part | Before | After | Files |
|---|---|---|---|
| 1 · expired gate | an EXPIRED tenant (trial ended, or paid period past the 3-day grace) got `TenantExpiredError` on `delete_room`, `delete_workspace` and `delete_user`, so a tenant over a smaller plan's quota could not shrink and could only buy a bigger plan | fixed allowlist `EXPIRED_ALLOWED_REDUCTIONS = ['delete_room', 'delete_workspace', 'delete_user']` skips only the expiry check. RBAC `hasPermission` still runs first. Every other `add_*`/`change_*`/`delete_*` (e.g. `delete_billing`, `delete_setting`) is still blocked. Action guards are unchanged (the active workspace still cannot be deleted; the last owner still cannot be removed). | `server/auth/applications/authorize/authorize.orchestrator.ts` |
| 2 · cheaper-plan card | while paid time remained, a cheaper plan always got `DOWNGRADE_NOT_ALLOWED` ("ลดระดับแผนนี้ได้หลังจากรอบปัจจุบันสิ้นสุด"), even when the tenant was over that plan's quota | the quote also checks quota when the reason is `DOWNGRADE_NOT_ALLOWED`. If the tenant is over quota → `OVER_QUOTA` with the overages (the card shows "ใช้งานเกินโควตาของแผนนี้: ห้อง x/y …"). If the plan fits → it stays `DOWNGRADE_NOT_ALLOWED`. The purchase orchestrator and the plan page logic were not touched. | `server/tenant/applications/tenant-plan-quote/tenantPlanQuote.orchestrator.ts` |
| banner wording (needed by part 1) | EXPIRED: "…แต่เพิ่ม/แก้ไข/ลบข้อมูลไม่ได้…"; grace/trial ending: "…ไม่สามารถเพิ่ม/แก้ไข/ลบข้อมูลได้" — this would no longer be true | EXPIRED: "คุณยังดูข้อมูลและลบห้อง หอ หรือผู้ใช้ได้ แต่เพิ่ม/แก้ไขข้อมูลไม่ได้จนกว่าจะต่ออายุแผน"; grace/trial ending: "หลังจากนั้นจะเพิ่ม/แก้ไขข้อมูลไม่ได้ (ยังดูข้อมูลและลบห้อง หอ หรือผู้ใช้ได้)" | `components/tenant/tenant-notice.tsx` |
| test runner | — | `flows/**/*.spec.ts` added to the Vitest `include`. This is for the cross-domain flow test, which cannot live under `server/` because ddd-boundaries forbids cross-domain imports there (specs included). `.dockerignore` already excludes `**/*.spec.ts`. | `vitest.config.ts`, new `flows/k13ExpiredOverQuota.spec.ts` |
| docs | — | K13 addendum + state table in the gating doc, addendum in the banner doc, plan doc rewritten to this scope (root cause, why BR-37 stays, SQL Q1) | `docs/feature/tenant/app-wide-expired-gating.md`, `docs/feature/tenant/expired-notice-banner.md`, `docs/fix/tenant/k13-renew-over-quota.md` |

## Tests (TDD — red confirmed before code)

| Rule | Test | File | Before code |
|---|---|---|---|
| A | an expired tenant can delete rooms, workspaces and members its role has permission for (×3) | `authorize.orchestrator.spec.ts` | ❌ red (`TenantExpiredError`) |
| A | RBAC still applies: an expired tenant without the delete permission is denied (×3) | same | ✅ guard |
| B | an expired tenant is still blocked from `add_room`, `change_room`, `add_workspace`, `change_user`, `add_billing`, `delete_billing`, `delete_setting` | same | ✅ guard |
| C | an expired trial with 25 rooms is quoted OVER_QUOTA for Starter (20) and refused at purchase; it deletes 5 rooms through authorize + `RoomDeleteOrchestrator`; then Starter is quoted `NEW` 199 and an order is issued | `flows/k13ExpiredOverQuota.spec.ts` | ❌ red (`TenantExpiredError`) |
| D | a cheaper plan the tenant is over is quoted OVER_QUOTA with the overages while paid time remains | `tenantPlanQuote.orchestrator.spec.ts` | ❌ red |
| D | a cheaper plan that fits keeps `DOWNGRADE_NOT_ALLOWED` | same | ✅ guard |
| BR-37 | the current plan stays renewable even when usage is over its quota (existing `:50`, plus `tenantPlanPurchase.orchestrator.spec.ts:113`) | unchanged | ✅ still green |
| E | the expired and grace notices say rooms, workspaces and members can still be deleted (the old Rule A text assertion was updated to the new wording) | `components/tenant/tenant-notice.spec.tsx` | ❌ red |
| wiring | the allowlist skips the feature-key lookup and the expiry check; the quote asks the checker with (tenant, cheaper plan) when the downgrade is blocked by timing | the authorize and quote specs | ❌ red |

**E2E: none added.** No expired-tenant fixture exists. `e2e/support/e2eTenantPlan.ts` only keeps the shared E2E tenant *active*, and nothing builds an expired tenant. Making one would mean changing shared tenant data, which is out of scope. Rule C covers the flow at orchestrator level, and the owner checklist below covers it by hand.

## Gate results

| Gate | Result |
|---|---|
| `pnpm lint` | ✅ 0 errors, 0 warnings |
| `pnpm exec tsc --noEmit` | ✅ |
| `pnpm test` | ✅ 624 files, 3904 tests |
| `pnpm test:int` | ✅ 36 files, 171 tests (dev DB, rolled back) |
| `pnpm build` | ✅ (`next-env.d.ts` restored afterwards) |
| `pnpm test:e2e` (full) | ❌ exit 1: 53 passed, 1 failed, 1 skipped, 6 did not run (11.3 min). The **only failure is the known one**: `planPurchase.e2e-spec.ts:64` Rule A, where `beforeAll` hits the guard "แผน Reference ของ tenant E2E ต่ออายุไม่ได้ (ปิดขาย/ฟรี)". The 5 later tests in that serial file did not run. It waits on K15 and was not fixed here. The 1 skip is the existing data-dependent `test.skip()` in `meterRecord.e2e-spec.ts:114`. |

## Planned commits (not made)

1. `fix(auth): let expired tenants delete rooms, workspaces and members to get back within quota (K13)` — `authorize.orchestrator.ts` + spec, `flows/k13ExpiredOverQuota.spec.ts`, `vitest.config.ts`
2. `fix(tenant): quote OVER_QUOTA for a cheaper plan the tenant has outgrown (K13)` — `tenantPlanQuote.orchestrator.ts` + spec
3. `fix(tenant): expired notice says deleting is still allowed (K13)` — `tenant-notice.tsx` + spec
4. `docs(fix): K13 plan and result` — the plan doc, gating/banner addenda, this file

## For the owner

- **Prod SQL (read-only):** Q1 in `docs/fix/tenant/k13-renew-over-quota.md` counts tenants over their current plan's quota by plan and effective status (ids and counts only). FreeTrial has no room limit, so expired trials with many rooms do not show up there. They hit the quota only when they pick a plan to buy, which is exactly the case this fix unblocks.
- **Side finding (not fixed):** on dev, `Reference` has only `user_management = 3` in `FeatureLimit`, which does not match `prisma/planCatalog.ts`.

## เช็กลิสต์สำหรับ owner (≤ 10 นาที, บน dev)

1. (1 นาที) ตั้ง trial ของหอทดสอบที่ไม่ใช่ tenant E2E ให้หมดอายุ: ใน DB dev ตั้ง `trialEndsAt` ของ tenant นั้นเป็นเมื่อวาน (หอต้องมีห้องมากกว่า 20 เช่น `cmtuxkzgj000004i9q8utj4bo` ที่มี 158 ห้อง หรือสร้างห้องเพิ่มก่อนตั้งหมดอายุ)
2. (1 นาที) เข้าระบบด้วยเจ้าของหอนั้น → banner แดง "แผนการใช้งานหมดอายุแล้ว — คุณยังดูข้อมูลและลบห้อง หอ หรือผู้ใช้ได้ แต่เพิ่ม/แก้ไขข้อมูลไม่ได้…"
3. (2 นาที) หน้า `/rooms` → ลบห้อง 1 ห้อง → ลบสำเร็จ (ก่อน K13 ขึ้น error หมดอายุ)
4. (1 นาที) ลองแก้ไขหรือเพิ่มห้อง → ยังถูกบล็อกด้วยข้อความหมดอายุเหมือนเดิม
5. (1 นาที) หน้า `/settings/plan` → การ์ด Starter ขึ้น "ใช้งานเกินโควตาของแผนนี้: ห้อง x/20 …" กดไม่ได้
6. (2 นาที) ลบห้องจนเหลือ ≤ 20 (หรือตั้ง override ห้องชั่วคราวถ้าหอมีห้องเยอะ) → รีเฟรชหน้าแผน → การ์ด Starter กด "ซื้อแผนนี้" ได้ (ไม่ต้องซื้อจริง)
7. (1 นาที) หอที่มีหลายหอ: ลบหอที่ไม่ได้เปิดอยู่ได้, ลบหอที่กำลังเปิดอยู่ยังไม่ได้ (guard เดิม)
8. (1 นาที) หอที่ยังจ่ายอยู่บนแผน Starter ที่มีห้องเกิน 10: การ์ด Basic ขึ้นข้อความเกินโควตาแทน "ลดระดับแผนนี้ได้หลังจากรอบปัจจุบันสิ้นสุด"; การ์ด Starter ยัง "ต่ออายุแผนนี้" ได้ตามปกติเมื่อเหลือ ≤ 7 วัน (BR-37 คงเดิม)
9. คืนค่า `trialEndsAt` ของ tenant ในข้อ 1 กลับเหมือนเดิม
