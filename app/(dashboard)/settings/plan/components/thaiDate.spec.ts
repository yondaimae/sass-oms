import {describe, expect, it} from 'vitest';
import {formatThaiDate, formatThaiDateTime} from './thaiDate';

describe('formatThaiDate()', () => {
    it('uses the Buddhist year and Bangkok time regardless of the process timezone (23:30 Bangkok is still the same day)', () => {
        // 2026-11-21 23:30 เวลาไทย = 16:30 UTC
        expect(formatThaiDate(new Date('2026-11-21T16:30:00.000Z'))).toBe('21 พฤศจิกายน 2569');
        // 00:30 เวลาไทยของวันถัดไป
        expect(formatThaiDate(new Date('2026-11-21T17:30:00.000Z'))).toBe('22 พฤศจิกายน 2569');
    });

    it('formats date-times in Bangkok time', () => {
        expect(formatThaiDateTime('2026-11-21T03:05:00.000Z')).toContain('10:05');
    });
});
