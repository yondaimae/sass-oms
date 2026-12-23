import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {OrderPrismaRepository} from './order.prisma.repository';
import {OrderProductionPrismaRepository} from './orderProduction.prisma.repository';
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
    // B6 — แท็บ "แพ็ก" (docs/feature/bakery/B6-packing-tab.md) — รายการต่อออเดอร์ + เปลี่ยนเป็น "เสร็จแล้ว"
    it('B6: รายการแพ็ก = ออเดอร์ค้างของร้านนี้เรียงวันส่ง พร้อมสูตร/แถว/แพ็กครบ ไม่ปนร้านอื่น/ยกเลิก/เสร็จแล้ว', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const far = await repo.create(newOrder(workSpaceId, {customerName: 'E2E-int far', dueOn: '2099-01-20'}));
            const near = await repo.create(newOrder(workSpaceId, {
                customerName: 'E2E-int near', dueOn: '2099-01-12',
                presets: [{presetId: 'ps-1', presetName: 'สูตรคละ', quantity: 2, sortOrder: 0}],
            }));
            const cancelled = await repo.create(newOrder(workSpaceId, {customerName: 'E2E-int cancelled'}));
            await repo.cancelPending(cancelled.id as string, workSpaceId, new Date());
            const finished = await repo.create(newOrder(workSpaceId, {customerName: 'E2E-int finished'}));
            await repo.markDonePending(finished.id as string, workSpaceId, new Date());
            await repo.create(newOrder(`ws-int-${randomUUID()}`, {customerName: 'E2E-int other shop'}));

            const list = await repo.list(workSpaceId, 'PENDING');
            expect(list.map((entry) => entry.id)).toEqual([near.id, far.id]);
            expect(list[0].presets.map(({presetName, quantity}) => ({presetName, quantity}))).toEqual([{presetName: 'สูตรคละ', quantity: 2}]);
            expect(list[0].items).toHaveLength(2);
            expect(list[0].packs).toHaveLength(1);
        });
    });

    it('B6: เสร็จแล้ว → DONE + doneAt · หายจากรายการค้าง · ซ้ำไม่ได้ · ไม่เขียน doneAt ทับ', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const created = await repo.create(newOrder(workSpaceId));
            const id = created.id as string;
            const at = new Date('2099-01-15T03:00:00.000Z');
            expect(await repo.markDonePending(id, workSpaceId, at)).toBe(true);
            const raw = await tx.order.findFirst({where: {id}, select: {status: true, doneAt: true}});
            expect(raw).toEqual({status: 'DONE', doneAt: at});
            expect(await repo.list(workSpaceId, 'PENDING')).toEqual([]);
            expect(await repo.markDonePending(id, workSpaceId, new Date('2099-02-01T00:00:00.000Z'))).toBe(false);
            expect((await tx.order.findFirst({where: {id}, select: {doneAt: true}}))!.doneAt).toEqual(at);
        });
    });

    it('B6: เสร็จแล้วของร้านอื่น / ออเดอร์ที่ยกเลิกแล้ว → false ไม่แตะแถว', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const mine = await repo.create(newOrder(workSpaceId));
            expect(await repo.markDonePending(mine.id as string, `ws-int-${randomUUID()}`, new Date())).toBe(false);
            expect((await tx.order.findFirst({where: {id: mine.id as string}, select: {status: true}}))!.status).toBe('PENDING');
            await repo.cancelPending(mine.id as string, workSpaceId, new Date());
            expect(await repo.markDonePending(mine.id as string, workSpaceId, new Date())).toBe(false);
            expect((await tx.order.findFirst({where: {id: mine.id as string}, select: {status: true, doneAt: true}}))).toEqual({status: 'CANCELLED', doneAt: null});
        });
    });

    it('B6: เสร็จแล้ว → ยอดแท็บ "ทำ" ของวันนั้นลดตาม (ออเดอร์ชุดเดียวกัน)', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const production = new OrderProductionPrismaRepository(tx);
            const created = await repo.create(newOrder(workSpaceId, {dueOn: '2099-01-15'}));
            // B7 — วันเดียว = หน้าต่าง from=to (แทน {on} เดิมที่ถูกตัดออก)
            expect((await production.readPendingWindow(workSpaceId, '2099-01-15', '2099-01-15')).orders).toHaveLength(1);
            await repo.markDonePending(created.id as string, workSpaceId, new Date());
            expect(await production.readPendingWindow(workSpaceId, '2099-01-15', '2099-01-15')).toEqual({orders: [], items: [], packs: []});
        });
    });

    // ---- B6b — ย้อน "เสร็จแล้ว" → ค้าง (เขียนแล้ว ยังไม่รัน — เจ้าของรัน pnpm test:int) ----
    it('B6b: ย้อน DONE → PENDING + ล้าง doneAt · กลับมาในรายการค้าง · แถวขนม/สูตร/แพ็กเท่าเดิม', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const created = await repo.create(newOrder(workSpaceId));
            const id = created.id as string;
            const before = (await repo.findById(id, workSpaceId))!;
            await repo.markDonePending(id, workSpaceId, new Date('2099-01-15T03:00:00.000Z'));
            expect(await repo.reopenDone(id, workSpaceId)).toBe(true);
            expect(await tx.order.findFirst({where: {id}, select: {status: true, doneAt: true}})).toEqual({status: 'PENDING', doneAt: null});
            const after = (await repo.list(workSpaceId, 'PENDING')).map((entity) => entity.toJSON());
            expect(after).toHaveLength(1);
            expect(after[0].items).toEqual(before.toJSON().items);
            expect(after[0].packs).toEqual(before.toJSON().packs);
            expect(after[0].presets).toEqual(before.toJSON().presets);
            expect(await repo.list(workSpaceId, 'DONE')).toEqual([]);
        });
    });

    it('B6b: ย้อนของร้านอื่น / ออเดอร์ค้าง / ออเดอร์ที่ยกเลิกแล้ว → false ไม่แตะแถว', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const done = await repo.create(newOrder(workSpaceId));
            const at = new Date('2099-01-15T03:00:00.000Z');
            await repo.markDonePending(done.id as string, workSpaceId, at);
            expect(await repo.reopenDone(done.id as string, `ws-int-${randomUUID()}`)).toBe(false);
            expect(await tx.order.findFirst({where: {id: done.id as string}, select: {status: true, doneAt: true}})).toEqual({status: 'DONE', doneAt: at});
            const pending = await repo.create(newOrder(workSpaceId));
            expect(await repo.reopenDone(pending.id as string, workSpaceId)).toBe(false);
            const cancelled = await repo.create(newOrder(workSpaceId));
            await repo.cancelPending(cancelled.id as string, workSpaceId, new Date());
            expect(await repo.reopenDone(cancelled.id as string, workSpaceId)).toBe(false);
            expect((await tx.order.findFirst({where: {id: cancelled.id as string}, select: {status: true}}))!.status).toBe('CANCELLED');
        });
    });

    it('B6b: list DONE เรียง doneAt ล่าสุดก่อน · ไม่รวมค้าง/ยกเลิก/ร้านอื่น · จำกัด 50 ใบ', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const repo = new OrderPrismaRepository(tx);
            const older = await repo.create(newOrder(workSpaceId, {customerName: 'เก่า'}));
            const newer = await repo.create(newOrder(workSpaceId, {customerName: 'ใหม่'}));
            await repo.markDonePending(older.id as string, workSpaceId, new Date('2099-01-10T00:00:00.000Z'));
            await repo.markDonePending(newer.id as string, workSpaceId, new Date('2099-01-12T00:00:00.000Z'));
            await repo.create(newOrder(workSpaceId));
            const other = `ws-int-${randomUUID()}`;
            const foreign = await repo.create(newOrder(other));
            await repo.markDonePending(foreign.id as string, other, new Date());
            expect((await repo.list(workSpaceId, 'DONE')).map((entity) => entity.customerName)).toEqual(['ใหม่', 'เก่า']);

            // แถวจำนวนมาก: คัดลอก customerName ที่เข้ารหัสแล้วจากแถวจริง (createMany ตรงๆ ไม่ผ่าน writePII)
            const bulk = `ws-int-${randomUUID()}`;
            const encryptedName = (await tx.order.findFirst({where: {id: newer.id as string}, select: {customerName: true}}))!.customerName;
            await tx.order.createMany({
                data: Array.from({length: 55}, (_, index) => ({
                    workSpaceId: bulk, customerName: encryptedName, channel: 'LINE' as const, orderedOn: new Date('2099-01-10T00:00:00.000Z'),
                    dueOn: new Date('2099-01-15T00:00:00.000Z'), itemsAmount: 0, shippingAmount: 0, status: 'DONE' as const,
                    doneAt: new Date(Date.UTC(2099, 0, 1, 0, index)),
                })),
            });
            expect(await repo.list(bulk, 'DONE')).toHaveLength(50);
        });
    });
});
