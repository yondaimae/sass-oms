import {ProductionItemRow} from "@/server/order/domain/services/productionSummary.service";

// B5 — อ่านยอดของแท็บ "ทำ" จากออเดอร์ชุดเดียวกับหน้า / (ค้างเท่านั้น) — docs/feature/bakery/B5-production-tab.md
// {on} = วันส่งวันนั้น · {before} = วันส่งก่อนวันนั้น (เลยกำหนด) · วันที่เป็น "YYYY-MM-DD"
export type ProductionDueFilter = { on: string } | { before: string };

export interface IOrderProductionRepository {
    sumPendingItems(workSpaceId: string, due: ProductionDueFilter): Promise<ProductionItemRow[]>;
    countPendingOrders(workSpaceId: string, due: ProductionDueFilter): Promise<number>;
}
