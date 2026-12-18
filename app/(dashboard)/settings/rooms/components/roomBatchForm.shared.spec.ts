import {describe, it, expect} from 'vitest';
import {
    findUnpricedRooms,
    groupRoomsByFloor,
    pruneSelections,
    resolveExclusions,
} from './roomBatchForm.shared';

const room = (name: string, buildingName: string, floorNumber: number) => ({name, buildingName, floorNumber});

describe('groupRoomsByFloor()', () => {
    it('Rule A: groups generated rooms by building and floor, keeping generation order', () => {
        const groups = groupRoomsByFloor([
            room('A101', 'A', 1), room('A102', 'A', 1),
            room('A201', 'A', 2),
            room('B101', 'B', 1), room('B102', 'B', 1),
        ]);

        expect(groups.map((g) => ({b: g.buildingName, f: g.floorNumber, names: g.rooms.map((r) => r.name)}))).toEqual([
            {b: 'A', f: 1, names: ['A101', 'A102']},
            {b: 'A', f: 2, names: ['A201']},
            {b: 'B', f: 1, names: ['B101', 'B102']},
        ]);
    });

    it('Rule A: keeps the same floor number of two different buildings as separate groups', () => {
        const groups = groupRoomsByFloor([room('A101', 'A', 1), room('B101', 'B', 1)]);
        expect(groups).toHaveLength(2);
    });

    it('returns no groups when there are no rooms', () => {
        expect(groupRoomsByFloor([])).toEqual([]);
    });
});

describe('pruneSelections()', () => {
    const generated = new Set(['A101', 'A102']);

    it('Rule B: prunes price-tier and occupied room names that are no longer generated', () => {
        const result = pruneSelections({
            priceTiers: [
                {baseRent: '3000', roomNumbers: ['A101', 'A103']},
                {baseRent: '4000', roomNumbers: ['A999']},
            ],
            occupiedRoomNumbers: ['A102', 'A104'],
        }, generated);

        expect(result.changed).toBe(true);
        expect(result.priceTiers).toEqual([
            {baseRent: '3000', roomNumbers: ['A101']},
            {baseRent: '4000', roomNumbers: []},
        ]);
        expect(result.occupiedRoomNumbers).toEqual(['A102']);
    });

    it('Rule B: keeps names that are still generated untouched and reports no change', () => {
        const result = pruneSelections({
            priceTiers: [{baseRent: '3000', roomNumbers: ['A101', 'A102']}],
            occupiedRoomNumbers: ['A101'],
        }, generated);

        expect(result.changed).toBe(false);
        expect(result.priceTiers).toEqual([{baseRent: '3000', roomNumbers: ['A101', 'A102']}]);
        expect(result.occupiedRoomNumbers).toEqual(['A101']);
    });

    it('Rule B: keeps every tier (and its rate) even when all of its rooms are pruned', () => {
        const result = pruneSelections({
            priceTiers: [{baseRent: '3000', roomNumbers: ['A999']}],
            occupiedRoomNumbers: [],
        }, generated);

        expect(result.priceTiers).toEqual([{baseRent: '3000', roomNumbers: []}]);
    });
});

describe('findUnpricedRooms()', () => {
    it('Rule C: reports rooms that are in no price tier', () => {
        const unpriced = findUnpricedRooms(
            [{baseRent: '3000', roomNumbers: ['A101']}],
            ['A101', 'A102', 'A103'],
        );
        expect(unpriced).toEqual(['A102', 'A103']);
    });

    it('Rule C: reports rooms claimed by more than one tier', () => {
        const unpriced = findUnpricedRooms(
            [
                {baseRent: '3000', roomNumbers: ['A101', 'A102']},
                {baseRent: '4000', roomNumbers: ['A102']},
            ],
            ['A101', 'A102'],
        );
        expect(unpriced).toEqual(['A102']);
    });

    it('Rule C: reports nothing when every room is in exactly one tier', () => {
        const unpriced = findUnpricedRooms(
            [
                {baseRent: '3000', roomNumbers: ['A101']},
                {baseRent: '4000', roomNumbers: ['A102']},
            ],
            ['A101', 'A102'],
        );
        expect(unpriced).toEqual([]);
    });
});

describe('resolveExclusions()', () => {
    const buildings = [{
        name: 'A',
        floors: [
            {floorNumber: 1, roomCount: 5, excludedRaw: '4, 5'},
            {floorNumber: 2, roomCount: 5, excludedRaw: ''},
        ],
    }];

    it('uses only the global exclusion when applied to all buildings, ignoring per-floor text', () => {
        const resolved = resolveExclusions({applyExclusionToAllBuildings: true, excludedRaw: '13', buildings});
        expect(resolved.excludedLocalSeqNumbers).toEqual([13]);
        expect(resolved.buildings[0].floors.map((f) => f.excludedLocalSeqNumbers)).toEqual([[], []]);
    });

    it('uses only the per-floor exclusions when not applied to all buildings, ignoring the global text', () => {
        const resolved = resolveExclusions({applyExclusionToAllBuildings: false, excludedRaw: '13', buildings});
        expect(resolved.excludedLocalSeqNumbers).toEqual([]);
        expect(resolved.buildings[0].floors.map((f) => f.excludedLocalSeqNumbers)).toEqual([[4, 5], []]);
    });
});
