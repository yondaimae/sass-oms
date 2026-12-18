import {describe, expect, it} from 'vitest';
import {resolveMeterCycle} from './meterRecord.types';

describe('resolveMeterCycle', () => {
    it('Rule B: uses month and year from the URL', () => {
        expect(resolveMeterCycle({month: '9', year: '2026'})).toEqual({cycleMonth: 9, cycleYear: 2026});
    });

    // ไม่มีเดือนใน URL → page.tsx เลือกเดือนเริ่มต้นเองด้วย loadDefaultCycle ดู docs/fix/billing/record-and-bill-after-cutoff.md R4
    it('Rule B: returns null when the URL has no month, so the page picks the default month', () => {
        expect(resolveMeterCycle({})).toBeNull();
    });

    it('Rule B: returns null for an invalid month or year', () => {
        expect(resolveMeterCycle({month: '13', year: '2026'})).toBeNull();
        expect(resolveMeterCycle({month: 'abc', year: '2026'})).toBeNull();
        expect(resolveMeterCycle({month: '5', year: '1999'})).toBeNull();
        expect(resolveMeterCycle({month: '5'})).toBeNull();
        expect(resolveMeterCycle({month: ['5', '6'], year: '2026'})).toBeNull();
    });
});
