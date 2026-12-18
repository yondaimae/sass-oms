import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {PasswordResetAttemptPrismaRepository} from './passwordResetAttempt.prisma.repository';

// Integration: ยิง dev DB จริง — rollback ทุกข้อ — F5 Rule F: นับต่ออีเมลด้วย hash ไม่เก็บอีเมลดิบ
// ดู docs/fix/security/encrypt-remaining-pii-f5.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

describe.skipIf(!process.env.DATABASE_URL)('PasswordResetAttemptPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule F: counts attempts for the same email regardless of case after hashing', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PasswordResetAttemptPrismaRepository(tx);
            const local = `itest-${randomUUID()}`;
            await repo.recordAttempt(`${local}@Example.test`);
            await repo.recordAttempt(`${local.toUpperCase()}@example.TEST`);
            await repo.recordAttempt(`other-${local}@example.test`);
            expect(await repo.countRecentAttempts(`${local}@example.test`, 60)).toBe(2);
        });
    });

    it('Rule F: never stores the raw email', async () => {
        await inRolledBackTransaction(async (tx) => {
            const local = `itest-${randomUUID()}`;
            const before = new Date(Date.now() - 1000);
            await new PasswordResetAttemptPrismaRepository(tx).recordAttempt(`${local}@example.test`);
            const rows = await tx.passwordResetAttempt.findMany({where: {createdAt: {gte: before}}});
            expect(rows.length).toBeGreaterThan(0);
            expect(rows.some((row) => row.email.includes(local))).toBe(false);
            expect(rows.some((row) => /^ak1:[0-9a-f]{64}$/.test(row.email))).toBe(true);
        });
    });
});
