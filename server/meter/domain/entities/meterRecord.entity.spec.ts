import {describe, it, expect} from 'vitest';
import {MeterRecordEntity, MeterRecordProps} from './meterRecord.entity';

const makeProps = (overrides: Partial<MeterRecordProps> = {}): MeterRecordProps => ({
    roomId: 'room-1',
    workSpaceId: 'ws-1',
    type: 'ELECTRIC',
    prevReading: 100,
    currReading: 145,
    unitPrice: 8,
    cycleMonth: 6,
    cycleYear: 2026,
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    actorId: 'actor-1',
    ...overrides,
});

describe('MeterRecordEntity — business rules (money calculation & validation)', () => {
    it('calculates totalAmount as (currReading - prevReading) * unitPrice', () => {
        const entity = MeterRecordEntity.create(makeProps({prevReading: 100, currReading: 145, unitPrice: 8}));
        expect(entity.totalAmount).toBe(360);
    });

    it('rounds totalAmount to 2 decimal places', () => {
        const entity = MeterRecordEntity.create(makeProps({prevReading: 0, currReading: 10, unitPrice: 7.333}));
        expect(entity.totalAmount).toBe(73.33);
    });

    // docs/fix/billing/unit-price-four-decimals.md Rule D — ยอดยังปัด 2 ตำแหน่งจากราคาเต็ม 4 ตำแหน่ง
    it('amount is round(units × price, 2): 412 × 4.7048 = 1938.38', () => {
        const entity = MeterRecordEntity.create(makeProps({prevReading: 0, currReading: 412, unitPrice: 4.7048}));
        expect(entity.totalAmount).toBe(1938.38);
    });

    it('does not recalculate totalAmount when it is explicitly provided in props', () => {
        const entity = MeterRecordEntity.create(makeProps({prevReading: 100, currReading: 145, unitPrice: 8, totalAmount: 999}));
        expect(entity.totalAmount).toBe(999);
    });

    it('throws when currReading is less than prevReading', () => {
        expect(() => MeterRecordEntity.create(makeProps({prevReading: 100, currReading: 99})))
            .toThrow('Current reading must be greater than or equal to previous reading');
    });

    it('throws when unitPrice is negative', () => {
        expect(() => MeterRecordEntity.create(makeProps({unitPrice: -1})))
            .toThrow('Unit price must be greater than or equal to zero');
    });

    it('throws when cycleMonth is outside 1-12', () => {
        expect(() => MeterRecordEntity.create(makeProps({cycleMonth: 13})))
            .toThrow('Cycle month must be between 1 and 12');
        expect(() => MeterRecordEntity.create(makeProps({cycleMonth: 0})))
            .toThrow('Cycle month must be between 1 and 12');
    });

    it('throws when actorId is missing', () => {
        expect(() => MeterRecordEntity.create(makeProps({actorId: ''})))
            .toThrow('actorId is required');
    });
});
