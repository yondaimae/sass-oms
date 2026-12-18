import {
    TenantExpiryCheckCommand,
    TenantExpiryCheckOrchestrator,
    TenantExpiryCheckResult,
} from "@/server/tenant/applications/tenant-expiry-check/tenantExpiryCheck.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantExpiryCheckUseCase {
    constructor(
        private readonly orchestrator: TenantExpiryCheckOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantExpiryCheckCommand, traceId?: string, audit?: AuditContext): Promise<TenantExpiryCheckResult> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: tenant expiry check', {
                traceId,
                action: 'TenantExpiryCheck',
                domain: ErrorDomain.TENANT,
                entityType: 'Tenant',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant expiry check failed', {
                traceId,
                action: 'TenantExpiryCheck',
                domain: ErrorDomain.TENANT,
                entityType: 'Tenant',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant expiry check failed', {
                traceId,
                action: 'TenantExpiryCheck',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
