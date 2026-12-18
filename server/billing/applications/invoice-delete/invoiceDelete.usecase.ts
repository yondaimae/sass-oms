import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {InvoiceDeleteOrchestrator} from "@/server/billing/applications/invoice-delete/invoiceDelete.orchestrator";
import {InvoiceDeleteCommand} from "@/server/billing/applications/dto/invoiceBatch.dto";

export class InvoiceDeleteUseCase {
    constructor(
        private readonly orchestrator: InvoiceDeleteOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: InvoiceDeleteCommand, actorId: string, traceId?: string, audit?: AuditContext): Promise<{ cycleDeleted: boolean }> {
        try {
            const result = await this.orchestrator.execute(command, actorId);
            logAuditSuccess(this.logger, 'Audit log: invoice draft delete', {
                traceId,
                action: 'InvoiceDraftDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: result.invoice.toJSON(),
                after: null,
                input: command,
                result: {id: result.invoice.id, cycleDeleted: result.cycleDeleted},
            });
            return {cycleDeleted: result.cycleDeleted};
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: invoice draft delete failed', {
                traceId,
                action: 'InvoiceDraftDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Invoice draft delete failed', {
                traceId,
                action: 'InvoiceDraftDelete',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
