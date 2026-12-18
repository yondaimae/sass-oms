import {
    TenantPlanPurchaseCancelCommand,
    TenantPlanPurchaseCancelOrchestrator,
} from "@/server/tenant/applications/tenant-plan-purchase-cancel/tenantPlanPurchaseCancel.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanPurchaseCancelUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseCancelOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanPurchaseCancelCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: tenant plan purchase canceled by owner', {
                traceId,
                action: 'TenantPlanPurchaseCancel',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: command.purchaseId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: {status: 'PENDING'},
                after: {status: 'CANCELED'},
                input: command,
                result: result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan purchase canceled by owner failed', {
                traceId,
                action: 'TenantPlanPurchaseCancel',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: command.purchaseId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan purchase canceled by owner failed', {
                traceId,
                action: 'TenantPlanPurchaseCancel',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
