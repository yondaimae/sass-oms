import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {LogRetentionPrismaRepository} from './logRetention.prisma.repository';

// Integration: ยิง dev DB จริง — ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล
// ใช้วันที่ในอดีตไกล (ปี 1990) เพื่อไม่ให้แถวจริงของ dev เข้าเงื่อนไข — B6 docs/feature/logger/b6-data-retention.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const CUTOFF = new Date('2000-01-01T00:00:00.000Z');
const day = (d: number) => new Date(Date.UTC(1990, 0, d));

describe.skipIf(!process.env.DATABASE_URL)('LogRetentionPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule A: deletes audit rows older than the cutoff and keeps newer ones', async () => {
        await inRolledBackTransaction(async (tx) => {
            const marker = `itest-${randomUUID()}`;
            await tx.auditLog.create({data: {action: 'ITest', entityType: 'ITest', entityId: marker, createdAt: day(1)}});
            await tx.auditLog.create({data: {action: 'ITest', entityType: 'ITest', entityId: marker, createdAt: new Date('2000-01-02T00:00:00.000Z')}});

            const deleted = await new LogRetentionPrismaRepository(tx).deleteAuditLogsBatch(CUTOFF, 100);

            expect(deleted).toBe(1);
            const left = await tx.auditLog.findMany({where: {entityId: marker}, select: {createdAt: true}});
            expect(left.map((row) => row.createdAt.toISOString())).toEqual(['2000-01-02T00:00:00.000Z']);
        });
    });

    it('Rule B: deletes error rows older than the cutoff and keeps newer ones', async () => {
        await inRolledBackTransaction(async (tx) => {
            const traceId = `itest-${randomUUID()}`.slice(0, 64);
            const row = {traceId, layer: 'itest', action: 'ITest', message: 'itest'};
            await tx.errorLog.create({data: {...row, createdAt: day(1)}});
            await tx.errorLog.create({data: {...row, createdAt: new Date('2000-01-02T00:00:00.000Z')}});

            expect(await new LogRetentionPrismaRepository(tx).deleteErrorLogsBatch(CUTOFF, 100)).toBe(1);
            expect(await tx.errorLog.count({where: {traceId}})).toBe(1);
        });
    });

    it('Rule E (DB): deletes at most the batch size per call, oldest first', async () => {
        await inRolledBackTransaction(async (tx) => {
            const marker = `itest-${randomUUID()}`;
            for (const d of [3, 1, 2]) {
                await tx.auditLog.create({data: {action: 'ITest', entityType: 'ITest', entityId: marker, createdAt: day(d)}});
            }
            const repo = new LogRetentionPrismaRepository(tx);

            expect(await repo.deleteAuditLogsBatch(CUTOFF, 2)).toBe(2);
            const left = await tx.auditLog.findMany({where: {entityId: marker}, select: {createdAt: true}});
            expect(left.map((row) => row.createdAt.toISOString())).toEqual([day(3).toISOString()]);
            expect(await repo.deleteAuditLogsBatch(CUTOFF, 2)).toBe(1);
        });
    });
});
