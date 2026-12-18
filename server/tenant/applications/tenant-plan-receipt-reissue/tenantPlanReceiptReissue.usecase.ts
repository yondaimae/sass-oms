import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {
    TenantPlanReceiptReissueCommand,
    TenantPlanReceiptReissueOrchestrator,
} from "@/server/tenant/applications/tenant-plan-receipt-reissue/tenantPlanReceiptReissue.orchestrator";

// mutation — AuditLog ว่าใครออกใบเสร็จใหม่ใบไหนแทนใบไหน (ไม่ log ชื่อ/ที่อยู่)
export class TenantPlanReceiptReissueUseCase {
    constructor(
        private readonly orchestrator: TenantPlanReceiptReissueOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanReceiptReissueCommand, traceId?: string, audit?: AuditContext): Promise<PlanReceipt> {
        const input = {purchaseId: command.purchaseId, actorId: command.actorId};
        try {
            const receipt = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: tenant plan receipt reissued', {
                traceId,
                action: 'TenantPlanReceiptReissue',
                domain: ErrorDomain.TENANT,
                entityType: 'PlanPurchaseReceipt',
                entityId: receipt.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                after: {receiptNo: receipt.receiptNo, replacesReceiptId: receipt.replacesReceiptId},
                input,
                result: {id: receipt.id, receiptNo: receipt.receiptNo},
                metadata: {receiptNo: receipt.receiptNo, purchaseId: receipt.purchaseId, tenantId: receipt.tenantId, orderNo: receipt.orderNo},
            });
            return receipt;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan receipt reissue failed', {
                traceId,
                action: 'TenantPlanReceiptReissue',
                domain: ErrorDomain.TENANT,
                entityType: 'PlanPurchaseReceipt',
                entityId: command.purchaseId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input,
                error,
            });
            logError(this.logger, 'Tenant plan receipt reissue failed', {
                traceId,
                action: 'TenantPlanReceiptReissue',
                error,
                replay: {input, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
