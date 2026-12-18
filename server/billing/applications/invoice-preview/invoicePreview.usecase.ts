import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {InvoicePreviewOrchestrator} from "@/server/billing/applications/invoice-preview/invoicePreview.orchestrator";
import {InvoicePreviewCommand, IResponseInvoicePreview} from "@/server/billing/applications/dto/invoicePreview.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class InvoicePreviewUseCase {
    constructor(
        private readonly orchestrator: InvoicePreviewOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: InvoicePreviewCommand, traceId?: string, audit?: AuditContext): Promise<IResponseInvoicePreview | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: invoice preview failed', {
                traceId,
                action: 'InvoicePreview',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                entityId: command.roomId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Invoice preview failed', {
                traceId,
                action: 'InvoicePreview',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
