import {
    TenantPlanPurchaseLatestReadOrchestrator,
} from "@/server/tenant/applications/tenant-plan-purchase-latest-read/tenantPlanPurchaseLatestRead.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanPurchaseLatestReadUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseLatestReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(workSpaceId: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(workSpaceId);
            logReadSuccess(this.logger, 'Audit log: tenant plan purchase latest read', {
                traceId,
                action: 'TenantPlanPurchaseLatestRead',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {workSpaceId},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan purchase latest read failed', {
                traceId,
                action: 'TenantPlanPurchaseLatestRead',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {workSpaceId},
                error,
            });
            logError(this.logger, 'Tenant plan purchase latest read failed', {
                traceId,
                action: 'TenantPlanPurchaseLatestRead',
                error,
                replay: {input: {workSpaceId}, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
