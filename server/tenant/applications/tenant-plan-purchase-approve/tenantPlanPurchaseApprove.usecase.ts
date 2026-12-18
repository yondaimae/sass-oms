import {
    TenantPlanPurchaseApproveCommand,
    TenantPlanPurchaseApproveOrchestrator,
    TenantPlanPurchaseApproveResult,
} from "@/server/tenant/applications/tenant-plan-purchase-approve/tenantPlanPurchaseApprove.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanPurchaseApproveUseCase {
    constructor(
        private readonly orchestrator: TenantPlanPurchaseApproveOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanPurchaseApproveCommand, traceId?: string, audit?: AuditContext): Promise<TenantPlanPurchaseApproveResult> {
        try {
            const result = await this.orchestrator.execute(command);
            const {purchase, currentPeriodEnd, receiptNo} = result;
            logAuditSuccess(this.logger, 'Audit log: tenant plan purchase approved', {
                traceId,
                action: 'TenantPlanPurchaseApprove',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: purchase.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: {status: 'PENDING'},
                after: {status: 'APPROVED', currentPeriodEnd, receiptNo},
                input: command,
                result: {id: purchase.id, currentPeriodEnd, receiptNo},
                // admin ไม่มี workspace ของตัวเอง (AuditLog ไม่มีคอลัมน์ workSpaceId) จึงเก็บ tenant + workspace ไว้ใน metadata
                metadata: {
                    tenantId: purchase.tenantId,
                    tenantName: purchase.tenantName,
                    workSpaceId: purchase.workSpaceId,
                    workSpaceNames: purchase.workSpaceNames,
                    purchaseId: purchase.id,
                    planId: purchase.planId,
                    amount: purchase.amount,
                    decision: 'APPROVED',
                    receiptNo,
                },
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan purchase approve failed', {
                traceId,
                action: 'TenantPlanPurchaseApprove',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                entityId: command.purchaseId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant plan purchase approve failed', {
                traceId,
                action: 'TenantPlanPurchaseApprove',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
