-- The meter reading keeps the rate it was charged at with the same 4 decimals as the rate itself
-- (billing."UtilitySetting"."unitPrice" is DECIMAL(10,4)). DECIMAL(10,2) cut 4.7048 to 4.70: the bill showed 4.70 and a
-- correction after publish recalculated with 4.70 (docs/fix/billing/unit-price-four-decimals.md).
-- Widening the scale keeps every existing value; old rows stay as they were stored (no backfill).
ALTER TABLE "meter"."MeterReading" ALTER COLUMN "unitPrice" SET DATA TYPE DECIMAL(10,4);
