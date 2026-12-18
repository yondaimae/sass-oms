import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {RoomPrismaRepository} from './room.prisma.repository';
import {RoomEntity} from '@/server/rooms/domain/entities/room.entity';
import {RoomBatchNameExistError, RoomNameExistError} from '@/server/rooms/domain/errors/rooms.error';

// APP-20 — ตรวจผลของ migration room_name_partial_unique (docs/feature/launch/phase1-sales-launch.md § 5)
// ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล; workspace/tenant id สุ่มไม่ชนแถวจริง
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

// savepoint ก่อน insert ที่คาดว่าจะชน — Postgres abort ทั้ง transaction เมื่อ statement fail ถ้าไม่ rollback ไป savepoint
const expectRejected = async (tx: ITransactionClient, run: () => Promise<unknown>, error: unknown) => {
    await tx.$executeRawUnsafe('SAVEPOINT room_unique');
    await expect(run()).rejects.toBeInstanceOf(error as never);
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT room_unique');
};

const marker = `itest-${Date.now().toString(36)}`;
const room = (workSpaceId: string, name: string) => RoomEntity.create({
    name, baseRent: 1000, workSpaceId, tenantId: `${marker}-tenant`, roomTypeId: 0, status: 'VACANT',
});

describe.skipIf(!process.env.DATABASE_URL)('room name unique per workspace (APP-20)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule C/G: rejects a second live room with the same name in the same workspace', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new RoomPrismaRepository(tx);
            await repo.create(room(`${marker}-ws1`, 'A101'));
            await expectRejected(tx, () => repo.create(room(`${marker}-ws1`, 'A101')), RoomNameExistError);
            await expectRejected(tx, () => repo.createMany([room(`${marker}-ws1`, 'A101')]), RoomBatchNameExistError);
        });
    });

    it('Rule D: allows the same room name in a different workspace', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new RoomPrismaRepository(tx);
            await repo.create(room(`${marker}-ws1`, 'A101'));
            await expect(repo.create(room(`${marker}-ws2`, 'A101'))).resolves.toBeTruthy();
        });
    });

    it('Rule E: allows reusing the name of a soft-deleted room', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new RoomPrismaRepository(tx);
            const first = await repo.create(room(`${marker}-ws1`, 'A101'));
            await repo.softDelete(first!.id as string, `${marker}-ws1`);
            await expect(repo.create(room(`${marker}-ws1`, 'A101'))).resolves.toBeTruthy();
        });
    });
});
