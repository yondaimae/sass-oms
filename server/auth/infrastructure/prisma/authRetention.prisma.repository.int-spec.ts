import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {AuthAttemptPrismaRepository} from './authAttempt.prisma.repository';
import {PasswordResetAttemptPrismaRepository} from './passwordResetAttempt.prisma.repository';
import {PasswordResetTokenPrismaRepository} from './passwordResetToken.prisma.repository';

// Integration: ยิง dev DB จริง — rollback ทุกข้อ — ใช้วันที่ในอดีตไกลเพื่อไม่ให้แถวจริงของ dev เข้าเงื่อนไข
// B6 docs/feature/logger/b6-data-retention.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const CUTOFF = new Date('2000-01-03T00:00:00.000Z');
const OLD = new Date('2000-01-01T00:00:00.000Z');
const RECENT = new Date('2000-01-04T00:00:00.000Z');

describe.skipIf(!process.env.DATABASE_URL)('auth retention (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule C: keeps sign-in attempts younger than the cutoff', async () => {
        await inRolledBackTransaction(async (tx) => {
            const key = `email+ip:itest-${randomUUID()}`;
            await tx.authAttempt.create({data: {scope: 'SIGN_IN_FAIL', key, createdAt: OLD}});
            await tx.authAttempt.create({data: {scope: 'SIGN_IN_FAIL', key, createdAt: RECENT}});
            await new AuthAttemptPrismaRepository(tx).deleteOlderThan(CUTOFF);
            expect(await tx.authAttempt.count({where: {key}})).toBe(1);
        });
    });

    it('Rule G: deletes password reset attempts (with their email) older than the cutoff', async () => {
        await inRolledBackTransaction(async (tx) => {
            const email = `itest-${randomUUID()}@example.test`;
            await tx.passwordResetAttempt.create({data: {email, createdAt: OLD}});
            await tx.passwordResetAttempt.create({data: {email, createdAt: RECENT}});

            expect(await new PasswordResetAttemptPrismaRepository(tx).deleteOlderThan(CUTOFF)).toBeGreaterThanOrEqual(1);
            const left = await tx.passwordResetAttempt.findMany({where: {email}, select: {createdAt: true}});
            expect(left.map((row) => row.createdAt.toISOString())).toEqual([RECENT.toISOString()]);
        });
    });

    it('Rule D: deletes tokens that expired before the cutoff and keeps live ones', async () => {
        await inRolledBackTransaction(async (tx) => {
            const userId = randomUUID();
            const token = (expiresAt: Date, usedAt: Date | null = null) =>
                tx.passwordResetToken.create({data: {userId, tokenHash: randomUUID().replace(/-/g, ''), expiresAt, usedAt}});
            await token(OLD);
            await token(OLD, OLD); // ใช้แล้วและหมดอายุ
            const live = await token(new Date(Date.now() + 60 * 60 * 1000));
            const recentlyExpired = await token(RECENT);

            await new PasswordResetTokenPrismaRepository(tx).deleteExpiredBefore(CUTOFF);

            const left = await tx.passwordResetToken.findMany({where: {userId}, select: {id: true}});
            expect(left.map((row) => row.id).sort()).toEqual([live.id, recentlyExpired.id].sort());
        });
    });
});
