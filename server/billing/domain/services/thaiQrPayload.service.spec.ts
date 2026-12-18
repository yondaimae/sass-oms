import {describe, it, expect} from 'vitest';
import generatePayload from 'promptpay-qr';
import {isThaiQrPayload, withPromptPayAmount} from './thaiQrPayload.service';

// payload จริงที่ promptpay-qr สร้าง (EMVCo / Thai QR, CRC ถูกต้อง)
const VALID = '00020101021129370016A000000677010111011300668123456785802TH530376463045D82';

describe('isThaiQrPayload', () => {
    it('accepts a Thai QR payload with a valid CRC', () => {
        expect(isThaiQrPayload(VALID)).toBe(true);
    });

    it('accepts a lowercase CRC', () => {
        expect(isThaiQrPayload(VALID.slice(0, -4) + VALID.slice(-4).toLowerCase())).toBe(true);
    });

    // Rule B
    it('rejects a QR payload that is not a Thai QR (e.g. a URL)', () => {
        expect(isThaiQrPayload('https://example.com/pay')).toBe(false);
        expect(isThaiQrPayload('')).toBe(false);
    });

    it('rejects a Thai QR payload whose CRC does not match', () => {
        expect(isThaiQrPayload(VALID.slice(0, -4) + '0000')).toBe(false);
    });

    it('rejects a payload whose TLV structure is broken', () => {
        // ตัด 1 ตัวอักษรกลาง payload — ความยาว tag ไม่ตรง
        expect(isThaiQrPayload(VALID.slice(0, 20) + VALID.slice(21))).toBe(false);
    });

    it('rejects a payload longer than 512 characters', () => {
        expect(isThaiQrPayload('000201' + '9'.repeat(600))).toBe(false);
    });
});

// QR "โอนผ่านธนาคาร" ที่เป็นพร้อมเพย์ → ใส่ยอดให้ขึ้นอัตโนมัติ (docs/fix/billing/invoice-image-print-polish.md ข้อ 2)
describe('withPromptPayAmount', () => {
    // payload จริงจาก K PLUS บน DB dev: PromptPay credit transfer (tag 29) e-Wallet ID 004999048333545, static, ไม่มียอด
    const KBANK_STATIC = '00020101021129390016A000000677010111031500499904833354553037645802TH630400C7';
    const tags = (payload: string) => {
        const out: Record<string, string> = {};
        for (let i = 0; i < payload.length;) {
            const id = payload.slice(i, i + 2);
            const len = Number(payload.slice(i + 2, i + 4));
            out[id] = payload.slice(i + 4, i + 4 + len);
            i += 4 + len;
        }
        return out;
    };

    const ids = (payload: string) => {
        const out: string[] = [];
        for (let i = 0; i < payload.length; i += 4 + Number(payload.slice(i + 2, i + 4))) out.push(payload.slice(i, i + 2));
        return out;
    };

    it('Rule B: embeds the amount in a static PromptPay payload: 01=12, tag 54, new CRC', () => {
        const result = withPromptPayAmount(KBANK_STATIC, 5018)!;
        expect(isThaiQrPayload(result)).toBe(true);
        const t = tags(result);
        expect(t['01']).toBe('12');
        expect(t['54']).toBe('5018.00');
        expect(t['29']).toBe(tags(KBANK_STATIC)['29']);
    });

    it('Rule B: produces the same tags as a PromptPay QR generated for the same e-wallet ID and amount', () => {
        const ours = tags(withPromptPayAmount(KBANK_STATIC, 5018)!);
        const reference = tags(generatePayload('004999048333545', {amount: 5018}));
        delete ours['63'];
        delete reference['63'];
        expect(ours).toEqual(reference);
    });

    it('Rule B: replaces an amount that is already in the payload', () => {
        const withOld = withPromptPayAmount(KBANK_STATIC, 100)!;
        const result = withPromptPayAmount(withOld, 5018.5)!;
        expect(isThaiQrPayload(result)).toBe(true);
        expect(tags(result)['54']).toBe('5018.50');
        expect(ids(result).filter((id) => id === '54')).toHaveLength(1);
    });

    it('Rule C: returns null for a payload that is not a PromptPay credit transfer', () => {
        // bill payment (tag 30, AID A000000677010112) — ไม่ใส่ยอดให้ แสดงตามเดิม
        const body = '000201010211' + '3047' + '0016A000000677010112' + '0115099999999999999' + '02040001' + '5303764' + '5802TH' + '6304';
        const billPayment = body + crc(body);
        expect(isThaiQrPayload(billPayment)).toBe(true);
        expect(withPromptPayAmount(billPayment, 5018)).toBeNull();
    });

    it('Rule C: returns null for an invalid payload', () => {
        expect(withPromptPayAmount(KBANK_STATIC.slice(0, -1) + '0', 5018)).toBeNull();
        expect(withPromptPayAmount('https://example.com/pay', 5018)).toBeNull();
    });

    it('Rule C: returns null when the amount is not positive', () => {
        expect(withPromptPayAmount(KBANK_STATIC, 0)).toBeNull();
        expect(withPromptPayAmount(KBANK_STATIC, -5)).toBeNull();
    });
});

function crc(input: string): string {
    let value = 0xffff;
    for (let i = 0; i < input.length; i++) {
        value ^= input.charCodeAt(i) << 8;
        for (let bit = 0; bit < 8; bit++) value = value & 0x8000 ? ((value << 1) ^ 0x1021) & 0xffff : (value << 1) & 0xffff;
    }
    return value.toString(16).toUpperCase().padStart(4, '0');
}
