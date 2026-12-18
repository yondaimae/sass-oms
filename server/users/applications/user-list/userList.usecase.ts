import {UserListCommand, UserListOrchestrator} from "@/server/users/applications/user-list/userList.orchestrator";
import {MembershipWithProfile} from "@/server/users/domain/repositories/memberShip.repository";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class UserListUseCase {
    constructor(
        private readonly orchestrator: UserListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: UserListCommand, traceId?: string, audit?: AuditContext): Promise<MembershipWithProfile[]> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: user list', {
                traceId,
                action: 'UserList',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result: {count: result.length},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: user list failed', {
                traceId,
                action: 'UserList',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'User list failed', {
                traceId,
                action: 'UserListUseCase.handle',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
