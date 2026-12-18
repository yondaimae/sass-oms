import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {ErrorDigestPrismaRepository} from './errorDigest.prisma.repository';

// Integration: ยิง dev DB จริง — rollback ทุกข้อ — นับเฉพาะแถวในอนาคตไกล (ปี 2090) เพื่อไม่ปนกับ error จริงของ dev
// docs/feature/logger/error-digest-email.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const SINCE = new Date('2090-01-01T00:00:00.000Z');
const at = (minutes: number) => new Date(SINCE.getTime() + minutes * 60 * 1000);

const add = (tx: ITransactionClient, action: string, message: string, isExpected: boolean | null, minutes: number) =>
    tx.errorLog.create({data: {traceId: `itest-${randomUUID()}`.slice(0, 64), layer: 'usecase', action, message, isExpected, createdAt: at(minutes)}});

describe.skipIf(!process.env.DATABASE_URL)('ErrorDigestPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule A: counts unexpected errors and keeps expected ones out of the groups', async () => {
        await inRolledBackTransaction(async (tx) => {
            await add(tx, 'ITestBoom', 'boom', false, 1);
            await add(tx, 'ITestRoomCreate', 'name exists', true, 2);
            await add(tx, 'ITestRoomCreate', 'name exists', true, 3);
            await add(tx, 'ITestOld', 'before the column existed', null, 4);
            await add(tx, 'ITestTooOld', 'before the window', false, -10);

            const summary = await new ErrorDigestPrismaRepository(tx).summarizeSince(SINCE, 20);

            expect(summary).toMatchObject({unexpectedTotal: 1, expectedTotal: 2, groupCount: 1});
            expect(summary.groups.map((g) => g.action)).toEqual(['ITestBoom']);
        });
    });

    it('Rule B: groups identical errors with a count, last seen time and the latest trace id, most frequent first', async () => {
        await inRolledBackTransaction(async (tx) => {
            await add(tx, 'ITestRare', 'rare', false, 1);
            await add(tx, 'ITestFrequent', 'often', false, 2);
            await add(tx, 'ITestFrequent', 'often', false, 3);
            const latest = await add(tx, 'ITestFrequent', 'often', false, 5);

            const summary = await new ErrorDigestPrismaRepository(tx).summarizeSince(SINCE, 1);

            expect(summary.groupCount).toBe(2);
            expect(summary.groups).toHaveLength(1); // limit
            expect(summary.groups[0]).toMatchObject({action: 'ITestFrequent', message: 'often', count: 3, exampleTraceId: latest.traceId});
            expect(summary.groups[0].lastSeenAt).toEqual(at(5));
        });
    });
});
