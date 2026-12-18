import {
    TenantPlanPurchaseReviewListCommand,
    TenantPlanPurchaseReviewListOrchestrator,
} from "@/server/tenant/applications/tenant-plan-purchase-review-list/tenantPlanPurchaseReviewList.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanPurchaseReviewListUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseReviewListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanPurchaseReviewListCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: tenant plan purchase review list', {
                traceId,
                action: 'TenantPlanPurchaseReviewList',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                // ไม่ log result เต็ม — มี signed URL ของสลิป
                result: {count: result.items.length, total: result.total},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan purchase review list failed', {
                traceId,
                action: 'TenantPlanPurchaseReviewList',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan purchase review list failed', {
                traceId,
                action: 'TenantPlanPurchaseReviewList',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
