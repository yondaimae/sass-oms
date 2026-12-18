# Technical Plan: Billing Detail & Status Update (v4)

**Date:** 2026-06-25 (v4 — global actions in summary card, table details only)

---

## 1. Core Design Change from v3

| Concern | v3 (current) | v4 (new) |
|---|---|---|
| Action buttons location | **Per table row** (Create Invoice / Change Status) | **Global — inside Cycle Summary Card only** |
| Table rows | Detail + action buttons | **Detail only** — no buttons |
| Checkboxes | Row checkboxes + Select All | **Removed** — global action handles all rooms |
| Bottom fixed bar | Floating "สร้าง Invoice (X ห้อง)" button | **Removed** |
| Per-row "เปลี่ยนสถานะ" | Targets individual invoice | **Removed** |

---

## 2. Global Action Button Logic (Summary Card)

The colored status banner gains a right-aligned action button:

| Cycle Status | Button label | Action |
|---|---|---|
| No cycle | สร้างรอบบิล | `invoiceBatchCreateAction` with all eligible room IDs |
| DRAFT | เผยแพร่ทั้งหมด | `billingCyclePublishAction(cycleId)` — publishes cycle + all invoices |
| PUBLISHED | ยืนยันชำระแล้วทั้งหมด | `billingCycleMarkPaidAction(cycleId)` — marks cycle + all PAID |
| PAID | *(hidden)* | — |

**"No cycle" guard:** Button is disabled (or hidden) when `!isBillingWindowOpen`.  
**"No cycle" limit:** Uses `[...eligibleIds].slice(0, MAX_ROOMS_PER_GENERATION)` — silently creates for up to 50 rooms; shows a toast warning if rooms exceed limit.

All buttons open `isGlobalActionModalOpen` for confirmation, except "No cycle" which creates directly (no modal needed — no destructive consequence).

---

## 3. State Changes

### Removed state
| Variable | Reason |
|---|---|
| `selectedRoomIds: Set<string>` | No more row selection |
| `changeStatusTarget: ChangeStatusTarget \| null` | Replaced by cycle-level global action |
| `isRegeneratingId: string \| null` | Per-row regenerate removed |
| `isOverLimit` | No row selection |
| `selectedCount` | No row selection |
| `allEligibleSelected` | No select-all checkbox |
| `canGenerate` | Replaced by `canGlobalCreate` |

### Added state
```ts
const [isGlobalActionModalOpen, setIsGlobalActionModalOpen] = useState(false);
const [isGlobalActing, setIsGlobalActing] = useState(false);
```

### Kept / renamed
- `eligibleIds` memo — still needed for `handleGlobalCreate` (gets room IDs without invoices)
- `isGenerating` → merged into `isGlobalActing`
- `isChangingStatus` → merged into `isGlobalActing`
- `isBillingWindowOpen`, `readyRoomCount` — still shown in summary

### Removed handlers
- `handleSelectAll`, `handleToggleRoom`
- `handleRegenerateInvoice`
- `handleChangeStatus` (per-invoice)
- `handleGenerate` (replaced)

### New handlers
```ts
const canGlobalCreate = !existingCycle && isBillingWindowOpen && eligibleIds.size > 0 && !isGlobalActing;

const handleGlobalCreate = async () => {
    if (!canGlobalCreate) return;
    setIsGlobalActing(true);
    try {
        const roomIds = [...eligibleIds].slice(0, MAX_ROOMS_PER_GENERATION);
        if (eligibleIds.size > MAX_ROOMS_PER_GENERATION) {
            toast.warning(`สร้าง Invoice สำหรับ ${MAX_ROOMS_PER_GENERATION} ห้องแรก (ทั้งหมด ${eligibleIds.size} ห้อง)`);
        }
        const result = await invoiceBatchCreateAction({cycleMonth, cycleYear, roomIds});
        if (isResponseError(result)) { toast.error(t(result.message)); return; }
        toast.success("สร้างรอบบิลสำเร็จ");
        setIsFetch(true);
        setCycleInvoiceFetchTrigger((k) => k + 1);
    } catch { toast.error(t(MessageKeyMap.error.common)); }
    finally { setIsGlobalActing(false); }
};

const handleGlobalChangeStatus = async () => {
    if (!existingCycleId || !existingCycle) return;
    setIsGlobalActing(true);
    try {
        const result = existingCycle.status === 'DRAFT'
            ? await billingCyclePublishAction(existingCycleId)
            : await billingCycleMarkPaidAction(existingCycleId);
        if (isResponseError(result)) { toast.error(t(result.message)); return; }
        toast.success("อัปเดตสถานะสำเร็จ");
        setIsGlobalActionModalOpen(false);
        setIsFetch(true);
        setCycleInvoiceFetchTrigger((k) => k + 1);
    } catch { toast.error(t(MessageKeyMap.error.common)); }
    finally { setIsGlobalActing(false); }
};
```

---

## 4. Cycle Summary Card — Updated Layout

The colored banner now contains the global action button inline:

```tsx
{(() => {
    const style = getCycleStyle(existingCycle?.status ?? null);
    return (
        <div
            className="mt-3 flex items-center justify-between gap-3 rounded-lg p-3 text-sm font-medium"
            style={{backgroundColor: style.bg, color: style.text}}
        >
            <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 shrink-0"/>
                <span className="truncate">
                    {existingCycle
                        ? `มีรอบบิล · สถานะ: ${existingCycle.status}${existingCycle.status === 'DRAFT' && eligibleIds.size > 0 ? ` · ยังมี ${eligibleIds.size} ห้องที่ยังไม่ได้ออกบิล` : ''}`
                        : 'ยังไม่มีรอบบิลสำหรับเดือนนี้'}
                </span>
                {existingCycle && (existingCycle.totalAmount ?? 0) > 0 && (
                    <span className="shrink-0 font-semibold">
                        · ยอดรวม {formatCurrency(existingCycle.totalAmount ?? 0)} บาท
                    </span>
                )}
            </div>
            {/* Global action button */}
            {!existingCycle && (
                <Button size="sm" variant="outline" className="shrink-0"
                        disabled={!canGlobalCreate || isGlobalActing}
                        onClick={handleGlobalCreate}>
                    {isGlobalActing ? 'กำลังสร้าง...' : 'สร้างรอบบิล'}
                </Button>
            )}
            {(existingCycle?.status === 'DRAFT' || existingCycle?.status === 'PUBLISHED') && (
                <Button size="sm" variant="outline" className="shrink-0"
                        disabled={isGlobalActing}
                        onClick={() => setIsGlobalActionModalOpen(true)}>
                    {existingCycle.status === 'DRAFT' ? 'เผยแพร่ทั้งหมด' : 'ยืนยันชำระแล้วทั้งหมด'}
                </Button>
            )}
        </div>
    );
})()}
```

> The progress bar (`selectedCount / MAX_ROOMS_PER_GENERATION`) is also removed since there is no more row selection. The summary now shows `readyRoomCount` and `eligibleIds.size` inline in the banner.

---

## 5. Table Changes

### Removed columns
- **Checkbox column** (col 1) — no row selection
- **ดำเนินการ column** (col 8) — no per-row action buttons

### Final column spec (8 → 7 columns)

| # | Column | Content |
|---|---|---|
| 1 | ห้อง | Room number |
| 2 | ค่าเช่า | Base rent |
| 3 | มิเตอร์น้ำ | Usage in หน่วย, or "ยังไม่บันทึก" badge |
| 4 | มิเตอร์ไฟ | Usage in หน่วย, or "ยังไม่บันทึก" badge |
| 5 | บริการเสริม | Count |
| 6 | ยอดรวม | Invoice grand total or `—` |
| 7 | สถานะ | `InvoiceStatusBadge` or `—` |
| 8 | ดูบิล | Eye preview button (unchanged) |

`colSpan` in empty state row → **8**

### Mobile card changes
- Remove checkbox
- Remove "สร้าง Invoice" / "เปลี่ยนสถานะ" buttons from card top-right
- Show: Room number, rent, invoice total, meter usage, preview button
- Status badge shown inline (no action)

---

## 6. Global Action Confirmation Modal

```tsx
<Dialog open={isGlobalActionModalOpen} onOpenChange={setIsGlobalActionModalOpen}>
    <DialogContent className="sm:max-w-sm">
        <DialogHeader>
            <DialogTitle>ยืนยันการเปลี่ยนสถานะ</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/50 p-4 text-sm">
                <p className="text-foreground">
                    {existingCycle?.status === 'DRAFT'
                        ? `เผยแพร่รอบบิล — Invoice ทุกห้อง (${cycleInvoices.length} รายการ) จะถูกเผยแพร่พร้อมกัน`
                        : `ยืนยันชำระเงินทุกห้อง — Invoice ทั้งหมด (${cycleInvoices.length} รายการ) จะถูกบันทึกเป็นชำระแล้ว`}
                </p>
            </div>
            <div className="flex justify-end gap-3">
                <Button variant="outline" disabled={isGlobalActing}
                        onClick={() => setIsGlobalActionModalOpen(false)}>ยกเลิก</Button>
                <Button disabled={isGlobalActing} onClick={handleGlobalChangeStatus}>
                    {isGlobalActing
                        ? <><Spinner/> กำลังอัปเดต...</>
                        : existingCycle?.status === 'DRAFT' ? 'เผยแพร่' : 'ยืนยันชำระแล้ว'}
                </Button>
            </div>
        </div>
    </DialogContent>
</Dialog>
```

---

## 7. Imports Cleanup

### Removed imports
| Import | Reason |
|---|---|
| `Checkbox` (component) | No row selection |
| `Sparkles` (icon) | Was on bottom bulk button |
| `RefreshCw` (icon) | Was on per-row regenerate |
| `invoiceMarkPaidAction` | Global action uses `billingCycleMarkPaidAction` instead |
| `invoiceRegenerateAction` | Per-row regenerate removed |
| `ChangeStatusTarget` type | Replaced by `isGlobalActionModalOpen` |

### Added imports
| Import | Reason |
|---|---|
| `billingCycleMarkPaidAction` | Global PUBLISHED → PAID action |

---

## 8. Also Removed (UI)

- The **progress bar** section (`selectedCount / MAX_ROOMS_PER_GENERATION`) inside the cycle summary
- The **overflow limit warning** (`isOverLimit` banner)
- The **bottom fixed action bar** (`fixed inset-x-0 bottom-0 ...`) + spacer `h-20 sm:hidden`
- `useEffect` that cleared `selectedRoomIds` on month/year change

---

## 9. No Backend Changes

All backend work from v3 is complete and unchanged.

---

## 10. File Change Summary

### Modified (frontend only)
```
app/billing/page.tsx
  ── Remove: selectedRoomIds, changeStatusTarget, isRegeneratingId state
  ── Remove: handleSelectAll, handleToggleRoom, handleRegenerateInvoice, handleChangeStatus
  ── Remove: handleGenerate, canGenerate, isOverLimit, selectedCount, allEligibleSelected
  ── Remove: bottom fixed action bar + progress bar + overflow warning
  ── Remove: table Checkbox column + ดำเนินการ column
  ── Remove: per-row action buttons in mobile cards
  ── Add: isGlobalActionModalOpen, isGlobalActing state
  ── Add: handleGlobalCreate, handleGlobalChangeStatus, canGlobalCreate
  ── Add: global action button inside colored status banner
  ── Add: Global Action Confirmation modal (replaces Change Status modal)
  ── Update: colSpan 9→8, mobile card layout
  ── Remove imports: Checkbox, Sparkles, RefreshCw, invoiceMarkPaidAction, invoiceRegenerateAction
  ── Add import: billingCycleMarkPaidAction
```

---

## 11. Quality Gates

- [ ] `pnpm build` — passes
- [ ] `pnpm lint` — no new errors
- [ ] `pnpm test` — all 70 tests still pass (no backend changes)
- [ ] Manual: No cycle → "สร้างรอบบิล" button shows in gray banner, disabled before cutoff day
- [ ] Manual: DRAFT cycle → "เผยแพร่ทั้งหมด" shows in amber banner
- [ ] Manual: PUBLISHED cycle → "ยืนยันชำระแล้วทั้งหมด" shows in blue banner
- [ ] Manual: PAID cycle → no action button, green banner
- [ ] Manual: Table rows contain no buttons
- [ ] Manual: Mobile cards contain no action buttons
- [ ] Manual: Invoice preview (ดูบิล) still works

---

## 12. Self-Review vs. CLAUDE.md

| Requirement | Status |
|---|---|
| `"use client"` on page | ✅ unchanged |
| fetch-on-flag pattern | ✅ unchanged |
| `isResponseError` guard on all actions | ✅ both `handleGlobalCreate` and `handleGlobalChangeStatus` guard |
| `useMemo` for derived state | ✅ `eligibleIds` retained, `roomBillingData` unchanged |
| Mobile card + desktop table | ✅ both updated |
| No new backend files | ✅ all backend done in v3 |
