# K9 · Onboarding: make the payment-info step skippable

Owner decision 2026-12-04: ship in the next Dorm release, before the Dorm ad campaign.
Goal: a new dorm sees its first bill as fast as possible. Asking for a bank account /
PromptPay before trust is built makes trial users quit.
Brief by Keel (Dorm-DEV), 2026-12-08. Owner-facing details: project doc D04.

## How we work (owner rule 2026-12-07 - applies to every round)
- Work in small pieces: one piece = at most one CRUD-sized change (~6 h max).
- Each piece: new branch from `develop` (`git checkout develop && git pull` first) -> TDD
  (red first) -> all quality gates green.
- **Do NOT commit, push or merge.** Leave the changes uncommitted. In the result file, list
  the commits you plan (message + files). The owner reviews the diff, then types "commit".
  The owner merges via the GitHub UI.
- Each piece ends with `docs/keen/K9-<n>-RESULT.md`: what changed, test results, planned
  commits, and a test checklist for the owner (3-5 items, <= 10 minutes, in Thai).
- New requirements found mid-piece -> write them down as a new piece. Do not add them to
  the current one.
- Owner runs migrations, VPS and SQL himself. No deploy after 20:00.

## Round 1 = read + plan only. Do NOT change code in this round.
1. Read the code yourself first: the first-time setup flow (all steps), the payment-info
   step and its validation, where "setup complete" is decided, every path that sends a
   bill to tenants (single, whole-dorm, LINE image, any other), PromptPay QR generation,
   bill preview/sample bill, dashboard. Do not assume file or table names; cite file:line.
2. Write the plan to `docs/keen/k9-onboarding-skip-payment-plan.md`:
   - "Summary for owner" first (Thai, <= half a page).
   - Split the work into pieces (proposal below - adjust to what the code shows), each with
     branch name, hours, tests, and the owner test checklist.
3. STOP and wait for approval.

Proposed pieces (adjust after reading the code):
- K9-1 Skip + setup completes without payment info (A) + any migration/backfill (E).
- K9-2 Server-side send block on every send path + dialog + continue sending the same bills (C).
- K9-3 Dashboard banner (B) + placeholder instead of QR on owner-side bill view (D).
- K9-4 (only if cheap) funnel fields + read-only SQL (F). May be dropped.
Release = after K9-1..3 are merged: `caffeinate -i make e2e-prodlike` green, then owner releases.

## Required behaviour (acceptance criteria)
A. Payment step has a "skip for now" button; setup can complete without payment info;
   re-login does not force the user back into setup; all other features work.
   Owner decision 2026-12-05: ONLY the payment-info step becomes skippable. All other setup
   steps stay required - do not change them.
B. Dashboard shows one non-blocking warning banner (app warning colour, not red) with a
   link to payment settings while payment info is missing; it disappears once added.
C. Sending any bill to tenants is BLOCKED server-side (not only UI) while payment info is
   missing. Show a dialog asking to add it, then let the user continue sending the same
   bills without regenerating them. Creating/editing/viewing/printing bills and
   "mark paid (no slip)" stay allowed. Same rule if an existing dorm later removes its
   payment info. Cash-only dorms are blocked from sending in this round (owner agreed);
   a "cash only" option is a separate future task - do not build it.
D. Owner-side bill view / sample bill: show a placeholder box where QR/account would be.
   Never generate a QR from empty or fake data. If QR is stored at bill creation, say so
   in the plan.
E. Existing dorms with payment info: zero visible change. Any new column needs a default/
   backfill that marks existing dorms as setup-complete. No migration may modify existing
   payment data.
F. (Only if cheap) per dorm: furthest setup step reached, skipped-payment flag,
   setup-completed-at, payment-added-at. In-app DB only, no third-party analytics.
   Read-only SQL in docs/ for: signed up / completed / drop-off per step / came back.

Explicit owner check: a dorm with NO payment info can still create and issue bills
(generate, view, print for the owner). Only SENDING to tenants is gated. Add a test for this.

## Thai copy (temporary - Norm may replace it, task N13)
Keep every string in one place so it can be swapped in one go. Never write "ปลอดภัย 100%".
- Skip button: ข้ามไปก่อน ใส่ทีหลังได้
- Step explanation: ใช้แสดงบนบิล ให้ผู้เช่าโอนเข้าบัญชีของคุณโดยตรง · เราไม่ได้ดึงเงินจากบัญชีนี้ · ต้องใส่ก่อนส่งบิลให้ผู้เช่าครั้งแรก
- Dashboard banner: ยังไม่ได้ใส่ข้อมูลรับเงิน · ต้องใส่ก่อนส่งบิลให้ผู้เช่า  [button: ใส่ข้อมูลรับเงิน]
- Send-block dialog title: ใส่ข้อมูลรับเงินก่อนส่งบิล
- Send-block dialog body: ผู้เช่าต้องเห็นบัญชีหรือ QR พร้อมเพย์บนบิลจึงจะโอนได้ ใส่ครั้งเดียว ใช้กับทุกบิล
- Placeholder on bill: ยังไม่ได้ใส่ข้อมูลรับเงิน · QR พร้อมเพย์จะแสดงตรงนี้

## The plan must also include
- Files/tables/routes found and what changes in each; migration (if any) + backfill.
- Every send path found, and how each one is gated server-side.
- Tests per piece (unit + integration + E2E): "sign up -> skip -> first bill visible",
  "no payment info -> bill can still be created", "send blocked -> add payment -> send
  succeeds (same bill)", regression for an existing dorm with payment info.
- Rule 1 check: no caching of setup/permission/payment state across the 2 replicas.
- Hour estimate per piece and risks.
