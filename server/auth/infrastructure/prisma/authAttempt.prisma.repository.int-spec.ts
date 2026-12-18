import {describe, it, expect, beforeAll, afterAll, beforeEach} from 'vitest';
import {prisma} from '@/server/share/libs/prisma';
import {AuthAttemptPrismaRepository} from './authAttempt.prisma.repository';
import {hashAttemptKey} from '@/server/share/libs/crypto/logHash';

// Integration: ยิง DB จริง (ต้อง migrate ตาราง logger.AuthAttempt แล้ว + DATABASE_URL ชี้ dev/test DB)
// key ทั้งหมดใช้ prefix เฉพาะของ spec นี้ และล้างทิ้งทุกครั้ง จึงไม่ปนกับข้อมูลจริง — F5: DB เก็บ hash ของ key จึงล้างด้วย hash
const PREFIX = `itest-${Date.now()}`;
const KEY = `ip:${PREFIX}-1`;
const OTHER_KEY = `ip:${PREFIX}-2`;
const PAIR_KEY = `email+ip:${PREFIX}@example.test|203.0.113.7`;

describe.skipIf(!process.env.DATABASE_URL)('AuthAttemptPrismaRepository', () => {
    const repo = new AuthAttemptPrismaRepository(prisma);
    const cleanUp = () => prisma.authAttempt.deleteMany({where: {key: {in: [KEY, OTHER_KEY, PAIR_KEY].map(hashAttemptKey)}}});

    beforeAll(cleanUp);
    beforeEach(cleanUp);
    afterAll(async () => {
        await cleanUp();
        await prisma.$disconnect();
    });

    it('counts only attempts inside the window for the given scope and key', async () => {
        await repo.record('SIGN_IN_FAIL', KEY);
        await repo.record('SIGN_IN_FAIL', KEY);
        await repo.record('SIGN_UP', KEY);            // ต่าง scope
        await repo.record('SIGN_IN_FAIL', OTHER_KEY); // ต่าง key
        await prisma.authAttempt.create({             // เก่ากว่า window
            data: {scope: 'SIGN_IN_FAIL', key: hashAttemptKey(KEY), createdAt: new Date(Date.now() - 20 * 60 * 1000)},
        });

        expect(await repo.count('SIGN_IN_FAIL', KEY, 15)).toBe(2);
        expect(await repo.count('SIGN_IN_FAIL', KEY, 30)).toBe(3);
    });

    it('clear removes only the given scope+key', async () => {
        await repo.record('SIGN_IN_FAIL', KEY);
        await repo.record('SIGN_IN_FAIL', OTHER_KEY);
        await repo.record('SIGN_UP', KEY);

        await repo.clear('SIGN_IN_FAIL', KEY);

        expect(await repo.count('SIGN_IN_FAIL', KEY, 15)).toBe(0);
        expect(await repo.count('SIGN_IN_FAIL', OTHER_KEY, 15)).toBe(1);
        expect(await repo.count('SIGN_UP', KEY, 15)).toBe(1);
    });

    it('deleteOlderThan removes only rows older than the cutoff', async () => {
        await repo.record('SIGN_IN_FAIL', KEY);
        await prisma.authAttempt.create({
            data: {scope: 'SIGN_IN_FAIL', key: hashAttemptKey(KEY), createdAt: new Date(Date.now() - 72 * 60 * 60 * 1000)},
        });

        const deleted = await repo.deleteOlderThan(new Date(Date.now() - 48 * 60 * 60 * 1000));

        expect(deleted).toBeGreaterThanOrEqual(1);
        expect(await repo.count('SIGN_IN_FAIL', KEY, 60 * 24 * 7)).toBe(1);
    });

    // F5 Rule F — docs/fix/security/encrypt-remaining-pii-f5.md
    it('Rule F: never stores a raw email or IP in AuthAttempt.key', async () => {
        await repo.record('SIGN_IN_FAIL', PAIR_KEY);
        const rows = await prisma.authAttempt.findMany({where: {key: hashAttemptKey(PAIR_KEY)}});
        expect(rows).toHaveLength(1);
        expect(rows[0].key).toMatch(/^ak1:[0-9a-f]{64}$/);
        expect(rows[0].key).not.toContain(PREFIX);
        expect(rows[0].key).not.toContain('203.0.113.7');
        expect(rows[0].scope).toBe('SIGN_IN_FAIL');
    });

    it('Rule F: clears only the hashed pair key, not the IP counter', async () => {
        await repo.record('SIGN_IN_FAIL', PAIR_KEY);
        await repo.record('SIGN_IN_FAIL', KEY);
        await repo.clear('SIGN_IN_FAIL', PAIR_KEY);
        expect(await repo.count('SIGN_IN_FAIL', PAIR_KEY, 15)).toBe(0);
        expect(await repo.count('SIGN_IN_FAIL', KEY, 15)).toBe(1);
    });
});
