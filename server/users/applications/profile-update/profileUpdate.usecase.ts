import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {ProfileUpdateOrchestrator} from "@/server/users/applications/profile-update/profileUpdate.orchestrator";
import {ProfileUpdateCommand} from "@/server/users/applications/dto/profile.dto";

export class ProfileUpdateUseCase {
    constructor(private readonly orchestrator: ProfileUpdateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: ProfileUpdateCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: profile update', {
                traceId,
                action: 'ProfileUpdate',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                entityId: command.profileId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: profile update failed', {
                traceId,
                action: 'ProfileUpdate',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                entityId: command.profileId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Profile update failed', {
                traceId,
                action: 'ProfileUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
