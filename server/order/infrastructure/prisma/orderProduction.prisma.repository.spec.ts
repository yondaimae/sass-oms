import {describe, it, expect, vi} from 'vitest';
import {OrderProductionPrismaRepository} from './orderProduction.prisma.repository';

// B5/B7 wiring — groupBy บน OrderItem (ไม่ findMany มาวนรวม) · scope workSpaceId · ค้างเท่านั้น · วันที่เป็น DATE เที่ยงคืน UTC
const group = (orderId: string, ballCount: number) => ({
    orderId, productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก',
    _sum: {ballCount}, _max: {createdAt: new Date('2026-12-20T00:00:00Z')},
});
const makeClient = () => ({
    orderItem: {
        groupBy: vi.fn().mockResolvedValue([{
            productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก',
            _sum: {ballCount: 45}, _max: {createdAt: new Date('2026-12-20T00:00:00Z')},
        }]),
    },
    order: {count: vi.fn().mockResolvedValue(3), findMany: vi.fn().mockResolvedValue([])},
    orderPack: {groupBy: vi.fn().mockResolvedValue([])},
});

describe('OrderProductionPrismaRepository — B5/B7', () => {
    it('sumPendingItems({before}) → groupBy คู่แป้ง/ไส้ + ชื่อ ของออเดอร์ค้างวันส่งก่อนวันนั้น (เลยกำหนด)', async () => {
        const client = makeClient();
        const rows = await new OrderProductionPrismaRepository(client as never).sumPendingItems('ws-1', {before: '2026-12-21'});
        expect(client.orderItem.groupBy).toHaveBeenCalledWith({
            by: ['productId', 'productAttributeId', 'productName', 'attributeName'],
            where: {workSpaceId: 'ws-1', order: {is: {workSpaceId: 'ws-1', status: 'PENDING', dueOn: {lt: new Date('2026-12-21T00:00:00.000Z')}}}},
            _sum: {ballCount: true},
            _max: {createdAt: true},
        });
        expect(rows).toEqual([{
            productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก',
            ballCount: 45, latestAt: new Date('2026-12-20T00:00:00Z'),
        }]);
    });

    it('B7: sumPendingItems({after}) → วันส่งหลังวันนั้น (gt)', async () => {
        const client = makeClient();
        await new OrderProductionPrismaRepository(client as never).sumPendingItems('ws-1', {after: '2026-12-27'});
        expect(client.orderItem.groupBy.mock.calls[0][0].where.order.is.dueOn).toEqual({gt: new Date('2026-12-27T00:00:00.000Z')});
    });

    it('countPendingOrders → order.count ค้าง scope workSpaceId', async () => {
        const client = makeClient();
        expect(await new OrderProductionPrismaRepository(client as never).countPendingOrders('ws-1', {after: '2026-12-27'})).toBe(3);
        expect(client.order.count).toHaveBeenCalledWith({where: {workSpaceId: 'ws-1', status: 'PENDING', dueOn: {gt: new Date('2026-12-27T00:00:00.000Z')}}});
    });

    it('_sum เป็น null (ไม่ควรเกิด) → 0 ลูก', async () => {
        const client = makeClient();
        client.orderItem.groupBy.mockResolvedValueOnce([{productId: 'p', productAttributeId: null, productName: 'x', attributeName: null, _sum: {ballCount: null}, _max: {createdAt: null}}]);
        const rows = await new OrderProductionPrismaRepository(client as never).sumPendingItems('ws-1', {before: '2026-12-24'});
        expect(rows[0].ballCount).toBe(0);
        expect(rows[0].latestAt).toEqual(new Date(0));
    });

    describe('readPendingWindow (B7)', () => {
        const dueOn = {gte: new Date('2026-12-21T00:00:00.000Z'), lte: new Date('2026-12-27T00:00:00.000Z')};

        it('อ่านออเดอร์ค้าง {id,dueOn} + groupBy ไอเท็ม/แพ็กที่มี orderId ในช่วงเดียวกัน (3 query ไม่วนต่อวัน) scope workSpaceId', async () => {
            const client = makeClient();
            client.order.findMany.mockResolvedValueOnce([]);
            client.orderItem.groupBy.mockResolvedValueOnce([]);
            await new OrderProductionPrismaRepository(client as never).readPendingWindow('ws-1', '2026-12-21', '2026-12-27');
            expect(client.order.findMany).toHaveBeenCalledTimes(1);
            expect(client.order.findMany).toHaveBeenCalledWith({where: {workSpaceId: 'ws-1', status: 'PENDING', dueOn}, select: {id: true, dueOn: true}});
            expect(client.orderItem.groupBy).toHaveBeenCalledTimes(1);
            expect(client.orderItem.groupBy).toHaveBeenCalledWith({
                by: ['orderId', 'productId', 'productAttributeId', 'productName', 'attributeName'],
                where: {workSpaceId: 'ws-1', order: {is: {workSpaceId: 'ws-1', status: 'PENDING', dueOn}}},
                _sum: {ballCount: true},
                _max: {createdAt: true},
            });
            expect(client.orderPack.groupBy).toHaveBeenCalledTimes(1);
            expect(client.orderPack.groupBy).toHaveBeenCalledWith({
                by: ['orderId'],
                where: {workSpaceId: 'ws-1', order: {is: {workSpaceId: 'ws-1', status: 'PENDING', dueOn}}},
                _sum: {quantity: true},
            });
        });

        it('join แถวแพ็กกับ dueOn ด้วย orderId · ข้ามแถวที่ออเดอร์ไม่อยู่ในที่อ่านมา · quantity null → 0', async () => {
            const client = makeClient();
            client.order.findMany.mockResolvedValueOnce([{id: 'o-1', dueOn: new Date('2026-12-21T00:00:00.000Z')}, {id: 'o-2', dueOn: new Date('2026-12-22T00:00:00.000Z')}]);
            client.orderItem.groupBy.mockResolvedValueOnce([]);
            client.orderPack.groupBy.mockResolvedValueOnce([
                {orderId: 'o-1', _sum: {quantity: 3}}, {orderId: 'o-2', _sum: {quantity: null}}, {orderId: 'o-gone', _sum: {quantity: 9}},
            ]);
            const result = await new OrderProductionPrismaRepository(client as never).readPendingWindow('ws-1', '2026-12-21', '2026-12-27');
            expect(result.packs).toEqual([{dueOn: '2026-12-21', quantity: 3}, {dueOn: '2026-12-22', quantity: 0}]);
        });

        it('join แถวไอเท็มกับ dueOn ของออเดอร์ด้วย orderId · ข้ามแถวที่ออเดอร์ไม่อยู่ในที่อ่านมา', async () => {
            const client = makeClient();
            client.order.findMany.mockResolvedValueOnce([
                {id: 'o-1', dueOn: new Date('2026-12-21T00:00:00.000Z')},
                {id: 'o-2', dueOn: new Date('2026-12-27T00:00:00.000Z')},
            ]);
            client.orderItem.groupBy.mockResolvedValueOnce([group('o-1', 10), group('o-2', 5), group('o-gone', 99)]);
            const result = await new OrderProductionPrismaRepository(client as never).readPendingWindow('ws-1', '2026-12-21', '2026-12-27');
            expect(result.orders).toEqual([{id: 'o-1', dueOn: '2026-12-21'}, {id: 'o-2', dueOn: '2026-12-27'}]);
            expect(result.items.map((row) => [row.dueOn, row.ballCount])).toEqual([['2026-12-21', 10], ['2026-12-27', 5]]);
            expect(result.items[0]).not.toHaveProperty('orderId');
        });
    });

    // B7 รอบ 6 — ออเดอร์ที่เสร็จแล้วในหน้าต่าง (แสดงอย่างเดียว ไม่นับในยอด)
    describe('readDoneWindow (B7 รอบ 6)', () => {
        const dueOn = {gte: new Date('2026-12-21T00:00:00.000Z'), lte: new Date('2026-12-27T00:00:00.000Z')};

        it('อ่านออเดอร์ DONE {id,dueOn} + groupBy แพ็กตาม orderId (2 query ไม่วนต่อวัน) scope workSpaceId · ไม่อ่าน CANCELLED', async () => {
            const client = makeClient();
            await new OrderProductionPrismaRepository(client as never).readDoneWindow('ws-1', '2026-12-21', '2026-12-27');
            expect(client.order.findMany).toHaveBeenCalledWith({where: {workSpaceId: 'ws-1', status: 'DONE', dueOn}, select: {id: true, dueOn: true}});
            expect(client.orderPack.groupBy).toHaveBeenCalledWith({
                by: ['orderId'],
                where: {workSpaceId: 'ws-1', order: {is: {workSpaceId: 'ws-1', status: 'DONE', dueOn}}},
                _sum: {quantity: true},
            });
            expect(client.orderItem.groupBy).not.toHaveBeenCalled();
        });

        it('join แพ็กกับ dueOn ด้วย orderId · ข้ามแถวที่ออเดอร์ไม่อยู่ในที่อ่านมา', async () => {
            const client = makeClient();
            client.order.findMany.mockResolvedValueOnce([{id: 'o-1', dueOn: new Date('2026-12-22T00:00:00.000Z')}]);
            client.orderPack.groupBy.mockResolvedValueOnce([{orderId: 'o-1', _sum: {quantity: 4}}, {orderId: 'o-x', _sum: {quantity: 9}}]);
            expect(await new OrderProductionPrismaRepository(client as never).readDoneWindow('ws-1', '2026-12-21', '2026-12-27')).toEqual({
                orders: [{id: 'o-1', dueOn: '2026-12-22'}],
                packs: [{dueOn: '2026-12-22', quantity: 4}],
            });
        });
    });
});
