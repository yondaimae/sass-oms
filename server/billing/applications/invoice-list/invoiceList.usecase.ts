import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {InvoiceListOrchestrator} from "@/server/billing/applications/invoice-list/invoiceList.orchestrator";
import {IResponseListInvoice, RequestListInvoiceCommand} from "@/server/billing/applications/dto/invoice.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class InvoiceListUseCase {
    constructor(private readonly orchestrator: InvoiceListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListInvoiceCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListInvoice | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: invoice list failed', {
                traceId,
                action: 'InvoiceList',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Invoice list failed', {
                traceId,
                action: 'InvoiceList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
