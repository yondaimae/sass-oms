import {
    TenantPlanPurchaseSlipAttachCommand,
    TenantPlanPurchaseSlipAttachOrchestrator,
} from "@/server/tenant/applications/tenant-plan-purchase-slip-attach/tenantPlanPurchaseSlipAttach.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanPurchaseSlipAttachUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseSlipAttachOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanPurchaseSlipAttachCommand, traceId?: string, audit?: AuditContext): Promise<{ id: string; tenantId: string; orderNo: string }> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: tenant plan order slip attached', {
                traceId,
                action: 'TenantPlanPurchaseSlipAttach',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: result.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: {status: 'AWAITING_PAYMENT'},
                after: {status: 'PENDING', orderNo: result.orderNo},
                input: command,
                result,
                metadata: {tenantId: result.tenantId, workSpaceId: command.workSpaceId},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan order slip attach failed', {
                traceId,
                action: 'TenantPlanPurchaseSlipAttach',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: command.purchaseId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                metadata: {workSpaceId: command.workSpaceId},
                error,
            });
            logError(this.logger, 'Tenant plan order slip attach failed', {
                traceId,
                action: 'TenantPlanPurchaseSlipAttach',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
