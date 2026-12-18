import {describe, it, expect} from 'vitest';
import {rateMonthLabel, rateStartLabel} from './rateMonth';

describe('rate month labels', () => {
    it('shows the month a rate starts', () => {
        expect(rateStartLabel(202611)).toBe('เริ่มใช้ พ.ย. 2026');
        expect(rateMonthLabel(1, 2027)).toBe('ม.ค. 2027');
    });

    it('shows nothing for a rate that applies from the start', () => {
        expect(rateStartLabel(null)).toBeNull();
    });
});
