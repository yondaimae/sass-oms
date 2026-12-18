import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError, logReadSuccess} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {
    TenantPlanReceiptAdminListCommand,
    TenantPlanReceiptAdminListOrchestrator,
} from "@/server/tenant/applications/tenant-plan-receipt-admin-list/tenantPlanReceiptAdminList.orchestrator";

// read — log แค่ id/เลขใบ ไม่ log ชื่อ/ที่อยู่ของผู้ขายหรือผู้ซื้อ
export class TenantPlanReceiptAdminListUseCase {
    constructor(
        private readonly orchestrator: TenantPlanReceiptAdminListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanReceiptAdminListCommand, traceId?: string, audit?: AuditContext): Promise<{ receipts: PlanReceipt[] }> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: tenant plan receipt admin list', {
                traceId,
                action: 'TenantPlanReceiptAdminList',
                domain: ErrorDomain.TENANT,
                entityType: 'PlanPurchaseReceipt',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                entityId: command.purchaseId,
                result: {count: result?.receipts?.length ?? 0},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan receipt admin list failed', {
                traceId,
                action: 'TenantPlanReceiptAdminList',
                domain: ErrorDomain.TENANT,
                entityType: 'PlanPurchaseReceipt',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan receipt admin list failed', {
                traceId,
                action: 'TenantPlanReceiptAdminList',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
