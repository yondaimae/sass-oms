import {
    TenantPlanPurchaseSlipReadCommand,
    TenantPlanPurchaseSlipReadOrchestrator,
} from "@/server/tenant/applications/tenant-plan-purchase-slip-read/tenantPlanPurchaseSlipRead.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// ไม่ log signed URL — เปิดไฟล์สลิปได้จริงจนกว่าจะหมดอายุ บันทึกแค่ว่าใครเปิดสลิปรายการไหน
export class TenantPlanPurchaseSlipReadUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseSlipReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanPurchaseSlipReadCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: tenant plan purchase slip read', {
                traceId,
                action: 'TenantPlanPurchaseSlipRead',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: command.purchaseId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result: {purchaseId: command.purchaseId},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan purchase slip read failed', {
                traceId,
                action: 'TenantPlanPurchaseSlipRead',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: command.purchaseId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan purchase slip read failed', {
                traceId,
                action: 'TenantPlanPurchaseSlipRead',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
