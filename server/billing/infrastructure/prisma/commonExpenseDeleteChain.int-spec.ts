import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, PrismaClient, prisma} from '@/server/share/libs/prisma';
import {CommonExpensePrismaRepository} from './commonExpense.prisma.repository';

// APP-04a — ลบค่าส่วนกลางที่เคยแก้ไขแล้ว ต้องลบทั้ง chain ประวัติ ไม่ใช่แค่แถวหัว
// (docs/feature/launch/phase1-sales-launch.md § 7 "บั๊กลบหลังแก้ไข")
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

// จำลองผลของ repository.update(): แถวเก่า isActive=false + แถวใหม่ referenceId ชี้แถวเก่า
const createEditedChain = async (tx: ITransactionClient, workSpaceId: string, name: string, edits: number) => {
    let current = await tx.commonExpense.create({
        data: {workSpaceId, name, amount: 100, method: 'PER_ROOM', isActive: true},
    });
    const ids = [current.id];
    for (let i = 0; i < edits; i++) {
        await tx.commonExpense.update({where: {id: current.id}, data: {isActive: false}});
        current = await tx.commonExpense.create({
            data: {workSpaceId, name, amount: 100 + i + 1, method: 'PER_ROOM', isActive: true, referenceId: current.id},
        });
        ids.push(current.id);
    }
    return {headId: current.id, ids};
};

// constructor รับ PrismaClient (update() เปิด $transaction เอง) — softDelete/list/existsByWorkSpaceId ใช้แค่ model
// delegate จึงผูกกับ tx ได้ เพื่อให้ rollback ได้ทั้งหมด
const repoOn = (tx: ITransactionClient) => new CommonExpensePrismaRepository(tx as unknown as PrismaClient);

const listAll = (repo: CommonExpensePrismaRepository, workSpaceId: string) =>
    repo.list({skip: 0, take: 100, filter: {workSpaceId}} as never);

describe.skipIf(!process.env.DATABASE_URL)('common expense delete removes the whole edit chain (APP-04a)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule A: deleting an edited expense removes it from the list (no older version reappears)', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `${marker}-wsA`;
            const repo = repoOn(tx);
            const {headId} = await createEditedChain(tx, workSpaceId, 'ค่าส่วนกลาง', 2);

            await expect(repo.softDelete(headId, workSpaceId)).resolves.toBeTruthy();

            const result = await listAll(repo, workSpaceId);
            expect(result.total).toBe(0);
            expect(result.data).toEqual([]);
        });
    });

    it('Rule B: after deleting an edited expense the workspace has no expense rows (not-collected allowed)', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `${marker}-wsB`;
            const repo = repoOn(tx);
            const {headId} = await createEditedChain(tx, workSpaceId, 'ค่าส่วนกลาง', 1);

            await repo.softDelete(headId, workSpaceId);

            await expect(repo.existsByWorkSpaceId(workSpaceId)).resolves.toBe(false);
        });
    });

    it('Rule C: deleting one expense leaves other expenses and their history untouched', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `${marker}-wsC`;
            const repo = repoOn(tx);
            const deleted = await createEditedChain(tx, workSpaceId, 'ค่าขยะ', 1);
            const kept = await createEditedChain(tx, workSpaceId, 'ค่าน้ำส่วนกลาง', 1);

            await repo.softDelete(deleted.headId, workSpaceId);

            const result = await listAll(repo, workSpaceId);
            expect(result.data.map((row) => row.id)).toEqual([kept.headId]);
            const keptRows = await tx.commonExpense.findMany({where: {id: {in: kept.ids}, deletedAt: null}});
            expect(keptRows).toHaveLength(kept.ids.length);
        });
    });

    it('Rule D: an older (superseded) version cannot be deleted on its own', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `${marker}-wsD`;
            const repo = repoOn(tx);
            const {ids, headId} = await createEditedChain(tx, workSpaceId, 'ค่าส่วนกลาง', 1);

            await expect(repo.softDelete(ids[0], workSpaceId)).resolves.toBeNull();

            const result = await listAll(repo, workSpaceId);
            expect(result.data.map((row) => row.id)).toEqual([headId]);
        });
    });
});
