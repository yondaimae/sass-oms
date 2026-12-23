import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {IOrderProductionRepository, ProductionDueFilter} from "@/server/order/domain/repositories/orderProduction.repository";
import {ProductionItemRow} from "@/server/order/domain/services/productionSummary.service";
import {isoDateToDbDate} from "@/server/order/domain/services/orderDate.service";

// B5 — แท็บ "ทำ": groupBy บน OrderItem ในฐาน (ไม่ findMany มาวนรวมใน JS — CLAUDE.md "Batch Writes") · ค้างเท่านั้น · scope workSpaceId
// relation OrderItem → Order อยู่ใน domain เดียวกัน (order.prisma) · อ่านสดทุกครั้ง ไม่ cache — docs/feature/bakery/B5-production-tab.md
const dueWhere = (due: ProductionDueFilter) => ('on' in due ? isoDateToDbDate(due.on) : {lt: isoDateToDbDate(due.before)});

export class OrderProductionPrismaRepository implements IOrderProductionRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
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
