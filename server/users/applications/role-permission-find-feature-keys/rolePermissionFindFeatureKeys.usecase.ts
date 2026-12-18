import {
    RolePermissionFindFeatureKeysCommand,
    RolePermissionFindFeatureKeysOrchestrator,
} from "@/server/users/applications/role-permission-find-feature-keys/rolePermissionFindFeatureKeys.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class RolePermissionFindFeatureKeysUseCase {
    constructor(
        private readonly orchestrator: RolePermissionFindFeatureKeysOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: RolePermissionFindFeatureKeysCommand, traceId?: string, audit?: AuditContext): Promise<string[]> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: role permission find feature keys failed', {
                traceId,
                action: 'RolePermissionFindFeatureKeys',
                domain: ErrorDomain.USER,
                entityType: 'Permission',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Role permission find feature keys failed', {
                traceId,
                action: 'RolePermissionFindFeatureKeys',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
