import {describe, it, expect} from 'vitest';
import {MessageKeyMap} from '@/messages';
import {CommonExpenseSchema} from './commonExpense.dto';

// APP-04a — ระบบคำนวณค่าส่วนกลางแบบ "ต่อห้อง" เท่านั้นจนกว่า APP-04b (docs/feature/launch/phase1-sales-launch.md § 7)
describe('CommonExpenseSchema', () => {
    it('Rule A: defaults the method to PER_ROOM', async () => {
        const parsed = await CommonExpenseSchema.parseAsync({name: 'ค่าขยะ', amount: 50});
        expect(parsed.method).toBe('PER_ROOM');
    });

    it.each(['FIXED', 'PER_PERSON'])('Rule A: rejects the unsupported method %s', async (method) => {
        const result = await CommonExpenseSchema.safeParseAsync({name: 'ค่าขยะ', amount: 50, method});

        expect(result.success).toBe(false);
        expect(result.error?.issues).toContainEqual(expect.objectContaining({
            path: ['method'], message: MessageKeyMap.validate.commonExpenseMethodNotSupported,
        }));
    });
});
