import {
    RolePermissionCheckCommand,
    RolePermissionCheckOrchestrator,
} from "@/server/users/applications/role-permission-check/rolePermissionCheck.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class RolePermissionCheckUseCase {
    constructor(
        private readonly orchestrator: RolePermissionCheckOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: RolePermissionCheckCommand, traceId?: string, audit?: AuditContext): Promise<boolean> {
        // hot path ของ authorization — สำเร็จ log ที่ระดับ debug (ไม่ลง AuditLog) ล้มเหลวยังลง AuditLog
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: role permission check', {
                traceId,
                action: 'RolePermissionCheck',
                domain: ErrorDomain.USER,
                entityType: 'RolePermission',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: role permission check failed', {
                traceId,
                action: 'RolePermissionCheck',
                domain: ErrorDomain.USER,
                entityType: 'RolePermission',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Role permission check failed', {
                traceId,
                action: 'RolePermissionCheck',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
