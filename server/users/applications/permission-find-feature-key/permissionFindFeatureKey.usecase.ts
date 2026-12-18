import {
    PermissionFindFeatureKeyCommand,
    PermissionFindFeatureKeyOrchestrator,
} from "@/server/users/applications/permission-find-feature-key/permissionFindFeatureKey.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class PermissionFindFeatureKeyUseCase {
    constructor(
        private readonly orchestrator: PermissionFindFeatureKeyOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: PermissionFindFeatureKeyCommand, traceId?: string, audit?: AuditContext): Promise<string | null> {
        // hot path ของ authorization — สำเร็จ log ที่ระดับ debug (ไม่ลง AuditLog) ล้มเหลวยังลง AuditLog
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: permission find feature key', {
                traceId,
                action: 'PermissionFindFeatureKey',
                domain: ErrorDomain.USER,
                entityType: 'Permission',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: permission find feature key failed', {
                traceId,
                action: 'PermissionFindFeatureKey',
                domain: ErrorDomain.USER,
                entityType: 'Permission',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Permission find feature key failed', {
                traceId,
                action: 'PermissionFindFeatureKey',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
