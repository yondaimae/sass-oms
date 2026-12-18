// รายการ "ต้องดำเนินการ" บน dashboard — backend คืนแค่ชนิด+ตัวเลข ข้อความ/ลิงก์เป็นเรื่องของ frontend
// ดู docs/feature/dashboard/needs-attention.md
export type AttentionItemType = 'OVERDUE_INVOICES' | 'METER_MISSING' | 'CYCLE_NOT_GENERATED' | 'DRAFT_INVOICES';

export interface IResponseAttentionItem {
    type: AttentionItemType;
    count: number;
    amount?: number;
    // เดือนที่เตือน (METER_MISSING/CYCLE_NOT_GENERATED) — 1 พ.ย. อาจเป็นรอบ ต.ค. ไม่ใช่เดือนนี้
    cycleMonth?: number;
    cycleYear?: number;
}
