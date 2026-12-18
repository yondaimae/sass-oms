import {
    PermissionListCommand,
    PermissionListOrchestrator,
} from "@/server/users/applications/permission-list/permissionList.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class PermissionListUseCase {
    constructor(
        private readonly orchestrator: PermissionListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: PermissionListCommand, traceId?: string, audit?: AuditContext): Promise<string[]> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: permission list failed', {
                traceId,
                action: 'PermissionList',
                domain: ErrorDomain.USER,
                entityType: 'Permission',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Permission list failed', {
                traceId,
                action: 'PermissionList',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
