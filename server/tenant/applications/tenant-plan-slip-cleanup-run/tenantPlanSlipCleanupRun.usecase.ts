import {
    TenantPlanSlipCleanupRunOrchestrator,
    TenantPlanSlipCleanupRunResult,
} from "@/server/tenant/applications/tenant-plan-slip-cleanup-run/tenantPlanSlipCleanupRun.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface TenantPlanSlipCleanupRunCommand {
    now: Date;
}

// mutation (ลบสลิปค่าแผนที่ไม่ได้แนบ) → 1 แถว AuditLog ต่อรอบ — log แค่จำนวน ดู docs/fix/security/slip-upload-abuse.md
export class TenantPlanSlipCleanupRunUseCase {
    constructor(
        private readonly orchestrator: TenantPlanSlipCleanupRunOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanSlipCleanupRunCommand, traceId?: string, audit?: AuditContext): Promise<TenantPlanSlipCleanupRunResult> {
        try {
            const result = await this.orchestrator.execute(command.now);
            logAuditSuccess(this.logger, 'Audit log: plan slip cleanup run', {
                traceId,
                action: 'TenantPlanSlipCleanupRun',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: plan slip cleanup run failed', {
                traceId,
                action: 'TenantPlanSlipCleanupRun',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantPlanPurchase',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                error,
            });
            logError(this.logger, 'Plan slip cleanup run failed', {
                traceId,
                action: 'TenantPlanSlipCleanupRun',
                error,
                replay: {input: {now: command.now.toISOString()}, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
