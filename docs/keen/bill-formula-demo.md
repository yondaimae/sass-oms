# Bill formula for the landing-site demo

> Status: reference only — read from the code on `develop` (2026-12-02). No code was changed.
> Purpose: exact per-room bill formula for a public demo page on the landing site (other repo).

## 1. Formula (per room)

Main function: `BillingCalculationService.calculateForRoom` — `server/billing/domain/services/billingCalculation.service.ts:82-157`

| Line | How it's computed | Always on the bill? | Code |
|---|---|---|---|
| Rent | the room's `baseRent` | **Always** | `billingCalculation.service.ts:85-91` |
| Water / Electricity | `(curr − prev) × unitPrice`, computed when the meter reading is saved (not when the bill is generated) | Only if that month's reading exists | `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts:89`, `server/meter/domain/entities/meterRecord.entity.ts:111`; bill line at `billingCalculation.service.ts:93-102` |
| Subscriptions | fixed monthly add-on for one room (e.g. parking, internet) | Optional | `billingCalculation.service.ts:104-113` |
| Common fees | full amount on every room, whatever "method" is set; 0-baht fees are skipped | Optional | `billingCalculation.service.ts:115-127` (comment `:116-117`) |
| Adjustments | discount (subtracted) or surcharge (added) for one room | Optional | `billingCalculation.service.ts:129-139` (sign flip `:130`) |
| Special charges | one-off items, can carry over from a previous month | Optional | `billingCalculation.service.ts:141-151` |
| **Total** | `floorBaht(sum of all lines)` | | `billingCalculation.service.ts:155` |

- **Unit price:** one rate per workspace per utility type, chosen by the billing month (`UtilitySetting.effectiveFromCycle`, `prisma/schema/billing.prisma:35-48`).
- **No rate set:** the meter reading is rejected (`meterRecordCreate.orchestrator.ts:70`).
- **Reading lower than the previous one:** rejected (`server/meter/applications/dto/meterRecord.dto.ts:29`).

## 2. Rounding

- **Utility line:** `roundMoney(x, 2)` = `Math.round(x*100)/100` (`server/share/libs/money.ts:5-8`).
  - Positive amounts round half-up; negative amounts round half toward +∞.
  - Plain float math, so exact `.xx5` cases can go either way (e.g. `1.005` → `1.00`).
- **Other lines** (rent, fees, discounts) are not rounded in code — stored as entered, capped at 2 dp by `InvoiceItem.amount` `Decimal(12,2)` (`prisma/schema/billing.prisma:242`).
- **Total:** `Math.floor(roundMoney(sum, 2))` → always **rounded down to whole baht** (`money.ts:12-14`). Stored as `Decimal(12,2)` (`billing.prisma:218`) but always a whole number — the bill never exceeds the sum of its lines.
- **Precision stored:**

  | Value | Stored as | Code |
  |---|---|---|
  | Unit price | 4 dp | `prisma/schema/meter.prisma:11`, `billing.prisma:40` |
  | Readings | 2 dp | `meter.prisma:9-10` |
  | Utility amount | 2 dp | `meter.prisma:12` |
  | Base rent | 4 dp | `prisma/schema/rooms.prisma:13` |

- **Precision displayed:** unit prices show 2–4 dp as entered (`formatUnitPrice`, `money.ts:25`); money always 2 dp.
- **Decimal readings are accepted:** column `Decimal(10,2)`, client converts with `Number()` (`app/(dashboard)/(protected)/meter-record/components/meterRecord.types.ts:126,142`).

## 3. Real calculation output

Computed by calling the real `MeterRecordEntity.create` + `BillingCalculationService.calculate` (throwaway vitest spec, deleted afterwards). Water 18.00/unit, electricity 7.50/unit, no other lines.

| Room | Rent | Water (before → after) | Electric (before → after) | Water cost | Electric cost | Other | Sum of lines | **Total** |
|---|---|---|---|---|---|---|---|---|
| 101 | 3,000 | 120 → 128 (8 units) | 2,450 → 2,580 (130 units) | 144.00 | 975.00 | 0 | 4,119.00 | **4,119** |
| 102 | 3,500 | 340 → 351 (11 units) | 1,200 → 1,389 (189 units) | 198.00 | 1,417.50 | 0 | 5,115.50 | **5,115** |
| 103 | 2,800 | 75 → 79 (4 units) | 860 → 913.5 (53.5 units) | 72.00 | 401.25 | 0 | 3,273.25 | **3,273** |

- Rooms 102 and 103 show the total rounding down (.50 and .25 dropped).
- None of the three lines needed 2-dp line rounding. Extra case that does: electricity 860.3 → 913.6 = 53.3 units (float: 53.30000000000007) → line 399.75, total floors to 3,271.

**Default prices:** water 18/unit is realistic (typical 15–25). Electricity 7.50 matches common dorm practice (7–8), but a 2018 OCPB notice on residential rental business (2561) appears to limit dorms with 5+ rooms to the utility authority's rate (~4–5 baht/unit) — **not verified, check before publishing**. Suggested demo defaults: water 18, electricity 7 (or ~5 to be safe); rent 2,500–4,500 for a 20–60 room dorm.

## 4. Leave out of the public demo

- **Total rounded down:** show it but explain it, otherwise "5,115.50 → 5,115" looks like a bug.
- **Common fee methods:** every fee is charged in full to every room even though the UI offers FIXED / PER_ROOM / PER_PERSON (`billingCalculation.service.ts:117`) — a "split per person" demo would misrepresent the app.
- **Discounts, surcharges, carried-over special charges:** need editing rules and history (`deferredSourceId`).
- **Mid-month rate changes:** rate is chosen by billing month; correcting a reading also shifts the next month's starting number.
- **4-dp unit prices:** real but confusing — use whole or 2-dp rates.
- **Minimum charges, tiered rates, per-room rate overrides:** **don't exist in the app** — don't show them. "Price tiers" in the code only means rent levels when bulk-creating rooms (`server/rooms/applications/room-batch-create/roomBatchCreate.orchestrator.ts:64`).
