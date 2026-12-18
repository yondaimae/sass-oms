import {describe, it, expect} from 'vitest';
import {RequestListMeterRecordSchema} from './meterRecord.dto';

// T4 — docs/fix/security/list-scope-and-membership-fallback.md
describe('RequestListMeterRecordSchema', () => {
    it('Rule A: rejects a list request without a filter', async () => {
        const result = await RequestListMeterRecordSchema.safeParseAsync({skip: 0, take: 10});
        expect(result.success).toBe(false);
    });

    it('Rule A: rejects an empty workSpaceId', async () => {
        const result = await RequestListMeterRecordSchema.safeParseAsync({skip: 0, take: 10, filter: {workSpaceId: ''}});
        expect(result.success).toBe(false);
    });

    it('Rule A: accepts a filter carrying the caller workSpaceId', async () => {
        const result = await RequestListMeterRecordSchema.safeParseAsync({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}});
        expect(result.success).toBe(true);
    });
});
