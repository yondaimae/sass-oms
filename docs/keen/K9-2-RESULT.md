# K9-2 RESULT · Contact box on tenant invoice + owner placeholder

> Branch `feat/billing/k9-2-no-payment-invoice-display` (cut from `develop` @ `404afe4` after `git pull`, K9-1 already merged). **Committed as 4 commits below; not pushed or merged.**
> Plan: `docs/keen/k9-onboarding-skip-payment-plan.md` §K9-2 (status + as-built notes updated). Date: 2026-12-10.
> No migration, no schema change, no server code change, no cache (Rule 1 unaffected: the flag comes from the payment-method list the page already loads live).

## What changed

**Tenant invoice (share image + print)** — `app/(dashboard)/(protected)/billing/components/TenantInvoice.tsx`
- When there is no active payment method, the area that used to say "ติดต่อผู้ดูแลหอเพื่อชำระเงิน" is now a bordered box (`PayOwnerBox`, `data-testid="tenant-pay-owner-box"`):
  "ชำระเงินกับผู้ดูแลหอโดยตรง" + dorm name + "โทร {phone || mobile}" (same number as the invoice header). No phone → no phone line.
- No QR is drawn. No wording about setting up payment. PAID bills keep the "ชำระแล้ว" stamp.
- One component feeds both the share image (`invoiceShareImage.tsx`) and the print sheet (`TenantInvoicePrintSheet.tsx`), so S3–S5 are all covered.

**Owner bill view / sample bill** — `InvoicePreviewDialog.tsx` + `BillingPageClient.tsx`
- New required prop `hasActivePaymentMethod`; the page passes `paymentMethods.length > 0` (list is already active-only).
- When false: dashed box under the total (`data-testid="owner-payment-placeholder"`) "ยังไม่ได้ใส่ช่องทางชำระเงิน · ใส่แล้ว QR พร้อมเพย์จะแสดงตรงนี้" + link "ใส่ช่องทางชำระเงิน" → `/settings/payment-methods`. Shown for real bills and "บิลตัวอย่าง", not while loading.
- When an active method exists: nothing new renders (existing dorms see no change).

**Strings** — 4 new keys in the K9 group from K9-1 (`messages/key/content/paymentSetup.ts`, `messages/locales/th/content/paymentSetup.ts`):
`paymentSetupPayOwnerTitle`, `paymentSetupPayOwnerPhone` (`โทร {{phone}}`), `paymentSetupOwnerPlaceholder`, `paymentSetupOwnerPlaceholderLink`.

## Bug fix · share image: dorm name broke out of the box (found in owner review)

**Symptom:** share image only (print was fine) — dorm "Test Skip", no phone: the name split into "Test" / "Skip" and the second line spilled below the box border onto the footer.

**Root cause**
1. `invoiceShareImage.tsx:71` — `toBlob(target, {…, skipFonts: true})`. `html-to-image` clones every node and copies its full computed style onto the clone (`node_modules/html-to-image/lib/clone-node.js:164-191`, `cloneCSSStyle`), which includes `width`/`height` in px **as measured on screen**.
2. `skipFonts: true` → the webfont is not in the image, so text is drawn in a fallback font that is a bit wider than on screen. `TenantInvoice.tsx:37-38` already documents this, and that is why the whole image sheet is `whitespace-nowrap` (`:43`).
3. My K9-2 box opted out of that rule: `PayOwnerBox` had `whitespace-normal` on the box (`TenantInvoice.tsx:240`, before the fix). "Test Skip" fit on one line on screen, wrapped to two in the image, but the `<p>` and the box kept their one-line px height → the second line overflowed the border.
4. Print is unaffected: `window.print()` lays out the live DOM, nothing is frozen.

**Fix (image variant only)**
- New `imageTextLines.ts`: decides line breaks in code — the whole text if it is ≤ 32 characters (`IMAGE_LINE_MAX_CHARS`, sized for the widest glyphs in the ~470px box), otherwise greedy lines at word boundaries (`Intl.Segmenter('th')`, so Thai names without spaces split between words; fallback = spaces), hard split only for a single token longer than the limit, never separating a vowel/tone mark from its letter.
- `PayOwnerBox` image branch: every line (title, each name line, each phone line) is its own `whitespace-nowrap` `<p>`; the box no longer has `whitespace-normal`. Each line's frozen height is exactly one line, so the box height always adds up — with or without the phone line.
- Print branch: same classes and markup as before (one name `<p>`, `whitespace-normal`). No wording changed.

**Tests (red first: 6 failing + missing module)**
- `imageTextLines.spec.ts`: "Test Skip" stays one line; exactly-at-limit stays one line; long Latin name wraps at spaces; long Thai name with no spaces wraps at word boundaries with no line starting with a combining mark; over-long token hard-split; whitespace collapsed, no empty lines.
- `TenantInvoice.spec.tsx`: image box — every `<p>` is no-wrap and the box has no `whitespace-normal` (without phone / with phone / long name); "Test Skip" = one name line; long name = several lines keeping every character; print box unchanged (`whitespace-normal`, single name line).
- `invoiceShareImage.spec.tsx`: the DOM handed to `html-to-image` for "Test Skip" with no phone has exactly 2 lines, both no-wrap.
- E2E `noPaymentInvoice.e2e-spec.ts`: new step downloads the real share image ("ดาวน์โหลดรูป") of a no-payment bill; with `E2E_SCREENSHOT_DIR` it saves it. I checked that image by eye: "E2E Billing" (no phone) sits on one line inside the box, footer clear.
- **Not covered in a real browser:** long names and the phone line in the actual capture — jsdom can't measure layout, so those are covered by structure tests (one no-wrap line per `<p>`). Please check with checklist item 6.

**Note (not changed, pre-K9):** the address line and the payment label under a QR (`TenantInvoice.tsx:56`, `:212`) also use `whitespace-normal` in the image and could hit the same effect with long text. Out of K9-2 scope; propose as a separate piece if you see it.

## Flags for the owner

1. **Message group name:** the brief/plan call it `k9PaymentSetup`; K9-1 shipped it as `paymentSetup` (`MessageKeyMap.content.paymentSetup*`). I added the K9-2 strings to that same group rather than renaming merged code. All K9 Thai text is still in one file. Say if you want it renamed.
2. **Phone interpolation:** the phone is inserted with `escapeValue: false` (React already escapes). Without it i18next would print `/` as `&#x2F;` for numbers like "02-123-4567 / 081…".
3. **A dorm with only inactive methods** also gets the tenant box and owner placeholder (decision 6: "has payment info" = at least one active method).
4. **E2E fixture has no printable QR:** after restoring the "E2E Billing" bank method, the invoice prints its bank details but no QR (`resolvePaymentQr` gets no usable `qrPayload` for that dev row). This predates K9 and is not caused by it — so the "QR comes back" part of checklist item 4 is only proven by unit tests (`TenantInvoice.spec.tsx` Rule T5) and needs your manual check with a real PromptPay number.
5. Share image is verified by a component wiring test (the DOM handed to `html-to-image` contains the box), not by E2E.

## Tests

| Rule | Where |
|---|---|
| T1 box with dorm name + phone (and mobile fallback) | `TenantInvoice.spec.tsx` (print + image) |
| T2 no phone → name only, no "โทร" | `TenantInvoice.spec.tsx` |
| T3 never a QR without a method | `TenantInvoice.spec.tsx`, E2E |
| T4 never mentions setup ("ใส่ช่องทาง"/"ตั้งค่า"/"ยังไม่ได้ใส่") | `TenantInvoice.spec.tsx`, E2E print sheet |
| T5 with a method: unchanged, no box | `TenantInvoice.spec.tsx`, E2E after restore |
| Share image: box lines never wrap by themselves; name split in code | `imageTextLines.spec.ts`, `TenantInvoice.spec.tsx`, `invoiceShareImage.spec.tsx`, E2E download |
| O1 dashed placeholder + link (FINALIZED and LIVE_PREVIEW) | `InvoicePreviewDialog.spec.tsx`, E2E |
| O2 no placeholder with an active method | `InvoicePreviewDialog.spec.tsx` |
| Wiring: page flag (none / only inactive / active) | `BillingPageClient.spec.tsx` |
| Wiring: print sheet + share image render the box | `TenantInvoice.spec.tsx`, `invoiceShareImage.spec.tsx` |
| No blocking: generate + publish-all + print with no method | `e2e/billing/noPaymentInvoice.e2e-spec.ts` |

TDD: specs written first — 12 failed (red) for the missing box/placeholder; T3/T4/T5/O2 passed from the start (they guard existing behaviour). Then implementation → green.

## Gates

After the share-image fix (2026-12-10, re-run in full):

| Gate | Result |
|---|---|
| `pnpm lint` | ✅ clean |
| `pnpm exec tsc --noEmit` | ✅ 0 errors |
| `pnpm test` | ✅ 617 files / 3844 tests |
| `pnpm test:int` | ✅ 36 files / 171 tests (no repository change; run as required) |
| `pnpm build` (`next-env.d.ts` restored) | ✅ |
| `pnpm test:e2e` — `e2e/billing/noPaymentInvoice.e2e-spec.ts` | ✅ 5/5 (incl. new share-image download step) |
| `pnpm test:e2e` — full suite | not re-run after the fix (asked: K9-2 spec only). Earlier full run: 45 passed, 1 skipped, 1 failed + 6 did not run in `e2e/plan-purchase/planPurchase.e2e-spec.ts` on its own data guard — "แผน Reference ของ tenant E2E ต่ออายุไม่ได้ (ปิดขาย/ฟรี)". Dev-data state (E2E tenant on the Reference plan), not K9 code. |
| `make e2e-prodlike` | not run (release gate) |

## Commits

1. `feat(billing): pay-the-owner box on tenant invoices without a payment method (K9-2)`
   — `TenantInvoice.tsx`, `imageTextLines.ts`, `imageTextLines.spec.ts`, `TenantInvoice.spec.tsx`, `invoiceShareImage.spec.tsx`, `messages/key/content/paymentSetup.ts`, `messages/locales/th/content/paymentSetup.ts`
2. `feat(billing): owner bill view placeholder when no active payment method (K9-2)`
   — `InvoicePreviewDialog.tsx`, `InvoicePreviewDialog.spec.tsx`, `BillingPageClient.tsx`, `BillingPageClient.spec.tsx`
3. `test(e2e): bills without a payment method (K9-2)`
   — `e2e/billing/noPaymentInvoice.e2e-spec.ts`, `e2e/support/paymentSetupSkip.ts`
4. `docs(keen): K9-2 result and plan as-built notes`
   — `docs/keen/k9-onboarding-skip-payment-plan.md`, `docs/keen/K9-2-RESULT.md`

Each message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Owner commands

None — no migration, no seed, no data script.

## Owner checklist (ไทย, ≤10 นาที)

1. หอที่ยังไม่ใส่ช่องทางชำระเงิน (หรือปิดใช้งานทุกช่องทาง) → สร้างบิลและกด "เผยแพร่ทั้งหมด" ได้ตามปกติ
2. กด "ดูบิล" (ทั้งบิลจริงและบิลตัวอย่าง) → เห็นกล่องเส้นประ "ยังไม่ได้ใส่ช่องทางชำระเงิน · ใส่แล้ว QR พร้อมเพย์จะแสดงตรงนี้" และลิงก์ "ใส่ช่องทางชำระเงิน" กดแล้วไปหน้าช่องทางชำระเงิน
3. แชร์รูปใบแจ้งหนี้ และ "พิมพ์ใบแจ้งหนี้ทั้งหมด" → เห็นกล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" + ชื่อหอ + เบอร์โทร ไม่มี QR และไม่มีคำว่า "ตั้งค่า" หรือ "ใส่ช่องทาง"
4. ใส่ช่องทางพร้อมเพย์ (เบอร์จริง) แล้วแชร์/พิมพ์บิลเดิมอีกครั้ง → มี QR พร้อมเพย์ทันที ไม่ต้องสร้างบิลใหม่
5. หอที่มีช่องทางชำระเงินอยู่แล้ว → ดูบิล/แชร์/พิมพ์ เหมือนเดิมทุกอย่าง ไม่มีกล่องใหม่
6. แชร์รูปใบแจ้งหนี้ของหอ "Test Skip" (ไม่มีเบอร์) และหอที่ชื่อยาวมาก + มีเบอร์ → ชื่อหอสั้นอยู่บรรทัดเดียว ชื่อยาวขึ้นบรรทัดใหม่ภายในกรอบ ไม่มีตัวหนังสือล้นออกนอกกรอบหรือทับข้อความด้านล่าง
