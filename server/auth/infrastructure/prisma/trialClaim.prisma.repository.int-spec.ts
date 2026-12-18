import {describe, it, expect, afterAll} from 'vitest';
import {randomBytes} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {TrialClaimPrismaRepository} from './trialClaim.prisma.repository';

// Integration: ยิง dev DB จริง — rollback ทุกข้อ — C2 docs/feature/auth/email-confirmation-and-trial-block.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

describe.skipIf(!process.env.DATABASE_URL)('TrialClaimPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule L: claims a key only once and reports the loser without throwing', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new TrialClaimPrismaRepository(tx);
            const keyHash = randomBytes(32).toString('hex');

            expect(await repo.exists(keyHash)).toBe(false);
            expect(await repo.claim(keyHash)).toBe(true);
            expect(await repo.claim(keyHash)).toBe(false);
            expect(await repo.exists(keyHash)).toBe(true);
        });
    });
});
