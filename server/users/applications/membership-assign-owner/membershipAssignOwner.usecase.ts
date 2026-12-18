import {
    MembershipAssignOwnerCommand,
    MembershipAssignOwnerOrchestrator,
} from "@/server/users/applications/membership-assign-owner/membershipAssignOwner.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class MembershipAssignOwnerUseCase {
    constructor(
        private readonly orchestrator: MembershipAssignOwnerOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: MembershipAssignOwnerCommand, traceId?: string, audit?: AuditContext): Promise<void> {
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: membership assign owner', {
                traceId,
                action: 'MembershipAssignOwner',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: membership assign owner failed', {
                traceId,
                action: 'MembershipAssignOwner',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Membership assign owner failed', {
                traceId,
                action: 'MembershipAssignOwner',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
