import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    InvoiceBatchCreateOrchestrator
} from "@/server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator";
import {InvoiceBatchCreateCommand} from "@/server/billing/applications/dto/invoiceBatch.dto";
import {IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class InvoiceBatchCreateUseCase {
    constructor(
        private readonly orchestrator: InvoiceBatchCreateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: InvoiceBatchCreateCommand, actorId: string, traceId?: string, audit?: AuditContext): Promise<IResponseBillingCycle | ResponseError> {
        try {
            const result = await this.orchestrator.execute(command, actorId);
            logAuditSuccess(this.logger, 'Audit log: invoice batch create', {
                traceId,
                action: 'InvoiceBatchCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingCycle',
                entityId: result.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id, roomIds: command.roomIds},
            });
            return result.toJSON();
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: invoice batch create failed', {
                traceId,
                action: 'InvoiceBatchCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingCycle',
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
            logError(this.logger, 'Invoice batch create failed', {
                traceId,
                action: 'InvoiceBatchCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
