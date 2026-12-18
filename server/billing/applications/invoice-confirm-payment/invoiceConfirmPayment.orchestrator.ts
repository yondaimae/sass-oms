import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {ISlipRepository} from "@/server/billing/domain/repositories/slip.repository";
import {SlipCreateCommand} from "@/server/billing/applications/dto/slip.dto";
import {
    InvoiceNotFoundError,
    InvoiceNotPublishedError,
    PaymentAmountBelowTotalError,
    SlipPathInvalidError,
} from "@/server/billing/domain/errors/billing.error";
import {isOwnedSlipPath} from "@/server/billing/domain/services/slipPath.service";
import {isBelowBillTotal} from "@/server/billing/domain/services/paymentAmount.policy";

export interface InvoiceConfirmPaymentResult {
    invoiceId: string;
    slipId: string;
    amount: number;
}

// ยืนยันการชำระรายห้อง = บิลเป็น PAID + บันทึกสลิป ไปด้วยกัน — repository ทั้งสองผูกกับ tx เดียวกัน (InvoiceConfirmPaymentUseCase)
// docs/fix/billing/confirm-payment-full-amount.md
export class InvoiceConfirmPaymentOrchestrator {
    constructor(
        private readonly invoiceRepository: IInvoiceRepository,
        private readonly slipRepository: ISlipRepository,
    ) {
    }

    public async execute(command: SlipCreateCommand, actorId: string): Promise<InvoiceConfirmPaymentResult> {
        const workSpaceId = command.workSpaceId!;
        const invoice = await this.invoiceRepository.findById(command.invoiceId, workSpaceId);
        if (!invoice) throw new InvoiceNotFoundError();
        if (invoice.status !== 'PUBLISHED') throw new InvoiceNotPublishedError();
        if (!isOwnedSlipPath(command.slipPath, workSpaceId)) throw new SlipPathInvalidError();
        if (isBelowBillTotal(command.amount, invoice.grandTotal)) throw new PaymentAmountBelowTotalError();

        // markPaid เปลี่ยนเฉพาะบิลที่ยังเป็น PUBLISHED — อีกคนยืนยันไปก่อน (หรือยกเลิก) ระหว่างทาง = null → ไม่บันทึกสลิป
        const paid = await this.invoiceRepository.markPaid(command.invoiceId, workSpaceId, actorId);
        if (!paid) throw new InvoiceNotPublishedError();

        const slip = await this.slipRepository.create({
            invoiceId: command.invoiceId,
            amount: command.amount,
            paymentDate: command.paymentDate,
            note: command.note,
            slipUrl: command.slipPath,
        });
        return {invoiceId: command.invoiceId, slipId: slip.id!, amount: command.amount};
    }
}
