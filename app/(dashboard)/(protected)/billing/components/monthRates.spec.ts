import {describe, expect, it} from 'vitest';
import {summarizeMonthRates} from './monthRates';

type Meter = {type: 'WATER' | 'ELECTRIC'; unitPrice: number};
const room = (roomId: string, ...meter: Meter[]) => ({roomId, meter});
const water = (unitPrice: number): Meter => ({type: 'WATER', unitPrice});
const electric = (unitPrice: number): Meter => ({type: 'ELECTRIC', unitPrice});

// release v0.10.0 ข้อ 6 — docs/feature/billing/show-month-rates.md
describe('summarizeMonthRates', () => {
    it('Rule A: a month priced at one rate gives one rate per type with its room count', () => {
        const rates = summarizeMonthRates([
            room('r1', water(18), electric(8)),
            room('r2', water(18), electric(8)),
            room('r3', water(18), electric(8)),
        ]);
        expect(rates.WATER).toEqual([{unitPrice: 18, roomCount: 3}]);
        expect(rates.ELECTRIC).toEqual([{unitPrice: 8, roomCount: 3}]);
    });

    it('Rule B: rooms priced at different rates give each rate with its room count, most rooms first', () => {
        const rates = summarizeMonthRates([
            room('r1', electric(9)),
            room('r2', electric(8)),
            room('r3', electric(9)),
            room('r4', electric(9)),
            room('r5', electric(8.5)),
            room('r6', electric(8)),
        ]);
        expect(rates.ELECTRIC).toEqual([
            {unitPrice: 9, roomCount: 3},
            {unitPrice: 8, roomCount: 2},
            {unitPrice: 8.5, roomCount: 1},
        ]);
        expect(rates.WATER).toEqual([]);
    });

    it('Rule B: equal room counts list the lower rate first', () => {
        const rates = summarizeMonthRates([room('r1', water(20)), room('r2', water(18))]);
        expect(rates.WATER.map((r) => r.unitPrice)).toEqual([18, 20]);
    });

    it('Rule D: a month without readings has no rates', () => {
        expect(summarizeMonthRates([])).toEqual({WATER: [], ELECTRIC: []});
        expect(summarizeMonthRates([room('r1'), room('r2')])).toEqual({WATER: [], ELECTRIC: []});
    });

    it('Rule E: prices equal to 4 decimals are one rate, a 0.0001 difference is two', () => {
        const same = summarizeMonthRates([room('r1', water(18.1234)), room('r2', water(18.12340000001))]);
        expect(same.WATER).toEqual([{unitPrice: 18.1234, roomCount: 2}]);

        const different = summarizeMonthRates([room('r1', water(18.1234)), room('r2', water(18.1235))]);
        expect(different.WATER).toHaveLength(2);
    });

    it('counts a room once per utility', () => {
        const rates = summarizeMonthRates([room('r1', water(18), water(18))]);
        expect(rates.WATER).toEqual([{unitPrice: 18, roomCount: 1}]);
    });
});
