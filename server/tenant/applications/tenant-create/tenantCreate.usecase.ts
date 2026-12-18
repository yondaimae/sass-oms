import {
    TenantCreateCommand,
    TenantCreateOrchestrator,
} from "@/server/tenant/applications/tenant-create/tenantCreate.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantCreateUseCase {
    constructor(
        private readonly orchestrator: TenantCreateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantCreateCommand, traceId?: string, audit?: AuditContext): Promise<{ id: string } | null> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: tenant create', {
                traceId,
                action: 'TenantCreate',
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
            logAuditFail(this.logger, 'Audit log: tenant create failed', {
                traceId,
                action: 'TenantCreate',
                domain: ErrorDomain.TENANT,
                entityType: 'Tenant',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant create failed', {
                traceId,
                action: 'TenantCreate',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
