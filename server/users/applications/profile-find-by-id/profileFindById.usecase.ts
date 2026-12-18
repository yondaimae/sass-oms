import {
    ProfileFindByIdCommand,
    ProfileFindByIdOrchestrator,
} from "@/server/users/applications/profile-find-by-id/profileFindById.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class ProfileFindByIdUseCase {
    constructor(
        private readonly orchestrator: ProfileFindByIdOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: ProfileFindByIdCommand, traceId?: string, audit?: AuditContext): Promise<{ id: string } | null> {
        // hot path ของ authorization — สำเร็จ log ที่ระดับ debug (ไม่ลง AuditLog) ล้มเหลวยังลง AuditLog
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: profile find by id', {
                traceId,
                action: 'ProfileFindById',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: profile find by id failed', {
                traceId,
                action: 'ProfileFindById',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Profile find by id failed', {
                traceId,
                action: 'ProfileFindById',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
