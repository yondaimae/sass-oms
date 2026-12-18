import {describe, it, expect} from 'vitest';
import {MeterCreateInputSchema} from './invoiceItemRevise.dto';

describe('MeterCreateInputSchema — business rules (new meter reading input)', () => {
    it('accepts a valid ELECTRIC reading', () => {
        const result = MeterCreateInputSchema.safeParse({
            type: 'ELECTRIC',
            prevReading: 100,
            currReading: 145,
        });
        expect(result.success).toBe(true);
    });

    it('rejects when currReading is less than prevReading', () => {
        const result = MeterCreateInputSchema.safeParse({
            type: 'ELECTRIC',
            prevReading: 100,
            currReading: 99,
        });
        expect(result.success).toBe(false);
    });

    it('rejects when type is not ELECTRIC or WATER', () => {
        const result = MeterCreateInputSchema.safeParse({
            type: 'GAS',
            prevReading: 100,
            currReading: 145,
        });
        expect(result.success).toBe(false);
    });

    it('accepts string-numeric input for prevReading/currReading (DecimalInputSchema coercion)', () => {
        const result = MeterCreateInputSchema.safeParse({
            type: 'WATER',
            prevReading: '100',
            currReading: '145',
        });
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data).toEqual({type: 'WATER', prevReading: 100, currReading: 145});
        }
    });

    it('does not require or accept unitPrice as input (resolved server-side from UtilitySetting instead)', () => {
        const result = MeterCreateInputSchema.safeParse({
            type: 'ELECTRIC',
            prevReading: 100,
            currReading: 145,
            unitPrice: 999,
        });
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data).not.toHaveProperty('unitPrice');
        }
    });
});
