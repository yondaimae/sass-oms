import {TenantPlanListOrchestrator} from "@/server/tenant/applications/tenant-plan-list/tenantPlanList.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanListUseCase {
    constructor(
        private readonly orchestrator: TenantPlanListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute();
            logReadSuccess(this.logger, 'Audit log: tenant plan list', {
                traceId,
                action: 'TenantPlanList',
                domain: ErrorDomain.TENANT,
                entityType: 'Plan',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: null,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan list failed', {
                traceId,
                action: 'TenantPlanList',
                domain: ErrorDomain.TENANT,
                entityType: 'Plan',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: null,
                error,
            });
            logError(this.logger, 'Tenant plan list failed', {
                traceId,
                action: 'TenantPlanList',
                error,
                replay: {input: null, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
