import {describe, it, expect} from 'vitest';
import {PaymentMethodSchema} from './paymentMethod.dto';
import {MessageKeyMap} from '@/messages';

const THAI_QR = '00020101021129370016A000000677010111011300668123456785802TH530376463045D82';

const promptPay = {type: 'PROMPTPAY_QR' as const, label: 'พร้อมเพย์เจ้าของหอ', promptPayId: '0812345678'};
const bank = {
    type: 'BANK_TRANSFER' as const,
    label: 'ธนาคารกสิกรไทย',
    bankName: 'กสิกรไทย',
    accountNumber: '1234567890',
    qrPayload: THAI_QR,
};

const issueAt = (input: unknown, path: string) => {
    const result = PaymentMethodSchema.safeParse(input);
    return result.success ? undefined : result.error.issues.find((i) => i.path[0] === path)?.message;
};

describe('PaymentMethodSchema', () => {
    // Rule A — พร้อมเพย์ต้องมีเลขพร้อมเพย์ที่ใช้สร้าง QR ได้จริง
    it('rejects a PromptPay method without a PromptPay number', () => {
        expect(issueAt({...promptPay, promptPayId: ''}, 'promptPayId')).toBe(MessageKeyMap.validate.required);
        expect(issueAt({...promptPay, promptPayId: undefined}, 'promptPayId')).toBe(MessageKeyMap.validate.required);
    });

    it('rejects a PromptPay number that is not 10 or 13 digits', () => {
        expect(issueAt({...promptPay, promptPayId: '08123'}, 'promptPayId')).toBe(MessageKeyMap.validate.invalidPromptPayId);
    });

    it('accepts a PromptPay method with a valid number and no QR image', () => {
        expect(PaymentMethodSchema.safeParse(promptPay).success).toBe(true);
    });

    // Rule B — โอนผ่านธนาคารต้องมี QR รับเงินของธนาคารที่ถอดได้จริง
    it('rejects a bank transfer method without a QR payload', () => {
        expect(issueAt({...bank, qrPayload: null}, 'qrPayload')).toBe(MessageKeyMap.validate.required);
    });

    it('rejects a QR payload that is not a Thai QR (e.g. a URL)', () => {
        expect(issueAt({...bank, qrPayload: 'https://example.com'}, 'qrPayload')).toBe(MessageKeyMap.validate.invalidThaiQr);
    });

    it('accepts a bank transfer method with bank name, account number and a valid Thai QR payload', () => {
        expect(PaymentMethodSchema.safeParse(bank).success).toBe(true);
    });

    it('does not require a PromptPay number for a bank transfer method', () => {
        expect(PaymentMethodSchema.safeParse({...bank, promptPayId: null}).success).toBe(true);
    });

    // Rule D — ไม่รับ QR image จาก client อีก (zod strip)
    it('strips QR image fields sent by the client', () => {
        const parsed = PaymentMethodSchema.parse({...promptPay, qrImagePath: 'payment-method/ws-1/qr.png', qrImageUrl: 'https://x'});
        expect(parsed).not.toHaveProperty('qrImagePath');
        expect(parsed).not.toHaveProperty('qrImageUrl');
    });
});
