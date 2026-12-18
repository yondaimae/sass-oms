import {describe, it, expect} from 'vitest';
import {RoomBatchGenerateService} from './roomBatchGenerate.service';
import {RoomBatchNameExistError} from '@/server/rooms/domain/errors/rooms.error';

describe('RoomBatchGenerateService.generate()', () => {
    const service = new RoomBatchGenerateService();

    it('generates room names as building + floor + zero-padded local sequence, restarting seq at 01 every floor', () => {
        const result = service.generate({
            includeBuildingName: true,
            includeFloorNumber: true,
            excludedLocalSeqNumbers: [],
            buildings: [{
                name: 'A',
                floors: [
                    {floorNumber: 1, roomCount: 2},
                    {floorNumber: 2, roomCount: 2},
                ],
            }],
        });

        expect(result.map((r) => r.name)).toEqual(['A101', 'A102', 'A201', 'A202']);
    });

    it('drops the building-name prefix when includeBuildingName is false', () => {
        const result = service.generate({
            includeBuildingName: false,
            includeFloorNumber: true,
            excludedLocalSeqNumbers: [],
            buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 2}]}],
        });

        expect(result.map((r) => r.name)).toEqual(['101', '102']);
    });

    it('drops the floor-number segment when includeFloorNumber is false', () => {
        const result = service.generate({
            includeBuildingName: true,
            includeFloorNumber: false,
            excludedLocalSeqNumbers: [],
            buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 2}]}],
        });

        expect(result.map((r) => r.name)).toEqual(['A01', 'A02']);
    });

    it('throws RoomBatchNameExistError when two floors collide onto the same generated name (both toggles off)', () => {
        expect(() => service.generate({
            includeBuildingName: false,
            includeFloorNumber: false,
            excludedLocalSeqNumbers: [],
            buildings: [{
                name: 'A',
                floors: [
                    {floorNumber: 1, roomCount: 1},
                    {floorNumber: 2, roomCount: 1},
                ],
            }],
        })).toThrow(RoomBatchNameExistError);
    });

    it('compensates for an excluded local sequence number by continuing past it, so the floor still gets the exact requested room count', () => {
        const result = service.generate({
            includeBuildingName: true,
            includeFloorNumber: true,
            excludedLocalSeqNumbers: [13],
            buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 15}]}],
        });

        expect(result).toHaveLength(15);
        expect(result.map((r) => r.name)).toEqual([
            'A101', 'A102', 'A103', 'A104', 'A105', 'A106', 'A107', 'A108', 'A109', 'A110', 'A111', 'A112',
            'A114', 'A115', 'A116',
        ]);
        expect(result.some((r) => r.name === 'A113')).toBe(false);
    });

    it('has no effect when the excluded local sequence number is outside the floor room count', () => {
        const result = service.generate({
            includeBuildingName: true,
            includeFloorNumber: true,
            excludedLocalSeqNumbers: [13],
            buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 10}]}],
        });

        expect(result).toHaveLength(10);
    });

    it('compensates across multiple excluded numbers within the same floor', () => {
        const result = service.generate({
            includeBuildingName: true,
            includeFloorNumber: true,
            excludedLocalSeqNumbers: [4, 13],
            buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 15}]}],
        });

        expect(result).toHaveLength(15);
        expect(result.some((r) => r.name === 'A104')).toBe(false);
        expect(result.some((r) => r.name === 'A113')).toBe(false);
        expect(result.map((r) => r.name)).toEqual([
            'A101', 'A102', 'A103', 'A105', 'A106', 'A107', 'A108', 'A109', 'A110', 'A111', 'A112',
            'A114', 'A115', 'A116', 'A117',
        ]);
    });

    it('restarts the compensated sequence at 01 again on the next floor (exclusion on one floor does not leak into another)', () => {
        const result = service.generate({
            includeBuildingName: true,
            includeFloorNumber: true,
            excludedLocalSeqNumbers: [13],
            buildings: [{
                name: 'A',
                floors: [
                    {floorNumber: 1, roomCount: 15},
                    {floorNumber: 2, roomCount: 2},
                ],
            }],
        });

        const floor2Names = result.filter((r) => r.floorNumber === 2).map((r) => r.name);
        expect(floor2Names).toEqual(['A201', 'A202']);
    });
    describe('floor-level exclusion', () => {
        it('Rule A: excludes a local sequence number only on the floor that asks for it, leaving other floors of the same building untouched', () => {
            const result = service.generate({
                includeBuildingName: true,
                includeFloorNumber: true,
                excludedLocalSeqNumbers: [],
                buildings: [{
                    name: 'A',
                    floors: [
                        {floorNumber: 1, roomCount: 5, excludedLocalSeqNumbers: [4]},
                        {floorNumber: 2, roomCount: 5},
                    ],
                }],
            });

            const names = result.map((r) => r.name);
            expect(names).not.toContain('A104');
            expect(names).toContain('A204');
        });

        it('Rule B: does not apply a floor-level exclusion to the same floor number in another building', () => {
            const result = service.generate({
                includeBuildingName: true,
                includeFloorNumber: true,
                excludedLocalSeqNumbers: [],
                buildings: [
                    {name: 'A', floors: [{floorNumber: 1, roomCount: 5, excludedLocalSeqNumbers: [4]}]},
                    {name: 'B', floors: [{floorNumber: 1, roomCount: 5}]},
                ],
            });

            const names = result.map((r) => r.name);
            expect(names).not.toContain('A104');
            expect(names).toContain('B104');
        });

        it('Rule C: still yields exactly roomCount rooms on a floor with a floor-level exclusion, by continuing the sequence past the skipped number', () => {
            const result = service.generate({
                includeBuildingName: true,
                includeFloorNumber: true,
                excludedLocalSeqNumbers: [],
                buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 5, excludedLocalSeqNumbers: [4]}]}],
            });

            expect(result.map((r) => r.name)).toEqual(['A101', 'A102', 'A103', 'A105', 'A106']);
        });

        it('Rule D: combines the global exclusion and the floor-level exclusion on the same floor', () => {
            const result = service.generate({
                includeBuildingName: true,
                includeFloorNumber: true,
                excludedLocalSeqNumbers: [2],
                buildings: [{
                    name: 'A',
                    floors: [
                        {floorNumber: 1, roomCount: 4, excludedLocalSeqNumbers: [4]},
                        {floorNumber: 2, roomCount: 4},
                    ],
                }],
            });

            expect(result.filter((r) => r.floorNumber === 1).map((r) => r.name)).toEqual(['A101', 'A103', 'A105', 'A106']);
            expect(result.filter((r) => r.floorNumber === 2).map((r) => r.name)).toEqual(['A201', 'A203', 'A204', 'A205']);
        });

        it('Rule E: behaves exactly as before when no floor declares an exclusion', () => {
            const withoutField = service.generate({
                includeBuildingName: true,
                includeFloorNumber: true,
                excludedLocalSeqNumbers: [13],
                buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 15}]}],
            });
            const withEmptyField = service.generate({
                includeBuildingName: true,
                includeFloorNumber: true,
                excludedLocalSeqNumbers: [13],
                buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 15, excludedLocalSeqNumbers: []}]}],
            });

            expect(withEmptyField).toEqual(withoutField);
        });

        it('Rule F: still throws RoomBatchNameExistError when a floor-level exclusion causes a name collision', () => {
            expect(() => service.generate({
                includeBuildingName: false,
                includeFloorNumber: false,
                excludedLocalSeqNumbers: [],
                buildings: [{
                    name: 'A',
                    floors: [
                        {floorNumber: 1, roomCount: 2},
                        {floorNumber: 2, roomCount: 2, excludedLocalSeqNumbers: [1]},
                    ],
                }],
            })).toThrow(RoomBatchNameExistError);
        });
    });
});
