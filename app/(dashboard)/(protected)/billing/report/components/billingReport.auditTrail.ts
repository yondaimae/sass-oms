import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";
import {IResponseInvoiceItem} from "@/server/billing/applications/dto/billingCycle.dto";

export type ReportLineItemState = 'normal' | 'revised' | 'removed';

export interface ReportLineItem {
    item: IResponseInvoiceItem;
    state: ReportLineItemState;
}

// "leaf" ของแต่ละสาย correction เท่านั้นที่แสดง — แถวไหนก็ตามที่มีแถวอื่น (active หรือ inactive ก็ตาม) referenceId
// ชี้มาหา ถือว่าถูกแทนที่ไปแล้ว ไม่แสดงซ้ำ ส่วนแถวที่ไม่มีอะไรชี้มาหาเลยคือปลายทางจริงของประวัติเส้นนั้น ไม่ว่าจะ
// active (แก้ไขล่าสุด) หรือ inactive (ยกเลิก/เลื่อนเก็บเงินถาวร ไม่มีแถวใหม่มาแทน) — เช็คแบบไม่สนใจ active/inactive
// ของตัวที่ชี้มา เพราะรายการที่ถูกแก้ไขแล้วภายหลังถูกยกเลิกอีกที (correction แล้วค่อย waive) จะทำให้ตัวที่ชี้มาเองก็
// isActive:false ด้วยเช่นกัน — ถ้าเช็คแค่ "referenced by active item" แถวต้นทางจะโผล่มาซ้ำอย่างผิดๆ
export function computeReportLineItems(items: IResponseInvoiceItem[]): ReportLineItem[] {
    const referencedIds = new Set(
        items.filter((i) => i.referenceId).map((i) => i.referenceId)
    );
    return items
        .filter((item) => !referencedIds.has(item.id))
        .map((item) => ({
            item,
            state: item.isActive === false
                ? 'removed' as const
                : (item.reason !== REASON_INITIAL ? 'revised' as const : 'normal' as const),
        }));
}
