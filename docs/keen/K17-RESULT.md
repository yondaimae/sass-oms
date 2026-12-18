# K17 RESULT · Payment-methods page tidied for phones

> Branch `feat/settings/k17-payment-methods-mobile` (cut from `develop` @ `9d4336d`). **Nothing committed, pushed or merged.**
> Plan: `docs/feature/settings/k17-payment-methods-mobile.md` (status → ✅ Implemented, as-built notes added). Date: 2026-12-10.
> UI only: no server code, schema, migration, cache or data change. The K9-1 skip box (`PaymentSetupSkip.tsx`), the 2-method cap and permissions are unchanged.

## What changed

| Point | Before | After | Files |
|---|---|---|---|
| 1 · list on a phone | 5-column table scrolling sideways (K16 stopgap) | one card per method: QR thumbnail, label, type + PromptPay id or bank, account name · number (bank only), active badge, ⋯ menu with แก้ไข/ลบ. Desktop keeps the table (`sm:hidden` cards / `hidden sm:block` table in the same file, so the K16 guard passes). The skeleton now shows mobile cards. | `payment-methods/page.tsx`, new `components/PaymentMethodCard.tsx`, new `components/paymentMethodDisplay.tsx` (StatusBadge/QrThumbnail/ChannelDetail moved out of the page unchanged, plus `paymentTypeLabel`) |
| 2 · no methods | card with "ไม่พบข้อมูล" + "แสดง 0 จาก 2"; add button only at the top | dashed empty-state card: wallet icon, what the page is for, a line saying bills can still be sent, and one add button. The top add button is hidden while the list is empty. The K9-1 skip box stays in the same place, above it. | new `components/PaymentMethodEmptyState.tsx` |
| 3 · add icon | `Building2` | `Plus` | `payment-methods/page.tsx` |
| 4 · "จัดการพื้นที่ทำงานทั้งหมด" | outline button above every `/settings` page (settings layout) | removed from the settings layout. Shown only in the onboarding shell's top row (left; sign-out stays on the right), where there is no sidebar. Once setup is complete, the pinned sidebar item "พื้นที่ทำงาน" is the way to `/workspaces`. Same text; the button is now ghost/small to match sign-out. | `settings/layout.tsx`, `components/settings/onboarding-shell.tsx`, `components/settings/workspace-manage-link.tsx` |
| 5 · gap under card header | ~40px (`Card gap-6 py-6` + header `pb-4`) | page card `gap-0 py-0`, header `px-4 pt-4 pb-3` (~12px). Shared `Card` and skeleton untouched. | `payment-methods/page.tsx` |

**New Thai strings:** message group `paymentMethodPage`, so Norm can edit them in one place. The files are `messages/key/content/paymentMethodPage.ts` and `messages/locales/th/content/paymentMethodPage.ts`, both registered in their `index.ts`.

| key | text |
|---|---|
| `paymentMethodEmptyTitle` | ยังไม่มีช่องทางรับเงิน |
| `paymentMethodEmptyMessage` | ใส่บัญชีธนาคารหรือพร้อมเพย์ของหอ แล้วบิลที่ส่งให้ผู้เช่าจะแสดงเลขบัญชีหรือ QR ให้โอนเข้าบัญชีคุณได้เลย |
| `paymentMethodEmptyNote` | ยังไม่ใส่ก็ส่งบิลได้ตามปกติ — บิลจะให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง |
| `paymentMethodEmptyAddButton` | เพิ่มช่องทางชำระเงิน |

The existing hard-coded strings on the page stay where they are, as approved.

## Tests

| Rule | Test | File | Before code |
|---|---|---|---|
| A | PromptPay id / bank, name, number / active state on the card | `components/PaymentMethodCard.spec.tsx` | ❌ red (file missing) |
| A | one mobile card per method next to the table | `payment-methods/page.spec.tsx` | ❌ red |
| A | at 375px every counted method is a visible card, table hidden, `scrollWidth ≤ 375` | `e2e/settings/mobileListRows.e2e-spec.ts` (rewritten from rows to cards) | not run red (see note) |
| B | card menu calls edit/delete | `PaymentMethodCard.spec.tsx` | ❌ red |
| B | at 375px the card menu opens with แก้ไข and ลบ | `mobileListRows.e2e-spec.ts` | not run red (see note) |
| C | desktop still shows the table | `mobileListRows.e2e-spec.ts` (unchanged) | ✅ |
| D | empty state explains the page and has one add button that opens the form | `components/PaymentMethodEmptyState.spec.tsx` | ❌ red |
| D | empty state never says ต้องใส่/จำเป็น/ก่อนส่งบิล, and no raw keys | same | ❌ red |
| D | page shows the empty state instead of the list, with no top add button | `page.spec.tsx` | ❌ red |
| E | onboarding dorm sees the skip box together with the empty state | `page.spec.tsx` | ❌ red |
| E | K9-1 skip box behaviour | `PaymentSetupSkip.spec.tsx`, `e2e/settings/skipPaymentSetup.e2e-spec.ts` (unchanged) | ✅ |
| F | add button disabled at 2, enabled below 2 | `page.spec.tsx` | ✅ (guards existing behaviour) |
| G | onboarding shell shows the workspace link with `view_workspace`, hides it without | `components/settings/onboarding-shell.spec.tsx` | ❌ red (with permission) / ✅ (without) |
| G | settings layout no longer renders the workspace link (complete + incomplete) | `settings/layout.spec.tsx` (2 old assertions replaced) | ❌ red |
| wiring | K16 guard: table hidden below `sm` has `sm:hidden` cards in the same file | `architecture/mobileListVisibility.spec.ts` (unchanged) | ✅ |

Note: I rewrote E2E Rules A and B before the implementation but didn't run them red first. They select `data-testid="payment-method-card"`, which did not exist before K17, so they could not have passed. All the unit and component reds above were confirmed by running them.

## Gates

| Gate | Result |
|---|---|
| `pnpm lint` | ✅ clean |
| `pnpm exec tsc --noEmit` | ✅ 0 errors |
| `pnpm test` | ✅ 623 files / 3884 tests |
| `pnpm build` (`next-env.d.ts` restored) | ✅ |
| `pnpm test:e2e e2e/settings/mobileListRows.e2e-spec.ts e2e/settings/skipPaymentSetup.e2e-spec.ts` | ✅ 8/8 |
| `pnpm test:e2e` — full suite | ⚠️ 53 passed, 1 skipped, **1 failed + 6 not run**. The failure is `e2e/plan-purchase/planPurchase.e2e-spec.ts`, which stops in `beforeAll` on its own guard "แผน Reference ของ tenant E2E ต่ออายุไม่ได้". This is the known failure until K15 and was not touched here. The skip is the existing cut-off `test.skip` in `meterRecord`. This is the same picture as K16. |
| `pnpm test:int` | not run: no repository or schema touched (plan Verification step 6) |
| `make e2e-prodlike` | not run: the owner runs it at release; no cache, session or replica behaviour is involved |

## Planned commits (not made)

1. `feat(settings): mobile cards, empty state and add icon on payment methods page (K17)`
   — `app/(dashboard)/settings/payment-methods/page.tsx`, `…/components/PaymentMethodCard.tsx`, `…/components/PaymentMethodEmptyState.tsx`,
   `…/components/paymentMethodDisplay.tsx`, `messages/key/content/paymentMethodPage.ts`, `messages/locales/th/content/paymentMethodPage.ts`,
   `messages/key/content/index.ts`, `messages/locales/th/content/index.ts`, `…/components/PaymentMethodCard.spec.tsx`,
   `…/components/PaymentMethodEmptyState.spec.tsx`, `app/(dashboard)/settings/payment-methods/page.spec.tsx`
2. `refactor(settings): show workspace link only in the onboarding shell (K17)`
   — `app/(dashboard)/settings/layout.tsx`, `app/(dashboard)/settings/layout.spec.tsx`, `components/settings/onboarding-shell.tsx`,
   `components/settings/onboarding-shell.spec.tsx`, `components/settings/workspace-manage-link.tsx`
3. `test(e2e): payment methods are cards at 375px (K17)` — `e2e/settings/mobileListRows.e2e-spec.ts`
4. `docs(feature): K17 plan and result` — `docs/feature/settings/k17-payment-methods-mobile.md`, `docs/keen/K17-RESULT.md`

## เช็กลิสต์สำหรับเจ้าของ (ไม่เกิน 10 นาที)

เปิดหน้า `/settings/payment-methods` บนมือถือ (หรือ DevTools ขนาด 375 และ 390px) และบนจอคอม

1. **หอที่ยังไม่มีช่องทาง (0 ช่องทาง, ตั้งค่าครบแล้ว)** — เห็นการ์ดเส้นประ "ยังไม่มีช่องทางรับเงิน" + คำอธิบาย + ปุ่ม "เพิ่มช่องทางชำระเงิน" ปุ่มเดียว (ไม่มีปุ่มบนหัวหน้า) ไม่มีคำว่า "ต้องใส่ก่อนส่งบิล" กดปุ่มแล้วฟอร์มเพิ่มช่องทางเปิด
2. **เพิ่มพร้อมเพย์ 1 ช่องทาง** — กลับมาเห็นการ์ด 1 ใบ: รูป QR เล็ก, ชื่อ, "พร้อมเพย์ · เบอร์", ป้าย "เปิดใช้งาน" และปุ่ม "เพิ่มช่องทางใหม่" (ไอคอน +) บนหัวหน้ากดได้ หน้าไม่เลื่อนซ้าย-ขวา
3. **เพิ่มบัญชีธนาคารเป็นช่องทางที่ 2 (ชื่อบัญชียาวๆ)** — การ์ด 2 ใบ ข้อความยาวตัดบรรทัด ไม่ล้นจอ ปุ่ม "เพิ่มช่องทางใหม่" กดไม่ได้ (ครบ 2) ข้างล่างเขียน "แสดง 2 จาก 2 ช่องทางสูงสุด"
4. **เมนู ⋯ บนการ์ด** — มี "แก้ไข" และ "ลบ" ลองแก้ชื่อ 1 ครั้ง และลบ 1 ช่องทางแล้วยืนยัน ดูว่ารายการอัปเดต
5. **หัวการ์ด** — "รายการช่องทางการชำระเงิน" ชิดรายการ ไม่มีช่องว่างใหญ่ใต้หัว
6. **จอคอม (กว้าง ≥ 1280px)** — ยังเป็นตารางเดิม 5 คอลัมน์ ไม่เห็นการ์ด
7. **หน้าตั้งค่าอื่น (เช่น `/settings/information`, `/settings/utility-rates`) ของหอที่ตั้งค่าครบแล้ว** — ไม่มีปุ่ม "จัดการพื้นที่ทำงานทั้งหมด" ลอยด้านบนแล้ว และเมนู "พื้นที่ทำงาน" บนสุดของแถบเมนูซ้าย (มือถือ: กดปุ่มเมนู) ยังพาไปหน้าเลือกหอได้
8. **หอใหม่ที่ยังตั้งค่าไม่ครบ (onboarding)** — แถวบนสุดเห็น "จัดการพื้นที่ทำงานทั้งหมด" ทางซ้าย และ "ออกจากระบบ" ทางขวา ทุกหน้าตั้งค่า ในหน้าช่องทางชำระเงินเห็นกล่อง "ข้ามไปก่อน ใส่ทีหลังได้" (เหมือนเดิม) อยู่เหนือการ์ด "ยังไม่มีช่องทางรับเงิน" กดข้ามแล้วไปขั้นถัดไป/แดชบอร์ดเหมือนเดิม
