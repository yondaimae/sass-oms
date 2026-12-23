import {ProductionItemRow} from "@/server/order/domain/services/productionSummary.service";

// B5/B7 — อ่านยอดของแท็บ "ทำ" จากออเดอร์ชุดเดียวกับหน้า / (ค้างเท่านั้น) — docs/feature/bakery/B5-production-tab.md, B7-production-week.md
// {before} = วันส่งก่อนวันนั้น (เลยกำหนด) · {after} = วันส่งหลังวันนั้น (later) · วันที่เป็น "YYYY-MM-DD"
export type ProductionDueFilter = { before: string } | { after: string };

// แถวไอเท็มที่ผูกวันส่งของออเดอร์ (join ด้วย orderId ใน repository) — วัน/สัปดาห์/รายละเอียดคำนวณจากแถวชุดนี้ชุดเดียว
export type ProductionWindowItemRow = ProductionItemRow & { dueOn: string };

// จำนวนแพ็กต่อออเดอร์ (SUM OrderPack.quantity) ผูกวันส่ง — ไม่บวก OrderPreset (เลือกสูตรแล้วแพ็กของสูตรอยู่ใน OrderPack แล้ว)
export interface ProductionWindowPackRow {
    dueOn: string;
    quantity: number;
}

export interface ProductionWindowData {
    orders: { id: string; dueOn: string }[];
    items: ProductionWindowItemRow[];
    packs: ProductionWindowPackRow[];
}

// B7 รอบ 6 — ออเดอร์ที่เสร็จแล้วในหน้าต่าง: แสดงอย่างเดียว ไม่นับในยอดลูก/แป้ง/แพ็กค้าง/เลยกำหนด/later · ไม่อ่าน CANCELLED
export interface ProductionDoneWindowData {
    orders: { id: string; dueOn: string }[];
    packs: ProductionWindowPackRow[];
}

export interface IOrderProductionRepository {
    // ออเดอร์ค้างที่วันส่ง from..to (รวมสองวัน) · scope workSpaceId · อ่านสด
    readPendingWindow(workSpaceId: string, from: string, to: string): Promise<ProductionWindowData>;
    // ออเดอร์ DONE ที่วันส่ง from..to · scope workSpaceId · อ่านสด
    readDoneWindow(workSpaceId: string, from: string, to: string): Promise<ProductionDoneWindowData>;
    sumPendingItems(workSpaceId: string, due: ProductionDueFilter): Promise<ProductionItemRow[]>;
    countPendingOrders(workSpaceId: string, due: ProductionDueFilter): Promise<number>;
}
