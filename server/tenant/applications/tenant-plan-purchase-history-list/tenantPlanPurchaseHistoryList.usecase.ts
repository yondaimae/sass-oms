import {
    TenantPlanPurchaseHistoryListCommand,
    TenantPlanPurchaseHistoryListOrchestrator,
} from "@/server/tenant/applications/tenant-plan-purchase-history-list/tenantPlanPurchaseHistoryList.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// log แค่จำนวน ไม่ log ทุกแถว (ข้อมูลอยู่ใน TenantPlanPurchase อยู่แล้ว)
export class TenantPlanPurchaseHistoryListUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseHistoryListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanPurchaseHistoryListCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: tenant plan purchase history list', {
                traceId,
                action: 'TenantPlanPurchaseHistoryList',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result: {total: result.total},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan purchase history list failed', {
                traceId,
                action: 'TenantPlanPurchaseHistoryList',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan purchase history list failed', {
                traceId,
                action: 'TenantPlanPurchaseHistoryList',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
