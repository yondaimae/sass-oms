import {hashEmailForLog} from "@/server/share/libs/crypto/logHash";
import {
    ProfileFindByEmailCommand,
    ProfileFindByEmailOrchestrator,
} from "@/server/users/applications/profile-find-by-email/profileFindByEmail.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class ProfileFindByEmailUseCase {
    constructor(
        private readonly orchestrator: ProfileFindByEmailOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: ProfileFindByEmailCommand, traceId?: string, audit?: AuditContext): Promise<{ id: string } | null> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: profile find by email', {
                traceId,
                action: 'ProfileFindByEmail',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {emailHash: hashEmailForLog(command.email)},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: profile find by email failed', {
                traceId,
                action: 'ProfileFindByEmail',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {emailHash: hashEmailForLog(command.email)},
                error,
            });
            logError(this.logger, 'Profile find by email failed', {
                traceId,
                action: 'ProfileFindByEmail',
                error,
                replay: {input: {emailHash: hashEmailForLog(command.email)}, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
