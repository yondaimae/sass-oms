# K9-3 RESULT · Payment alerts: /billing alert, publish-all warning line, dashboard banner

> Branch `feat/billing/k9-3-payment-alerts` (cut from `develop` @ `8920699` after `git pull`, K9-1 + K9-2 merged). **Nothing committed, pushed or merged.**
> Plan: `docs/keen/k9-onboarding-skip-payment-plan.md` §K9-3 (status + as-built notes updated). Date: 2026-12-10.
> No migration, no schema change, no server code change, no cache. Rule 1: the banner reads the checklist the dashboard layout reads live from the DB on every request (`app/(dashboard)/layout.tsx:21-24,85`); the /billing alert and dialog line use the active payment methods the billing page already loads live. Nothing blocks — single publish, publish-all, print and share all work as before.

## What changed

**Dashboard banner (decision 5)**
- New `components/dashboard/payment-info-banner.tsx` — amber (same tone as `tenant-notice.tsx` `TONE.amber`), title "ยังไม่ได้ใส่ข้อมูลรับเงิน", one line, button "ใส่ข้อมูลรับเงิน" → `/settings/payment-methods`.
  Shown only when `checklist.hasActivePaymentMethod` is false; hidden when the checklist could not be read (fail-open). Not dismissable.
- `app/(dashboard)/(protected)/page.tsx` — banner placed under the page title, above "ต้องดำเนินการ".

**/billing (decision 4)**
- New `billing/components/PaymentInfoAlert.tsx` — amber inline alert in the same style as the cut-off warning, text "ยังไม่ได้ใส่ช่องทางชำระเงิน — ใบแจ้งหนี้จะให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง" + link "ใส่ช่องทางชำระเงิน". Not dismissable.
- `BillingPageClient.tsx` — renders the alert under the cut-off warning while there is no **active** payment method (decision 6: inactive-only counts as none), and passes `showNoPaymentWarning` to the publish-all dialog.
- `GlobalActionDialog.tsx` — new optional prop `showNoPaymentWarning`; when publishing (DRAFT) and true, one extra amber line under the existing text. Publish button and flow unchanged. "ยืนยันชำระแล้วทั้งหมด" never shows the line. Single-room publish: no popup (unchanged, now guarded by a test).

**Thai strings** — 4 new keys in the existing `paymentSetup` group (`messages/key/content/paymentSetup.ts`, `messages/locales/th/content/paymentSetup.ts`):
`paymentSetupNoPaymentWarning` (alert + dialog line), `paymentSetupBannerTitle`, `paymentSetupBannerMessage`, `paymentSetupBannerButton`. The alert link reuses K9-2's `paymentSetupOwnerPlaceholderLink`.

**Prod-like E2E (deferred K9-1 item, written, not run)**
- `e2e/prodlike/onboardingAcrossReplicas.e2e-spec.ts` — new serial block "skip the payment step", Rule R2: workspace "E2E Replicas" with every other step done and its payment-method rows parked (= never had a method, not skipped) → 4 warm-ups on both replicas land on `/settings/payment-methods` → click "ข้ามไปก่อน ใส่ทีหลังได้" → dashboard → 10 reloads of `/meter-record` across both replicas never show the setup screen. `afterAll` restores the parked rows; Rule R1's `beforeAll` restores them too in case a run died before `afterAll`.
- Only runs under `make e2e-prodlike` (`playwright.config.ts:29-30` ignores `e2e/prodlike/**`). Type-checked by `tsc`, **not executed** — owner runs it at release.

## Flags for the owner

1. **Banner copy changed from the brief.** The brief's "ต้องใส่ก่อนส่งบิลให้ผู้เช่า" is false under decision 1 (sending is never blocked) — same reason K9-1 dropped it from the step explanation. Current text: "ยังไม่ได้ใส่ข้อมูลรับเงิน" / "ใส่แล้วบิลจะแสดงบัญชีหรือ QR พร้อมเพย์ให้ผู้เช่าโอนได้". Change it in `messages/locales/th/content/paymentSetup.ts` (task N13).
2. **Two words for the same thing.** The plan uses "ข้อมูลรับเงิน" on the dashboard (brief) and "ช่องทางชำระเงิน" on /billing (K9-2 wording). Kept as planned; Norm may want one term.
3. **"Gone after adding a method" is E2E-tested by restoring the parked method rows**, not by filling the payment-method form (the form needs a real QR image). The banner/alert read the same live data either way — please confirm by hand with checklist item 5.
4. **Banner shows for every role that sees the dashboard**, including roles without settings permission (the plan did not ask to hide it). The link then lands on a page they may not open. Say if it should be owner-only.
5. **Rule R2 (prod-like) is unexecuted code.** If `make e2e-prodlike` fails on it at release, it is the test or the app, not data — the spec parks/restores its own rows.

## Tests

| Rule | Test | File |
|---|---|---|
| B1 | banner shows (text, link, amber not red) while no active method | `components/dashboard/payment-info-banner.spec.tsx` |
| B2 | banner hidden once a method is active; hidden when checklist is null | same |
| P1 / E2 | /billing alert shown for no method and inactive-only, hidden with an active method (text, amber, link) | `BillingPageClient.spec.tsx` |
| P2 | dialog shows the line and publish still calls the action; old text only without the flag; never on "mark all paid" | `GlobalActionDialog.spec.tsx` |
| P2 wiring | publish-all from the page passes the flag (shown with no method, not with an active one) | `BillingPageClient.spec.tsx` |
| P3 | single publish with no method calls `invoicePublishAction` and opens no dialog (passed before the change — regression guard) | `BillingPageClient.spec.tsx` |
| wiring | dashboard page places the banner | `app/(dashboard)/(protected)/page.spec.tsx` |
| E2E B1+P1, P2, B2+E2 | banner + alert visible on a no-payment dorm; publish-all line shown and publish works; both gone once the method is back | `e2e/billing/noPaymentInvoice.e2e-spec.ts` (3 new checks, 7 tests total) |
| E2E R2 | skip → 10 reloads across 2 replicas stay out of setup | `e2e/prodlike/onboardingAcrossReplicas.e2e-spec.ts` (not run) |

TDD: the new specs failed first for the expected reasons (missing banner module, no alert, no dialog line, banner not on the page — 5 failed / 31 passed), then passed after the change.

## Gates

| Gate | Result |
|---|---|
| `pnpm lint` | ✅ clean |
| `pnpm exec tsc --noEmit` | ✅ 0 errors (includes the prod-like spec) |
| `pnpm test` | ✅ 619 files / 3859 tests |
| `pnpm test:int` (dev DB, rolled back) | ✅ 36 files / 171 tests |
| `pnpm build` (`next-env.d.ts` restored) | ✅ |
| `pnpm test:e2e` — `noPaymentInvoice.e2e-spec.ts` alone | ✅ 7/7 |
| `pnpm test:e2e` — full suite | ⚠️ 48 passed, 1 skipped, **1 failed + 6 not run**: `e2e/plan-purchase/planPurchase.e2e-spec.ts` stops in `beforeAll` on its own guard "แผน Reference ของ tenant E2E ต่ออายุไม่ได้" (`e2e/support/planPurchaseGuard.ts:24`) — the dev E2E tenant is on the Reference plan. Not K9 code; root cause and fix plan are the paused K15 work (stash "K15 plan-purchase-e2e plan"). The skip is the existing `test.skip` in `meterRecord` (cut-off guard). Everything K9 touches passed, including the 3 new K9-3 checks and the K9-1 skip spec. |
| `make e2e-prodlike` | not run (owner runs at release) |

## Planned commits (not made)

1. `feat(billing): no-payment alert on /billing and warning line in publish-all (K9-3)`
   — `PaymentInfoAlert.tsx`, `GlobalActionDialog.tsx`, `GlobalActionDialog.spec.tsx`, `BillingPageClient.tsx`, `BillingPageClient.spec.tsx`, `messages/key/content/paymentSetup.ts`, `messages/locales/th/content/paymentSetup.ts`
2. `feat(dashboard): banner while no active payment method (K9-3)`
   — `components/dashboard/payment-info-banner.tsx`, `payment-info-banner.spec.tsx`, `app/(dashboard)/(protected)/page.tsx`, `page.spec.tsx`
3. `test(e2e): payment alerts on a no-payment dorm + skip case across replicas (K9-3)`
   — `e2e/billing/noPaymentInvoice.e2e-spec.ts`, `e2e/prodlike/onboardingAcrossReplicas.e2e-spec.ts`
4. `docs(keen): K9-3 result and plan as-built notes`
   — `docs/keen/k9-onboarding-skip-payment-plan.md`, `docs/keen/K9-3-RESULT.md`

Each message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Owner commands

- None for this piece — no migration, no seed, no data script.
- At release (after K9-1..3 merged, before 20:00): `caffeinate -i make e2e-prodlike` — now includes Rule R2.

## Owner checklist (ไทย, ≤10 นาที)

1. หอที่ยังไม่ใส่ช่องทางชำระเงิน (หรือปิดใช้งานทุกช่องทาง) → แดชบอร์ดมีแถบสีเหลือง (ไม่ใช่สีแดง) "ยังไม่ได้ใส่ข้อมูลรับเงิน" พร้อมปุ่ม "ใส่ข้อมูลรับเงิน" กดแล้วไปหน้าช่องทางชำระเงิน
2. หน้าออกบิลมีแถบสีเหลืองแบบเดียวกับข้อความวันตัดรอบ พร้อมลิงก์ "ใส่ช่องทางชำระเงิน" — ปิดแถบเองไม่ได้
3. กด "เผยแพร่ทั้งหมด" → กล่องยืนยันเดิมมีบรรทัดเตือนเพิ่ม 1 บรรทัด กด "เผยแพร่" แล้วเผยแพร่ได้ตามปกติ
4. เผยแพร่ทีละห้อง (เมนู "เผยแพร่บิล") → ไม่มีกล่องเด้งขึ้น เผยแพร่ได้เลย
5. ใส่ช่องทางชำระเงินผ่านฟอร์มจริง → กลับมาดูแดชบอร์ดและหน้าออกบิล แถบทั้งสองที่หายไป และกล่อง "เผยแพร่ทั้งหมด" รอบหน้าไม่มีบรรทัดเตือน
6. หอเดิมที่มีช่องทางรับเงินอยู่แล้ว → ไม่เห็นอะไรเปลี่ยน
7. ดูบนมือถือ: แถบบนแดชบอร์ดไม่ล้นจอ ปุ่มอยู่ใต้ข้อความ
