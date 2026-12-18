import {
    TenantPlanPurchaseRejectCommand,
    TenantPlanPurchaseRejectOrchestrator,
    TenantPlanPurchaseRejectResult,
} from "@/server/tenant/applications/tenant-plan-purchase-reject/tenantPlanPurchaseReject.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanPurchaseRejectUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseRejectOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanPurchaseRejectCommand, traceId?: string, audit?: AuditContext): Promise<TenantPlanPurchaseRejectResult> {
        try {
            const result = await this.orchestrator.execute(command);
            const {purchase, reason} = result;
            logAuditSuccess(this.logger, 'Audit log: tenant plan purchase rejected', {
                traceId,
                action: 'TenantPlanPurchaseReject',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: purchase.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: {status: 'PENDING'},
                after: {status: 'REJECTED', rejectReason: reason},
                input: command,
                result: {id: purchase.id},
                metadata: {
                    tenantId: purchase.tenantId,
                    tenantName: purchase.tenantName,
                    workSpaceId: purchase.workSpaceId,
                    workSpaceNames: purchase.workSpaceNames,
                    purchaseId: purchase.id,
                    planId: purchase.planId,
                    amount: purchase.amount,
                    decision: 'REJECTED',
                    rejectReason: reason,
                },
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan purchase reject failed', {
                traceId,
                action: 'TenantPlanPurchaseReject',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: command.purchaseId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan purchase reject failed', {
                traceId,
                action: 'TenantPlanPurchaseReject',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
