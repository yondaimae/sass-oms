import {
    TenantPlanQuoteCommand,
    TenantPlanQuoteOrchestrator,
    TenantPlanQuoteResult,
} from "@/server/tenant/applications/tenant-plan-quote/tenantPlanQuote.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanQuoteUseCase {
    constructor(
        private readonly orchestrator: TenantPlanQuoteOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanQuoteCommand, traceId?: string, audit?: AuditContext): Promise<TenantPlanQuoteResult> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: tenant plan quote', {
                traceId,
                action: 'TenantPlanQuote',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan quote failed', {
                traceId,
                action: 'TenantPlanQuote',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan quote failed', {
                traceId,
                action: 'TenantPlanQuote',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
