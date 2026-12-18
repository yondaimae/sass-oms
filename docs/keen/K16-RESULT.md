# K16 RESULT · Rows hidden on phone screens (payment methods, common expenses)

> Branch `fix/ui/mobile-list-rows-hidden` (cut from `develop` @ `46146fa` after `git pull`). **Nothing committed, pushed or merged.**
> Plan: `docs/fix/ui/mobile-list-rows-hidden.md` (status → ✅ Implemented, as-built note added). Date: 2026-12-10.
> No migration, no schema change, no server code change, no cache, no data written (the E2E spec only reads the seeded "E2E Billing" workspace).
> Scope kept to the hidden rows — no redesign of `/settings/payment-methods` (that is K17).

## What changed

**Fix (2 lines)**
- `app/(dashboard)/settings/payment-methods/page.tsx:208` — table wrapper `hidden overflow-x-auto sm:block` → `overflow-x-auto`.
- `app/(dashboard)/settings/common-expenses/page.tsx:177` — same.

Both tables now show at every screen width and scroll sideways on a phone, matching what their loading skeletons (`SettingsListSkeleton hasMobileCards={false}`) already showed. Root cause: these two pages copied the desktop half of the "card `sm:hidden` + table `hidden sm:block`" pattern without any mobile half, so below 640px nothing rendered the rows, while the "แสดง N จาก …" footer sat outside the hidden block and still counted them.

**Guard against a repeat**
- New `architecture/mobileListVisibility.ts` + `.spec.ts` (runs in `pnpm test`): any `.tsx` in `app/` or `components/` with a `<Table` and a `hidden … <bp>:block` class must also have `<bp>:hidden` at the same breakpoint, or be listed in `SPLIT_MOBILE_VIEWS` (today only `MeterRecordTable.tsx` → `MeterMobileList.tsx`). It also checks that pages calling `SettingsListSkeleton hasMobileCards={false}` do not hide their table below `sm`.

**E2E at 375px**
- New `e2e/settings/mobileListRows.e2e-spec.ts` — phone viewport 375×812 in the "E2E Billing" workspace, plus one desktop check at 1280.

## /billing (owner's second example)

Rule D (`/billing` room list and `/rooms` at 375px show every room) was **green before the fix**, so `/billing` does not hide rows and was not touched. Its mobile cards (`BillingRoomList.tsx:63`) render the same `filteredRooms` as the table. If the owner still sees missing rooms on `/billing` on a phone, it is something else (for example the month filter, or the page not scrolled far enough). Please send a screenshot plus the month selected, and we'll trace it separately.

## Tests

| Rule | Test | File | Before fix |
|---|---|---|---|
| A | every payment method the footer counts is a visible row at 375px | `e2e/settings/mobileListRows.e2e-spec.ts` | ❌ red (row `hidden`) |
| A | every common expense is a visible row at 375px | same | ❌ red |
| B | row menu opens with "แก้ไข" and "ลบ" at 375px | same | ❌ red (button not found) |
| C | payment method row still shows at 1280px | same | ✅ |
| D | `/billing` and `/rooms` show every E2E room at 375px | same | ✅ (no stop needed) |
| E | repo scan: no table hidden below a breakpoint without a list for it | `architecture/mobileListVisibility.spec.ts` | ❌ red — named exactly the 2 pages |
| E | detector fixtures: flags missing pair, accepts `sm`/`md` pairs and tables shown everywhere, rejects mismatched breakpoints, ignores `overflow-hidden`, accepts split partner file | same | ✅ |
| wiring | `SPLIT_MOBILE_VIEWS` files exist and the mobile file has `sm:hidden` | same | ✅ |
| wiring | skeleton `hasMobileCards={false}` agrees with its page | same | ❌ red — the same 2 pages |

After the fix, all 10 architecture tests and all 5 E2E tests pass.

## Gates

| Gate | Result |
|---|---|
| `pnpm lint` | ✅ clean |
| `pnpm exec tsc --noEmit` | ✅ 0 errors |
| `pnpm test` | ✅ 620 files / 3869 tests |
| `pnpm test:int` (dev DB, rolled back) | ✅ 36 files / 171 tests |
| `pnpm build` (`next-env.d.ts` restored) | ✅ |
| `pnpm test:e2e e2e/settings/mobileListRows.e2e-spec.ts` | ✅ 5/5 |
| `pnpm test:e2e` — full suite | ⚠️ 53 passed, 1 skipped, **1 failed + 6 not run**: `e2e/plan-purchase/planPurchase.e2e-spec.ts` stops in `beforeAll` on its own guard "แผน Reference ของ tenant E2E ต่ออายุไม่ได้" — the dev E2E tenant is on the Reference plan. This is the same known failure as K9-3 (paused K15 work), not K16. The skip is the existing cut-off `test.skip` in `meterRecord`. The 5 new K16 checks pass in the full run. |
| `make e2e-prodlike` | not run (owner runs at release; no cache/session/replica behaviour involved) |

## Planned commits (not made)

1. `fix(ui): show payment-method and common-expense tables on phone screens (K16)`
   — `app/(dashboard)/settings/payment-methods/page.tsx`, `app/(dashboard)/settings/common-expenses/page.tsx`
2. `test(architecture): guard tables hidden on mobile without a mobile list (K16)`
   — `architecture/mobileListVisibility.ts`, `architecture/mobileListVisibility.spec.ts`
3. `test(e2e): list rows visible at 375px on settings, billing and rooms (K16)`
   — `e2e/settings/mobileListRows.e2e-spec.ts`
4. `docs(fix): K16 plan and result`
   — `docs/fix/ui/mobile-list-rows-hidden.md`, `docs/keen/K16-RESULT.md`

For TDD order in history, commits 2–3 can go before 1. Each message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Owner commands

- None — no migration, no seed, no data script.

## Owner checklist (ไทย, ≤10 นาที — เปิดบนมือถือ หรือ Chrome DevTools โหมดมือถือ กว้างประมาณ 375–390px)

1. เปิด "ช่องทางการชำระเงิน" → เห็นแถวของช่องทางที่มีอยู่ครบ จำนวนตรงกับ "แสดง N จาก 2 ช่องทางสูงสุด" ใต้รายการ
2. ระหว่างโหลดเห็นโครงตาราง และพอโหลดเสร็จตารางยังอยู่ (ไม่หายไปเหลือแค่ตัวนับ)
3. เลื่อนตารางไปทางขวาจนเห็นปุ่ม "…" ของแถว → กดแล้วมีเมนู "แก้ไข" และ "ลบ" (กดแก้ไขแล้วฟอร์มเปิดได้ ไม่ต้องบันทึก)
4. เปิด "ค่าใช้จ่ายส่วนกลาง" → เห็นทุกรายการ จำนวนตรงกับ "แสดง N จาก N รายการ" ลองพิมพ์ค้นหาแล้วรายการกรองถูก
5. เปิดหน้าออกบิล (`/billing`) และหน้าห้องพัก → เห็นการ์ดห้องครบเหมือนเดิม (ไม่เปลี่ยนจากก่อนแก้)
6. เปิดสองหน้าในข้อ 1 และ 4 บนคอมพิวเตอร์ (จอกว้าง) → หน้าตาเหมือนเดิมทุกอย่าง
7. หมายเหตุ: หน้าช่องทางการชำระเงินบนมือถือยังเป็นตารางเลื่อนซ้ายขวา — การออกแบบใหม่ให้เหมาะกับมือถือเป็นงาน K17
