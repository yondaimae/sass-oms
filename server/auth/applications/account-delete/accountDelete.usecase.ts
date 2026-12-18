import {AccountDeleteCommand, AccountDeleteOrchestrator} from "@/server/auth/applications/account-delete/accountDelete.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class AccountDeleteUseCase {
    constructor(
        private readonly orchestrator: AccountDeleteOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: AccountDeleteCommand, traceId?: string, audit?: AuditContext): Promise<void> {
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: account delete (rollback)', {
                traceId,
                action: 'AccountDelete',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result: null,
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: account delete (rollback) failed', {
                traceId,
                action: 'AccountDelete',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Account delete (rollback) failed', {
                traceId,
                action: 'AccountDeleteUseCase.handle',
                error,
                replay: {input: command, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
