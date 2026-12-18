import {UserRemoveOrchestrator} from "@/server/users/applications/user-remove/userRemove.orchestrator";
import {UserRemoveCommand} from "@/server/users/applications/dto/userManagement.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class UserRemoveUseCase {
    constructor(
        private readonly orchestrator: UserRemoveOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: UserRemoveCommand, traceId?: string, audit?: AuditContext): Promise<void> {
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: user remove', {
                traceId,
                action: 'UserRemove',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                entityId: command.membershipId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                after: null,
                input: command,
                result: null,
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: user remove failed', {
                traceId,
                action: 'UserRemove',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                entityId: command.membershipId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'User remove failed', {
                traceId,
                action: 'UserRemoveUseCase.handle',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
