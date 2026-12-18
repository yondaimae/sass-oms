import generatePayload from "promptpay-qr";
import {IResponsePaymentMethod} from "@/server/billing/applications/dto/paymentMethod.dto";
import {withPromptPayAmount} from "@/server/billing/domain/services/thaiQrPayload.service";

export interface PaymentQr {
    value: string;
    // ยอดขึ้นในแอปธนาคารเองหรือไม่ — ใช้เลือกป้าย "ยอด X บาท" / "กรุณาใส่ยอด X บาท"
    hasAmount: boolean;
}

// ค่าที่วาดเป็น QR ในใบแจ้งหนี้ (แชร์รูป + พิมพ์):
// - PROMPTPAY_QR (และ BANK_TRANSFER แถวเก่าที่ยังมีแค่ promptPayId) → generate พร้อมยอด
// - BANK_TRANSFER → QR ของธนาคารที่ถอดไว้; ถ้าเป็นพร้อมเพย์ (tag 29) ใส่ยอดให้ ไม่ใช่ → แสดงตามเดิม ไม่มียอด
// ดู docs/fix/billing/payment-method-qr-rules.md, docs/fix/billing/invoice-image-print-polish.md ข้อ 2
export function resolvePaymentQr(pm: IResponsePaymentMethod, amount: number): PaymentQr | null {
    if (pm.type === 'BANK_TRANSFER' && pm.qrPayload) {
        const withAmount = withPromptPayAmount(pm.qrPayload, amount);
        return withAmount ? {value: withAmount, hasAmount: true} : {value: pm.qrPayload, hasAmount: false};
    }
    if (pm.promptPayId) {
        const hasAmount = amount > 0;
        return {value: generatePayload(pm.promptPayId, hasAmount ? {amount} : {}), hasAmount};
    }
    return null;
}
