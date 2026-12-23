import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {OrderPrismaRepository} from './order.prisma.repository';
import {OrderProductionPrismaRepository} from './orderProduction.prisma.repository';
import {OrderEntity, OrderItemProps, OrderProps} from '@/server/order/domain/entities/order.entity';

// B5 — แท็บ "ทำ" คำนวณจากออเดอร์ชุดเดียวกับหน้า / (หลักห้ามหลุด) — ยิง DB จริงที่ .env ชี้ · rollback ทุกข้อ
// workspace id สุ่ม · วันที่ปี 2099 (ไม่ชนข้อมูลจริงของร้าน) · ดู docs/feature/bakery/B5-production-tab.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 60000})).rejects.toBeInstanceOf(Rollback);
};

const dark = (ballCount: number): OrderItemProps =>
    ({productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount, presetId: null, sortOrder: 0});
const plain = (ballCount: number): OrderItemProps =>
    ({productId: 'p-plain', productAttributeId: null, productName: 'แป้งธรรมดา', attributeName: null, ballCount, presetId: null, sortOrder: 1});

const newOrder = (workSpaceId: string, props: Partial<OrderProps> = {}) => OrderEntity.create({
    workSpaceId, customerName: 'E2E-int ลูกค้า', channel: 'LINE', orderedOn: '2099-03-01', dueOn: '2099-03-10',
    itemsAmount: 100, shippingAmount: 0, status: 'PENDING', note: null,
    items: [dark(10)],
    packs: [{packTypeId: 'pk-bag', packTypeName: 'ถุง', packBallCount: 10, quantity: 1, sortOrder: 0}],
    presets: [],
    ...props,
});

const ballsOf = (rows: { productId: string; productAttributeId: string | null; ballCount: number }[]) =>
    Object.fromEntries(rows.map((row) => [`${row.productId}:${row.productAttributeId ?? ''}`, row.ballCount]));

describe.skipIf(!process.env.DATABASE_URL)('OrderProductionPrismaRepository (DB) — B5', () => {
    afterAll(() => prisma.$disconnect());

    it('รวมลูกต่อแป้ง/ไส้ของวันส่งที่เลือก จากหลายออเดอร์', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const orders = new OrderPrismaRepository(tx);
            await orders.create(newOrder(workSpaceId, {items: [dark(30), plain(8)]}));
            await orders.create(newOrder(workSpaceId, {items: [dark(15)]}));
            const production = new OrderProductionPrismaRepository(tx);
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {on: '2099-03-10'}))).toEqual({'p-kati:a-dark': 45, 'p-plain:': 8});
            expect(await production.countPendingOrders(workSpaceId, {on: '2099-03-10'})).toBe(2);
        });
    });

    it('ไม่นับออเดอร์ยกเลิกแล้ว · เสร็จแล้ว · วันส่งอื่น · ร้านอื่น', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const orders = new OrderPrismaRepository(tx);
            await orders.create(newOrder(workSpaceId, {items: [dark(10)]}));
            const cancelled = await orders.create(newOrder(workSpaceId, {items: [dark(100)]}));
            await orders.cancelPending(cancelled.id as string, workSpaceId, new Date());
            await orders.create(newOrder(workSpaceId, {items: [dark(200)], status: 'DONE'}));
            await orders.create(newOrder(workSpaceId, {items: [dark(300)], dueOn: '2099-03-11'}));
            await orders.create(newOrder(`ws-int-${randomUUID()}`, {items: [dark(400)]}));
            const production = new OrderProductionPrismaRepository(tx);
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {on: '2099-03-10'}))).toEqual({'p-kati:a-dark': 10});
            expect(await production.countPendingOrders(workSpaceId, {on: '2099-03-10'})).toBe(1);
        });
    });

    it('เลยกำหนด = ค้างและวันส่งก่อนวันที่ให้ (ไม่รวมวันนั้น)', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const orders = new OrderPrismaRepository(tx);
            await orders.create(newOrder(workSpaceId, {orderedOn: '2099-03-01', dueOn: '2099-03-08', items: [dark(4)]}));
            await orders.create(newOrder(workSpaceId, {orderedOn: '2099-03-01', dueOn: '2099-03-09', items: [dark(6)]}));
            await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-10', items: [dark(50)]}));
            const production = new OrderProductionPrismaRepository(tx);
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {before: '2099-03-10'}))).toEqual({'p-kati:a-dark': 10});
            expect(await production.countPendingOrders(workSpaceId, {before: '2099-03-10'})).toBe(2);
        });
    });

    it('หลักห้ามหลุด: แก้จำนวน/วันส่งที่ออเดอร์ (replacePending) → ยอดของวันเปลี่ยนตามทันที', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const orders = new OrderPrismaRepository(tx);
            const production = new OrderProductionPrismaRepository(tx);
            const a = await orders.create(newOrder(workSpaceId, {items: [dark(10)]}));
            await orders.create(newOrder(workSpaceId, {items: [dark(5)]}));
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {on: '2099-03-10'}))).toEqual({'p-kati:a-dark': 15});

            const {id: _id, workSpaceId: _ws, status: _s, ...content} = a.toJSON();
            await orders.replacePending(a.id as string, workSpaceId, {...content, items: [dark(18)]});
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {on: '2099-03-10'}))).toEqual({'p-kati:a-dark': 23});

            await orders.replacePending(a.id as string, workSpaceId, {...content, dueOn: '2099-03-12', items: [dark(18)]});
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {on: '2099-03-10'}))).toEqual({'p-kati:a-dark': 5});
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {on: '2099-03-12'}))).toEqual({'p-kati:a-dark': 18});
        });
    });

    it('B6b: เสร็จแล้ว → ย้อนเป็นค้าง → ยอดแท็บ "ทำ" รวมออเดอร์นั้นกลับมาเท่าเดิม', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `ws-int-${randomUUID()}`;
            const orders = new OrderPrismaRepository(tx);
            const production = new OrderProductionPrismaRepository(tx);
            await orders.create(newOrder(workSpaceId, {items: [dark(10)]}));
            const target = await orders.create(newOrder(workSpaceId, {items: [dark(30), plain(8)]}));
            const totals = {'p-kati:a-dark': 40, 'p-plain:': 8};
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {on: '2099-03-10'}))).toEqual(totals);
            await orders.markDonePending(target.id as string, workSpaceId, new Date());
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {on: '2099-03-10'}))).toEqual({'p-kati:a-dark': 10});
            expect(await orders.reopenDone(target.id as string, workSpaceId)).toBe(true);
            expect(ballsOf(await production.sumPendingItems(workSpaceId, {on: '2099-03-10'}))).toEqual(totals);
            expect(await production.countPendingOrders(workSpaceId, {on: '2099-03-10'})).toBe(2);
        });
    });
});
