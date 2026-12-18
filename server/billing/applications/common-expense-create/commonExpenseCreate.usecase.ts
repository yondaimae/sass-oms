import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    CommonExpenseCreateOrchestrator
} from "@/server/billing/applications/common-expense-create/commonExpenseCreate.orchestrator";
import {CommonExpenseCommand} from "@/server/billing/applications/dto/commonExpense.dto";

export class CommonExpenseCreateUseCase {
    constructor(private readonly orchestrator: CommonExpenseCreateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: CommonExpenseCommand, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: common expense create', {
                traceId,
                action: 'CommonExpenseCreate',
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
            logAuditFail(this.logger, 'Audit log: common expense create failed', {
                traceId,
                action: 'CommonExpenseCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'CommonExpense',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Common expense Create failed', {
                traceId,
                action: 'CommonExpenseCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error
        }
    }
}
