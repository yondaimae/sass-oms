import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {InvoiceEntity} from "@/server/billing/domain/entities/invoice.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {InvoiceNotPublishedError} from "@/server/billing/domain/errors/billing.error";

// ชำระรายห้องแบบไม่มีสลิป (เงินสด / ผ่อนชำระที่ได้รับครบแล้ว) — markPaid ปิดรอบเองเมื่อเป็นห้องสุดท้าย (ใน tx เดียวกัน)
// docs/fix/billing/confirm-payment-full-amount.md Rule D/F
export class InvoiceMarkPaidOrchestrator {
    constructor(private readonly invoiceRepository: IInvoiceRepository) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string, actorId: string): Promise<InvoiceEntity> {
        const result = await this.invoiceRepository.markPaid(command, workSpaceId, actorId);
        if (!result) {
            throw new InvoiceNotPublishedError();
        }
        return result;
    }
}
