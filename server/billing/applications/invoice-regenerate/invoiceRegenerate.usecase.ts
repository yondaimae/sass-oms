import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    InvoiceRegenerateOrchestrator
} from "@/server/billing/applications/invoice-regenerate/invoiceRegenerate.orchestrator";
import {InvoiceRegenerateCommand} from "@/server/billing/applications/dto/invoiceBatch.dto";
import {IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";

export class InvoiceRegenerateUseCase {
    constructor(
        private readonly orchestrator: InvoiceRegenerateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: InvoiceRegenerateCommand, actorId: string, traceId?: string, audit?: AuditContext): Promise<IResponseBillingCycle> {
        try {
            const result = await this.orchestrator.execute(command, actorId);
            logAuditSuccess(this.logger, 'Audit log: invoice regenerate', {
                traceId,
                action: 'InvoiceRegenerate',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingCycle',
                entityId: command.billingCycleId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id, roomId: command.roomId},
            });
            return result.toJSON();
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: invoice regenerate failed', {
                traceId,
                action: 'InvoiceRegenerate',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingCycle',
                entityId: command.billingCycleId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Invoice regenerate failed', {
                traceId,
                action: 'InvoiceRegenerate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
