import {describe, it, expect} from 'vitest';
import {BillingConfigSchema} from './billingConfig.dto';

const VALID_COMMAND = {workSpaceId: 'ws-1', cutoffDay: 25};

describe('BillingConfigSchema — invoiceOrientation', () => {
    // Rule C
    it('accepts PORTRAIT and LANDSCAPE as valid invoiceOrientation values', () => {
        expect(BillingConfigSchema.safeParse({...VALID_COMMAND, invoiceOrientation: 'PORTRAIT'}).success).toBe(true);
        expect(BillingConfigSchema.safeParse({...VALID_COMMAND, invoiceOrientation: 'LANDSCAPE'}).success).toBe(true);
    });

    it('rejects invoiceOrientation values other than PORTRAIT or LANDSCAPE', () => {
        const result = BillingConfigSchema.safeParse({...VALID_COMMAND, invoiceOrientation: 'SQUARE'});
        expect(result.success).toBe(false);
    });

    it('allows invoiceOrientation to be omitted (defaults resolved downstream, not at the schema)', () => {
        const result = BillingConfigSchema.safeParse(VALID_COMMAND);
        expect(result.success).toBe(true);
    });
});
