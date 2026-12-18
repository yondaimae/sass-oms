import {describe, it, expect, vi} from 'vitest';
import {resolvePaymentQr} from './paymentQr';
import {IResponsePaymentMethod} from '@/server/billing/applications/dto/paymentMethod.dto';
import {withPromptPayAmount} from '@/server/billing/domain/services/thaiQrPayload.service';

vi.mock('promptpay-qr', () => ({
    default: vi.fn((target: string, options: {amount?: number}) => `PAYLOAD:${target}:${options.amount ?? 'none'}`),
}));

// PromptPay credit transfer (tag 29) แบบ static ไม่มียอด — แบบเดียวกับ QR ที่แอปธนาคารให้เจ้าของหอ
const PROMPTPAY_BANK_QR = '00020101021129370016A000000677010111011300668123456785802TH530376463045D82';
// QR ที่ไม่ใช่พร้อมเพย์ (bill payment tag 30) — ใส่ยอดไม่ได้ แสดงตามเดิม
const BILL_PAYMENT_QR = '00020101021130470016A00000067701011201150999999999999990204000153037645802TH6304D893';

const method = (overrides: Partial<IResponsePaymentMethod>): IResponsePaymentMethod => ({
    id: 'pm-1', type: 'PROMPTPAY_QR', label: 'x', isActive: true, sortOrder: 0, ...overrides,
});

// แหล่ง QR ตามประเภท + ใส่ยอดได้หรือไม่ (docs/fix/billing/payment-method-qr-rules.md, invoice-image-print-polish.md ข้อ 2)
describe('resolvePaymentQr', () => {
    it('embeds the invoice amount in the PromptPay QR', () => {
        expect(resolvePaymentQr(method({promptPayId: '0812345678'}), 1500))
            .toEqual({value: 'PAYLOAD:0812345678:1500', hasAmount: true});
    });

    it('omits the amount when the total is not positive', () => {
        expect(resolvePaymentQr(method({promptPayId: '0812345678'}), 0))
            .toEqual({value: 'PAYLOAD:0812345678:none', hasAmount: false});
    });

    it('Rule B: puts the amount into a bank QR that is a PromptPay transfer', () => {
        expect(resolvePaymentQr(method({type: 'BANK_TRANSFER', qrPayload: PROMPTPAY_BANK_QR}), 1500))
            .toEqual({value: withPromptPayAmount(PROMPTPAY_BANK_QR, 1500), hasAmount: true});
    });

    it('Rule C: shows a bank QR that cannot carry an amount as it is', () => {
        expect(resolvePaymentQr(method({type: 'BANK_TRANSFER', qrPayload: BILL_PAYMENT_QR}), 1500))
            .toEqual({value: BILL_PAYMENT_QR, hasAmount: false});
    });

    it('prefers the bank QR payload over a leftover PromptPay number for bank transfer', () => {
        expect(resolvePaymentQr(method({type: 'BANK_TRANSFER', qrPayload: BILL_PAYMENT_QR, promptPayId: '0812345678'}), 1500))
            .toEqual({value: BILL_PAYMENT_QR, hasAmount: false});
    });

    it('falls back to the PromptPay number for legacy bank transfer rows without a QR payload', () => {
        expect(resolvePaymentQr(method({type: 'BANK_TRANSFER', promptPayId: '0898765432'}), 2000))
            .toEqual({value: 'PAYLOAD:0898765432:2000', hasAmount: true});
    });

    it('returns null when the method has no QR source', () => {
        expect(resolvePaymentQr(method({qrImageUrl: 'https://storage.example.com/qr.png'}), 1500)).toBeNull();
    });
});
