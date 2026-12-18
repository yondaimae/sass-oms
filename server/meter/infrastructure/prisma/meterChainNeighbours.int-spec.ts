import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {MeterRecordPrismaRepository} from './meterRecord.prisma.repository';

// Integration: ยิง dev DB จริง (DATABASE_URL) ใน transaction ที่ rollback ทุกข้อ — ห่วงโซ่เลขมิเตอร์
// ดู docs/fix/meter/meter-reading-correction.md (findChainNeighbours: เลขก่อนหน้า/ถัดไปที่ active ของห้อง/ประเภท)
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

describe.skipIf(!process.env.DATABASE_URL)('MeterRecordPrismaRepository.findChainNeighbours (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('returns the latest active reading before and the first active reading after the month, across years', async () => {
        await inRolledBackTransaction(async (tx) => {
            // workspace/ห้องสุ่ม + ปีไกลจากปัจจุบัน — ไม่ชนข้อมูลจริงของ dev
            const workSpaceId = `itest-ws-${randomUUID()}`;
            const roomId = `itest-room-${randomUUID()}`;
            const otherRoom = `itest-room-${randomUUID()}`;
            const base = {workSpaceId, roomId, type: 'ELECTRIC' as const, unitPrice: 8, reason: 'itest', actorId: 'itest'};
            const reading = (id: string, cycleMonth: number, cycleYear: number, prev: number, curr: number, extra: object = {}) => ({
                ...base, id, cycleMonth, cycleYear, prevReading: prev, currReading: curr, totalAmount: (curr - prev) * 8, isActive: true, ...extra,
            });
            await tx.meterReading.createMany({
                data: [
                    reading('it-2098-11', 11, 2098, 0, 40),
                    reading('it-2098-12', 12, 2098, 40, 50),
                    reading('it-2098-12-old', 12, 2098, 40, 45, {isActive: false}),
                    reading('it-2099-01', 1, 2099, 50, 70),
                    reading('it-2099-02', 2, 2099, 70, 90),
                    reading('it-2099-03', 3, 2099, 90, 95),
                    reading('it-2099-04-deleted', 4, 2099, 95, 99, {deletedAt: new Date()}),
                    reading('it-other-room', 12, 2098, 0, 5, {roomId: otherRoom}),
                ],
            });

            const map = await new MeterRecordPrismaRepository(tx).findChainNeighbours(workSpaceId, [roomId], 1, 2099);

            expect(map.size).toBe(1);
            expect(map.get(`${roomId}-ELECTRIC`)).toEqual({
                previous: expect.objectContaining({id: 'it-2098-12', currReading: 50, cycleMonth: 12, cycleYear: 2098}),
                next: expect.objectContaining({id: 'it-2099-02', prevReading: 70, currReading: 90, unitPrice: 8, totalAmount: 160}),
            });
        });
    });

    it('returns no previous reading for the first reading of a room and skips deleted later readings', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `itest-ws-${randomUUID()}`;
            const roomId = `itest-room-${randomUUID()}`;
            const base = {workSpaceId, roomId, type: 'WATER' as const, unitPrice: 20, reason: 'itest', actorId: 'itest', isActive: true};
            await tx.meterReading.createMany({
                data: [
                    {...base, id: 'it-first', cycleMonth: 5, cycleYear: 2097, prevReading: 3, currReading: 10, totalAmount: 140},
                    {...base, id: 'it-later-deleted', cycleMonth: 6, cycleYear: 2097, prevReading: 10, currReading: 12, totalAmount: 40, deletedAt: new Date()},
                ],
            });

            const map = await new MeterRecordPrismaRepository(tx).findChainNeighbours(workSpaceId, [roomId], 5, 2097);

            expect(map.get(`${roomId}-WATER`)).toBeUndefined();
        });
    });
});
