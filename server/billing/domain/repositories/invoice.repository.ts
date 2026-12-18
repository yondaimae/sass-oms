import {InvoiceEntity, InvoiceProps} from "@/server/billing/domain/entities/invoice.entity";
import {IResponseListInvoice, RequestListInvoiceCommand} from "@/server/billing/applications/dto/invoice.dto";
import {InvoiceItemProps, ItemCategory} from "@/server/billing/domain/entities/invoiceItem.entity";

export interface InvoiceItemReviseChanges {
    // name/category ต้องส่งมาจาก orchestrator เอง (ไม่ใช่แค่ itemId) — เพื่อให้ repository ไม่ต้อง
    // findFirst ซ้ำหา item เดิมก่อนสร้างแถวใหม่ (orchestrator validate ว่า item มีอยู่จริงไปแล้วในธุรกรรม
    // เดียวกัน) ดู docs/fix/billing/invoice-item-revise-batch-writes.md
    updates: Array<{ itemId: string; name: string; category: ItemCategory; amount: number; sourceId: string | null }>;
    deletes: Array<{ itemId: string }>;
    creates: Array<{ name: string; category: ItemCategory; amount: number; sourceId: string | null }>;
}

export interface InvoiceDeleteResult {
    invoice: InvoiceEntity;
    cycleDeleted: boolean;
}

export interface IInvoiceRepository {
    list(request: RequestListInvoiceCommand): Promise<IResponseListInvoice>;

    // ต้องเรียกใน transaction (Unit of Work) — บิล + event + ปิดรอบเมื่อเป็นห้องสุดท้าย; null = ไม่พบ/ไม่ใช่ PUBLISHED
    markPaid(id: string, workSpaceId: string, actorId: string): Promise<InvoiceEntity | null>;

    publishSingle(id: string, workSpaceId: string, actorId: string): Promise<InvoiceEntity | null>;

    findByRoomAndCycle(roomId: string, billingCycleId: string): Promise<InvoiceEntity | null>;

    findById(id: string, workSpaceId: string): Promise<InvoiceEntity | null>;

    // ลบได้เฉพาะบิล DRAFT (เช็คใน transaction) + คำนวณยอดรวมรอบใหม่ + ลบรอบ DRAFT ที่ไม่เหลือบิล — null = ไม่เจอบิลร่างนี้ใน workspace
    // ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule B/C/E
    deleteDraft(id: string, workSpaceId: string, actorId: string): Promise<InvoiceDeleteResult | null>;

    createSingle(billingCycleId: string, roomId: string, grandTotal: number, items: InvoiceItemProps[], actorId: string): Promise<InvoiceEntity>;

    countNonPaid(billingCycleId: string, workSpaceId: string): Promise<number>;

    // บิล PUBLISHED ทุกรอบที่ dueDate < before (dashboard "ต้องดำเนินการ") — ยอดรวมจาก DB aggregate
    aggregateOverdue(workSpaceId: string, before: Date): Promise<{ count: number; amount: number }>;

    countDraft(workSpaceId: string): Promise<number>;

    // ห้องที่บิลของเดือนนั้นเผยแพร่/ชำระแล้ว — การเปลี่ยนอัตราไม่แตะเลขของห้องเหล่านี้ (docs/fix/billing/rate-change-flow.md Rule A)
    findPublishedRoomIds(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<string[]>;

    reviseItems(invoiceId: string, changes: InvoiceItemReviseChanges, reason: string, actorId: string, workSpaceId: string): Promise<InvoiceEntity | null>;
}

export type { InvoiceProps };
