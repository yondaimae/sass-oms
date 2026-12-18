import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    CommonExpenseDeleteOrchestrator
} from "@/server/billing/applications/common-expense-delete/commonExpenseDelete.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class CommonExpenseDeleteUseCase {
    constructor(private readonly orchestrator: CommonExpenseDeleteOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command, workSpaceId);
            logAuditSuccess(this.logger, 'Audit log: common expense deleted', {
                traceId,
                action: 'CommonExpenseDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'CommonExpense',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: command,
                input: command,
                result: {id: id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: common expense deleted failed', {
                traceId,
                action: 'CommonExpenseDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'CommonExpense',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: undefined,
                error,
            });
            logError(this.logger, 'Common expense deleted failed', {
                traceId,
                action: 'CommonExpenseDelete',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error
        }
    }
}
