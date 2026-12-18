import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {CommonExpenseCommand} from "@/server/billing/applications/dto/commonExpense.dto";
import {
    CommonExpenseUpdateOrchestrator
} from "@/server/billing/applications/common-expense-update/commonExpenseUpdate.orchestrator";

export class CommonExpenseUpdateUseCase {
    constructor(private readonly orchestrator: CommonExpenseUpdateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: CommonExpenseCommand, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: common expense update', {
                traceId,
                action: 'CommonExpenseUpdate',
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
            logAuditFail(this.logger, 'Audit log: common expense update failed', {
                traceId,
                action: 'CommonExpenseUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'CommonExpense',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                error,
            });
            logError(this.logger, 'Common expense update failed', {
                traceId,
                action: 'CommonExpenseUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error
        }
    }
}
