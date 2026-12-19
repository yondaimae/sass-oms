import {describe, it, expect} from 'vitest';
import {
    REMOVED_ROUTE_DIRS,
    REMOVED_SOURCE_DIRS,
    existsInRepo,
    findDormDomainReferences,
    sourceFiles,
} from './dormBusinessRemoved';

// S2a — docs/feature/bakery/S2a-remove-dorm-business-code.md
describe('findDormDomainReferences', () => {
    it('flags an import from server/rooms or server/meter with its line', () => {
        expect(findDormDomainReferences('a.ts', "import {x} from '@/server/rooms/di/room.container';"))
            .toEqual(['a.ts:1']);
        expect(findDormDomainReferences('a.ts', "// ok\nimport {y} from \"@/server/meter/x\";")).toEqual(['a.ts:2']);
    });

    it('ignores look-alike names that are not the dorm domains', () => {
        expect(findDormDomainReferences('a.ts', "import {z} from '@/server/roomsy/x'; const meterReading = 1;")).toEqual([]);
    });
});

describe('dorm business removed (Rule E)', () => {
    it.each(REMOVED_ROUTE_DIRS)('Rule E: route ของหอ %s ไม่มีแล้ว (ตอบ 404)', (dir) => {
        expect(existsInRepo(dir)).toBe(false);
    });

    it.each(REMOVED_SOURCE_DIRS)('Rule E: โค้ดของหอ %s ไม่มีแล้ว', (dir) => {
        expect(existsInRepo(dir)).toBe(false);
    });

    it('Rule E: ไม่มีไฟล์ไหนอ้าง server/rooms หรือ server/meter (ยกเว้น fixture ของกติกา boundary)', () => {
        const files = sourceFiles();
        expect(files.length).toBeGreaterThan(0);
        expect(files.flatMap(({file, content}) => findDormDomainReferences(file, content))).toEqual([]);
    });
});
