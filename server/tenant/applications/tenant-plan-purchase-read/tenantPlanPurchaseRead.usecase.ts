import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError, logReadSuccess} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    TenantPlanPurchaseReadCommand,
    TenantPlanPurchaseReadOrchestrator,
    TenantPlanPurchaseReadResult,
} from "@/server/tenant/applications/tenant-plan-purchase-read/tenantPlanPurchaseRead.orchestrator";

// read — log แค่ id/สถานะ ไม่ log ช่องทางชำระ (เลขบัญชี/พร้อมเพย์) docs/feature/launch/phase1-sales-launch.md § 3
export class TenantPlanPurchaseReadUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanPurchaseReadCommand, traceId?: string, audit?: AuditContext): Promise<TenantPlanPurchaseReadResult> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: tenant plan order read', {
                traceId,
                action: 'TenantPlanPurchaseRead',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                entityId: command.purchaseId,
                result: {status: result.order?.status, paymentChannelConfigured: Boolean(result.paymentChannel)},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan order read failed', {
                traceId,
                action: 'TenantPlanPurchaseRead',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan order read failed', {
                traceId,
                action: 'TenantPlanPurchaseRead',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
