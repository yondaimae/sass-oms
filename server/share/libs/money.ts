/**
 * ปัดจำนวนเงินไปที่จำนวนตำแหน่งทศนิยมที่ระบุ — จุดเดียวที่ทั้งระบบใช้ปัดเงิน (ห้าม Math.round(x*100)/100
 * กระจายอยู่ที่อื่นอีก) decimals: 0 = ปัดเป็นจำนวนเต็ม (ยอดรวมสุดท้าย), 2 = ปัด 2 ตำแหน่ง (ค่าที่คำนวณระหว่างทาง)
 */
export function roundMoney(value: number, decimals: number): number {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
}

// ยอดชำระของบิล: ปัดลงเป็นบาทเต็มเสมอ (ไม่เกินผลรวมรายการ) — ปัด 2 ตำแหน่งก่อนกันเศษ float (0.1 + 0.57 + 0.33 = 0.99999…)
// ดู docs/fix/billing/floor-invoice-total.md
export function floorBaht(value: number): number {
    return Math.floor(roundMoney(value, 2));
}

// อัตราต่อหน่วยเก็บได้ 4 ตำแหน่ง (UtilitySetting / MeterReading Decimal(10,4)) — docs/fix/billing/unit-price-four-decimals.md
export const UNIT_PRICE_MAX_DECIMALS = 4;

export function hasAtMostDecimals(value: number, decimals: number): boolean {
    return roundMoney(value, decimals) === value;
}

// ยอดเงินแสดง 2 ตำแหน่งตายตัว (1234.5 → 1,234.50) — ย้ายมาจาก app/(dashboard)/(protected)/billing/components/billing.types.ts
// ตอน S2a ลบหน้าบิลของหอ (หน้าแผนราคาใช้ต่อ) ดู docs/feature/bakery/S2a-remove-dorm-business-code.md
export function formatCurrency(value: number): string {
    return value.toLocaleString("th-TH", {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

// ราคาต่อหน่วยแสดงตามที่กรอก อย่างน้อย 2 อย่างมาก 4 ตำแหน่ง (7 → 7.00, 4.7048 → 4.7048) ผู้เช่าคูณหน่วยแล้วตรงยอด —
// ยอดเงินยังใช้ formatCurrency (2 ตำแหน่งตายตัว)
export function formatUnitPrice(value: number): string {
    return value.toLocaleString("th-TH", {minimumFractionDigits: 2, maximumFractionDigits: UNIT_PRICE_MAX_DECIMALS});
}
