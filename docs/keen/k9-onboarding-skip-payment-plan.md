# K9 · Onboarding: make the payment-info step skippable — PLAN

> Status: **approved with owner changes 2026-12-08 (round 2).** K9-1 and K9-2 merged into `develop`. K9-3 implemented (uncommitted) on `feat/billing/k9-3-payment-alerts` — see `docs/keen/K9-3-RESULT.md`. K9-4 plan only.
> Brief: `docs/keen/k9-onboarding-skip-payment-brief.md`. Written 2026-12-08 from the code on `develop` @ `4991ec0`.

---

## สรุปสำหรับเจ้าของ (Summary for owner)

> อัปเดต 2026-12-08 รอบ 2 ตามการตัดสินใจใหม่ของเจ้าของ: **ไม่บล็อกอะไรเลย** — แค่แจ้งเตือนเจ้าของ และใบแจ้งหนี้ผู้เช่าแสดงกล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" แทน QR

**ตอนนี้ระบบทำงานอย่างไร**
- "ตั้งค่าครบหรือยัง" ไม่ได้เก็บเป็น flag แต่คำนวณสดทุกครั้งจาก 6 ข้อ (ข้อมูลหอ, ช่องทางรับเงิน, ค่าส่วนกลาง, ค่าน้ำไฟ, รอบบิล, ห้อง) — ขาดข้อไหนก็ถูกล็อกอยู่หน้าตั้งค่า
- QR พร้อมเพย์ **ไม่ได้เก็บไว้ตอนสร้างบิล** — วาดใหม่ทุกครั้งตอนแชร์/พิมพ์จากข้อมูลรับเงินปัจจุบัน ใส่ข้อมูลรับเงินทีหลัง บิลเดิมก็มี QR ทันที

**สิ่งที่จะทำ**
- **K9-1** ปุ่ม "ข้ามไปก่อน ใส่ทีหลังได้" ในขั้นช่องทางรับเงิน → ตั้งค่าเสร็จได้โดยไม่ใส่ข้อมูลรับเงิน (ตารางใหม่ 1 ตาราง ไม่แตะข้อมูลรับเงินเดิม หอเดิมไม่เห็นอะไรเปลี่ยน) ลบช่องทางรับเงินทีหลังก็ไม่ถูกล็อกกลับหน้าตั้งค่า
- **K9-2** ใบแจ้งหนี้ผู้เช่า (รูปแชร์ + พิมพ์) ที่ไม่มีช่องทางรับเงิน → กล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" + ชื่อหอ + เบอร์โทรหอ; หน้าดูบิลฝั่งเจ้าของ → กล่องเส้นประ "ยังไม่ได้ใส่ช่องทางชำระเงิน" + ลิงก์ไปใส่
- **K9-3** แถบเตือนสีเหลืองในหน้าออกบิล + 1 บรรทัดเตือนในกล่องยืนยัน "เผยแพร่ทั้งหมด" + แถบเตือนบนแดชบอร์ด
- **K9-4** (เสริม ตัดได้) SQL อ่านอย่างเดียวดู funnel การตั้งค่า

**เบอร์โทรหอไม่บังคับ** — ขั้น "ข้อมูลหอพัก" บังคับแค่ชื่อหอ ถ้าไม่มีเบอร์ กล่องบนใบแจ้งหนี้จะแสดงแค่ "ชำระเงินกับผู้ดูแลหอโดยตรง" + ชื่อหอ (ไม่มีบรรทัดเบอร์)

รวมประมาณ **14 ชม.** (K9-1 6 ชม., K9-2 3 ชม., K9-3 3 ชม., K9-4 2 ชม.)

---

## 1. What the code does today (file:line)

### 1.1 First-time setup flow
- There is **no wizard component and no stored "setup complete" flag in use**. Completion = 6 live checks, computed on every request:
  - `server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts:23-43` — reads payment-method count, common expense (or "not collected"), utility setting, billing config, room, workspace profile.
  - `server/billing/applications/dto/onboardingChecklist.dto.ts:11-18` — `isOnboardingComplete()` = AND of all 6, **including `hasPaymentMethod`**.
  - Payment count: `server/billing/infrastructure/prisma/paymentMethod.prisma.repository.ts:78-82` — `count where deletedAt null` (**inactive methods count too**).
- Where "complete" is decided / enforced (all call the same function):
  - `app/(dashboard)/layout.tsx:85-110` — OnboardingShell (no sidebar) vs DashboardShell. Fail-open on error.
  - `app/(dashboard)/(protected)/layout.tsx:22-25` — redirects every non-settings route to `/settings`.
  - `app/(dashboard)/settings/page.tsx:8-26` — `REQUIRED_PAGE_PRIORITY`, redirects to the first incomplete step (payment is step 2 → `/settings/payment-methods`).
  - `app/(dashboard)/settings/layout.tsx:10-31` — shows `ForcedSetupChecklist` while incomplete.
  - `components/settings/forced-setup-checklist.tsx:21-28` — the 6 items ("ช่องทางการชำระเงิน" at :23), no skip by design (:19).
  - `components/settings/onboarding-complete-redirect.tsx:14-20` — toast + `router.replace("/")` when the checklist flips to complete.
  - Server guards (BR-40): `server/billing/applications/setup-complete-guard/setupCompleteGuard.service.ts:10-22`, used by
    `invoiceBatchCreate.orchestrator.ts:32`, `invoiceRegenerate.orchestrator.ts:34`, and via `BillingConfigPublicService.isSetupComplete` (`billingConfigPublic.service.ts:43`) by meter `meterRecordCreate.orchestrator.ts:46`.
- Re-login: nothing session-based — state is all DB rows, so once the checklist passes it stays passed across logins and replicas.
- `WorkSpaces.setupCompletedAt` (`prisma/schema/tenant.prisma:292`) exists, but **nothing in the app writes it** — `workSpaceSetupCompleteAction` (`server/tenant/infrastructure/actions/workSpaceSetupComplete.action.ts:7`) has no UI caller; only `prisma/seed-e2e-workspace.ts:85` sets it. See §8 (side finding).
- Cache (Rule 1): checklist is read live, no cache — `server/billing/di/onboardingChecklist.container.ts:17-19`, `onboardingChecklistRead.orchestrator.ts:10`.

### 1.2 Payment-info step and its validation
- Page: `app/(dashboard)/settings/payment-methods/page.tsx` (client page, max 2 methods at :30).
- Validation: `server/billing/applications/dto/paymentMethod.dto.ts:12-44` — PROMPTPAY_QR needs a valid `promptPayId`; BANK_TRANSFER needs bank name, account number and a valid Thai QR payload.
- Model: `PaymentMethod` (`prisma/schema/billing.prisma:297-327`), soft delete (`deletedAt`), `isActive` toggle.
- Delete: `server/billing/applications/payment-method-delete/paymentMethodDelete.orchestrator.ts:14-24` — no "last method" guard, so deleting all methods **today throws an existing dorm back into the setup screen** (checklist goes false).
- Precedent for a "skip a step" flag: `CommonExpenseSetting` (`prisma/schema/billing.prisma:95-105`, APP-04a "หอนี้ไม่เก็บค่าส่วนกลาง"), set by `commonExpenseNotCollectedSet.action.ts`, OR-ed into the checklist at `onboardingChecklistRead.orchestrator.ts:38`.

### 1.3 Every path that sends a bill to tenants
The app never sends anything itself (no email/LINE API to tenants; `server/notification` only notifies owners/platform admin). "Sending" =

| # | Path | UI | Server | Precondition today |
|---|------|----|--------|-------------------|
| S1 | Publish one bill (เผยแพร่) DRAFT→PUBLISHED, status label "ส่งบิลแล้ว" (`billing.types.ts:153`) | `RoomActionsMenu.tsx:67` → `BillingPageClient.tsx:394-408` | `invoicePublish.action.ts:10-21` → `invoicePublish.orchestrator.ts:16-30` | stale-draft check |
| S2 | Publish whole cycle (เผยแพร่ทั้งหมด) | `CycleSummaryCard.tsx:154` → `GlobalActionDialog` → `BillingPageClient.tsx:561-577` | `billingCyclePublish.action.ts:10-21` → `billingCyclePublish.orchestrator.ts:14-30` | cycle DRAFT + stale check |
| S3 | Share image / copy image / download image (LINE) | `RoomActionsMenu.tsx:80,88`, `InvoicePreviewDialog.tsx:146-184`, `BillingPageClient.tsx:251-262, 353-372`, `invoiceShareImage.tsx:49-86` (html-to-image in browser) | **none** — rendered client-side from already-loaded data | PUBLISHED/PAID only (`billing.types.ts:234-236`) |
| S4 | Print tenant invoice, one room | `RoomActionsMenu.tsx:83` → `BillingPageClient.tsx:342-346` → `TenantInvoicePrintSheet` | **none** (`window.print`) | PUBLISHED/PAID |
| S5 | Print all tenant invoices | `CycleSummaryCard.tsx:143` → `PrintAllInvoicesDialog.tsx` → `BillingPageClient.tsx:348-351`, filter `tenantInvoiceView.ts:54-61` | **none** | PUBLISHED (+PAID optional) |

Not send paths (stay allowed): generate (`invoiceBatchCreate`), regenerate/recreate stale, edit items (`invoiceItemRevise`), preview (`invoicePreview.orchestrator.ts`), delete draft, owner report print `/billing/report`, mark paid no slip (`invoiceMarkPaid.orchestrator.ts:12-18`), confirm payment with slip, cycle mark paid (`billingCycleMarkPaid.orchestrator.ts:22`). Note: all mark-paid paths **require PUBLISHED**.

### 1.4 PromptPay QR generation
- `app/(dashboard)/(protected)/billing/components/paymentQr.ts:15-25` — `resolvePaymentQr()` builds the payload **at render time** from the current `PaymentMethod` + amount. Returns `null` if no `promptPayId`/`qrPayload` → never a QR from empty data.
- Used only in `TenantInvoice.tsx:180` (share image + print). Empty list → text "ติดต่อผู้ดูแลหอเพื่อชำระเงิน" (`TenantInvoice.tsx:168-170`).
- **QR is not stored at bill creation.** `Invoice`/`InvoiceItem` hold no payment data. Payment methods reach the page via `billingStaticDataRead` (`billing/page.tsx:22`) and are filtered to active ones client-side (`BillingPageClient.tsx:94`, `sortActivePaymentMethods`).
- Settings thumbnail also renders QR from stored data: `payment-methods/page.tsx:45-60`.

### 1.5 Bill preview / sample bill (owner side)
- `InvoicePreviewDialog.tsx:60-144` — owner view, items + total only; LIVE_PREVIEW = "บิลตัวอย่าง" for a room with no bill (`invoicePreview.orchestrator.ts:36-70`). **It has no QR/account area at all today.**

### 1.6 Dashboard
- `app/(dashboard)/(protected)/page.tsx:11-53` — server component: NeedsAttention, StatsCards, RoomStatusTable.
- The live checklist is already in client context: `DashboardShell` → `DashboardProfileProvider` (`dashboard-shell.tsx:33`, `dashboard-profile-context.tsx:31,52`). A banner can read it with **no extra query**.
- Warning colour precedent: `components/tenant/tenant-notice.tsx` `TONE.amber` (and `--accent-yellow` in `app/globals.css:15-16`).

---

## 2. Owner decisions (2026-12-08, replace round-1 questions)

1. **Block nothing.** Publish (S1/S2), share image (S3), tenant print (S4/S5) and mark-paid-no-slip all keep working without payment info. No server guard, no new error.
2. **Tenant-facing invoice** (share image + tenant print) with no active payment method: the QR/account area becomes a box "ชำระเงินกับผู้ดูแลหอโดยตรง" + dorm name + dorm phone from the existing workspace profile. No new field. Nothing about "set up payment" on anything a tenant sees.
3. **Owner-side bill view + sample bill** with no active method: dashed placeholder "ยังไม่ได้ใส่ช่องทางชำระเงิน · ใส่แล้ว QR พร้อมเพย์จะแสดงตรงนี้" + link to `/settings/payment-methods`.
4. **/billing**: persistent amber inline alert (same style as the cut-off warning, `BillingPageClient.tsx:600-609`) while there is no active method. No popup on single publish. The existing publish-all confirm dialog (`GlobalActionDialog.tsx`) gets one extra warning line. No new dialog.
5. **Dashboard banner** stays (K9-3).
6. **"Has payment info" = at least one active method** (`isActive && deletedAt IS NULL`). SQL 7.1 was run on prod.
7. **Payment step done = skipped OR the dorm ever had a method** (count incl. soft-deleted). Deleting does not relock setup; the dorm gets the alerts + contact box instead.
8. **K9-5** (tour / `setupCompletedAt`): separate task, before promotion. Not in K9.

### Is the dorm phone always present? — No
- `WorkSpaceProfileUpdateSchema` (`server/tenant/applications/dto/workSpace.dto.ts:4-19`): only `name` is required; `mobile` and `phone` are optional.
- The setup step "ข้อมูลหอพัก" is done as soon as the name is no longer the signup placeholder `"Default"` (`server/tenant/applications/workspace-profile-complete-check/*.orchestrator.ts`) — phone is not checked.
- The tenant invoice already picks `workSpace.phone || workSpace.mobile` for its header (`TenantInvoice.tsx:32,55`). The contact box uses the same value. **If both are empty, the box shows only "ชำระเงินกับผู้ดูแลหอโดยตรง" + the dorm name, with no phone line** (no "-" or empty label).

---

## 3. Pieces

Shared rules for every piece: branch from fresh `develop`, TDD red→green, all gates green (`pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e` when UI touched), **no commit/push/merge**, end with `docs/keen/K9-<n>-RESULT.md`.

### K9-1 · Skip payment step; setup completes without payment info (A + E) — ~6 h
Branch: `feat/billing/k9-1-skip-payment-setup`

**Migration (owner runs)** — hand-written `prisma/migrations/20261208090000_payment_setup_setting/migration.sql` (same style as `20261020130000_common_expense_setting`); owner runs `make migrate` + `make prisma-generate`:
```prisma
// prisma/schema/billing.prisma — same pattern as CommonExpenseSetting (no row = not skipped)
model PaymentSetupSetting {
  workSpaceId String   @id
  skippedAt   DateTime?
  skippedBy   String?  @db.Uuid
  updatedAt   DateTime @updatedAt
  @@schema("billing")
}
```
- `CREATE TABLE` only. Touches no existing table, no payment data. **No backfill needed**: completion is computed live, and every dorm that is complete today already has a `PaymentMethod` row → result unchanged. (A column on `WorkSpaces` was rejected: tenant schema, and the checklist is billing-owned — data-ownership rule.)

**Backend (billing)**
- Repo: `IPaymentSetupSettingRepository` (`isSkipped`, `markSkipped`) + Prisma impl; `IPaymentMethodRepository.countEverByWorkSpaceId` (no `deletedAt` filter — decision 4) and `countActiveByWorkSpaceId` (used by K9-2/3).
- DTO `onboardingChecklist.dto.ts`: add `paymentSetupSkipped: boolean`, `hasActivePaymentMethod: boolean`. **As built:** the orchestrator sets `hasPaymentMethod = everCount > 0 || paymentSetupSkipped` (field keeps its name, meaning = "payment step done"), so `isOnboardingComplete`, `settings/page.tsx` priority, `ForcedSetupChecklist` and every guard (layouts, BR-40 bill create/regenerate, meter) needed **no logic change**. `hasActivePaymentMethod` is not part of completion (for K9-2/3).
- New use case `payment-setup-skip/` (orchestrator + usecase, mutation → `logAuditSuccess` action `PaymentSetupSkip`) + `paymentSetupSkip.action.ts` with `getAuthorizedActionContext(traceId, 'add_setting')` (same permission as the common-expense skip), no client input, `revalidatePath('/settings', 'layout')`.
- Idempotent: skipping twice keeps the first `skippedAt`/`skippedBy` (`upsert` with empty `update`).
- `scripts/staging/resetStagingPlan.ts`: new table added to `WIPE_TABLES` (customer data, next to `CommonExpenseSetting`) — required by `resetStagingPlan.spec`.

**Frontend**
- `settings/page.tsx` and `forced-setup-checklist.tsx`: **unchanged** (they read `hasPaymentMethod`, which now already includes the skip).
- Payment-methods page: `PaymentSetupSkip` component (dashed box, explanation + button "ข้ามไปก่อน ใส่ทีหลังได้"), shown only while the payment step is not done and the list is empty.
- After skip (`paymentSetupSkipNext.ts`): if payment was the last missing step → `router.refresh()` only (layout flips to complete → `OnboardingCompleteRedirect` sends to `/`); otherwise `router.push('/settings')` → next missing step. Doing both raced: `/settings` on a complete dorm redirects to `/settings/profile` and beat the dashboard redirect (caught by E2E).
- Thai strings in one place: `messages/key/content/paymentSetup.ts` + `messages/locales/th/content/paymentSetup.ts`.
- **Copy change:** the brief's clause "ต้องใส่ก่อนส่งบิลให้ผู้เช่าครั้งแรก" was dropped — false under decision 1 (sending is never blocked). Text now: "ใช้แสดงบนบิล ให้ผู้เช่าโอนเข้าบัญชีของคุณโดยตรง · เราไม่ได้ดึงเงินจากบัญชีนี้".

**Tests**
- Business rules:
  - Rule A1 `it('setup is complete when payment step is skipped and the other 5 steps are done')`
  - Rule A2 `it('setup stays incomplete when payment is skipped but another step is missing')` (only payment is skippable)
  - Rule A3 `it('a dorm that ever had a payment method stays setup-complete after deleting it')`
  - Rule E1 `it('a dorm with payment info and no skip row is complete exactly as before')`
  - Rule A4 `it('bill generation (BR-40) is allowed for a skipped dorm')` — `SetupCompleteGuard` backed by the real `OnboardingChecklistReadOrchestrator` (stub repos: ever 0, active 0, skipped).
  - Rule A5 `it('skip is idempotent and keeps the first skippedAt')`
  - Rule A1 (navigation) `nextAfterPaymentSkip`: last missing step → refresh only; other steps missing → next step.
- Wiring: usecase audit log + rethrow; action uses `add_setting` + `revalidatePath('/settings','layout')`; component hidden when step done / list not empty; failure does not navigate.
- Integration (`.int-spec.ts`, rolled-back tx): `PaymentSetupSettingPrismaRepository` skip/read/idempotent; `countEver` counts soft-deleted rows, `countActive` ignores inactive/deleted.
- E2E `e2e/settings/skipPaymentSetup.e2e-spec.ts` on the "E2E Billing" workspace: `parkPaymentSetup` moves its payment-method rows to a parking id (encrypted values untouched) and removes the skip row; `restorePaymentSetup` puts them back (before and after every run). Tests: (1) `/` → payment step → skip → dashboard; (2) fresh page load stays out of setup; (3) record meters + generate first bills with no payment method. "Re-login" is tested as a fresh page load — a real sign-out revokes the shared E2E session.
- **Deferred:** the prodlike "skip" case in `onboardingAcrossReplicas` (2 replicas). The checklist read is uncached (Rule 1 unchanged), so risk is low; add it when K9 is promoted.

**Owner checklist (ไทย, ≤10 นาที)**
1. สมัครหอใหม่ (หรือใช้หอทดสอบที่ยังตั้งค่าไม่ครบ) → ถึงขั้นช่องทางรับเงินเห็นปุ่ม "ข้ามไปก่อน ใส่ทีหลังได้" และข้อความอธิบาย
2. กดข้าม → ไปขั้นถัดไป ทำขั้นที่เหลือให้ครบ → เข้าแดชบอร์ดได้
3. ออกจากระบบแล้วเข้าใหม่ → ไม่ถูกพากลับหน้าตั้งค่า
4. จดมิเตอร์และสร้างบิลได้ตามปกติ
5. หอเดิมที่มีข้อมูลรับเงินแล้ว → ไม่เห็นอะไรเปลี่ยน

### K9-2 · Contact box on tenant invoice (decision 2) + owner placeholder (decision 3) — ~3 h
Branch: `feat/billing/k9-2-no-payment-invoice-display`

- **Tenant invoice** — `TenantInvoice.tsx` `PaymentDetails` empty case (`:168-170`, today "ติดต่อผู้ดูแลหอเพื่อชำระเงิน"): replace with a bordered box "ชำระเงินกับผู้ดูแลหอโดยตรง" + `workSpace.name` + `โทร {phone||mobile}` (phone line omitted when both empty). Used by both share image (`invoiceShareImage.tsx:64`) and print (`TenantInvoicePrintSheet.tsx:57`), so one change covers S3–S5. PAID bills keep the "ชำระแล้ว" stamp (unchanged). No QR is generated (the `paymentMethods.map` path is never reached).
- **Owner view** — `InvoicePreviewDialog.tsx` (bill view + "บิลตัวอย่าง"): when the page's active payment methods list is empty, add a dashed box "ยังไม่ได้ใส่ช่องทางชำระเงิน · ใส่แล้ว QR พร้อมเพย์จะแสดงตรงนี้" + link "ใส่ช่องทางชำระเงิน" → `/settings/payment-methods`. Prop `hasActivePaymentMethod` from `BillingPageClient` (`paymentMethods` state at `:94` is already active-filtered). Nothing rendered when a method exists → zero change for existing dorms (E).
- Strings in the K9 message group from K9-1 — in code it is named `paymentSetup` (`messages/key/content/paymentSetup.ts`, `messages/locales/th/content/paymentSetup.ts`, keys `MessageKeyMap.content.paymentSetup*`): `paymentSetupPayOwnerTitle`, `paymentSetupPayOwnerPhone` (`โทร {{phone}}`, rendered with `escapeValue: false` — React escapes), `paymentSetupOwnerPlaceholder`, `paymentSetupOwnerPlaceholderLink`.
- **As built:** box = `PayOwnerBox` in `TenantInvoice.tsx` (`data-testid="tenant-pay-owner-box"`); placeholder in `InvoicePreviewDialog.tsx` (`data-testid="owner-payment-placeholder"`, shown under the total only once the bill has loaded, for both FINALIZED and LIVE_PREVIEW); required prop `hasActivePaymentMethod` passed by `BillingPageClient` as `paymentMethods.length > 0` (active-filtered list → a dorm with only inactive methods also sees the box/placeholder).
- E2E: new `e2e/billing/noPaymentInvoice.e2e-spec.ts` on "E2E Billing" (park methods + `markPaymentSetupSkipped`, restore at the end). Share image is covered by a component wiring test (`invoiceShareImage.spec.tsx` checks the DOM passed to `html-to-image`), not E2E.

**Tests**
- Business rules:
  - Rule T1 `it('tenant invoice without an active payment method shows the pay-the-owner box with dorm name and phone')`
  - Rule T2 `it('tenant invoice without phone or mobile shows the box with the dorm name only')`
  - Rule T3 `it('tenant invoice never renders a QR when there is no payment method')`
  - Rule T4 `it('tenant invoice never mentions setting up payment')` (no "ใส่ช่องทาง"/"ตั้งค่า" text)
  - Rule T5 `it('tenant invoice with a payment method is unchanged')` (QR + label as today — regression)
  - Rule O1 `it('owner bill view shows the dashed placeholder and settings link when no active method')`
  - Rule O2 `it('owner bill view shows no placeholder when an active method exists')`
- Wiring: `BillingPageClient` passes the flag; share image + print sheet both render the box (component tests on `TenantInvoicePrintSheet`, `renderInvoiceShareImage` source).
- E2E (extend `e2e/billing/billing.e2e-spec.ts` or new `noPaymentInvoice.e2e-spec.ts` on a resettable workspace with no payment method): publish works, preview shows placeholder, tenant print sheet shows the contact box. Owner check from the brief: **no payment info → generate + publish + print still work**.

**Owner checklist (ไทย, ≤10 นาที)**
1. หอที่ยังไม่ใส่ช่องทางชำระเงิน → สร้างบิลและเผยแพร่ได้ตามปกติ
2. เปิดดูบิล → เห็นกล่องเส้นประ "ยังไม่ได้ใส่ช่องทางชำระเงิน" และลิงก์ไปหน้าใส่ช่องทาง
3. แชร์รูปใบแจ้งหนี้ / พิมพ์ใบแจ้งหนี้ → เห็นกล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" + ชื่อหอ + เบอร์โทร ไม่มี QR และไม่มีคำว่า "ตั้งค่า"
4. ใส่ช่องทางชำระเงิน แล้วแชร์บิลเดิมอีกครั้ง → มี QR พร้อมเพย์ทันที ไม่ต้องสร้างบิลใหม่
5. หอที่มีช่องทางชำระเงินอยู่แล้ว → ใบแจ้งหนี้เหมือนเดิมทุกอย่าง

### K9-3 · /billing alert + publish-all warning line (decision 4) + dashboard banner (decision 5) — ~3 h
Branch: `feat/billing/k9-3-payment-alerts`

- **/billing alert** — new `PaymentInfoAlert` rendered next to the cut-off warning (`BillingPageClient.tsx:600`), same classes (`rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700` + `AlertTriangle`), shown while `paymentMethods.length === 0`, with link "ใส่ช่องทางชำระเงิน". Not dismissable.
- **Publish-all dialog** — `GlobalActionDialog.tsx`: new optional prop `showNoPaymentWarning`; when DRAFT and true, one extra amber line under the existing text, e.g. "ยังไม่ได้ใส่ช่องทางชำระเงิน — ใบแจ้งหนี้จะให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง". Publish button unchanged. Single-room publish: no popup.
- **Dashboard banner** — `components/dashboard/payment-info-banner.tsx` on `(protected)/page.tsx`, reads `useDashboardProfile().checklist.hasActivePaymentMethod` (added in K9-1; live, no extra query, no cache). Amber tone like `tenant-notice.tsx` `TONE.amber`, button "ใส่ข้อมูลรับเงิน" → `/settings/payment-methods`. Hidden when checklist is null (fail-open) or a method exists.

**Tests**
- Business rules: Rule B1 `it('dashboard banner shows while there is no active payment method')`, Rule B2 `it('dashboard banner is hidden once a method is active')`, Rule P1 `it('billing page shows the amber alert while there is no active payment method')`, Rule P2 `it('publish-all confirm shows the extra warning line but still publishes')`, Rule P3 `it('single publish shows no popup without payment info')`, Rule E2 `it('dorm with an active method sees no alert, no banner and the old dialog text')`.
- Component tests (jsdom) for alert, dialog, banner; E2E: banner + alert visible on a no-payment workspace, gone after adding a method.

**As built (2026-12-10)** — ตรงตามแผน ต่างแค่:
- ข้อความแถบแดชบอร์ด: ตัดท่อน "ต้องใส่ก่อนส่งบิลให้ผู้เช่า" ของ brief (ไม่จริงแล้วตาม decision 1) เป็น "ยังไม่ได้ใส่ข้อมูลรับเงิน" + "ใส่แล้วบิลจะแสดงบัญชีหรือ QR พร้อมเพย์ให้ผู้เช่าโอนได้"
- แถบ /billing ใช้ประโยคเดียวกับบรรทัดเตือนในกล่องเผยแพร่ทั้งหมด (key เดียว `paymentSetupNoPaymentWarning`) ลิงก์ใช้ `paymentSetupOwnerPlaceholderLink` ของ K9-2
- E2E: ต่อท้าย `e2e/billing/noPaymentInvoice.e2e-spec.ts` (หอเดียวกับ K9-2) แทนสร้าง spec ใหม่ — "หายหลังใส่ช่องทาง" ทดสอบด้วยการคืนแถวช่องทางที่พักไว้ ไม่ได้กรอกฟอร์ม
- เพิ่ม Rule R2 (ข้ามขั้นช่องทางชำระเงิน แล้ว reload 10 ครั้งข้าม 2 replica) ใน `e2e/prodlike/onboardingAcrossReplicas.e2e-spec.ts` ตาม K9-1 flag 4 — เจ้าของรันตอน release

**Owner checklist (ไทย)**
1. หอที่ยังไม่ใส่ช่องทางชำระเงิน → แดชบอร์ดมีแถบสีเหลือง (ไม่ใช่สีแดง) พร้อมปุ่ม "ใส่ข้อมูลรับเงิน"
2. หน้าออกบิลมีแถบสีเหลืองแบบเดียวกับข้อความวันตัดรอบ
3. กด "เผยแพร่ทั้งหมด" → กล่องยืนยันเดิมมีบรรทัดเตือนเพิ่ม 1 บรรทัด และเผยแพร่ได้
4. เผยแพร่ทีละห้อง → ไม่มีกล่องเด้งขึ้น
5. ใส่ช่องทางชำระเงินแล้ว → แถบทั้งสองที่หายไป

### K9-4 · Funnel SQL (F) — ~2 h, may be dropped
Branch: `docs/ops/k9-4-onboarding-funnel-sql`
- **No new columns.** Everything needed already exists or arrives in K9-1: workspace `createdAt`; per-step existence (rows in `PaymentMethod`, `CommonExpense`/`CommonExpenseSetting`, `UtilitySetting`, `BillingConfig`, `Room`); `PaymentSetupSetting.skippedAt`; payment-added-at = `min(PaymentMethod.createdAt)`. "Setup completed at" ≈ latest first-row time across the 6 steps (since `setupCompletedAt` is never written — §8).
- `docs/ops/k9-onboarding-funnel.sql`: read-only `SELECT`s for signed up / completed / drop-off per step / came back (= skipped then added payment). Counts and ids only — no name/phone/account columns (encrypted PII).
- Tests: none beyond running it on dev; owner checklist: run the file on staging, numbers look plausible.

**Release** = after K9-1..3 are merged: `caffeinate -i make e2e-prodlike` green, then owner releases.

---

## 4. Files / tables / routes touched (summary)

| Piece | Files | Tables |
|---|---|---|
| K9-1 | `prisma/schema/billing.prisma`, new migration; `server/billing/domain/repositories/paymentSetupSetting.repository.ts`, `infrastructure/prisma/paymentSetupSetting.prisma.repository.ts`, `paymentMethod.repository.ts` + prisma repo; `applications/dto/onboardingChecklist.dto.ts`; `onboarding-checklist-read/*.orchestrator.ts`; new `applications/payment-setup-skip/*`; `infrastructure/actions/paymentSetupSkip.action.ts`; `di/onboardingChecklist.container.ts`, `di/paymentMethod.container.ts`; `app/(dashboard)/settings/page.tsx`, `settings/payment-methods/page.tsx`; `components/settings/forced-setup-checklist.tsx`; `messages/*`; `architecture/readUseCaseLogging.spec.ts` list if needed | new `billing.PaymentSetupSetting` |
| K9-2 | `app/(dashboard)/(protected)/billing/components/TenantInvoice.tsx`, `InvoicePreviewDialog.tsx`, `BillingPageClient.tsx`; `messages/*` | none |
| K9-3 | new `billing/components/PaymentInfoAlert.tsx`, `GlobalActionDialog.tsx`, `BillingPageClient.tsx`; new `components/dashboard/payment-info-banner.tsx`; `(protected)/page.tsx`; `messages/*` | none |
| K9-4 | `docs/ops/k9-onboarding-funnel.sql` | none (read-only) |

Routes: `/settings`, `/settings/payment-methods`, `/` (dashboard), `/billing`. No new routes.

## 5. Rule 1 check (no cache across the 2 replicas)
- Setup state: checklist read live (`onboardingChecklist.container.ts:17-19`); new skip flag read in the same live orchestrator. No `unstable_cache`, no tag revalidation.
- Payment state: nothing is blocked any more, so no server guard. Dashboard banner reads the live checklist from the layout (`hasActivePaymentMethod`, K9-1). `/billing` alert, publish-all line, owner placeholder and tenant contact box use the payment methods that `billingStaticDataRead` reads live on each page render (`billing/page.tsx:11`) — no cache.
- `architecture/nextCache.spec.ts` / `publicServiceCache.spec.ts` stay green; nothing added to `ALLOWED_IMMUTABLE_CACHES`.
- "What if the other replica serves a 5-minute-stale value?" — impossible: there is no cached value; each replica reads Postgres.

## 6. Risks
- **Tenants get bills with no QR** when the owner skipped payment info. Mitigated by the contact box (name + phone) and the owner alerts. Accepted by owner (decision 1).
- **No phone in profile** → contact box shows name only (§2). Accepted: no new field.
- **Inactive-only dorms** (decision 6) see the new banner/alert/box — SQL 7.1 was run on prod by the owner.
- **Dorms stuck today because they deleted all methods** (SQL 7.2) are released from the setup screen by K9-1 (decision 7) — intended.
- Permission: skip uses `add_setting`; default roles SUPER_ADMIN/OWNER/OPERATOR have it.

## 7. Read-only SQL for the owner
### 7.1 Dorms whose only payment methods are inactive (decision 3)
```sql
SELECT pm."workSpaceId", count(*) AS methods
FROM billing."PaymentMethod" pm
WHERE pm."deletedAt" IS NULL
GROUP BY pm."workSpaceId"
HAVING bool_and(NOT pm."isActive");
```
### 7.2 Dorms currently stuck in setup only because they deleted all methods (decision 4)
```sql
SELECT pm."workSpaceId"
FROM billing."PaymentMethod" pm
GROUP BY pm."workSpaceId"
HAVING count(*) FILTER (WHERE pm."deletedAt" IS NULL) = 0;
```

## 8. New requirements found (NOT in K9 — proposed as separate pieces)
- **K9-5 — `WorkSpaces.setupCompletedAt` is never written in production**, so the product tour never auto-starts for real dorms (`components/tour/shouldAutoStartTour.ts:9` returns false when null; only the E2E seed sets it). Owner decision 8: separate task, before promotion — not part of K9.
