import {describe, it, expect} from 'vitest';
import {
    BILLING_ALLOWED_ENUMS,
    BILLING_ALLOWED_MODELS,
    REMOVED_POSTGRES_SCHEMAS,
    REMOVED_ROUTE_DIRS,
    REMOVED_SCHEMA_FILES,
    datasourceSchemas,
    declaredBlocks,
    readRepoFile,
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

// S2b — docs/feature/bakery/S2b-schema-baseline-seed.md (Rule D)
describe('schema helpers (Rule D self-check)', () => {
    it('reads the Postgres schemas listed in the datasource block', () => {
        expect(datasourceSchemas('datasource db {\n  provider = "postgresql"\n  schemas  = ["public", "rooms"]\n}'))
            .toEqual(['public', 'rooms']);
    });

    it('lists declared models and enums by name', () => {
        const schema = 'model A {\n  id String @id\n}\nenum B {\n  X\n}\nmodel C {\n  id String @id\n}';
        expect(declaredBlocks(schema, 'model')).toEqual(['A', 'C']);
        expect(declaredBlocks(schema, 'enum')).toEqual(['B']);
    });
});

describe('dorm schema removed (Rule D)', () => {
    it.each(REMOVED_SCHEMA_FILES)('Rule D: ไม่มีไฟล์ schema ของหอ %s', (file) => {
        expect(existsInRepo(file)).toBe(false);
    });

    it('Rule D: datasource ไม่มี Postgres schema rooms/meter แล้ว', () => {
        const schemas = datasourceSchemas(readRepoFile('prisma/schema/base.prisma'));
        expect(schemas.length).toBeGreaterThan(0);
        expect(schemas.filter((name) => REMOVED_POSTGRES_SCHEMAS.includes(name))).toEqual([]);
    });

    it('Rule D: billing.prisma เหลือแค่ PaymentMethod (+ enum PaymentMethodType) — ไม่มีบิลค่าเช่า/ค่าน้ำไฟ/ข้ามขั้นช่องทางชำระ', () => {
        const billing = readRepoFile('prisma/schema/billing.prisma');
        expect(declaredBlocks(billing, 'model')).toEqual(BILLING_ALLOWED_MODELS);
        expect(declaredBlocks(billing, 'enum')).toEqual(BILLING_ALLOWED_ENUMS);
    });
});
