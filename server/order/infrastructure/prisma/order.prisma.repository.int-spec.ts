import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {OrderPrismaRepository} from './order.prisma.repository';
import {OrderEntity, OrderProps} from '@/server/order/domain/entities/order.entity';

// B4 — การบันทึกออเดอร์คือข้อมูลต้นทางของแท็บ "ทำ"/"แพ็ก" (B5/B6) — ยิง DB จริงที่ .env ชี้ (cloud ตัวเดียวกับร้าน — เจ้าของตัดสิน 20 ธ.ค. 2569)
// ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล · workspace id สุ่ม (ไม่ชนร้านจริง) · วันที่ปี 2099 (ไกลจากข้อมูลจริง)
// repository ได้ tx ของ test → ธุรกรรมของ repository เองกลายเป็น SAVEPOINT ภายใน tx นี้ (Prisma 7 nested transaction — ดู runAtomically ใน order.prisma.repository.ts)
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 60000})).rejects.toBeInstanceOf(Rollback);
};

const newOrder = (workSpaceId: string, props: Partial<OrderProps> = {}) => OrderEntity.create({
    workSpaceId, customerName: 'E2E-int ลูกค้า', channel: 'LINE', orderedOn: '2099-01-10', dueOn: '2099-01-15',
    itemsAmount: 450, shippingAmount: 50.5, status: 'PENDING', note: null,
    items: [
        {productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 12, presetId: 'ps-1', sortOrder: 0},
        {productId: 'p-plain', productAttributeId: null, productName: 'แป้งธรรมดา', attributeName: null, ballCount: 8, presetId: null, sortOrder: 1},
    ],
    packs: [{packTypeId: 'pk-bag', packTypeName: 'ถุง', packBallCount: 10, quantity: 2, sortOrder: 0}],
    presets: [],
    ...props,
});

describe.skipIf(!process.env.DATABASE_URL)('OrderPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('บันทึกออเดอร์แล้วอ่านกลับได้ครบ: วันส่งเป็นวันเดิมไม่เลื่อน · ชื่อ ณ ตอนสั่ง · แถวและแพ็กครบ', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const created = await repo.create(newOrder(workSpaceId));
            const found = await repo.findById(created.id as string, workSpaceId);
            expect(found).not.toBeNull();
            expect(found!.toJSON()).toMatchObject({
                workSpaceId, customerName: 'E2E-int ลูกค้า', channel: 'LINE', orderedOn: '2099-01-10', dueOn: '2099-01-15',
                itemsAmount: 450, shippingAmount: 50.5, status: 'PENDING',
            });
            expect(found!.items.map(({productName, attributeName, ballCount, presetId}) => ({productName, attributeName, ballCount, presetId}))).toEqual([
                {productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 12, presetId: 'ps-1'},
                {productName: 'แป้งธรรมดา', attributeName: null, ballCount: 8, presetId: null},
            ]);
            expect(found!.packs.map(({packTypeName, packBallCount, quantity}) => ({packTypeName, packBallCount, quantity})))
                .toEqual([{packTypeName: 'ถุง', packBallCount: 10, quantity: 2}]);
            // ชื่อลูกค้าในฐานเป็น ciphertext (Rule H)
            const raw = await tx.order.findFirst({where: {id: created.id as string}, select: {customerName: true}});
            expect(raw!.customerName).not.toContain('ลูกค้า');
        });
    });

    it('แก้ออเดอร์แทนแถวทั้งชุดใน transaction เดียว — ล้มกลางทางแล้วข้อมูลเดิมอยู่ครบ', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const created = await repo.create(newOrder(workSpaceId));
            const id = created.id as string;
            const {id: _id, workSpaceId: _ws, status: _status, ...content} = created.toJSON();

            // สำเร็จ: แถวเดิมถูกแทนทั้งชุด
            const replaced = await repo.replacePending(id, workSpaceId, {
                ...content, dueOn: '2099-01-20',
                items: [{productId: 'p-plain', productAttributeId: null, productName: 'แป้งธรรมดา', attributeName: null, ballCount: 30, presetId: null, sortOrder: 0}],
            });
            expect(replaced!.dueOn).toBe('2099-01-20');
            expect(replaced!.items.map((item) => item.ballCount)).toEqual([30]);

            // ล้มกลางทาง: แถวแพ็กผิด CHECK (quantity ≥ 1) หลังลบ/เขียนแถวขนมไปแล้ว → ทั้งชุดย้อนกลับ
            await expect(repo.replacePending(id, workSpaceId, {
                ...content, dueOn: '2099-02-01',
                items: [{productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 99, presetId: null, sortOrder: 0}],
                packs: [{packTypeId: 'pk-bag', packTypeName: 'ถุง', packBallCount: 10, quantity: 0, sortOrder: 0}],
            })).rejects.toThrow();
            const after = await repo.findById(id, workSpaceId);
            expect(after!.dueOn).toBe('2099-01-20');
            expect(after!.items.map((item) => item.ballCount)).toEqual([30]);
            expect(after!.packs.map((pack) => pack.quantity)).toEqual([2]);
        });
    });

    it('รายการค้างเรียงวันส่ง ไม่รวมยกเลิก/เสร็จ และไม่รวมร้านอื่น', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const otherWorkSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const late = await repo.create(newOrder(workSpaceId, {dueOn: '2099-01-25'}));
            const soon = await repo.create(newOrder(workSpaceId, {dueOn: '2099-01-12'}));
            const cancelled = await repo.create(newOrder(workSpaceId, {dueOn: '2099-01-11'}));
            const done = await repo.create(newOrder(workSpaceId, {dueOn: '2099-01-11'}));
            await repo.create(newOrder(otherWorkSpaceId, {dueOn: '2099-01-11'}));
            expect(await repo.cancelPending(cancelled.id as string, workSpaceId, new Date())).toBe(true);
            await tx.order.update({where: {id: done.id as string}, data: {status: 'DONE', doneAt: new Date()}});

            const pending = await repo.list(workSpaceId, 'PENDING');
            expect(pending.map((row) => row.id)).toEqual([soon.id, late.id]);
            expect((await repo.list(workSpaceId, 'CANCELLED')).map((row) => row.id)).toEqual([cancelled.id]);

            // ลบถาวร (rule 9b) — เฉพาะที่ยกเลิกแล้ว · แถวขนม/แพ็กหายตาม
            expect(await repo.deleteCancelled(soon.id as string, workSpaceId)).toBe(false);
            expect(await repo.deleteCancelled(cancelled.id as string, otherWorkSpaceId)).toBe(false);
            expect(await repo.deleteCancelled(cancelled.id as string, workSpaceId)).toBe(true);
            expect(await tx.orderItem.count({where: {orderId: cancelled.id as string}})).toBe(0);
            expect(await tx.orderPack.count({where: {orderId: cancelled.id as string}})).toBe(0);
        });
    });
});
