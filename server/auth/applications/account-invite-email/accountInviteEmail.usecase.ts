import {AccountInviteEmailCommand, AccountInviteEmailOrchestrator} from "@/server/auth/applications/account-invite-email/accountInviteEmail.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class AccountInviteEmailUseCase {
    constructor(
        private readonly orchestrator: AccountInviteEmailOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: AccountInviteEmailCommand, traceId?: string, audit?: AuditContext): Promise<void> {
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: account invite email sent', {
                traceId,
                action: 'AccountInviteEmail',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: command.userId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {userId: command.userId},
                result: null,
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: account invite email failed', {
                traceId,
                action: 'AccountInviteEmail',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: command.userId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {userId: command.userId},
                error,
            });
            logError(this.logger, 'Account invite email failed', {
                traceId,
                action: 'AccountInviteEmailUseCase.handle',
                error,
                replay: {input: {userId: command.userId}, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
