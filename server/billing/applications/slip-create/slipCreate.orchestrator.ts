import {ISlipRepository} from "@/server/billing/domain/repositories/slip.repository";
import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {SlipCreateCommand} from "@/server/billing/applications/dto/slip.dto";
import {SlipEntity} from "@/server/billing/domain/entities/slip.entity";
import {InvoiceNotFoundError, SlipInvoiceNotPayableError, SlipPathInvalidError} from "@/server/billing/domain/errors/billing.error";
import {isOwnedSlipPath} from "@/server/billing/domain/services/slipPath.service";

export class SlipCreateOrchestrator {
    constructor(
        private readonly slipRepository: ISlipRepository,
        private readonly invoiceRepository: IInvoiceRepository,
    ) {}

    public async execute(command: SlipCreateCommand): Promise<SlipEntity> {
        const invoice = await this.invoiceRepository.findById(command.invoiceId, command.workSpaceId!);
        if (!invoice) throw new InvoiceNotFoundError();
        if (invoice.status !== 'PUBLISHED' && invoice.status !== 'PAID') {
            throw new SlipInvoiceNotPayableError();
        }
        if (!isOwnedSlipPath(command.slipPath, command.workSpaceId!)) {
            throw new SlipPathInvalidError();
        }
        return this.slipRepository.create({
            invoiceId: command.invoiceId,
            amount: command.amount,
            paymentDate: command.paymentDate,
            slipUrl: command.slipPath,
            note: command.note,
        });
    }
}
