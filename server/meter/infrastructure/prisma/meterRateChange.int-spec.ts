import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {MeterRecordPrismaRepository} from './meterRecord.prisma.repository';
import {MeterReadingRepriceOrchestrator} from '@/server/meter/applications/meter-reading-reprice/meterReadingReprice.orchestrator';

// เปลี่ยนอัตรากลางเดือน (ฝั่ง meter) — docs/fix/billing/rate-change-flow.md
// ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล; workspace id สุ่ม ปี 2032 ไกลจากข้อมูล dev
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 60000})).rejects.toBeInstanceOf(Rollback);
};

const marker = `itest-${Date.now().toString(36)}`;

const seedReading = (tx: ITransactionClient, workSpaceId: string, roomId: string, cycleMonth: number, overrides: Record<string, unknown> = {}) =>
    tx.meterReading.create({
        data: {
            workSpaceId, roomId, type: 'WATER', prevReading: 10, currReading: 23.5, unitPrice: 8, totalAmount: 108,
            cycleMonth, cycleYear: 2032, isActive: true, reason: 'บันทึกประจำเดือน', actorId: `${marker}-recorder`,
            ...overrides,
        },
    });

describe.skipIf(!process.env.DATABASE_URL)('meter rate change (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule C: finds the latest month that has active readings of the type', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-c1`;
            await seedReading(tx, ws, 'r1', 2);
            await seedReading(tx, ws, 'r1', 3);
            await seedReading(tx, ws, 'r1', 4, {isActive: false});
            await seedReading(tx, ws, 'r1', 5, {type: 'ELECTRIC'});

            expect(await new MeterRecordPrismaRepository(tx).findLatestActiveCycle(ws, 'WATER')).toEqual({cycleMonth: 3, cycleYear: 2032});
            expect(await new MeterRecordPrismaRepository(tx).findLatestActiveCycle(`${ws}-empty`, 'WATER')).toBeNull();
        });
    });

    it('Rule A: writes new reading versions at the new price, deactivating only the repriced old rows', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-a1`;
            const old = await seedReading(tx, ws, 'r1', 3);
            const published = await seedReading(tx, ws, 'r2', 3);
            const otherMonth = await seedReading(tx, ws, 'r1', 2);

            const result = await new MeterReadingRepriceOrchestrator(new MeterRecordPrismaRepository(tx)).execute({
                workSpaceId: ws, type: 'WATER', cycleMonth: 3, cycleYear: 2032, newPrice: 7, excludeRoomIds: ['r2'],
                reason: 'เปลี่ยนอัตราค่าน้ำ 8.00 → 7.00 เริ่มใช้ 3/2032', actorId: `${marker}-owner`,
            });

            expect(result).toEqual({repricedCount: 1});
            const active = await tx.meterReading.findMany({where: {workSpaceId: ws, cycleMonth: 3, isActive: true}});
            expect(active.map((r) => r.id)).not.toContain(old.id);
            const repriced = active.find((r) => r.roomId === 'r1')!;
            expect(repriced).toMatchObject({referenceId: old.id, reason: 'เปลี่ยนอัตราค่าน้ำ 8.00 → 7.00 เริ่มใช้ 3/2032', actorId: `${marker}-owner`});
            expect(repriced.unitPrice.toNumber()).toBe(7);
            expect(repriced.totalAmount.toNumber()).toBe(94.5);
            expect((await tx.meterReading.findUniqueOrThrow({where: {id: published.id}})).isActive).toBe(true);
            expect((await tx.meterReading.findUniqueOrThrow({where: {id: otherMonth.id}})).isActive).toBe(true);
        });
    });
});
