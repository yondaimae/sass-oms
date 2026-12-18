import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {
    TenantPlanReceiptVoidCommand,
    TenantPlanReceiptVoidOrchestrator,
} from "@/server/tenant/applications/tenant-plan-receipt-void/tenantPlanReceiptVoid.orchestrator";

// mutation — AuditLog ว่าใคร void ใบไหนเมื่อไร (เหตุผลอยู่บนแถวใบเสร็จ — ไม่ log ข้อความอิสระที่อาจมีชื่อคน)
export class TenantPlanReceiptVoidUseCase {
    constructor(
        private readonly orchestrator: TenantPlanReceiptVoidOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanReceiptVoidCommand, traceId?: string, audit?: AuditContext): Promise<PlanReceipt> {
        const input = {receiptId: command.receiptId, actorId: command.actorId, reasonLength: command.reason.trim().length};
        try {
            const receipt = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: tenant plan receipt voided', {
                traceId,
                action: 'TenantPlanReceiptVoid',
                domain: ErrorDomain.TENANT,
                entityType: 'PlanPurchaseReceipt',
                entityId: receipt.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: {voided: false},
                after: {voided: true, voidedAt: receipt.voidedAt},
                input,
                result: {id: receipt.id, receiptNo: receipt.receiptNo},
                metadata: {receiptNo: receipt.receiptNo, purchaseId: receipt.purchaseId, tenantId: receipt.tenantId, orderNo: receipt.orderNo},
            });
            return receipt;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan receipt void failed', {
                traceId,
                action: 'TenantPlanReceiptVoid',
                domain: ErrorDomain.TENANT,
                entityType: 'PlanPurchaseReceipt',
                entityId: command.receiptId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input,
                error,
            });
            logError(this.logger, 'Tenant plan receipt void failed', {
                traceId,
                action: 'TenantPlanReceiptVoid',
                error,
                replay: {input, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
