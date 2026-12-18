import {ProfileFindNamesByIdsOrchestrator} from "@/server/users/applications/profile-find-names-by-ids/profileFindNamesByIds.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface ProfileFindNamesByIdsCommand {
    ids: string[];
}

export class ProfileFindNamesByIdsUseCase {
    constructor(private readonly orchestrator: ProfileFindNamesByIdsOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: ProfileFindNamesByIdsCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command.ids);
            logReadSuccess(this.logger, 'Audit log: profile find names by ids', {
                traceId,
                action: 'ProfileFindNamesByIds',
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
            logAuditFail(this.logger, 'Audit log: profile find names by ids failed', {
                traceId,
                action: 'ProfileFindNamesByIds',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Profile find names by ids failed', {
                traceId,
                action: 'ProfileFindNamesByIds',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
