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

// B7 — วันเดียว = หน้าต่าง from=to (แทน {on} เดิมที่ถูกตัดออก)
const windowItems = async (production: OrderProductionPrismaRepository, workSpaceId: string, day: string) =>
    (await production.readPendingWindow(workSpaceId, day, day)).items;
const windowOrderCount = async (production: OrderProductionPrismaRepository, workSpaceId: string, day: string) =>
    (await production.readPendingWindow(workSpaceId, day, day)).orders.length;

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
            expect(ballsOf(await windowItems(production, workSpaceId, '2099-03-10'))).toEqual({'p-kati:a-dark': 45, 'p-plain:': 8});
            expect(await windowOrderCount(production, workSpaceId, '2099-03-10')).toBe(2);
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
            expect(ballsOf(await windowItems(production, workSpaceId, '2099-03-10'))).toEqual({'p-kati:a-dark': 10});
            expect(await windowOrderCount(production, workSpaceId, '2099-03-10')).toBe(1);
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
            expect(ballsOf(await windowItems(production, workSpaceId, '2099-03-10'))).toEqual({'p-kati:a-dark': 15});

            const {id: _id, workSpaceId: _ws, status: _s, ...content} = a.toJSON();
            await orders.replacePending(a.id as string, workSpaceId, {...content, items: [dark(18)]});
            expect(ballsOf(await windowItems(production, workSpaceId, '2099-03-10'))).toEqual({'p-kati:a-dark': 23});

            await orders.replacePending(a.id as string, workSpaceId, {...content, dueOn: '2099-03-12', items: [dark(18)]});
            expect(ballsOf(await windowItems(production, workSpaceId, '2099-03-10'))).toEqual({'p-kati:a-dark': 5});
            expect(ballsOf(await windowItems(production, workSpaceId, '2099-03-12'))).toEqual({'p-kati:a-dark': 18});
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
            expect(ballsOf(await windowItems(production, workSpaceId, '2099-03-10'))).toEqual(totals);
            await orders.markDonePending(target.id as string, workSpaceId, new Date());
            expect(ballsOf(await windowItems(production, workSpaceId, '2099-03-10'))).toEqual({'p-kati:a-dark': 10});
            expect(await orders.reopenDone(target.id as string, workSpaceId)).toBe(true);
            expect(ballsOf(await windowItems(production, workSpaceId, '2099-03-10'))).toEqual(totals);
            expect(await windowOrderCount(production, workSpaceId, '2099-03-10')).toBe(2);
        });
    });
    // B7 — หน้าต่าง 7 วัน: ยอดต่อวัน/สัปดาห์มาจากแถวชุดเดียวกัน (docs/feature/bakery/B7-production-week.md)
    describe('readPendingWindow (B7)', () => {
        const FROM = '2099-03-10';
        const TO = '2099-03-16';
        const byDay = (rows: { dueOn: string; ballCount: number }[]) => {
            const totals: Record<string, number> = {};
            for (const row of rows) totals[row.dueOn] = (totals[row.dueOn] ?? 0) + row.ballCount;
            return totals;
        };

        it('รวมหลายออเดอร์ต่างวัน · วันแรก/วันสุดท้ายรวม · วันนอกขอบ (from−1, to+1) ไม่รวม', async () => {
            await inRolledBackTransaction(async (tx) => {
                const workSpaceId = `ws-int-${randomUUID()}`;
                const orders = new OrderPrismaRepository(tx);
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-09', items: [dark(1000)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: FROM, items: [dark(10)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: FROM, items: [dark(5), plain(2)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-13', items: [plain(7)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: TO, items: [dark(20)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-17', items: [dark(2000)]}));
                const window = await new OrderProductionPrismaRepository(tx).readPendingWindow(workSpaceId, FROM, TO);
                expect(window.orders).toHaveLength(4);
                expect(byDay(window.items)).toEqual({'2099-03-10': 17, '2099-03-13': 7, '2099-03-16': 20});
                expect(window.orders.map((o) => o.dueOn).sort()).toEqual(['2099-03-10', '2099-03-10', '2099-03-13', '2099-03-16']);
            });
        });

        // B8 — "คำนวณยอดที่ต้องทำ" ใช้ช่วงที่เจ้าของเลือก: ยาวกว่า 7 วันและข้ามเดือน (docs/feature/bakery/B8-production-range.md R1)
        it('B8: ช่วง 15 วันข้ามเดือน · วันแรก/วันสุดท้ายรวม · วันนอกขอบไม่รวม · ไม่นับ DONE', async () => {
            await inRolledBackTransaction(async (tx) => {
                const workSpaceId = `ws-int-${randomUUID()}`;
                const orders = new OrderPrismaRepository(tx);
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-24', items: [dark(1000)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-25', items: [dark(3)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-31', items: [plain(4)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-04-01', items: [dark(5)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-04-03', items: [dark(300)], status: 'DONE'}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-04-08', items: [dark(6)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-04-09', items: [dark(2000)]}));
                const window = await new OrderProductionPrismaRepository(tx).readPendingWindow(workSpaceId, '2099-03-25', '2099-04-08');
                expect(window.orders.map((o) => o.dueOn).sort()).toEqual(['2099-03-25', '2099-03-31', '2099-04-01', '2099-04-08']);
                expect(byDay(window.items)).toEqual({'2099-03-25': 3, '2099-03-31': 4, '2099-04-01': 5, '2099-04-08': 6});
            });
        });

        it('ไม่นับ DONE · CANCELLED · ร้านอื่น', async () => {
            await inRolledBackTransaction(async (tx) => {
                const workSpaceId = `ws-int-${randomUUID()}`;
                const orders = new OrderPrismaRepository(tx);
                await orders.create(newOrder(workSpaceId, {items: [dark(10)]}));
                const cancelled = await orders.create(newOrder(workSpaceId, {items: [dark(100)]}));
                await orders.cancelPending(cancelled.id as string, workSpaceId, new Date());
                await orders.create(newOrder(workSpaceId, {items: [dark(200)], status: 'DONE'}));
                await orders.create(newOrder(`ws-int-${randomUUID()}`, {items: [dark(400)]}));
                const window = await new OrderProductionPrismaRepository(tx).readPendingWindow(workSpaceId, FROM, TO);
                expect(window.orders).toHaveLength(1);
                expect(byDay(window.items)).toEqual({'2099-03-10': 10});
            });
        });

        it('ย้าย dueOn (replacePending) → ยอดย้ายตามทั้งในหน้าต่างและออกนอกหน้าต่าง (later)', async () => {
            await inRolledBackTransaction(async (tx) => {
                const workSpaceId = `ws-int-${randomUUID()}`;
                const orders = new OrderPrismaRepository(tx);
                const production = new OrderProductionPrismaRepository(tx);
                const a = await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-11', items: [dark(10)]}));
                expect(byDay((await production.readPendingWindow(workSpaceId, FROM, TO)).items)).toEqual({'2099-03-11': 10});

                const {id: _id, workSpaceId: _ws, status: _s, ...content} = a.toJSON();
                await orders.replacePending(a.id as string, workSpaceId, {...content, dueOn: '2099-03-15', items: [dark(10)]});
                expect(byDay((await production.readPendingWindow(workSpaceId, FROM, TO)).items)).toEqual({'2099-03-15': 10});

                await orders.replacePending(a.id as string, workSpaceId, {...content, dueOn: '2099-03-20', items: [dark(10)]});
                expect((await production.readPendingWindow(workSpaceId, FROM, TO)).orders).toHaveLength(0);
                expect(ballsOf(await production.sumPendingItems(workSpaceId, {after: TO}))).toEqual({'p-kati:a-dark': 10});
                expect(await production.countPendingOrders(workSpaceId, {after: TO})).toBe(1);
            });
        });

        it('{after} นับเฉพาะวันส่งหลังวันที่ให้ (ไม่รวมวันนั้น) และเฉพาะค้างของร้านนี้', async () => {
            await inRolledBackTransaction(async (tx) => {
                const workSpaceId = `ws-int-${randomUUID()}`;
                const orders = new OrderPrismaRepository(tx);
                await orders.create(newOrder(workSpaceId, {dueOn: TO, items: [dark(50)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-17', items: [dark(3)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-04-01', items: [plain(4)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-04-01', items: [dark(900)], status: 'DONE'}));
                await orders.create(newOrder(`ws-int-${randomUUID()}`, {dueOn: '2099-04-01', items: [dark(800)]}));
                const production = new OrderProductionPrismaRepository(tx);
                expect(ballsOf(await production.sumPendingItems(workSpaceId, {after: TO}))).toEqual({'p-kati:a-dark': 3, 'p-plain:': 4});
                expect(await production.countPendingOrders(workSpaceId, {after: TO})).toBe(2);
            });
        });
        it('packs: รวมจำนวนแพ็กต่อวัน (หลายออเดอร์/หลายชนิด) · ออเดอร์ที่ใช้สูตร+แพ็กมือ นับแพ็กครั้งเดียว (ไม่บวก OrderPreset)', async () => {
            await inRolledBackTransaction(async (tx) => {
                const workSpaceId = `ws-int-${randomUUID()}`;
                const orders = new OrderPrismaRepository(tx);
                const bag = (quantity: number) => ({packTypeId: 'pk-bag', packTypeName: 'ถุง', packBallCount: 10, quantity, sortOrder: 0});
                const box = (quantity: number) => ({packTypeId: 'pk-box', packTypeName: 'กล่อง', packBallCount: 6, quantity, sortOrder: 1});
                await orders.create(newOrder(workSpaceId, {dueOn: FROM, packs: [bag(3), box(2)]}));
                await orders.create(newOrder(workSpaceId, {dueOn: FROM, packs: [bag(4)]}));
                await orders.create(newOrder(workSpaceId, {
                    dueOn: '2099-03-12', packs: [bag(5)],
                    presets: [{presetId: 'ps-1', presetName: 'สูตรทดสอบ', quantity: 2, sortOrder: 0}],
                }));
                const window = await new OrderProductionPrismaRepository(tx).readPendingWindow(workSpaceId, FROM, TO);
                const byPackDay: Record<string, number> = {};
                for (const row of window.packs) byPackDay[row.dueOn] = (byPackDay[row.dueOn] ?? 0) + row.quantity;
                expect(byPackDay).toEqual({'2099-03-10': 9, '2099-03-12': 5});
            });
        });

        it('packs: ไม่นับ DONE · CANCELLED · ร้านอื่น · นอกหน้าต่าง', async () => {
            await inRolledBackTransaction(async (tx) => {
                const workSpaceId = `ws-int-${randomUUID()}`;
                const orders = new OrderPrismaRepository(tx);
                const bag = (quantity: number) => [{packTypeId: 'pk-bag', packTypeName: 'ถุง', packBallCount: 10, quantity, sortOrder: 0}];
                await orders.create(newOrder(workSpaceId, {dueOn: FROM, packs: bag(2)}));
                const cancelled = await orders.create(newOrder(workSpaceId, {dueOn: FROM, packs: bag(100)}));
                await orders.cancelPending(cancelled.id as string, workSpaceId, new Date());
                await orders.create(newOrder(workSpaceId, {dueOn: FROM, packs: bag(200), status: 'DONE'}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-09', packs: bag(300)}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-17', packs: bag(400)}));
                await orders.create(newOrder(`ws-int-${randomUUID()}`, {dueOn: FROM, packs: bag(500)}));
                const window = await new OrderProductionPrismaRepository(tx).readPendingWindow(workSpaceId, FROM, TO);
                expect(window.packs).toEqual([{dueOn: FROM, quantity: 2}]);
            });
        });

        // B7 รอบ 6 — ออเดอร์ที่เสร็จแล้ว (แสดงอย่างเดียว)
        it('readDoneWindow: แพ็กของออเดอร์ DONE ต่อวัน · ไม่นับ PENDING/CANCELLED/ร้านอื่น/นอกหน้าต่าง', async () => {
            await inRolledBackTransaction(async (tx) => {
                const workSpaceId = `ws-int-${randomUUID()}`;
                const orders = new OrderPrismaRepository(tx);
                const bag = (quantity: number) => [{packTypeId: 'pk-bag', packTypeName: 'ถุง', packBallCount: 10, quantity, sortOrder: 0}];
                await orders.create(newOrder(workSpaceId, {dueOn: FROM, packs: bag(3), status: 'DONE'}));
                await orders.create(newOrder(workSpaceId, {dueOn: FROM, packs: bag(2), status: 'DONE'}));
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-12', packs: bag(1), status: 'DONE'}));
                await orders.create(newOrder(workSpaceId, {dueOn: FROM, packs: bag(50)}));
                const cancelled = await orders.create(newOrder(workSpaceId, {dueOn: FROM, packs: bag(60)}));
                await orders.cancelPending(cancelled.id as string, workSpaceId, new Date());
                await orders.create(newOrder(workSpaceId, {dueOn: '2099-03-17', packs: bag(70), status: 'DONE'}));
                await orders.create(newOrder(`ws-int-${randomUUID()}`, {dueOn: FROM, packs: bag(80), status: 'DONE'}));
                const done = await new OrderProductionPrismaRepository(tx).readDoneWindow(workSpaceId, FROM, TO);
                expect(done.orders).toHaveLength(3);
                const byDay: Record<string, number> = {};
                for (const row of done.packs) byDay[row.dueOn] = (byDay[row.dueOn] ?? 0) + row.quantity;
                expect(byDay).toEqual({'2099-03-10': 5, '2099-03-12': 1});
            });
        });

        it('ย้อน DONE → PENDING: ออเดอร์ย้ายจาก readDoneWindow กลับไป readPendingWindow', async () => {
            await inRolledBackTransaction(async (tx) => {
                const workSpaceId = `ws-int-${randomUUID()}`;
                const orders = new OrderPrismaRepository(tx);
                const production = new OrderProductionPrismaRepository(tx);
                const created = await orders.create(newOrder(workSpaceId, {dueOn: FROM, items: [dark(10)]}));
                await orders.markDonePending(created.id as string, workSpaceId, new Date());
                expect((await production.readDoneWindow(workSpaceId, FROM, TO)).orders).toHaveLength(1);
                expect((await production.readPendingWindow(workSpaceId, FROM, TO)).orders).toHaveLength(0);
                await orders.reopenDone(created.id as string, workSpaceId);
                expect((await production.readDoneWindow(workSpaceId, FROM, TO)).orders).toHaveLength(0);
                expect(byDay((await production.readPendingWindow(workSpaceId, FROM, TO)).items)).toEqual({'2099-03-10': 10});
            });
        });
    });
});
