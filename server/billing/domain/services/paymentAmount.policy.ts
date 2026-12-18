import {roundMoney} from "@/server/share/libs/money";

// Phase 1 ไม่รับชำระบางส่วน: ยืนยันชำระ/แทนที่สลิปได้เมื่อยอด ≥ ยอดบิล (เทียบระดับสตางค์) — โอนเกินรับได้
// docs/fix/billing/confirm-payment-full-amount.md Rule A/E
export function isBelowBillTotal(amount: number, grandTotal: number): boolean {
    return roundMoney(amount, 2) < roundMoney(grandTotal, 2);
}
