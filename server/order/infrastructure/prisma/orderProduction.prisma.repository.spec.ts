import {describe, it, expect, vi} from 'vitest';
import {Prisma} from '@/server/share/libs/prisma';
import {OrderProductionPrismaRepository} from './orderProduction.prisma.repository';

// B5 wiring — groupBy บน OrderItem (ไม่ findMany มาวนรวม) · scope workSpaceId · ค้างเท่านั้น · วันที่เป็น DATE เที่ยงคืน UTC
const makeClient = () => ({
    orderItem: {
        groupBy: vi.fn().mockResolvedValue([{
            productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก',
            _sum: {ballCount: 45}, _max: {createdAt: new Date('2026-12-20T00:00:00Z')},
        }]),
    },
    order: {count: vi.fn().mockResolvedValue(3)},
});

describe('OrderProductionPrismaRepository — B5', () => {
    it('sumPendingItems({on}) → groupBy คู่แป้ง/ไส้ + ชื่อ ของออเดอร์ค้างวันส่งนั้น', async () => {
        const client = makeClient();
        const rows = await new OrderProductionPrismaRepository(client as never).sumPendingItems('ws-1', {on: '2026-12-24'});
        expect(client.orderItem.groupBy).toHaveBeenCalledWith({
            by: ['productId', 'productAttributeId', 'productName', 'attributeName'],
            where: {workSpaceId: 'ws-1', order: {is: {workSpaceId: 'ws-1', status: 'PENDING', dueOn: new Date('2026-12-24T00:00:00.000Z')}}},
            _sum: {ballCount: true},
            _max: {createdAt: true},
        });
        expect(rows).toEqual([{
            productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก',
            ballCount: 45, latestAt: new Date('2026-12-20T00:00:00Z'),
        }]);
    });

    it('sumPendingItems({before}) → วันส่งก่อนวันนั้น (เลยกำหนด)', async () => {
        const client = makeClient();
        await new OrderProductionPrismaRepository(client as never).sumPendingItems('ws-1', {before: '2026-12-21'});
        expect(client.orderItem.groupBy.mock.calls[0][0].where.order.is.dueOn).toEqual({lt: new Date('2026-12-21T00:00:00.000Z')});
    });

    it('countPendingOrders → order.count ค้าง scope workSpaceId', async () => {
        const client = makeClient();
        expect(await new OrderProductionPrismaRepository(client as never).countPendingOrders('ws-1', {on: '2026-12-24'})).toBe(3);
        expect(client.order.count).toHaveBeenCalledWith({where: {workSpaceId: 'ws-1', status: 'PENDING', dueOn: new Date('2026-12-24T00:00:00.000Z')}});
    });

    it('_sum เป็น null (ไม่ควรเกิด) → 0 ลูก', async () => {
        const client = makeClient();
        client.orderItem.groupBy.mockResolvedValueOnce([{productId: 'p', productAttributeId: null, productName: 'x', attributeName: null, _sum: {ballCount: null}, _max: {createdAt: null}}]);
        const rows = await new OrderProductionPrismaRepository(client as never).sumPendingItems('ws-1', {on: '2026-12-24'});
        expect(rows[0].ballCount).toBe(0);
        expect(rows[0].latestAt).toEqual(new Date(0));
    });
});
void Prisma;
