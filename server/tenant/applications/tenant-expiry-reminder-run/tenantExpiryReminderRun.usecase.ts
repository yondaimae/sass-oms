import {
    TenantExpiryReminderRunOrchestrator,
    TenantExpiryReminderRunResult,
} from "@/server/tenant/applications/tenant-expiry-reminder-run/tenantExpiryReminderRun.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface TenantExpiryReminderRunCommand {
    now: Date;
}

// mutation (จองแถวกันซ้ำ + ส่งอีเมล) → 1 แถว AuditLog ต่อรอบ — log แค่จำนวน ไม่มีชื่อ/อีเมล
export class TenantExpiryReminderRunUseCase {
    constructor(
        private readonly orchestrator: TenantExpiryReminderRunOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantExpiryReminderRunCommand, traceId?: string, audit?: AuditContext): Promise<TenantExpiryReminderRunResult> {
        try {
            const result = await this.orchestrator.execute(command.now);
            logAuditSuccess(this.logger, 'Audit log: tenant expiry reminder run', {
                traceId,
                action: 'TenantExpiryReminderRun',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantExpiryReminder',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant expiry reminder run failed', {
                traceId,
                action: 'TenantExpiryReminderRun',
                domain: ErrorDomain.TENANT,
                entityType: 'TenantExpiryReminder',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                error,
            });
            logError(this.logger, 'Tenant expiry reminder run failed', {
                traceId,
                action: 'TenantExpiryReminderRun',
                error,
                replay: {input: {now: command.now.toISOString()}, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
