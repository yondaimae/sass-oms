import {UserRoleChangeOrchestrator} from "@/server/users/applications/user-role-change/userRoleChange.orchestrator";
import {UserRoleChangeCommand} from "@/server/users/applications/dto/userManagement.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class UserRoleChangeUseCase {
    constructor(
        private readonly orchestrator: UserRoleChangeOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: UserRoleChangeCommand, traceId?: string, audit?: AuditContext): Promise<void> {
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: user role change', {
                traceId,
                action: 'UserRoleChange',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                entityId: command.membershipId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                after: {roleId: command.roleId},
                input: command,
                result: null,
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: user role change failed', {
                traceId,
                action: 'UserRoleChange',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                entityId: command.membershipId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'User role change failed', {
                traceId,
                action: 'UserRoleChangeUseCase.handle',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
