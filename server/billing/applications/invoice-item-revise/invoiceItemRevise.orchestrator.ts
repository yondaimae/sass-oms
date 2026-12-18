import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {IInvoiceRepository, InvoiceItemReviseChanges} from "@/server/billing/domain/repositories/invoice.repository";
import {InvoiceEntity} from "@/server/billing/domain/entities/invoice.entity";
import {ItemCategory} from "@/server/billing/domain/entities/invoiceItem.entity";
import {InvoiceItemReviseCommand} from "@/server/billing/applications/dto/invoiceItemRevise.dto";
import {
    InvoiceDraftRevisionNotAllowedError,
    InvoiceItemNotFoundError,
    InvoiceItemReviseUnsupportedCategoryError,
    InvoiceNotFoundError,
    InvoiceRevisionLockedError,
    InvoiceRoomDeletedError,
} from "@/server/billing/domain/errors/billing.error";
import {IInvoiceItemReviseStrategy} from "@/server/billing/applications/invoice-item-revise/strategies/invoiceItemRevise.strategy";

export class InvoiceItemReviseOrchestrator {
    constructor(
        private readonly invoiceRepository: IInvoiceRepository,
        private readonly strategies: Partial<Record<ItemCategory, IInvoiceItemReviseStrategy>>,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(
        command: InvoiceItemReviseCommand,
        workSpaceId: string,
        actorId: string,
        // resolve แล้วโดย InvoiceItemReviseUseCase ก่อนเปิด transaction เสมอถ้ามี op: 'create' อยู่ใน batch —
        // ดู docs/fix/billing/generation-and-revise-integrity.md Fix 3 (เหตุผลที่ไม่ fetch เองในนี้ผ่าน
        // billingCycleRepository.detail() แล้วจึงไม่ inject repository นี้เข้ามาอีกต่อไป)
        cycleInfo: {cycleMonth: string} | null = null,
        // ส่งบิลก่อนแก้ให้ usecase log ค่าเก่า (BR-56) — ไม่เปลี่ยน return เดิม ดู docs/fix/meter/meter-reading-correction.md Rule E
        onLoaded?: (invoice: InvoiceEntity) => void,
    ): Promise<InvoiceEntity> {
        const invoice = await this.invoiceRepository.findById(command.invoiceId, workSpaceId);
        if (!invoice) throw new InvoiceNotFoundError();
        onLoaded?.(invoice);

        // guard บน Invoice.status โดยตรง (ไม่ใช่ BillingCycle.status) — ห้องนี้อาจถูก mark paid
        // แยกจากห้องอื่นในรอบเดียวกัน (ดู docs/feature/adjusy-invoice-meter.md) — guard ครั้งเดียวสำหรับทั้ง batch
        if (invoice.status === 'PAID') throw new InvoiceRevisionLockedError();
        // 29 Oct 2026: ก่อนเผยแพร่แก้ที่ต้นทางแล้วลบบิลร่าง + สร้างใหม่ หลังเผยแพร่แก้ที่บิล — บิลร่างต้องเท่ากับการคำนวณใหม่จากต้นทางเสมอ
        // (การแก้บนบิลร่างบางอย่างไม่มีต้นทางรองรับ เช่น ลบค่าเช่า/ค่าส่วนกลาง → สร้างใหม่แล้วกลับมา) docs/fix/billing/draft-removals-and-charge-month.md
        if (invoice.status === 'DRAFT') throw new InvoiceDraftRevisionNotAllowedError();

        // ห้องของบิลถูกลบแล้ว → แก้บิลไม่ได้ทุกประเภทรายการ (phase 5b — ผู้ใช้ยืนยัน) เช็คครั้งเดียวที่นี่แทนการ join room ใน repository
        // ของแต่ละแหล่งข้อมูล ดู docs/fix/architecture/phase5b-billing-room-boundary.md
        const [liveRoomId] = await this.roomRepository.findExistByIds([invoice.roomId], workSpaceId);
        if (!liveRoomId) throw new InvoiceRoomDeletedError();

        const ctx = {workSpaceId, actorId};
        const changes: InvoiceItemReviseChanges = {updates: [], deletes: [], creates: []};

        for (const itemCommand of command.items) {
            if (itemCommand.op === 'update') {
                const item = invoice.items?.find((i) => i.id === itemCommand.invoiceItemId && i.isActive);
                if (!item) throw new InvoiceItemNotFoundError();

                const strategy = this.strategies[item.category];
                if (!strategy) throw new InvoiceItemReviseUnsupportedCategoryError();

                const result = await strategy.revise(item, itemCommand.input, ctx);
                if (result.mode !== 'computed') {
                    // mode: 'delegated' ยังไม่มี category ไหนใช้จริง และยังไม่รองรับใน batch นี้
                    // (ไม่มีผลลัพธ์ที่ orchestrator เก็บไปรวม recalc ได้) ดู docs/feature/billing/plan-adjust-invoice.md
                    throw new Error('mode: delegated is not supported in batch invoice item revise yet');
                }
                changes.updates.push({
                    itemId: item.id!,
                    name: item.name,
                    category: item.category,
                    amount: result.amount,
                    sourceId: result.sourceId ?? null,
                });
            }

            if (itemCommand.op === 'delete') {
                const item = invoice.items?.find((i) => i.id === itemCommand.invoiceItemId && i.isActive);
                if (!item) throw new InvoiceItemNotFoundError();

                const strategy = this.strategies[item.category];
                if (strategy?.deactivateSource && item.sourceId) {
                    await strategy.deactivateSource(item.sourceId, ctx, itemCommand.intent);
                }
                changes.deletes.push({itemId: item.id!});
            }

            if (itemCommand.op === 'create') {
                const strategy = this.strategies[itemCommand.category];
                if (!strategy?.create) throw new InvoiceItemReviseUnsupportedCategoryError();

                // cycleInfo ต้อง resolve มาแล้วจาก useCase ก่อนเปิด transaction เสมอถ้ามี op: 'create' อยู่ใน
                // batch — ถ้าเป็น null ที่นี่ แปลว่า useCase resolve พลาด (defensive guard ไม่ควรเกิดขึ้นจริง)
                if (!cycleInfo) throw new InvoiceNotFoundError();

                const result = await strategy.create(invoice.roomId, itemCommand.input, {
                    ...ctx,
                    cycleMonth: cycleInfo.cycleMonth,
                });
                changes.creates.push({
                    name: result.name,
                    category: itemCommand.category,
                    amount: result.amount,
                    sourceId: result.sourceId ?? null,
                });
            }
        }

        const updated = await this.invoiceRepository.reviseItems(
            invoice.id!,
            changes,
            command.reason,
            actorId,
            workSpaceId,
        );
        if (!updated) throw new InvoiceNotFoundError();
        return updated;
    }
}
