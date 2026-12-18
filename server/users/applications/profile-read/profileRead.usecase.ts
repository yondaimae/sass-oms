import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {ProfileReadOrchestrator} from "@/server/users/applications/profile-read/profileRead.orchestrator";
import {ProfileIdCommand} from "@/server/users/applications/dto/profile.dto";
import {ProfileProps} from "@/server/users/domain/entities/profile.entity";
import {ResponseError} from "@/server/share/dto/share.dto";

export class ProfileReadUseCase {
    constructor(private readonly orchestrator: ProfileReadOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: ProfileIdCommand, traceId?: string, audit?: AuditContext): Promise<ProfileProps | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: profile read failed', {
                traceId,
                action: 'ProfileRead',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Profile read failed', {
                traceId,
                action: 'ProfileRead',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
