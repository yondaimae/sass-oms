import {describe, it, expect} from 'vitest';
import {z} from 'zod';
import {RequestListPaymentMethodSchema} from './paymentMethod.dto';

// T4 — list ทุกตัว (S2a: เหลือ paymentMethod หลังลบ list ของหอ)ต้องมี workspace scope ตั้งแต่ตอน parse ดู docs/fix/security/list-scope-and-membership-fallback.md
const schemas: [string, z.ZodType][] = [
    ['paymentMethod', RequestListPaymentMethodSchema],
];

describe('billing list request schemas', () => {
    it.each(schemas)('Rule A: %s rejects a list request without a filter', async (_name, schema) => {
        const result = await schema.safeParseAsync({skip: 0, take: 10});
        expect(result.success).toBe(false);
    });

    it.each(schemas)('Rule A: %s rejects an empty workSpaceId', async (_name, schema) => {
        const result = await schema.safeParseAsync({skip: 0, take: 10, filter: {workSpaceId: ''}});
        expect(result.success).toBe(false);
    });

    it.each(schemas)('Rule A: %s accepts a filter carrying the caller workSpaceId', async (_name, schema) => {
        const result = await schema.safeParseAsync({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}});
        expect(result.success).toBe(true);
    });
});
