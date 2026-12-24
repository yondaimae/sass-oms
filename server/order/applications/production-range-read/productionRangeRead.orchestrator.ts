import {IOrderProductionRepository} from "@/server/order/domain/repositories/orderProduction.repository";
import {
    alignGroupsToDoughs, buildProductionDoughs, mergeFillingsByName, ProductionFillingTotal, ProductionGroup, summarizeProduction,
} from "@/server/order/domain/services/productionSummary.service";
import {ICatalogOrderOptionsRepository} from "@/server/order/domain/contracts/catalogOrderOptions.repository";
import {isIsoDate, isShopDateInRange} from "@/server/order/domain/services/orderDate.service";
import {ProductionRangeInvalidError} from "@/server/order/domain/errors/order.error";

// B8 — "คำนวณยอดที่ต้องทำ" ตามช่วงวันส่งที่เจ้าของเลือก — docs/feature/bakery/B8-production-range.md R1–R6
// อ่านออเดอร์ค้างชุดเดียวกับตารางสัปดาห์ (readPendingWindow) · ใช้ตัวคำนวณชุดเดียวกัน → ช่วงจันทร์–อาทิตย์ = week · ไม่ cache
export interface ProductionRangeReadCommand {
    workSpaceId: string;
    from: string;
    to: string;
}

export interface IResponseProductionRange {
    from: string; // ช่วงที่คำนวณจริง — UI ใช้ป้ายจากค่านี้ (แก้ช่องวันที่หลังคำนวณแล้วป้ายไม่เพี้ยน)
    to: string;
    orderCount: number;
    totalBalls: number;
    groups: ProductionGroup[]; // ต่อแป้ง (เฉพาะที่มีลูก) เรียงตามคอลัมน์แป้งของตารางสัปดาห์
    fillings: ProductionFillingTotal[]; // R4 — รวมต่อไส้ข้ามแป้งด้วยชื่อ
}

const isValidDate = (value: string) => isIsoDate(value) && isShopDateInRange(value);

export class ProductionRangeReadOrchestrator {
    constructor(
        private readonly repository: IOrderProductionRepository,
        private readonly catalog: ICatalogOrderOptionsRepository, // ลำดับ/ชื่อแป้งผ่าน Public Service ของ catalog (ไม่ cache)
    ) {
    }

    async execute(command: ProductionRangeReadCommand): Promise<IResponseProductionRange> {
        const {workSpaceId, from, to} = command;
        // R2 — zod ตรวจแล้วที่ action · ตรวจซ้ำกันเรียกตรง · ผิด = error ไม่ fallback วันนี้
        if (!isValidDate(from) || !isValidDate(to) || to < from) throw new ProductionRangeInvalidError();

        const [window, catalogOptions] = await Promise.all([
            this.repository.readPendingWindow(workSpaceId, from, to),
            this.catalog.listOrderOptions(workSpaceId),
        ]);
        const summary = summarizeProduction(window.items);
        const doughs = buildProductionDoughs(catalogOptions.products, window.items);
        const groups = alignGroupsToDoughs(summary.groups, doughs).filter((group) => group.totalBalls > 0);
        return {
            from,
            to,
            orderCount: window.orders.length,
            totalBalls: summary.totalBalls,
            groups,
            fillings: mergeFillingsByName(summary.groups),
        };
    }
}
