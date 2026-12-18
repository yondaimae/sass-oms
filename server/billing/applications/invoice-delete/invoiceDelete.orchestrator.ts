import {IInvoiceRepository, InvoiceDeleteResult} from "@/server/billing/domain/repositories/invoice.repository";
import {InvoiceDeleteCommand} from "@/server/billing/applications/dto/invoiceBatch.dto";
import {InvoiceNotDraftError, InvoiceNotFoundError} from "@/server/billing/domain/errors/billing.error";

// ลบบิลร่างของห้องเดียว — แก้ข้อมูลห้องแล้วสร้างกลับด้วย "เพิ่มบิลห้องที่ยังไม่มีบิล" (invoice-batch-create)
// กติกาดูสถานะของบิล ไม่ใช่ของรอบ (บิลห้องตกหล่นที่เพิ่มเข้ารอบที่เผยแพร่แล้วยังลบได้) ดู
// docs/fix/billing/draft-bill-delete-and-recreate.md Rule B
export class InvoiceDeleteOrchestrator {
    constructor(
        private readonly invoiceRepository: IInvoiceRepository,
    ) {
    }

    public async execute(command: InvoiceDeleteCommand, actorId: string): Promise<InvoiceDeleteResult> {
        const workSpaceId = command.workSpaceId as string;
        const invoice = await this.invoiceRepository.findById(command.id, workSpaceId);
        if (!invoice) throw new InvoiceNotFoundError();
        if (invoice.status !== 'DRAFT') throw new InvoiceNotDraftError();

        // repository เช็คซ้ำใน transaction — null = บิลถูกเผยแพร่แทรกระหว่างเช็คกับลบ
        const result = await this.invoiceRepository.deleteDraft(command.id, workSpaceId, actorId);
        if (!result) throw new InvoiceNotDraftError();
        return result;
    }
}
