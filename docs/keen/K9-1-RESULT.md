# K9-1 RESULT · Skip payment step during first-time setup

> Branch `feat/billing/k9-1-skip-payment-setup` (cut from `develop` @ `3b6adfe`, `git pull` = up to date). **Nothing committed, pushed or merged.**
> Plan: `docs/keen/k9-onboarding-skip-payment-plan.md` §K9-1 (updated to match what was built). Date: 2026-12-08.

## What changed

**Data (owner already ran `make migrate` + `make prisma-generate` on dev)**
- New table `billing.PaymentSetupSetting` (`workSpaceId` PK, `skippedAt`, `skippedBy`, `updatedAt`) — hand-written
  `prisma/migrations/20261208090000_payment_setup_setting/migration.sql`. `CREATE TABLE` only; no existing table or payment data touched; **no backfill**.
- `scripts/staging/resetStagingPlan.ts`: table added to `WIPE_TABLES` (customer data).

**Backend (billing)**
- `IPaymentSetupSettingRepository` + Prisma impl (`isSkipped`, `markSkipped` — idempotent, first skip kept).
- `IPaymentMethodRepository`: `countEverByWorkSpaceId` (includes soft-deleted) and `countActiveByWorkSpaceId` (active, not deleted). `countByWorkSpaceId` unchanged (2-method cap).
- Checklist orchestrator: `hasPaymentMethod` now means "payment step done" = ever had a method **or** skipped. New fields `paymentSetupSkipped`, `hasActivePaymentMethod` (the latter is for K9-2/3, not part of completion).
  Because the field name is kept, `isOnboardingComplete`, the `/settings` redirect order, `ForcedSetupChecklist`, the layouts and the BR-40 guards (bill create/regenerate, meter) all follow with **no logic change**.
- Use case `payment-setup-skip/` (audit `PaymentSetupSkip`) + `paymentSetupSkipAction` (`add_setting`, no client input, `revalidatePath('/settings','layout')`).
- Rule 1: the checklist is still read live from the DB on every request — no cache added.

**Frontend**
- `/settings/payment-methods`: `PaymentSetupSkip` box (explanation + button "ข้ามไปก่อน ใส่ทีหลังได้") only while the payment step is not done and the list is empty.
- After skip (`paymentSetupSkipNext.ts`): last missing step → refresh only (→ dashboard); otherwise → next missing step.
- Thai strings: `messages/key/content/paymentSetup.ts` + `messages/locales/th/content/paymentSetup.ts`.

## Flags for the owner

1. **Copy changed from the brief:** dropped "ต้องใส่ก่อนส่งบิลให้ผู้เช่าครั้งแรก" — it is false under decision 1 (sending is never blocked). Current text:
   "ใช้แสดงบนบิล ให้ผู้เช่าโอนเข้าบัญชีของคุณโดยตรง · เราไม่ได้ดึงเงินจากบัญชีนี้". Change it in `messages/locales/th/content/paymentSetup.ts`.
2. **Deleting all payment methods no longer sends an existing dorm back to setup** (decision 7). Until K9-2/K9-3 land, such a dorm sees no warning, and the tenant invoice shows the existing text "ติดต่อผู้ดูแลหอเพื่อชำระเงิน". Ship K9-1 together with K9-2/3, or accept this gap for one release.
3. **"Log out and back in" is E2E-tested as a fresh page load**, not a real sign-out (sign-out revokes the shared E2E session). The state is all DB rows, so a real re-login behaves the same — please confirm with checklist item 3.
4. **Deferred:** a "skip" case in the 2-replica prodlike E2E (`onboardingAcrossReplicas`). Add it before promotion, or run `make e2e-prodlike` at release as usual.
5. **Bug found and fixed during E2E:** the first version both opened `/settings` and refreshed after skip. When payment was the last missing step, `/settings` redirected to `/settings/profile` and beat the dashboard redirect. Fixed test-first (`paymentSetupSkipNext.spec.ts`).

## Gates

| Gate | Result |
|---|---|
| `pnpm lint` | ✅ clean |
| `pnpm exec tsc --noEmit` | ✅ 0 errors |
| `pnpm test` | ✅ 616 files / 3809 tests |
| `pnpm test:int` (dev DB, rolled back) | ✅ 36 files / 171 tests |
| `pnpm build` (`next-env.d.ts` restored) | ✅ |
| `pnpm test:e2e` — new `e2e/settings/skipPaymentSetup.e2e-spec.ts` | ✅ 3/3 (skip → dashboard; reload stays out of setup; meter + first bills with no payment method) |
| `pnpm test:e2e` — full suite | ⚠️ 43 passed, 1 skipped, **1 failed**: `e2e/plan-purchase/planPurchase.e2e-spec.ts` — the local slip preview image never appears after `setInputFiles`. Rule C failed in the full run; re-running the file alone, Rule C passed and Rule E failed the same way. K9 touches no plan-purchase code. Looks like an existing flaky test; **not checked against `develop`** (I did not switch branches). |
| `make e2e-prodlike` | not run (release gate) |

The E2E parks the "E2E Billing" workspace's payment-method rows under a parking id (encrypted values untouched) and restores them before and after each run; the full billing E2E passed after it, so the restore works.

## Planned commits (not made)

1. `feat(billing): payment setup skip table, repo and checklist rules (K9-1)`
   — `prisma/schema/billing.prisma`, `prisma/migrations/20261208090000_payment_setup_setting/`, `server/billing/**` (repos, DTOs, checklist orchestrator, `payment-setup-skip/`, action, containers + all specs/int-specs), `scripts/staging/resetStagingPlan.ts`
2. `feat(settings): skip-for-now button on the payment step (K9-1)`
   — `app/(dashboard)/settings/payment-methods/**`, `messages/**/paymentSetup.ts` + both `index.ts`, fixture updates in `app/(dashboard)/**/*.spec.tsx` and `components/settings/forced-setup-checklist.spec.tsx`
3. `test(e2e): skip payment setup to first bill (K9-1)`
   — `e2e/support/paymentSetupSkip.ts`, `e2e/settings/skipPaymentSetup.e2e-spec.ts`
4. `docs(keen): K9 plan round 2 and K9-1 result`
   — `docs/keen/k9-onboarding-skip-payment-plan.md`, `docs/keen/K9-1-RESULT.md`

Each message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Owner commands

- dev: done (`make migrate`, `make prisma-generate`).
- staging: migrate with the `Migrate Staging Database` workflow when promoted.
- prod: `make migrate` on release (before 20:00). The migration only creates an empty table.

## Owner checklist (ไทย, ≤10 นาที)

1. ใช้หอทดสอบที่ยังตั้งค่าไม่ครบ (ยังไม่มีช่องทางรับเงิน) → ขั้น "ช่องทางการชำระเงิน" เห็นข้อความอธิบายและปุ่ม "ข้ามไปก่อน ใส่ทีหลังได้"
2. กดข้าม → ไปขั้นถัดไปที่ยังไม่ครบ (ถ้าครบแล้วเข้าแดชบอร์ดทันที) → ทำขั้นที่เหลือให้ครบ → เข้าแดชบอร์ดได้ เมนูครบ
3. ออกจากระบบแล้วเข้าใหม่ → ไม่ถูกพากลับหน้าตั้งค่า
4. จดมิเตอร์ แล้วสร้างบิลเดือนแรกได้ตามปกติ
5. หอเดิมที่มีช่องทางรับเงินอยู่แล้ว → หน้าช่องทางชำระเงินไม่มีปุ่มข้าม และไม่เห็นอะไรเปลี่ยน
