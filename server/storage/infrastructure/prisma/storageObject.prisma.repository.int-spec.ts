import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {StorageObjectPrismaRepository} from './storageObject.prisma.repository';

// Integration: DB dev จริง ทุกข้ออยู่ใน transaction ที่ rollback — bucket สุ่มต่อข้อ + วันที่ไกลจากปัจจุบัน ไม่ชนแถวจริง
// A5/A6 docs/fix/security/slip-upload-abuse.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (repo: StorageObjectPrismaRepository, tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(new StorageObjectPrismaRepository(tx), tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const OLD = new Date('2001-01-01T00:00:00.000Z');
const CUTOFF = new Date('2001-01-02T00:00:00.000Z');
const SHA = 'a'.repeat(64);

const seed = (tx: ITransactionClient, bucket: string, path: string, extra: { createdAt?: Date; claimedAt?: Date | null; actorId?: string } = {}) =>
    tx.storageObject.create({
        data: {bucket, path, scopeId: 'ws-itest', actorId: extra.actorId ?? 'actor-itest', sha256: SHA, size: 10, mimeType: 'image/png',
            createdAt: extra.createdAt ?? OLD, claimedAt: extra.claimedAt ?? null},
    });

describe.skipIf(!process.env.DATABASE_URL)('StorageObjectPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule F: counts an actor\'s uploads to one bucket since a point in time', async () => {
        await inRolledBackTransaction(async (repo, tx) => {
            const bucket = `itest-${randomUUID()}`;
            const actorId = `actor-${randomUUID().slice(0, 8)}`;
            await seed(tx, bucket, `${bucket}/a`, {actorId, createdAt: new Date('2001-01-01T10:00:00Z')});
            await seed(tx, bucket, `${bucket}/b`, {actorId, createdAt: new Date('2001-01-01T10:30:00Z')});
            await seed(tx, bucket, `${bucket}/c`, {actorId, createdAt: new Date('2001-01-01T08:00:00Z')}); // ก่อน since
            await seed(tx, `${bucket}-other`, `${bucket}/d`, {actorId, createdAt: new Date('2001-01-01T10:30:00Z')}); // คนละ bucket

            expect(await repo.countByActorSince(actorId, bucket, new Date('2001-01-01T09:00:00Z'))).toBe(2);
        });
    });

    it('records a file and finds it by path and bucket only', async () => {
        await inRolledBackTransaction(async (repo) => {
            const bucket = `itest-${randomUUID()}`;
            await repo.record({path: `${bucket}/slip.png`, bucket, scopeId: 'ws-itest', actorId: 'actor-itest', sha256: SHA, size: 10, mimeType: 'image/png'});

            expect(await repo.findByPath(`${bucket}/slip.png`, bucket)).toMatchObject({sha256: SHA, scopeId: 'ws-itest', claimedAt: null});
            expect(await repo.findByPath(`${bucket}/slip.png`, 'platFormSlip')).toBeNull();
        });
    });

    it('Rule H: claim marks a recorded file once, and reports a file that was never recorded', async () => {
        await inRolledBackTransaction(async (repo) => {
            const bucket = `itest-${randomUUID()}`;
            await repo.record({path: `${bucket}/slip.png`, bucket, scopeId: 'ws-itest', actorId: null, sha256: SHA, size: 10, mimeType: 'image/png'});
            const first = new Date('2001-01-01T01:00:00Z');

            expect(await repo.claim(`${bucket}/slip.png`, bucket, first)).toBe(true);
            expect(await repo.claim(`${bucket}/slip.png`, bucket, new Date('2001-01-05T00:00:00Z'))).toBe(true);
            expect((await repo.findByPath(`${bucket}/slip.png`, bucket))?.claimedAt).toEqual(first);
            expect(await repo.claim(`${bucket}/missing.png`, bucket, first)).toBe(false);
        });
    });

    it('Rule I: lists only unclaimed files older than the cut-off, oldest first', async () => {
        await inRolledBackTransaction(async (repo, tx) => {
            const bucket = `itest-${randomUUID()}`;
            await seed(tx, bucket, `${bucket}/newer`, {createdAt: new Date('2001-01-01T05:00:00Z')});
            await seed(tx, bucket, `${bucket}/older`, {createdAt: new Date('2001-01-01T01:00:00Z')});
            await seed(tx, bucket, `${bucket}/claimed`, {claimedAt: OLD});
            await seed(tx, bucket, `${bucket}/recent`, {createdAt: new Date('2001-01-03T00:00:00Z')});

            expect(await repo.listUnclaimedBefore(bucket, CUTOFF, 10)).toEqual([`${bucket}/older`, `${bucket}/newer`]);
            expect(await repo.listUnclaimedBefore(bucket, CUTOFF, 1)).toEqual([`${bucket}/older`]);
        });
    });

    it('Rule I: deleteUnclaimed never removes a claimed record and returns only what it removed', async () => {
        await inRolledBackTransaction(async (repo, tx) => {
            const bucket = `itest-${randomUUID()}`;
            await seed(tx, bucket, `${bucket}/orphan`);
            await seed(tx, bucket, `${bucket}/claimed`, {claimedAt: OLD});

            expect(await repo.deleteUnclaimed(bucket, [`${bucket}/orphan`, `${bucket}/claimed`])).toEqual([`${bucket}/orphan`]);
            expect(await repo.findByPath(`${bucket}/claimed`, bucket)).not.toBeNull();
            expect(await repo.findByPath(`${bucket}/orphan`, bucket)).toBeNull();
        });
    });

    it('Rule J: pruning old records keeps unclaimed files of a bucket that still has to be cleaned up', async () => {
        await inRolledBackTransaction(async (repo, tx) => {
            const bucket = `itest-${randomUUID()}`;
            const cleaned = `${bucket}-cleaned`;
            await seed(tx, bucket, `${bucket}/old`);
            await seed(tx, cleaned, `${cleaned}/orphan`);
            await seed(tx, cleaned, `${cleaned}/claimed`, {claimedAt: OLD});
            await seed(tx, bucket, `${bucket}/recent`, {createdAt: new Date('2001-01-03T00:00:00Z')});

            await repo.deleteBefore(CUTOFF, [cleaned]);

            expect(await repo.findByPath(`${bucket}/old`, bucket)).toBeNull();
            expect(await repo.findByPath(`${cleaned}/claimed`, cleaned)).toBeNull();
            expect(await repo.findByPath(`${cleaned}/orphan`, cleaned)).not.toBeNull();
            expect(await repo.findByPath(`${bucket}/recent`, bucket)).not.toBeNull();
        });
    });
});
