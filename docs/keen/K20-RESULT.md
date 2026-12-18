# K20 RESULT · Prod-like gate no longer fails on round-robin luck

> Branch `fix/e2e/prodlike-replica-tracker-redirects` (cut from `develop` @ `aaa4480`). **Nothing committed, pushed or merged.**
> Plan: `docs/fix/e2e/prodlike-replica-tracker-redirects.md` (status → ✅ Implemented). Date: 2026-12-12.
> Test-only: no app code, schema, migration, cache or data change.

## Problem

`make e2e-prodlike` failed every time on onboarding **Rule R2** (skip the payment step) at warm-up:
`warm-up: requests must reach both web-1 and web-2` — saw only `web-1`.

The app was fine. During warm-up, `/meter-record` redirects 307 → `/settings` 307 → `/settings/payment-methods` 200.
`ReplicaTracker.visit()` read `X-Served-By` only from the **final** response. Every visit sends the same number of requests
through Caddy `round_robin`, so the final page always landed on `web-1`, while `web-2` answered the `/settings` redirect
(and the page's POST) on every visit. Both replicas agreed the payment step was missing.

The favicon "shift" request could not fix it: the redirect chain length is constant, and `/favicon.ico` has no `X-Served-By`
(the proxy matcher does not cover it), so the tracker cannot see which replica answered it either.

## Fix

| Change | File |
|---|---|
| Pure, Playwright-free tracker logic: redirect-chain hops, `replicasSeen` by scope, `shouldKeepVisiting` (min → cap), failure message listing every request's replica | new `e2e/support/replicaTracking.ts` |
| `ReplicaTracker(scope)`: `visit()` walks `response.request().redirectedFrom()` and stores every document hop; `Visit.replica` is still the **final** page's replica. New `visitUntilBoth(page, path, onVisit, {min, max})`. `expectBothReplicas()` uses the scope and logs `[replicas] … web-1×N, web-2×M` to the run output. | `e2e/support/replicas.ts` |
| Warm-ups use scope `any-document` (any replica that answered a document in the chain counts), cap `WARM_UPS 4 → WARM_UP_MAX 12`. Reloads use `final-document` (both replicas must render the final page — **not weakened**), cap `RELOADS 10 → RELOAD_MAX 14`. Per-reload checks still run on every visit, including extras. | `e2e/prodlike/onboardingAcrossReplicas`, `cutOffDayAcrossReplicas`, `workspaceProfileAcrossReplicas` `.e2e-spec.ts` |

## Tests (TDD)

`e2e/support/replicaTracking.spec.ts`, 9 tests. They failed first because the module did not exist, then passed.

| Rule | Test |
|---|---|
| A | counts every replica in a redirect chain during warm-up (final always web-1, hop web-2 → both seen) |
| A | reload scope counts only the replica that served the final page |
| A | the visit's replica is still the final document's replica · responses without the header are ignored |
| B | keeps visiting past the minimum until both are seen, up to the cap · never stops before the minimum |
| B | stops at the minimum when both are seen or the header is not expected (baseline image) |
| B | after the cap with one replica, the failure lists the replica of every request (`#1 /meter-record 307 web-1 → /settings 307 web-2 → …`) |

## Result

| Gate | Result |
|---|---|
| `pnpm lint` | ✅ |
| `pnpm exec tsc --noEmit` | ✅ |
| `pnpm test` | ✅ 625 files / 3913 tests |
| `caffeinate -i make e2e-prodlike` | ✅ 16/16 passed (8.1 min) |

Prod-like replica tests. Each column counts which replica served the final page of each visit.

| Test | Warm-up (any-document) | Reloads (final-document) |
|---|---|---|
| Cut-off day · Rule R3 | 4 visits · web-1×2, web-2×2 | 10 · web-1×6, web-2×4 ✅ |
| Onboarding · Rule R1 (last step added) | 4 · web-1×2, web-2×2 | 10 · web-1×5, web-2×5 ✅ |
| Onboarding · **Rule R2 (skip payment)**, the failing one | 4 · final page **web-1×4**, with web-2 seen on the `/settings` redirect | 10 · web-1×4, web-2×6 ✅ |
| Dorm information · Rule R2 | 4 · web-1×2, web-2×2 | 10 · web-1×6, web-2×4 ✅ |

The R2 warm-up still lands its final page on web-1 four times out of four, which confirms the root cause. It passes now only because the redirect hop is counted. No test needed visits beyond its minimum.
The other prod-like tests also passed: meter correction cases 1, 2, 3, 5 and 6, plan purchase Rules A–E plus the receipt test, and sign-out F+G.

## Owner checklist (< 10 min)

1. `git diff develop --stat`: only `e2e/`, `docs/fix/e2e/` and `docs/keen/K20-RESULT.md` changed, no app code (1 min).
2. Read `e2e/support/replicaTracking.ts` (~60 lines). Check that `final-document` is used for every reload phase (`grep -n "ReplicaTracker(" e2e/prodlike/*.ts`) (3 min).
3. `pnpm exec vitest run e2e/support/replicaTracking.spec.ts`: 9 pass (1 min).
4. Optional: in the `make e2e-prodlike` output, look for the `[replicas]` lines. Every `reloads (final-document)` line must show both `web-1×` and `web-2×` (2 min).
5. Commit on the branch and rebase-merge into `develop`.
