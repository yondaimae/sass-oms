import {describe, it, expect} from 'vitest';
import {isValidPromptPayId, stripPromptPaySeparators} from './promptPay';

describe('promptPay', () => {
    it('strips spaces and dashes from a PromptPay number', () => {
        expect(stripPromptPaySeparators('081-234 5678')).toBe('0812345678');
    });

    it('accepts a 10-digit mobile number or a 13-digit tax id, with separators', () => {
        expect(isValidPromptPayId('081-234-5678')).toBe(true);
        expect(isValidPromptPayId('1234567890123')).toBe(true);
    });

    it('rejects anything that is not 10 or 13 digits', () => {
        expect(isValidPromptPayId('')).toBe(false);
        expect(isValidPromptPayId('08123456')).toBe(false);
        expect(isValidPromptPayId('08123456ab')).toBe(false);
    });
});
