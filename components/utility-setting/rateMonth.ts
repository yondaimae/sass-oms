import {monthOptions} from "@/app/(dashboard)/(protected)/billing/components/billing.types";

export const rateMonthLabel = (cycleMonth: number, cycleYear: number) =>
    `${monthOptions.find((m) => m.value === cycleMonth)?.shortLabel ?? cycleMonth} ${cycleYear}`;

// effectiveFromCycle = ปี*100+เดือน (null = ใช้ได้ตั้งแต่ต้น) — docs/fix/billing/rate-change-flow.md D2
export const rateStartLabel = (effectiveFromCycle: number | null | undefined): string | null =>
    effectiveFromCycle ? `เริ่มใช้ ${rateMonthLabel(effectiveFromCycle % 100, Math.floor(effectiveFromCycle / 100))}` : null;

// แสดงทั้งหน้าตั้งค่าอัตราและใต้ช่องราคาในฟอร์ม — docs/fix/billing/unit-price-four-decimals.md
export const UNIT_PRICE_ROUND_DOWN_HINT = 'ถ้าปัดอัตรา ให้ปัดลง เพื่อไม่ให้เกินอัตราจริงตามประกาศ สคบ.';
