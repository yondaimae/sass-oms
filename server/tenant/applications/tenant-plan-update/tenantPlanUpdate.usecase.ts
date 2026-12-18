import {
    TenantPlanUpdateCommand,
    TenantPlanUpdateOrchestrator,
} from "@/server/tenant/applications/tenant-plan-update/tenantPlanUpdate.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantPlanUpdateUseCase {
    constructor(
        private readonly orchestrator: TenantPlanUpdateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantPlanUpdateCommand, traceId?: string, audit?: AuditContext): Promise<string> {
        try {
            const id = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: tenant plan update', {
                traceId,
                action: 'TenantPlanUpdate',
                domain: ErrorDomain.TENANT,
                entityType: 'Tenant',
                entityId: id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: command,
                input: command,
                result: {id},
            });
            return id;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant plan update failed', {
                traceId,
                action: 'TenantPlanUpdate',
                domain: ErrorDomain.TENANT,
                entityType: 'Tenant',
                entityId: command.tenantId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Tenant plan update failed', {
                traceId,
                action: 'TenantPlanUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
