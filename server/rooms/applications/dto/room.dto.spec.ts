import {describe, it, expect} from 'vitest';
import {RequestListRoomSchema, roomBatchCreateBuildingSchema, roomBatchCreateFloorSchema, roomSchema} from './room.dto';

describe('roomBatchCreateFloorSchema', () => {
    it('Rule G: defaults a floor excludedLocalSeqNumbers to [] when omitted', () => {
        const parsed = roomBatchCreateFloorSchema.parse({floorNumber: 1, roomCount: 5});
        expect(parsed.excludedLocalSeqNumbers).toEqual([]);
    });

    it('Rule G: accepts a positive-integer floor-level excluded list', () => {
        const parsed = roomBatchCreateFloorSchema.parse({floorNumber: 1, roomCount: 5, excludedLocalSeqNumbers: [4, 13]});
        expect(parsed.excludedLocalSeqNumbers).toEqual([4, 13]);
    });

    it.each([[0], [-1], [1.5]])('Rule G: rejects a non-positive or non-integer floor-level excluded number (%s)', (bad) => {
        const result = roomBatchCreateFloorSchema.safeParse({floorNumber: 1, roomCount: 5, excludedLocalSeqNumbers: [bad]});
        expect(result.success).toBe(false);
    });
});

// T4 — docs/fix/security/list-scope-and-membership-fallback.md
describe('RequestListRoomSchema', () => {
    it('Rule A: rejects a list request without a filter', async () => {
        const result = await RequestListRoomSchema.safeParseAsync({skip: 0, take: 10});
        expect(result.success).toBe(false);
    });

    it('Rule A: rejects an empty workSpaceId', async () => {
        const result = await RequestListRoomSchema.safeParseAsync({skip: 0, take: 10, filter: {workSpaceId: ''}});
        expect(result.success).toBe(false);
    });

    it('Rule A: accepts a filter carrying the caller workSpaceId', async () => {
        const result = await RequestListRoomSchema.safeParseAsync({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}});
        expect(result.success).toBe(true);
    });
});

// APP-20 — "A101 " กับ "A101" ต้องนับเป็นชื่อเดียวกัน (ไม่งั้น unique index กันชื่อซ้ำไม่ได้)
describe('room name trimming', () => {
    it('trims the room name before saving', async () => {
        const parsed = await roomSchema.parseAsync({name: '  A101 ', baseRent: 3000});
        expect(parsed.name).toBe('A101');
    });

    it('rejects a room name made only of spaces', async () => {
        const result = await roomSchema.safeParseAsync({name: '   ', baseRent: 3000});
        expect(result.success).toBe(false);
    });

    it('trims the building name used to generate batch room names', async () => {
        const parsed = await roomBatchCreateBuildingSchema.parseAsync({name: ' A ', floors: [{floorNumber: 1, roomCount: 1}]});
        expect(parsed.name).toBe('A');
    });
});
