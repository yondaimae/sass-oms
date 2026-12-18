import {
    TenantRoomLimitCheckCommand,
    TenantRoomLimitCheckOrchestrator,
    TenantRoomLimitCheckResult,
} from "@/server/tenant/applications/tenant-room-limit-check/tenantRoomLimitCheck.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantRoomLimitCheckUseCase {
    constructor(
        private readonly orchestrator: TenantRoomLimitCheckOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantRoomLimitCheckCommand, traceId?: string, audit?: AuditContext): Promise<TenantRoomLimitCheckResult> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: tenant room limit check', {
                traceId,
                action: 'TenantRoomLimitCheck',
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
            logAuditFail(this.logger, 'Audit log: tenant room limit check failed', {
                traceId,
                action: 'TenantRoomLimitCheck',
                domain: ErrorDomain.TENANT,
                entityType: 'Tenant',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant room limit check failed', {
                traceId,
                action: 'TenantRoomLimitCheck',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
