import {BillingCycleEntity} from "@/server/billing/domain/entities/billingCycle.entity";
import {
    IResponseListBillingCycle,
    RequestListBillingCycleCommand
} from "@/server/billing/applications/dto/billingCycle.dto";
import {BillingGenerationData, ComputedInvoiceData} from "@/server/billing/domain/services/billingCalculation.service";

export interface IBillingCycleRepository {
    // BR-60 — 1 หอมีรอบบิลเดือนละ 1 รอบ: เดือน/ปีคือ key ของรอบ ไม่ใช่วันเริ่ม/วันสิ้นสุด (วันคำนวณจากรอบก่อนหน้า อาจต่างกันได้)
    findByMonth(workSpaceId: string, month: number, year: number): Promise<BillingCycleEntity | null>;

    // รอบล่าสุดที่อยู่ก่อนเดือนนี้ (ทุกสถานะ) — วันเริ่มของรอบใหม่ต่อจากวันสิ้นสุดของรอบนี้ ดู docs/fix/business-rules/phase1-br-fixes.md
    findPreviousCycle(workSpaceId: string, month: number, year: number): Promise<BillingCycleEntity | null>;


    // rooms มาจาก RoomPublicService (ห้องที่ live + ค่าเช่า) — repository อ่านเฉพาะตารางของ billing แบบ batch (phase 5b)
    fetchGenerationData(workSpaceId: string, rooms: { id: string; baseRent: number }[], period: BillingGenerationPeriod): Promise<BillingGenerationData>;


    // คืน null เมื่อ re-fetch หลังเขียนไม่เจอแถวที่เพิ่งสร้าง/แก้ (เช่น ถูก soft-delete แทรกในช่วงสั้นๆ
    // ระหว่าง transaction commit กับ re-read) — ผู้เรียก (orchestrator) เป็นคนตัดสินใจว่าจะ throw
    // DomainError อะไร ไม่ใช่ repository (ดู docs/fix/billing/batch-invoice-persist-writes.md)
    persistGeneration(workSpaceId: string, startDate: Date, endDate: Date, dueDate: Date, cycleMonth: number, cycleYear: number, invoices: ComputedInvoiceData[], actorId: string): Promise<BillingCycleEntity | null>;

    // หาด้วยเดือนก่อน ไม่มีค่อยสร้างด้วยวันที่ผู้เรียกคำนวณมา — คำขอพร้อมกันชน partial unique (workSpaceId, cycleMonth, cycleYear)
    // แล้วอ่านแถวที่ชนะกลับมา จึงไม่มีทางได้ 2 รอบในเดือนเดียวกัน
    findOrCreateForMonth(workSpaceId: string, cycleMonth: number, cycleYear: number, period: { startDate: Date; endDate: Date; dueDate: Date }, actorId: string): Promise<BillingCycleEntity>;

    appendInvoicesToCycle(cycleId: string, workSpaceId: string, invoices: ComputedInvoiceData[], actorId: string, eventAction: 'INVOICE_BATCH_CREATE' | 'INVOICE_REGENERATE'): Promise<BillingCycleEntity | null>;

    // แทนบิลร่างเก่าด้วยบิลที่คำนวณใหม่ใน $transaction เดียว — บิลที่ไม่ใช่ DRAFT แล้ว (มีคนเผยแพร่แทรก) = ไม่เปลี่ยนอะไร คืน null
    // ดู docs/fix/billing/rate-change-flow.md Rule H
    replaceDraftInvoices(cycleId: string, workSpaceId: string, replacements: { invoiceId: string; expected: ComputedInvoiceData }[], actorId: string): Promise<BillingCycleEntity | null>;

    list(request: RequestListBillingCycleCommand): Promise<IResponseListBillingCycle>;

    detail(id: string, workSpaceId: string): Promise<BillingCycleEntity | null>;

    // ลบได้เฉพาะรอบ DRAFT ที่ทุกบิลยังเป็นร่าง (เช็คใน transaction) — null = ไม่เจอ หรือมีบิลที่เผยแพร่แล้ว
    // ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule A
    softDelete(id: string, workSpaceId: string, actorId: string): Promise<BillingCycleEntity | null>;

    publish(id: string, workSpaceId: string, actorId: string): Promise<BillingCycleEntity | null>;

    markAllWithStatus(id: string, status: string, workSpaceId: string, actorId: string): Promise<BillingCycleEntity | null>;

    updateBillingCycle(workSpaceId: string, items: { roomId: string; name: string; amount: number; category: string; sourceId: string | null }[], cycleMonth: number, cycleYear: number, actorId: string): Promise<BillingCycleEntity | null>;

    existsPaidCycle(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<boolean>;

    // มี BillingCycle อยู่จริงหรือไม่ (สถานะไหนก็นับ ไม่ใช่แค่ PAID) — ใช้เป็น Safety Lock ของ BillingConfig.cutoffDay เพราะความเสี่ยงที่ช่วงบิลจะ
    // คลาดเคลื่อนย้อนหลังเกิดขึ้นตั้งแต่มีการออกบิลครั้งแรก ไม่ต้องรอให้ถึงสถานะ PAID
    existsAnyBillingCycle(workSpaceId: string): Promise<boolean>;

    // คืน YYYY-MM ล่าสุดใน [startMonth, endMonth] ที่มี BillingCycle ที่ล็อกค่าตั้งแล้ว (รอบไม่ใช่ DRAFT หรือมีบิลที่เผยแพร่แล้ว —
    // รอบร่างล้วนไม่นับ) หรือ null ถ้าไม่มีเลย ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule H
    findLatestCycleMonthInPeriod(workSpaceId: string, startMonth: string, endMonth: string): Promise<string | null>;

    // เดือนนี้มีรอบที่ล็อกแล้ว (แบบเดียวกับข้างบน) หรือไม่ — lock check ของ SpecialCharge ด้วยเดือนปฏิทินของ occurredAt (calendarMonthOf)
    // ซึ่งเป็นเดือนเดียวกับที่ generation อ่าน (calendarMonthPeriod) ดู docs/fix/billing/draft-removals-and-charge-month.md Rule B
    isMonthLocked(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<boolean>;

    findCycleStatus(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<'DRAFT' | 'PUBLISHED' | 'PAID' | null>;

    // ใช้เฉพาะโดย InvoiceItemReviseUseCase ก่อนเปิด transaction (op: 'create' ต้องรู้ cycleMonth
    // ของ invoice ที่กำลังแก้) — join Invoice → BillingCycle ตรงด้วย invoiceId เดียว ไม่ต้องโหลด invoice เต็ม
    // ก่อน เป็น read-only reference data ไม่มี concurrent-write ที่ต้องกัน race จึงไม่จำเป็นต้องอยู่ใน
    // transaction เดียวกับ write ดู docs/fix/billing/generation-and-revise-integrity.md Fix 3
    findCycleInfoByInvoiceId(invoiceId: string, workSpaceId: string): Promise<{cycleMonth: string} | null>;
}

// month/year = เดือนของรอบ (ช่วงของ adjustment), from/to = ช่วงของค่าใช้จ่ายพิเศษ
export interface BillingGenerationPeriod {
    month: number;
    year: number;
    from: Date;
    to: Date;
}

// ช่วงเดือนปฏิทิน — ใช้กับ preview/batch/regenerate (generate ทั้งรอบใช้วันเริ่ม/สิ้นสุดรอบแทน)
export const calendarMonthPeriod = (month: number, year: number): BillingGenerationPeriod => ({
    month, year, from: new Date(year, month - 1, 1), to: new Date(year, month, 1),
});

// เดือนปฏิทินของวันที่ ตามเวลาของ server — คู่กับ calendarMonthPeriod (วันที่ใน [from, to) ของเดือนไหน ได้เดือนนั้นเสมอ)
export const calendarMonthOf = (date: Date): { month: number; year: number } => ({
    month: date.getMonth() + 1, year: date.getFullYear(),
});

