import {describe, it, expect} from 'vitest';
import {AdjustmentSchema} from './adjustment.dto';

// wiring — adjustment ใหม่ไม่รับ lineage จาก client (docs/fix/billing/adjustment-previous-id-unvalidated.md)
describe('AdjustmentSchema', () => {
    it('strips a client-supplied previousId', async () => {
        const parsed = await AdjustmentSchema.parseAsync({
            roomId: 'room-1',
            workSpaceId: 'ws-1',
            name: 'ส่วนลด',
            amount: 500,
            type: 'DISCOUNT',
            startMonth: '2026-01',
            previousId: 'adj-of-another-workspace',
        });
        expect(parsed).not.toHaveProperty('previousId');
    });
});
