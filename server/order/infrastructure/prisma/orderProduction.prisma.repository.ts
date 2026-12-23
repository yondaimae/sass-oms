import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {IOrderProductionRepository, ProductionDoneWindowData, ProductionDueFilter, ProductionWindowData} from "@/server/order/domain/repositories/orderProduction.repository";
import {ProductionItemRow} from "@/server/order/domain/services/productionSummary.service";
import {dbDateToIsoDate, isoDateToDbDate} from "@/server/order/domain/services/orderDate.service";

// B5/B7 — แท็บ "ทำ": groupBy บน OrderItem ในฐาน (ไม่ findMany มาวนรวมใน JS — CLAUDE.md "Batch Writes") · ค้างเท่านั้น · scope workSpaceId
// relation OrderItem → Order อยู่ใน domain เดียวกัน (order.prisma) · อ่านสดทุกครั้ง ไม่ cache — docs/feature/bakery/B5-production-tab.md
const dueWhere = (due: ProductionDueFilter) => ('before' in due ? {lt: isoDateToDbDate(due.before)} : {gt: isoDateToDbDate(due.after)});

export class OrderProductionPrismaRepository implements IOrderProductionRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    // B7 — หน้าต่างวันส่ง from..to: ออเดอร์ {id,dueOn} + groupBy OrderItem/OrderPack ที่มี orderId (groupBy ตาม relation ไม่ได้) แล้ว join ด้วย orderId · 3 query ไม่วนต่อวัน
    async readPendingWindow(workSpaceId: string, from: string, to: string): Promise<ProductionWindowData> {
        const dueOn = {gte: isoDateToDbDate(from), lte: isoDateToDbDate(to)};
        const [orderRows, itemRows, packRows] = await Promise.all([
            this.client.order.findMany({where: {workSpaceId, status: 'PENDING', dueOn}, select: {id: true, dueOn: true}}),
            this.client.orderItem.groupBy({
                by: ['orderId', 'productId', 'productAttributeId', 'productName', 'attributeName'],
                where: {workSpaceId, order: {is: {workSpaceId, status: 'PENDING', dueOn}}},
                _sum: {ballCount: true},
                _max: {createdAt: true},
            }),
            this.client.orderPack.groupBy({
                by: ['orderId'],
                where: {workSpaceId, order: {is: {workSpaceId, status: 'PENDING', dueOn}}},
                _sum: {quantity: true},
            }),
        ]);
        const dueByOrder = new Map(orderRows.map((row) => [row.id, dbDateToIsoDate(row.dueOn)]));
        const items = itemRows.flatMap((row) => {
            const orderDueOn = dueByOrder.get(row.orderId);
            if (orderDueOn === undefined) return []; // ออเดอร์เปลี่ยนสถานะ/วันส่งระหว่างสอง query → ข้าม ไม่ให้ยอดไม่ตรงกับจำนวนออเดอร์
            return [{
                productId: row.productId,
                productAttributeId: row.productAttributeId,
                productName: row.productName,
                attributeName: row.attributeName,
                ballCount: row._sum.ballCount ?? 0,
                latestAt: row._max.createdAt ?? new Date(0),
                dueOn: orderDueOn,
            }];
        });
        const packs = packRows.flatMap((row) => {
            const orderDueOn = dueByOrder.get(row.orderId);
            return orderDueOn === undefined ? [] : [{dueOn: orderDueOn, quantity: row._sum.quantity ?? 0}];
        });
        return {orders: orderRows.map((row) => ({id: row.id, dueOn: dueByOrder.get(row.id) as string})), items, packs};
    }

    // B7 รอบ 6 — ออเดอร์ DONE ในหน้าต่าง (แสดงอย่างเดียว): {id,dueOn} + groupBy OrderPack ตาม orderId แล้ว join · 2 query ไม่วนต่อวัน · ไม่อ่าน CANCELLED
    async readDoneWindow(workSpaceId: string, from: string, to: string): Promise<ProductionDoneWindowData> {
        const dueOn = {gte: isoDateToDbDate(from), lte: isoDateToDbDate(to)};
        const [orderRows, packRows] = await Promise.all([
            this.client.order.findMany({where: {workSpaceId, status: 'DONE', dueOn}, select: {id: true, dueOn: true}}),
            this.client.orderPack.groupBy({
                by: ['orderId'],
                where: {workSpaceId, order: {is: {workSpaceId, status: 'DONE', dueOn}}},
                _sum: {quantity: true},
            }),
        ]);
        const dueByOrder = new Map(orderRows.map((row) => [row.id, dbDateToIsoDate(row.dueOn)]));
        const packs = packRows.flatMap((row) => {
            const orderDueOn = dueByOrder.get(row.orderId);
            return orderDueOn === undefined ? [] : [{dueOn: orderDueOn, quantity: row._sum.quantity ?? 0}];
        });
        return {orders: orderRows.map((row) => ({id: row.id, dueOn: dueByOrder.get(row.id) as string})), packs};
    }

    async sumPendingItems(workSpaceId: string, due: ProductionDueFilter): Promise<ProductionItemRow[]> {
        const rows = await this.client.orderItem.groupBy({
            by: ['productId', 'productAttributeId', 'productName', 'attributeName'],
            where: {workSpaceId, order: {is: {workSpaceId, status: 'PENDING', dueOn: dueWhere(due)}}},
            _sum: {ballCount: true},
            _max: {createdAt: true},
        });
        return rows.map((row) => ({
            productId: row.productId,
            productAttributeId: row.productAttributeId,
            productName: row.productName,
            attributeName: row.attributeName,
            ballCount: row._sum.ballCount ?? 0,
            latestAt: row._max.createdAt ?? new Date(0),
        }));
    }

    countPendingOrders(workSpaceId: string, due: ProductionDueFilter): Promise<number> {
        return this.client.order.count({where: {workSpaceId, status: 'PENDING', dueOn: dueWhere(due)}});
    }
}
