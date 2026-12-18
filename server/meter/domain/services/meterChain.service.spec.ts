import {describe, it, expect} from 'vitest';
import {MeterChainService, MeterChainReading} from './meterChain.service';
import {
    MeterNextReadingBelowError,
    MeterPrevReadingLockedError,
    MeterPrevReadingMismatchError,
} from '@/server/meter/domain/errors/meter.error';

// ห่วงโซ่เลขมิเตอร์เป็นของ server — docs/fix/meter/meter-reading-correction.md Rule A/C/D
const reading = (overrides: Partial<MeterChainReading> = {}): MeterChainReading => ({
    id: 'reading-next',
    roomId: 'room-1',
    workSpaceId: 'ws-1',
    type: 'ELECTRIC',
    prevReading: 50,
    currReading: 90,
    unitPrice: 8,
    totalAmount: 320,
    cycleMonth: 11,
    cycleYear: 2026,
    ...overrides,
});

describe('MeterChainService', () => {
    const service = new MeterChainService();

    describe('resolvePrevReading (Rule A)', () => {
        it('returns the previous reading current value as the prevReading', () => {
            expect(service.resolvePrevReading(50, {currReading: 50})).toBe(50);
        });

        it('compares at two decimals so a float round-trip is not a mismatch', () => {
            expect(service.resolvePrevReading(50.1 + 0.2 - 0.2, {currReading: 50.1})).toBe(50.1);
        });

        it('rejects a client prevReading that differs from the previous reading', () => {
            expect(() => service.resolvePrevReading(10, {currReading: 50})).toThrow(MeterPrevReadingMismatchError);
        });

        it('accepts the owner-entered prevReading when the room and type has no earlier reading', () => {
            expect(service.resolvePrevReading(10, null)).toBe(10);
        });
    });

    describe('assertPrevChange (Rule D)', () => {
        it('allows any prevReading on the first reading of a room and type', () => {
            expect(() => service.assertPrevChange(10, 0, null)).not.toThrow();
        });

        it('allows an unchanged prevReading on a reading that is not the first', () => {
            expect(() => service.assertPrevChange(50, 50, {currReading: 50})).not.toThrow();
        });

        it('allows setting a non-first prevReading back to the earlier reading current value', () => {
            expect(() => service.assertPrevChange(40, 50, {currReading: 50})).not.toThrow();
        });

        it('rejects any other prevReading change on a reading that is not the first', () => {
            expect(() => service.assertPrevChange(50, 45, {currReading: 50})).toThrow(MeterPrevReadingLockedError);
        });
    });

    describe('cascade (Rule C)', () => {
        it('moves the next reading prevReading to the corrected current reading', () => {
            const next = reading({prevReading: 50, currReading: 90});
            const result = service.cascade(60, next, 'actor-2');
            expect(result).toMatchObject({
                roomId: 'room-1',
                workSpaceId: 'ws-1',
                type: 'ELECTRIC',
                prevReading: 60,
                currReading: 90,
                cycleMonth: 11,
                cycleYear: 2026,
                referenceId: 'reading-next',
                isActive: true,
                actorId: 'actor-2',
            });
        });

        it('recomputes the next reading amount at its own unit price', () => {
            const result = service.cascade(60, reading({prevReading: 50, currReading: 90, unitPrice: 8.25}), 'actor-1');
            expect(result?.totalAmount).toBe(247.5);
        });

        it('returns nothing when there is no next reading', () => {
            expect(service.cascade(60, null, 'actor-1')).toBeNull();
        });

        it('returns nothing when the next prevReading already matches', () => {
            expect(service.cascade(50, reading({prevReading: 50}), 'actor-1')).toBeNull();
        });

        it('rejects when the next current reading is below the corrected current reading', () => {
            expect(() => service.cascade(95, reading({currReading: 90}), 'actor-1')).toThrow(MeterNextReadingBelowError);
        });
    });
});
