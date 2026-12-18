import {describe, it, expect} from 'vitest';
import {MessageKeyMap} from '@/messages';
import {UtilityRateChangePreviewSchema, UtilitySettingSchema, UtilitySettingUpdateSchema} from './utilitySetting.dto';

// อัตรารับได้สูงสุด 4 ตำแหน่ง — action parse ด้วย schema เหล่านี้ server จึงปฏิเสธเองแม้ client ถูกข้าม
// ดู docs/fix/billing/unit-price-four-decimals.md Rule B
const SCHEMAS = {
    create: (unitPrice: unknown) => UtilitySettingSchema.safeParse({type: 'ELECTRIC', unitPrice}),
    update: (unitPrice: unknown) => UtilitySettingUpdateSchema.safeParse({id: 'us-1', type: 'ELECTRIC', unitPrice}),
    preview: (unitPrice: unknown) => UtilityRateChangePreviewSchema.safeParse({type: 'ELECTRIC', unitPrice}),
};

describe.each(Object.entries(SCHEMAS))('utility rate %s schema — Rule B: at most 4 decimals', (_name, parse) => {
    it('accepts a rate with four decimals (4.7048)', () => {
        const result = parse(4.7048);
        expect(result.success).toBe(true);
        expect(result.data?.unitPrice).toBe(4.7048);
    });

    it('accepts a numeric string with four decimals ("4.7048")', () => {
        expect(parse('4.7048').data?.unitPrice).toBe(4.7048);
    });

    it('rejects a rate with five decimals (4.70485) with unitPriceMaxDecimals', () => {
        const result = parse(4.70485);
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((issue) => issue.message)).toContain(MessageKeyMap.validate.unitPriceMaxDecimals);
    });
});
