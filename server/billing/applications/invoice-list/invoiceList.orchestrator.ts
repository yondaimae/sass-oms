import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {IResponseListInvoice, RequestListInvoiceCommand} from "@/server/billing/applications/dto/invoice.dto";

export class InvoiceListOrchestrator {
    constructor(
        private readonly invoiceRepository: IInvoiceRepository,
    ) {
    }

    public async execute(command: RequestListInvoiceCommand): Promise<IResponseListInvoice> {
        const list = await this.invoiceRepository.list(command);
        if (!list) {
            return {
                data: [],
                total: 0,
            };
        }
        return list;
    }
}
