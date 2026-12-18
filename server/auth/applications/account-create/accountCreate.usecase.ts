import {hashEmailForLog} from "@/server/share/libs/crypto/logHash";
import {AccountCreateCommand, AccountCreateOrchestrator} from "@/server/auth/applications/account-create/accountCreate.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class AccountCreateUseCase {
    constructor(
        private readonly orchestrator: AccountCreateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: AccountCreateCommand, traceId?: string, audit?: AuditContext): Promise<{ id: string }> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: account create (invite)', {
                traceId,
                action: 'AccountCreate',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: result.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {emailHash: hashEmailForLog(command.email)},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: account create (invite) failed', {
                traceId,
                action: 'AccountCreate',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {emailHash: hashEmailForLog(command.email)},
                error,
            });
            logError(this.logger, 'Account create (invite) failed', {
                traceId,
                action: 'AccountCreateUseCase.handle',
                error,
                replay: {input: {emailHash: hashEmailForLog(command.email)}, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
