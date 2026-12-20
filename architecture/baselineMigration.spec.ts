import {describe, it, expect} from 'vitest';
import {
    APPENDED_SQL,
    BASELINE_SUFFIX,
    DORM_SQL_MARKERS,
    HAND_WRITTEN_SECTION,
    LATER_SQL,
    PRELUDE_SQL,
    droppedIndexes,
    listedIndexNames,
    migrationFolders,
    missingSql,
    normalizeSql,
    readBaseline,
    stripSqlComments,
} from './baselineMigration';

// S2b — docs/feature/bakery/S2b-schema-baseline-seed.md (Rule C)
describe('baseline helpers (Rule C self-check)', () => {
    it('matches hand-written SQL regardless of line breaks and indentation', () => {
        const baseline = 'CREATE UNIQUE INDEX "X"\n    ON "t"."T" ( "a" )\n    WHERE "b" IS NULL;';
        expect(missingSql(baseline, [{from: 'm', what: 'w', sql: 'CREATE UNIQUE INDEX "X" ON "t"."T" ("a") WHERE "b" IS NULL;'}])).toEqual([]);
    });

    it('ignores dorm names that only appear in SQL comments', () => {
        expect(stripSqlComments('-- ไม่ย้าย room_name_partial_unique\nSELECT 1;')).not.toContain('room_name_partial_unique');
    });

    it('reports hand-written SQL that is missing, with the migration it came from', () => {
        expect(missingSql('SELECT 1;', [{from: '2026_x', what: 'trigger', sql: 'CREATE TRIGGER "T"'}])).toEqual(['2026_x: trigger']);
    });
});

describe('later-migration helpers (B2 self-check)', () => {
    it('finds the names of indexes created by hand-written SQL', () => {
        expect(listedIndexNames([{from: 'm', what: 'w', sql: 'CREATE UNIQUE INDEX "A_key" ON "t"."T" ("a");'}, {from: 'm', what: 'w', sql: 'INSERT INTO x;'}]))
            .toEqual(['A_key']);
    });

    it('reports a later migration that drops a listed index (Prisma drops indexes it does not know about)', () => {
        expect(droppedIndexes('-- DropIndex\nDROP INDEX "catalog"."A_key";', ['A_key', 'B_key'])).toEqual(['A_key']);
        expect(droppedIndexes('DROP INDEX "B_key";', ['A_key', 'B_key'])).toEqual(['B_key']);
        expect(droppedIndexes('CREATE INDEX "A_key2" ON "t"("a");', ['A_key'])).toEqual([]);
    });
});

describe('baseline migration (Rule C)', () => {
    const folders = migrationFolders();
    const baseline = folders.length > 0 ? readBaseline(folders[0]) : '';

    // B2 — เปลี่ยนจาก "มีโฟลเดอร์เดียว" เป็น "baseline คือโฟลเดอร์แรก · migration ถัดไปมีได้" (docs/feature/bakery/B2-products-attributes.md มติข้อ 5)
    it('Rule C: migration แรกคือ baseline ของ Bakery และมี baseline เพียงชุดเดียว', () => {
        expect(folders.length).toBeGreaterThan(0);
        expect(folders[0].endsWith(BASELINE_SUFFIX)).toBe(true);
        expect(folders.filter((folder) => folder.endsWith(BASELINE_SUFFIX))).toHaveLength(1);
    });

    it('Rule C: baseline มี SQL เขียนมือของระบบซื้อแผนครบ (index/constraint/function/trigger ที่ย้ายมา)', () => {
        expect(missingSql(baseline, [...PRELUDE_SQL, ...APPENDED_SQL])).toEqual([]);
    });

    it('Rule C: sequence/ฟังก์ชันเลขใบสั่งซื้อถูกสร้างก่อนตาราง TenantPlanPurchase ที่ใช้เป็น default', () => {
        const normalized = normalizeSql(baseline);
        const table = normalized.indexOf(normalizeSql('CREATE TABLE "tenant"."TenantPlanPurchase"'));
        expect(table).toBeGreaterThan(-1);
        for (const item of PRELUDE_SQL) {
            const at = normalized.indexOf(normalizeSql(item.sql));
            expect(at, item.what).toBeGreaterThan(-1);
            expect(at, item.what).toBeLessThan(table);
        }
    });

    it('Rule C: baseline ไม่มีตาราง/SQL ของหอ', () => {
        const sql = stripSqlComments(baseline);
        expect(sql.length).toBeGreaterThan(0);
        expect(DORM_SQL_MARKERS.filter((marker) => sql.includes(marker))).toEqual([]);
    });
});

// B2 — migration ถัดจาก baseline: SQL เขียนมือของแต่ละชุดลงรายการแบบเดียวกับ baseline (LATER_SQL)
describe('later migrations (Rule C — B2)', () => {
    const later = migrationFolders().slice(1);
    const suffixOf = (folder: string) => folder.replace(/^\d+/, '');

    it('Rule C: migration ถัดไปที่มีส่วน SQL เขียนมือ ต้องลงรายการใน LATER_SQL', () => {
        const unlisted = later.filter((folder) => readBaseline(folder).includes(HAND_WRITTEN_SECTION) && !LATER_SQL[suffixOf(folder)]);
        expect(unlisted).toEqual([]);
    });

    it('Rule C: ทุกรายการใน LATER_SQL ชี้ migration ที่มีจริง และ SQL อยู่ในไฟล์นั้นครบ', () => {
        for (const [suffix, items] of Object.entries(LATER_SQL)) {
            const folder = later.find((name) => suffixOf(name) === suffix);
            expect(folder, suffix).toBeDefined();
            expect(missingSql(readBaseline(folder!), items), suffix).toEqual([]);
        }
    });

    it('Rule C: B2 มี partial unique index ชื่อแป้ง/ชื่อไส้ (ไม่สนตัวพิมพ์ · เฉพาะที่ไม่ถูกลบ)', () => {
        expect(listedIndexNames(LATER_SQL['_bakery_b2_catalog'] ?? [])).toEqual([
            'Product_workSpaceId_lower_name_active_key',
            'ProductAttribute_productId_groupName_lower_name_active_key',
        ]);
    });

    it('Rule C: ไม่มี migration ไหน DROP index ที่เขียนมือและลงรายการไว้', () => {
        const names = listedIndexNames([...APPENDED_SQL, ...Object.values(LATER_SQL).flat()]);
        const dropped = later.flatMap((folder) => droppedIndexes(stripSqlComments(readBaseline(folder)), names).map((name) => `${folder}: ${name}`));
        expect(dropped).toEqual([]);
    });
});
