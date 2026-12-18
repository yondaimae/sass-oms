import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {InvoicePrismaRepository} from './invoice.prisma.repository';
import {computeDueDate} from '@/server/billing/domain/services/paymentDue.policy';

// BR-65 — บิลที่ publish แล้วแต่ยังไม่ถึงกำหนดต้องไม่ถูกนับเป็นค้าง (docs/fix/billing/due-date-plus-ten-days.md)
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
// วันสร้างรอบไกลจากปัจจุบัน (ปี 2031) ไม่ชนข้อมูล dev
const CREATED = new Date(2031, 2, 26);
// startOfToday แบบเดียวกับ DashboardAttentionReadOrchestrator
const startOfDay = (offsetDays: number) => new Date(Date.UTC(CREATED.getFullYear(), CREATED.getMonth(), CREATED.getDate() + offsetDays));

const seedPublishedBill = async (tx: ITransactionClient, workSpaceId: string, status: 'PUBLISHED' | 'PAID' = 'PUBLISHED') => {
    const cycle = await tx.billingCycle.create({
        data: {
            workSpaceId,
            startDate: new Date(Date.UTC(2031, 1, 26)),
            endDate: new Date(Date.UTC(2031, 2, 25)),
            dueDate: computeDueDate(CREATED),
            cycleMonth: 3,
            cycleYear: 2031,
            status,
            totalAmount: 4500,
            actorId: `${marker}-actor`,
        },
    });
    await tx.invoice.create({
        data: {billingCycleId: cycle.id, roomId: `${marker}-room`, grandTotal: 4500, status, actorId: `${marker}-actor`},
    });
};

describe.skipIf(!process.env.DATABASE_URL)('aggregateOverdue with the BR-65 due date (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('BR-65: a bill published on the day the cycle is created is not overdue that day', async () => {
        await inRolledBackTransaction(async (tx) => {
            await seedPublishedBill(tx, `${marker}-ws1`);
            const result = await new InvoicePrismaRepository(tx).aggregateOverdue(`${marker}-ws1`, startOfDay(0));
            expect(result).toEqual({count: 0, amount: 0});
        });
    });

    it('BR-65: a bill is still not overdue on its due date (day 10)', async () => {
        await inRolledBackTransaction(async (tx) => {
            await seedPublishedBill(tx, `${marker}-ws2`);
            const result = await new InvoicePrismaRepository(tx).aggregateOverdue(`${marker}-ws2`, startOfDay(10));
            expect(result).toEqual({count: 0, amount: 0});
        });
    });

    it('BR-65: a bill becomes overdue the day after its due date (day 11)', async () => {
        await inRolledBackTransaction(async (tx) => {
            await seedPublishedBill(tx, `${marker}-ws3`);
            const result = await new InvoicePrismaRepository(tx).aggregateOverdue(`${marker}-ws3`, startOfDay(11));
            expect(result).toEqual({count: 1, amount: 4500});
        });
    });

    it('BR-65: a paid bill past its due date is not overdue', async () => {
        await inRolledBackTransaction(async (tx) => {
            await seedPublishedBill(tx, `${marker}-ws4`, 'PAID');
            const result = await new InvoicePrismaRepository(tx).aggregateOverdue(`${marker}-ws4`, startOfDay(11));
            expect(result).toEqual({count: 0, amount: 0});
        });
    });
});
