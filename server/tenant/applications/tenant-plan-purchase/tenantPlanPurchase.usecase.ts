import {
    TenantPlanPurchaseCommand,
    TenantPlanPurchaseOrchestrator,
} from "@/server/tenant/applications/tenant-plan-purchase/tenantPlanPurchase.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanPurchaseUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanPurchaseCommand, traceId?: string, audit?: AuditContext): Promise<{ id: string; tenantId: string; orderNo: string }> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: tenant plan order issued', {
                traceId,
                action: 'TenantPlanPurchase',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: result.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {...command, status: 'AWAITING_PAYMENT', orderNo: result.orderNo},
                input: command,
                result,
                metadata: {tenantId: result.tenantId, workSpaceId: command.workSpaceId, planId: command.planId},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan purchase failed', {
                traceId,
                action: 'TenantPlanPurchase',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                metadata: {workSpaceId: command.workSpaceId, planId: command.planId},
                error,
            });
            logError(this.logger, 'Tenant plan purchase failed', {
                traceId,
                action: 'TenantPlanPurchase',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
