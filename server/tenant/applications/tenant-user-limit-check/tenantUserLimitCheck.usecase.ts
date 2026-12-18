import {
    TenantUserLimitCheckCommand,
    TenantUserLimitCheckOrchestrator,
    TenantUserLimitCheckResult,
} from "@/server/tenant/applications/tenant-user-limit-check/tenantUserLimitCheck.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantUserLimitCheckUseCase {
    constructor(
        private readonly orchestrator: TenantUserLimitCheckOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantUserLimitCheckCommand, traceId?: string, audit?: AuditContext): Promise<TenantUserLimitCheckResult> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: tenant user limit check', {
                traceId,
                action: 'TenantUserLimitCheck',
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
            logAuditFail(this.logger, 'Audit log: tenant user limit check failed', {
                traceId,
                action: 'TenantUserLimitCheck',
                domain: ErrorDomain.TENANT,
                entityType: 'Tenant',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant user limit check failed', {
                traceId,
                action: 'TenantUserLimitCheck',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
