import {describe, it, expect} from 'vitest';
import {bahtText, formatReceiptNo, RECEIPT_FORBIDDEN_WORDS, toReceiptSeller} from './planReceipt.service';
import {SellerProfileIncompleteError} from '@/server/tenant/domain/errors/tenant.error';

// ใบเสร็จรับเงินค่าแผน — docs/feature/tenant/plan-purchase-receipt.md
describe('formatReceiptNo()', () => {
    it('Rule A: pads to six digits behind RC', () => {
        expect(formatReceiptNo(1)).toBe('RC000001');
        expect(formatReceiptNo(123456)).toBe('RC123456');
    });

    it('Rule A: grows past RC999999 without truncating, so numbers never repeat', () => {
        expect(formatReceiptNo(1000000)).toBe('RC1000000');
    });

    it('rejects a counter value that is not a positive integer', () => {
        expect(() => formatReceiptNo(0)).toThrow();
        expect(() => formatReceiptNo(1.5)).toThrow();
    });
});

describe('toReceiptSeller() — D5: approval is blocked until seller details are complete', () => {
    const complete = {
        brandName: 'CodeNormal', legalName: 'นายทดสอบ ใจดี', address: '1 ถนนสุขุมวิท กรุงเทพฯ',
        email: 'hello@example.com', lineId: null,
    };

    it('Rule B: returns the trimmed seller details when brand, legal name, address and one contact are set', () => {
        expect(toReceiptSeller({...complete, legalName: '  นายทดสอบ ใจดี '})).toEqual({...complete, legalName: 'นายทดสอบ ใจดี'});
        expect(toReceiptSeller({...complete, email: null, lineId: '@codenormal'})).toMatchObject({lineId: '@codenormal', email: null});
    });

    it('Rule B: throws SellerProfileIncompleteError when the seller was never configured', () => {
        expect(() => toReceiptSeller(null)).toThrow(SellerProfileIncompleteError);
    });

    it.each(['brandName', 'legalName', 'address'] as const)('Rule B: throws when %s is missing or blank', (field) => {
        expect(() => toReceiptSeller({...complete, [field]: null})).toThrow(SellerProfileIncompleteError);
        expect(() => toReceiptSeller({...complete, [field]: '   '})).toThrow(SellerProfileIncompleteError);
    });

    it('Rule B: throws when there is no way to contact the seller (no email and no LINE)', () => {
        expect(() => toReceiptSeller({...complete, email: null, lineId: ' '})).toThrow(SellerProfileIncompleteError);
    });
});

describe('bahtText()', () => {
    it.each([
        [0, 'ศูนย์บาทถ้วน'],
        [1, 'หนึ่งบาทถ้วน'],
        [11, 'สิบเอ็ดบาทถ้วน'],
        [21, 'ยี่สิบเอ็ดบาทถ้วน'],
        [79, 'เจ็ดสิบเก้าบาทถ้วน'],
        [101, 'หนึ่งร้อยเอ็ดบาทถ้วน'],
        [249, 'สองร้อยสี่สิบเก้าบาทถ้วน'],
        [1990.5, 'หนึ่งพันเก้าร้อยเก้าสิบบาทห้าสิบสตางค์'],
        [12345.01, 'หนึ่งหมื่นสองพันสามร้อยสี่สิบห้าบาทหนึ่งสตางค์'],
        [1000000, 'หนึ่งล้านบาทถ้วน'],
        [21000011, 'ยี่สิบเอ็ดล้านสิบเอ็ดบาทถ้วน'],
    ])('reads %s as %s', (amount, text) => {
        expect(bahtText(amount)).toBe(text);
    });
});

describe('RECEIPT_FORBIDDEN_WORDS', () => {
    it('Rule F: covers company, tax-invoice and VAT wording', () => {
        const sample = ['บริษัท', 'ใบกำกับภาษี', 'ภาษีมูลค่าเพิ่ม', 'VAT 7%', 'vat'];
        for (const text of sample) {
            expect(RECEIPT_FORBIDDEN_WORDS.some((pattern) => pattern.test(text))).toBe(true);
        }
        // คำทั่วไปที่มีตัวอักษร v-a-t ติดกัน (เช่น private) ไม่นับ
        expect(RECEIPT_FORBIDDEN_WORDS.some((pattern) => pattern.test('private'))).toBe(false);
    });
});
