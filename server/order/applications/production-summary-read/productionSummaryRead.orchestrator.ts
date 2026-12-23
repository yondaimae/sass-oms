import {IOrderProductionRepository} from "@/server/order/domain/repositories/orderProduction.repository";
import {
    alignGroupsToDoughs, buildProductionDoughs, ProductionDough, ProductionGroup, summarizeProduction,
} from "@/server/order/domain/services/productionSummary.service";
import {ICatalogOrderOptionsRepository} from "@/server/order/domain/contracts/catalogOrderOptions.repository";
import {
    addDaysToIso, isIsoDate, isShopDateInRange, todayInShopTimeZone, weekStartMonday,
} from "@/server/order/domain/services/orderDate.service";

// B5 — แท็บ "ทำ": ยอดต่อแป้ง/ไส้ของวันส่งที่เลือก (+ เลยกำหนด เมื่อดูวันนี้) — docs/feature/bakery/B5-production-tab.md กติกา 1–9
// B7 — + ตาราง 7 วัน (สัปดาห์ปฏิทินจันทร์–อาทิตย์ รอบ 6) · ยอดวัน/สัปดาห์/รายละเอียดวันที่เลือกมาจากแถวชุดเดียวกัน — docs/feature/bakery/B7-production-week.md
export interface ProductionSummaryReadCommand {
    workSpaceId: string;
    date?: string;
}

export interface ProductionDaySummary {
    date: string;
    orderCount: number;
    totalBalls: number;
    packCount: number; // SUM OrderPack.quantity ของวันนั้น (ไม่แยกชนิดแพ็ก) — ค้างเท่านั้น
    doneOrderCount: number; // B7 รอบ 6 — ออเดอร์ที่เสร็จแล้ว (แสดงอย่างเดียว ไม่นับในยอดใดๆ)
    donePackCount: number;
    groups: ProductionGroup[]; // ยอดต่อแป้ง/ไส้ของวันนั้น (จากแถวหน้าต่างชุดเดียวกัน)
}

export interface IResponseProductionSummary {
    date: string;
    today: string;
    window: { from: string; to: string };
    doughs: ProductionDough[]; // B7 รอบ 5 — คอลัมน์แป้ง: Product ที่เปิดอยู่ (ลำดับ catalog) + แป้งนอก catalog ที่มีลูกในหน้าต่าง
    days: ProductionDaySummary[]; // 7 รายการเสมอ รวมวันว่าง — รายละเอียดแต่ละวันอยู่ที่นี่
    week: { orderCount: number; totalBalls: number; packCount: number; doneOrderCount: number; donePackCount: number; groups: ProductionGroup[] };
    later: { orderCount: number; totalBalls: number } | null; // ค้างวันส่งหลังวันสุดท้ายของหน้าต่าง / ไม่มี = null
    // ค้างที่วันส่งก่อน from (สัปดาห์ก่อน) — เฉพาะสัปดาห์ที่มีวันนี้ · ค้างที่เลยกำหนดในสัปดาห์นี้อยู่ในแถวของตารางแทน (ไม่นับซ้ำ)
    overdue: { orderCount: number; groups: ProductionGroup[]; totalBalls: number } | null;
}

const WINDOW_DAYS = 7;

export class ProductionSummaryReadOrchestrator {
    constructor(
        private readonly repository: IOrderProductionRepository,
        private readonly catalog: ICatalogOrderOptionsRepository, // แป้งของร้านผ่าน Public Service ของ catalog (ไม่ query ตาราง catalog เอง · ไม่ cache)
        private readonly now: () => Date = () => new Date(),
    ) {
    }

    async execute(command: ProductionSummaryReadCommand): Promise<IResponseProductionSummary> {
        const {workSpaceId} = command;
        const today = todayInShopTimeZone(this.now());
        // กติกา 9 — วันที่ผิดรูปแบบ/ไม่มีจริง/นอก 2000–2099 → วันนี้ (ไม่ error)
        const date = command.date && isIsoDate(command.date) && isShopDateInRange(command.date) ? command.date : today;
        // B7 รอบ 6 — หน้าต่าง = สัปดาห์ปฏิทินจันทร์–อาทิตย์ของวันที่เลือก
        const from = weekStartMonday(date);
        const to = addDaysToIso(from, WINDOW_DAYS - 1);
        const hasToday = from <= today && today <= to;
        // INVARIANT (สัปดาห์ที่มีวันนี้): overdue (< from) + week (from..to) + later (> to) = ออเดอร์ค้างทั้งหมด

        const [window, done, catalogOptions, overdueRows, overdueCount, laterRows, laterCount] = await Promise.all([
            this.repository.readPendingWindow(workSpaceId, from, to),
            this.repository.readDoneWindow(workSpaceId, from, to),
            this.catalog.listOrderOptions(workSpaceId),
            hasToday ? this.repository.sumPendingItems(workSpaceId, {before: from}) : Promise.resolve([]),
            hasToday ? this.repository.countPendingOrders(workSpaceId, {before: from}) : Promise.resolve(0),
            this.repository.sumPendingItems(workSpaceId, {after: to}),
            this.repository.countPendingOrders(workSpaceId, {after: to}),
        ]);

        // วัน · สัปดาห์ ต้องมาจากแถวชุดเดียวกัน (window) เสมอ — ห้าม query แยกต่อวัน
        const doughs = buildProductionDoughs(catalogOptions.products, window.items);
        const days = Array.from({length: WINDOW_DAYS}, (_, index): ProductionDaySummary => {
            const day = addDaysToIso(from, index);
            const summary = summarizeProduction(window.items.filter((row) => row.dueOn === day));
            return {
                date: day,
                orderCount: window.orders.filter((order) => order.dueOn === day).length,
                totalBalls: summary.totalBalls,
                packCount: window.packs.filter((row) => row.dueOn === day).reduce((sum, row) => sum + row.quantity, 0),
                doneOrderCount: done.orders.filter((order) => order.dueOn === day).length,
                donePackCount: done.packs.filter((row) => row.dueOn === day).reduce((sum, row) => sum + row.quantity, 0),
                groups: alignGroupsToDoughs(summary.groups, doughs),
            };
        });
        const week = summarizeProduction(window.items);
        const overdue = overdueCount > 0 ? {orderCount: overdueCount, ...summarizeProduction(overdueRows)} : null;
        const later = laterCount > 0 ? {orderCount: laterCount, totalBalls: summarizeProduction(laterRows).totalBalls} : null;
        return {
            date,
            today,
            window: {from, to},
            doughs,
            days,
            week: {
                orderCount: window.orders.length,
                totalBalls: week.totalBalls,
                packCount: days.reduce((sum, day) => sum + day.packCount, 0),
                doneOrderCount: days.reduce((sum, day) => sum + day.doneOrderCount, 0),
                donePackCount: days.reduce((sum, day) => sum + day.donePackCount, 0),
                groups: alignGroupsToDoughs(week.groups, doughs),
            },
            later,
            overdue,
        };
    }
}
