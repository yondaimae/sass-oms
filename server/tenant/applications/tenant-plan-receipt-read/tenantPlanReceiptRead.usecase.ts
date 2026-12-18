import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError, logReadSuccess} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    TenantPlanReceiptReadCommand,
    TenantPlanReceiptReadOrchestrator,
    TenantPlanReceiptReadResult,
} from "@/server/tenant/applications/tenant-plan-receipt-read/tenantPlanReceiptRead.orchestrator";

// read — log แค่ id/เลขใบ ไม่ log ชื่อ/ที่อยู่ของผู้ขายหรือผู้ซื้อ
export class TenantPlanReceiptReadUseCase {
    constructor(
        private readonly orchestrator: TenantPlanReceiptReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanReceiptReadCommand, traceId?: string, audit?: AuditContext): Promise<TenantPlanReceiptReadResult> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: tenant plan receipt read', {
                traceId,
                action: 'TenantPlanReceiptRead',
                domain: ErrorDomain.TENANT,
                entityType: 'PlanPurchaseReceipt',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                entityId: result?.receipt?.id,
                result: {receiptNo: result?.receipt?.receiptNo, voided: Boolean(result?.receipt?.voidedAt)},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan receipt read failed', {
                traceId,
                action: 'TenantPlanReceiptRead',
                domain: ErrorDomain.TENANT,
                entityType: 'PlanPurchaseReceipt',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan receipt read failed', {
                traceId,
                action: 'TenantPlanReceiptRead',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
