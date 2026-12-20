import {describe, it, expect} from 'vitest';
import {
    APPENDED_SQL,
    BASELINE_SUFFIX,
    DORM_SQL_MARKERS,
    PRELUDE_SQL,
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

describe('baseline migration (Rule C)', () => {
    const folders = migrationFolders();
    const baseline = folders.length === 1 ? readBaseline(folders[0]) : '';

    it('Rule C: มีโฟลเดอร์ migration เดียวคือ baseline ของ Bakery', () => {
        expect(folders).toHaveLength(1);
        expect(folders[0].endsWith(BASELINE_SUFFIX)).toBe(true);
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
