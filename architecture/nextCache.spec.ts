import {describe, it, expect} from 'vitest';
import {
    ALLOWED_IMMUTABLE_CACHES,
    appSourceFiles,
    findMissingJustifications,
    findMutableCaches,
    findTagInvalidations,
} from './nextCache';

// incident 2026-11-19 — cache ต่อ replica ทำให้ลูกค้าติดหน้าตั้งค่าครั้งแรก/ฟอร์มแสดงค่าเก่าแล้วบันทึกทับ/เดือนรอบบิลผิด
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
describe('findMutableCaches', () => {
    it('Rule D: flags unstable_cache / "use cache" / cacheTag / cacheLife outside the immutable allowlist', () => {
        expect(findMutableCaches('server/x/a.ts', 'import {unstable_cache} from "next/cache";')).toEqual(['server/x/a.ts: unstable_cache']);
        expect(findMutableCaches('server/x/b.ts', '"use cache";\nexport async function f() {}')).toEqual(['server/x/b.ts: use cache']);
        expect(findMutableCaches('server/x/c.ts', "async function f() { 'use cache'; }")).toEqual(['server/x/c.ts: use cache']);
        expect(findMutableCaches('server/x/d.ts', 'cacheTag("x"); cacheLife("hours");')).toEqual(['server/x/d.ts: cacheTag', 'server/x/d.ts: cacheLife']);
    });

    it('Rule D: accepts a file on the immutable allowlist', () => {
        const [allowed] = Object.keys(ALLOWED_IMMUTABLE_CACHES);
        expect(findMutableCaches(allowed, 'import {unstable_cache} from "next/cache";')).toEqual([]);
    });

    it('Rule D: accepts a file without any cache', () => {
        expect(findMutableCaches('server/x/a.ts', 'export const f = () => prisma.room.findMany();')).toEqual([]);
    });
});

describe('findMissingJustifications', () => {
    it('Rule D: flags an allowlist entry without a written reason why the value can never change', () => {
        expect(findMissingJustifications({'a.ts': '', 'b.ts': 'immutable', 'c.ts': 'workspace never moves to another tenant — no code path updates WorkSpaces.tenantId'}))
            .toEqual(['a.ts', 'b.ts']);
    });
});

describe('findTagInvalidations', () => {
    it('Rule E: flags updateTag / revalidateTag', () => {
        expect(findTagInvalidations('server/x/a.action.ts', 'updateTag(`x:${id}`); revalidateTag("y");'))
            .toEqual(['server/x/a.action.ts: updateTag', 'server/x/a.action.ts: revalidateTag']);
    });

    it('Rule E: accepts revalidatePath', () => {
        expect(findTagInvalidations('server/x/a.action.ts', 'revalidatePath("/rooms");')).toEqual([]);
    });
});

describe('the app', () => {
    const files = appSourceFiles();

    it('scans the app source', () => {
        expect(files.length).toBeGreaterThan(100);
    });

    it('Rule D: every allowlist entry explains why its value can never change', () => {
        expect(findMissingJustifications(ALLOWED_IMMUTABLE_CACHES)).toEqual([]);
    });

    it('Rule D: no mutable value is cached anywhere in the app', () => {
        expect(files.flatMap(({file, content}) => findMutableCaches(file, content))).toEqual([]);
    });

    it('Rule E: no updateTag or revalidateTag anywhere in the app', () => {
        expect(files.flatMap(({file, content}) => findTagInvalidations(file, content))).toEqual([]);
    });
});
