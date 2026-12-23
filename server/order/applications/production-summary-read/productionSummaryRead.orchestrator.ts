import {IOrderProductionRepository} from "@/server/order/domain/repositories/orderProduction.repository";
import {ProductionGroup, summarizeProduction} from "@/server/order/domain/services/productionSummary.service";
import {isIsoDate, todayInShopTimeZone} from "@/server/order/domain/services/orderDate.service";

// B5 — แท็บ "ทำ": ยอดต่อแป้ง/ไส้ของวันส่งที่เลือก (+ เลยกำหนด เมื่อดูวันนี้) — docs/feature/bakery/B5-production-tab.md กติกา 1–9
export interface ProductionSummaryReadCommand {
    workSpaceId: string;
    date?: string;
}

export interface IResponseProductionSummary {
    date: string;
    today: string;
    groups: ProductionGroup[];
    totalBalls: number;
    orderCount: number;
    overdue: { orderCount: number; groups: ProductionGroup[]; totalBalls: number } | null; // ไม่ใช่วันนี้ / ไม่มีเลยกำหนด = null
}

export class ProductionSummaryReadOrchestrator {
    constructor(private readonly repository: IOrderProductionRepository, private readonly now: () => Date = () => new Date()) {
    }

    async execute(command: ProductionSummaryReadCommand): Promise<IResponseProductionSummary> {
        const {workSpaceId} = command;
        const today = todayInShopTimeZone(this.now());
        // กติกา 9 — วันที่ผิดรูปแบบ/ไม่มีจริง → วันนี้ (ไม่ error)
        const date = command.date && isIsoDate(command.date) ? command.date : today;
        const isToday = date === today;

        const [rows, orderCount, overdueRows, overdueCount] = await Promise.all([
            this.repository.sumPendingItems(workSpaceId, {on: date}),
            this.repository.countPendingOrders(workSpaceId, {on: date}),
            isToday ? this.repository.sumPendingItems(workSpaceId, {before: today}) : Promise.resolve([]),
            isToday ? this.repository.countPendingOrders(workSpaceId, {before: today}) : Promise.resolve(0),
        ]);
        const summary = summarizeProduction(rows);
        const overdue = overdueCount > 0 ? {orderCount: overdueCount, ...summarizeProduction(overdueRows)} : null;
        return {date, today, groups: summary.groups, totalBalls: summary.totalBalls, orderCount, overdue};
    }
}
