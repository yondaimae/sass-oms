import {describe, it, expect, vi} from 'vitest';
import {Prisma} from '@/server/share/libs/prisma';
import {MeterRecordPrismaRepository} from './meterRecord.prisma.repository';
import {MeterRecordEntity} from '@/server/meter/domain/entities/meterRecord.entity';

// phase 4 — MeterReading มี workSpaceId ของตัวเองและไม่ join/connect room
// ดู docs/fix/architecture/phase4-meter-boundary.md
const dec = (n: number) => new Prisma.Decimal(n);
const row = {
    id: 'reading-2', roomId: 'room-1', workSpaceId: 'ws-1', type: 'WATER', prevReading: dec(10), currReading: dec(25),
    unitPrice: dec(18), totalAmount: dec(270), cycleMonth: 6, cycleYear: 2026, isActive: true, reason: 'x',
    referenceId: null, actorId: 'actor-1', createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
};

const makePrisma = () => ({
    meterReading: {
        create: vi.fn().mockResolvedValue(row),
        createManyAndReturn: vi.fn().mockResolvedValue([row]),
        findFirst: vi.fn().mockResolvedValue(row),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn().mockResolvedValue(row),
    },
});

const entity = () => MeterRecordEntity.create({
    roomId: 'room-1', workSpaceId: 'ws-1', type: 'WATER', prevReading: 10, currReading: 25, unitPrice: 18,
    cycleMonth: 6, cycleYear: 2026, isActive: true, reason: 'x', referenceId: null, actorId: 'actor-1',
});

describe('MeterRecordPrismaRepository — workspace scope without rooms', () => {
    it('Rule A: scopes findActiveByCycle() by MeterReading.workSpaceId without joining rooms', async () => {
        const prisma = makePrisma();
        await new MeterRecordPrismaRepository(prisma as never).findActiveByCycle('ws-1', 6, 2026);
        expect(prisma.meterReading.findMany.mock.calls[0][0].where).toEqual({
            workSpaceId: 'ws-1', cycleMonth: 6, cycleYear: 2026, isActive: true, deletedAt: null,
        });
    });

    it('Rule A: finds a reading to revise by id inside the workspace without joining rooms', async () => {
        const prisma = makePrisma();
        const found = await new MeterRecordPrismaRepository(prisma as never).findLiveById('reading-1', 'ws-1');
        expect(prisma.meterReading.findFirst).toHaveBeenCalledWith({where: {id: 'reading-1', workSpaceId: 'ws-1', deletedAt: null}});
        expect(found).toEqual({
            id: 'reading-2', roomId: 'room-1', workSpaceId: 'ws-1', type: 'WATER', unitPrice: 18, cycleMonth: 6, cycleYear: 2026,
            prevReading: 10, currReading: 25, totalAmount: 270,
        });
    });

    // ห่วงโซ่เลขมิเตอร์ — docs/fix/meter/meter-reading-correction.md Rule A/C
    it('findChainNeighbours() reads the latest active reading before and the first after the month, scoped to the workspace and rooms', async () => {
        const prisma = makePrisma();
        prisma.meterReading.findMany
            .mockResolvedValueOnce([{...row, id: 'prev-1', cycleMonth: 5, currReading: dec(10)}])
            .mockResolvedValueOnce([{...row, id: 'next-1', cycleMonth: 7, prevReading: dec(25), currReading: dec(40)}]);

        const map = await new MeterRecordPrismaRepository(prisma as never).findChainNeighbours('ws-1', ['room-1'], 6, 2026);

        const [beforeArgs, afterArgs] = prisma.meterReading.findMany.mock.calls.map((call) => call[0]);
        expect(beforeArgs).toMatchObject({
            where: {workSpaceId: 'ws-1', roomId: {in: ['room-1']}, isActive: true, deletedAt: null,
                OR: [{cycleYear: {lt: 2026}}, {cycleYear: 2026, cycleMonth: {lt: 6}}]},
            orderBy: [{cycleYear: 'desc'}, {cycleMonth: 'desc'}, {createdAt: 'desc'}],
            distinct: ['roomId', 'type'],
        });
        expect(afterArgs).toMatchObject({
            where: {OR: [{cycleYear: {gt: 2026}}, {cycleYear: 2026, cycleMonth: {gt: 6}}]},
            orderBy: [{cycleYear: 'asc'}, {cycleMonth: 'asc'}, {createdAt: 'desc'}],
        });
        expect(map.get('room-1-WATER')).toMatchObject({
            previous: {id: 'prev-1', currReading: 10, cycleMonth: 5},
            next: {id: 'next-1', prevReading: 25, currReading: 40, cycleMonth: 7, unitPrice: 18},
        });
    });

    it('Rule E: create() stores roomId and workSpaceId as plain columns', async () => {
        const prisma = makePrisma();
        await new MeterRecordPrismaRepository(prisma as never).create(entity());
        const data = prisma.meterReading.create.mock.calls[0][0].data;
        expect(data).toMatchObject({roomId: 'room-1', workSpaceId: 'ws-1'});
        expect(data).not.toHaveProperty('room');
    });

    it('Rule E: createManyMeterRecord() stores the workspace of every reading', async () => {
        const prisma = makePrisma();
        await new MeterRecordPrismaRepository(prisma as never).createManyMeterRecord([entity()]);
        expect(prisma.meterReading.createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject({roomId: 'room-1', workSpaceId: 'ws-1'});
    });

    it('Rule E: createForInvoice() stores the workspace of the command', async () => {
        const prisma = makePrisma();
        await new MeterRecordPrismaRepository(prisma as never).createForInvoice({
            roomId: 'room-1', type: 'WATER', prevReading: 10, currReading: 25, unitPrice: 18, cycleMonth: 6,
            cycleYear: 2026, actorId: 'actor-1', workSpaceId: 'ws-1',
        });
        const data = prisma.meterReading.create.mock.calls[0][0].data;
        expect(data).toMatchObject({roomId: 'room-1', workSpaceId: 'ws-1'});
        expect(data).not.toHaveProperty('room');
    });

    it('Rule E: reviseCorrection() writes the new reading in the workspace of the old one and deactivates the old one', async () => {
        const prisma = makePrisma();
        const existing = {id: 'reading-1', roomId: 'room-1', workSpaceId: 'ws-1', type: 'WATER' as const, unitPrice: 18, cycleMonth: 6, cycleYear: 2026, prevReading: 10, currReading: 20, totalAmount: 180};
        const result = await new MeterRecordPrismaRepository(prisma as never).reviseCorrection(existing, {
            newPrevReading: 10, newCurrReading: 25, actorId: 'actor-1', workSpaceId: 'ws-1',
        });
        expect(prisma.meterReading.findFirst).not.toHaveBeenCalled();
        expect(prisma.meterReading.create.mock.calls[0][0].data).toMatchObject({
            roomId: 'room-1', workSpaceId: 'ws-1', referenceId: 'reading-1', isActive: true,
        });
        expect(prisma.meterReading.update).toHaveBeenCalledWith({where: {id: 'reading-1'}, data: {isActive: false}});
        expect(result).toEqual({sourceId: 'reading-2', amount: 270});
    });

    // ห้องที่ live ต้องอ่านก่อน 1 รอบ (RoomPublicService) — count กับหน้าข้อมูลไม่ขึ้นต่อกันจึงยิงพร้อมกัน ไม่ให้ list ช้ากว่าเดิม
    it('sends the count and the page query together instead of one after the other', async () => {
        const prisma = makePrisma();
        let releaseCount: (n: number) => void = () => {};
        const count = vi.fn(() => new Promise<number>((resolve) => { releaseCount = resolve; }));
        const repo = new MeterRecordPrismaRepository({meterReading: {...prisma.meterReading, count}} as never);

        const pending = repo.list({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}} as never, ['room-1']);
        await Promise.resolve();
        expect(prisma.meterReading.findMany).toHaveBeenCalled();

        releaseCount(0);
        await expect(pending).resolves.toEqual({total: 0, data: []});
    });
});

