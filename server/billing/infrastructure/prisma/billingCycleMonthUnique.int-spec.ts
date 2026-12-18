import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma, PrismaClient} from '@/server/share/libs/prisma';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';

// BR-60 — ตรวจผลของ migration billing_cycle_month_unique (docs/fix/business-rules/phase1-br-fixes.md)
// ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล; workspace id สุ่มไม่ชนแถวจริง
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const marker = `itest-${Date.now().toString(36)}`;
const cycle = (workSpaceId: string, startDay: number) => ({
    workSpaceId,
    startDate: new Date(Date.UTC(2026, 8, startDay)),
    endDate: new Date(Date.UTC(2026, 9, 25)),
    dueDate: new Date(Date.UTC(2026, 9, 26)),
    cycleMonth: 10,
    cycleYear: 2026,
    status: 'DRAFT' as const,
    totalAmount: 0,
    actorId: `${marker}-actor`,
});

describe.skipIf(!process.env.DATABASE_URL)('billing cycle unique per dorm and month (BR-60)', () => {
    afterAll(() => prisma.$disconnect());

    it('BR-60: the database rejects a second live cycle for the same dorm and month, even with different dates', async () => {
        await inRolledBackTransaction(async (tx) => {
            await tx.billingCycle.create({data: cycle(`${marker}-ws1`, 26)});
            await tx.$executeRawUnsafe('SAVEPOINT cycle_unique');
            await expect(tx.billingCycle.create({data: cycle(`${marker}-ws1`, 27)})).rejects.toMatchObject({code: 'P2002'});
            await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT cycle_unique');
            // คนละหอ เดือนเดียวกันได้
            await tx.billingCycle.create({data: cycle(`${marker}-ws2`, 26)});
        });
    });

    it('BR-60: a deleted cycle does not block recreating the same month', async () => {
        await inRolledBackTransaction(async (tx) => {
            const first = await tx.billingCycle.create({data: cycle(`${marker}-ws3`, 26)});
            await tx.billingCycle.update({where: {id: first.id}, data: {deletedAt: new Date()}});

            const repo = new BillingCyclePrismaRepository(tx as unknown as PrismaClient);
            const again = await repo.findOrCreateForMonth(`${marker}-ws3`, 10, 2026, {
                startDate: new Date(Date.UTC(2026, 8, 26)), endDate: new Date(Date.UTC(2026, 9, 25)), dueDate: new Date(Date.UTC(2026, 9, 26)),
            }, `${marker}-actor`);

            expect(again.id).not.toBe(first.id);
        });
    });
});
