import {describe, it, expect} from 'vitest';
import {MessageKeyMap} from '@/messages';
import {ProductionRangeFormSchema, ProductionRangeSchema} from './order.dto';

// B8 R2 — ช่วงวันส่งของ "คำนวณยอดที่ต้องทำ": วันที่จริง 2000–2099 · to >= from · ผิด = error (ไม่ fallback วันนี้) — client/server กติกาเดียวกัน
const issues = (value: unknown) => {
    const result = ProductionRangeSchema.safeParse(value);
    return result.success ? [] : result.error.issues.map((issue) => ({path: issue.path.join('.'), message: issue.message}));
};

describe('ProductionRangeSchema — B8 R2', () => {
    it('ช่วงปกติและวันเดียวผ่าน · trim ช่องว่าง', () => {
        expect(ProductionRangeSchema.parse({workSpaceId: 'ws-1', from: ' 2026-12-24 ', to: '2027-01-08'}))
            .toEqual({workSpaceId: 'ws-1', from: '2026-12-24', to: '2027-01-08'});
        expect(ProductionRangeSchema.safeParse({workSpaceId: 'ws-1', from: '2026-12-24', to: '2026-12-24'}).success).toBe(true);
    });

    it('ไม่ส่ง/ว่าง → required ที่ช่องนั้น', () => {
        expect(issues({workSpaceId: 'ws-1', to: '2026-12-24'})).toEqual([{path: 'from', message: MessageKeyMap.validate.required}]);
        expect(issues({workSpaceId: 'ws-1', from: '2026-12-24', to: ''})).toEqual([{path: 'to', message: MessageKeyMap.validate.required}]);
    });

    it.each(['24-12-2026', '2026-02-30', '1999-12-31', '2100-01-01', 'x'])('วันที่ผิด/นอก 2000–2099 (%s) → invalidDate', (bad) => {
        expect(issues({workSpaceId: 'ws-1', from: bad, to: '2026-12-24'})).toEqual([{path: 'from', message: MessageKeyMap.validate.invalidDate}]);
    });

    it('to ก่อน from → productionRangeEndBeforeStart ที่ช่อง to', () => {
        expect(issues({workSpaceId: 'ws-1', from: '2026-12-25', to: '2026-12-24'}))
            .toEqual([{path: 'to', message: MessageKeyMap.validate.productionRangeEndBeforeStart}]);
    });

    it('ฟอร์มฝั่ง client ใช้กติกาเดียวกัน (ไม่มี workSpaceId)', () => {
        expect(ProductionRangeFormSchema.safeParse({from: '2026-12-24', to: '2026-12-26'}).success).toBe(true);
        const result = ProductionRangeFormSchema.safeParse({from: '2026-12-25', to: '2026-12-24'});
        expect(result.success ? null : result.error.issues[0]).toMatchObject({path: ['to'], message: MessageKeyMap.validate.productionRangeEndBeforeStart});
    });
});
