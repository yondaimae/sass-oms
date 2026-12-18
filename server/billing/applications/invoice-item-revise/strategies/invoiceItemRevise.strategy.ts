import {InvoiceItemProps} from "@/server/billing/domain/entities/invoiceItem.entity";

export interface ReviseContext {
    workSpaceId: string;
    actorId: string;
}

export interface CreateContext extends ReviseContext {
    // "YYYY-MM" ของ invoice ที่กำลังแก้ — ใช้ scope item ใหม่ที่สร้างผ่าน op: 'create' (SpecialCharge ลงวันที่ในเดือนนี้ด้วย
    // specialChargeDateOfCycle ไม่ใช่วันเริ่มรอบ — docs/fix/billing/special-charge-cycle-date.md)
    cycleMonth: string;
}

export type InvoiceItemReviseResult =
    | { mode: 'computed'; amount: number; sourceId?: string | null }
    | { mode: 'delegated' };

export interface InvoiceItemCreateResult {
    name: string;
    amount: number;
    sourceId?: string | null;
}

export interface IInvoiceItemReviseStrategy {
    revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult>;

    // optional — category ที่ยังไม่รองรับ create/delete ผ่าน Edit Invoice (เช่น METER ตอนนี้) ไม่ต้อง implement
    create?(roomId: string, input: unknown, ctx: CreateContext): Promise<InvoiceItemCreateResult>;

    // intent เฉพาะ SPECIAL_CHARGE ('waive' default/terminal, 'defer' รอ carry ไปงวดถัดไป) และ SUBSCRIPTION
    // ('removeFromBill' default/บิลนี้บิลเดียว, 'cancelSubscription' ปิด source ถาวร) — strategy อื่น ignore ได้
    // ดู docs/feature/billing/edit-invoice-room-subscription.md ข้อ 3.3
    deactivateSource?(sourceId: string, ctx: ReviseContext, intent?: 'waive' | 'defer' | 'removeFromBill' | 'cancelSubscription'): Promise<void>;
}
