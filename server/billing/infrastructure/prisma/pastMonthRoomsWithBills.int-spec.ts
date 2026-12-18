import {afterAll, describe, expect, it, vi} from 'vitest';
import {ITransactionClient, prisma, PrismaClient} from '@/server/share/libs/prisma';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {SlipPrismaRepository} from './slip.prisma.repository';
import {BillingCycleOrchestrator} from '@/server/billing/applications/billing-cycle/billingCycle.orchestrator';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';
import {computeCycleBreakdown} from '@/app/(dashboard)/(protected)/billing/components/billing.types';
import {buildBillingReportCsvRows} from '@/app/(dashboard)/(protected)/billing/report/components/billingReport.export';

// release v0.10.0 ข้อ 7 (AL-33) — ยอดของรายงานเดือนเก่า (ยอดรวม/แยกสถานะ/แยกหมวด/CSV) ต้องเท่ากับที่เก็บใน DB แม้ห้องว่าง/ถูกลบแล้ว
// docs/fix/billing/past-month-rooms-with-bills.md — ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback; workspace สุ่ม, รอบปี 2031
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 60000})).rejects.toBeInstanceOf(Rollback);
};

const marker = `itest-${Date.now().toString(36)}`;
const actorId = `${marker}-actor`;
const room = {occupied: `${marker}-occupied`, movedOut: `${marker}-moved`, deleted: `${marker}-deleted`};

// ห้องอยู่ใน domain rooms — ที่นี่จำลองสถานะผ่าน contract (มีผู้เช่า / ย้ายออกแล้ว ห้องยังอยู่ / ลบห้องแล้ว)
const roomContract = (): IRoomRepository => ({
    existsByWorkSpaceId: vi.fn(),
    findExistByIds: vi.fn(),
    findLiveIdsByWorkSpaceId: vi.fn(),
    findOccupiedByIds: vi.fn(async () => [{id: room.occupied, name: 'A101', baseRent: 3000, roomTypeId: 0, status: 'OCCUPIED' as const}]),
    findNamesByIds: vi.fn(async (ids: string[]) =>
        [{id: room.movedOut, name: 'A102'}, {id: room.deleted, name: 'A103'}].filter((r) => ids.includes(r.id))),
    findLiveRentsByWorkSpaceId: vi.fn(async (_ws: string, ids?: string[]) =>
        [{id: room.occupied, baseRent: 3000}, {id: room.movedOut, baseRent: 3500}].filter((r) => !ids || ids.includes(r.id))),
});

const seed = async (tx: ITransactionClient, workSpaceId: string) => {
    const bills = [
        {roomId: room.occupied, status: 'PAID' as const, rent: 3000, water: 180},
        {roomId: room.movedOut, status: 'PUBLISHED' as const, rent: 3500, water: 240},
        {roomId: room.deleted, status: 'PAID' as const, rent: 2800, water: 90},
    ];
    const cycle = await tx.billingCycle.create({
        data: {
            workSpaceId,
            startDate: new Date(Date.UTC(2031, 3, 1)),
            endDate: new Date(Date.UTC(2031, 3, 30)),
            dueDate: new Date(Date.UTC(2031, 4, 5)),
            cycleMonth: 4,
            cycleYear: 2031,
            status: 'PUBLISHED',
            totalAmount: bills.reduce((sum, b) => sum + b.rent + b.water, 0),
            actorId,
        },
    });
    for (const bill of bills) {
        await tx.invoice.create({
            data: {
                billingCycleId: cycle.id, roomId: bill.roomId, grandTotal: bill.rent + bill.water, status: bill.status, actorId,
                items: {
                    create: [
                        {name: 'ค่าเช่าห้อง', amount: bill.rent, category: 'BASE_RENT', isActive: true, reason: 'itest', actorId},
                        {name: 'ค่าน้ำประปา', amount: bill.water, category: 'UTILITY', isActive: true, reason: 'itest', actorId},
                    ],
                },
            },
        });
    }
    return cycle;
};

describe.skipIf(!process.env.DATABASE_URL)('Past-month report totals with moved-out and deleted rooms (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it("Rule C: the report's grand total, status split, categories and CSV equal what the database stores", async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `${marker}-ws`;
            const cycle = await seed(tx, workSpaceId);
            const orchestrator = new BillingCycleOrchestrator(
                new BillingCyclePrismaRepository(tx as unknown as PrismaClient), // findByMonth อ่านอย่างเดียว ผูกกับ tx ได้
                roomContract(),
                {findByCycle: vi.fn(async () => [])},
                new SlipPrismaRepository(tx),
                {createSignedUrl: vi.fn(), createSignedUrls: vi.fn(async () => []), delete: vi.fn()},
            );

            const result = await orchestrator.execute({skip: 0, take: 1000, filter: {workSpaceId, cycleMonth: 4, cycleYear: 2031}});
            const breakdown = computeCycleBreakdown(result);

            const stored = await tx.billingCycle.findUniqueOrThrow({where: {id: cycle.id}});
            expect(breakdown.grandTotal).toBe(stored.totalAmount.toNumber());

            const byStatus = await tx.invoice.groupBy({
                by: ['status'], where: {billingCycleId: cycle.id, deletedAt: null}, _sum: {grandTotal: true}, _count: true,
            });
            for (const row of byStatus) {
                expect(breakdown.statusBreakdown[row.status]).toEqual({count: row._count, amount: row._sum.grandTotal!.toNumber()});
            }

            const rent = await tx.invoiceItem.aggregate({
                where: {invoice: {billingCycleId: cycle.id, deletedAt: null}, category: 'BASE_RENT', isActive: true}, _sum: {amount: true},
            });
            const water = await tx.invoiceItem.aggregate({
                where: {invoice: {billingCycleId: cycle.id, deletedAt: null}, category: 'UTILITY', isActive: true}, _sum: {amount: true},
            });
            expect(breakdown.categoryTotals.get('BASE_RENT')).toBe(rent._sum.amount!.toNumber());
            expect(breakdown.categoryTotals.get('UTILITY_WATER')).toBe(water._sum.amount!.toNumber());

            const csvSubtotals = buildBillingReportCsvRows(result).filter((row) => row[3] === 'ยอดรวมห้องนี้');
            expect(csvSubtotals.map((row) => row[0]).sort()).toEqual(['A101', 'A102', 'A103']);
            expect(await tx.invoice.count({where: {billingCycleId: cycle.id, deletedAt: null}})).toBe(csvSubtotals.length);
        });
    });
});
