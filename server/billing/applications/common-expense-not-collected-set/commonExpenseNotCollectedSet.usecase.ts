import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    CommonExpenseNotCollectedSetOrchestrator
} from "@/server/billing/applications/common-expense-not-collected-set/commonExpenseNotCollectedSet.orchestrator";
import {CommonExpenseNotCollectedSetCommand} from "@/server/billing/applications/dto/commonExpense.dto";

export class CommonExpenseNotCollectedSetUseCase {
    constructor(private readonly orchestrator: CommonExpenseNotCollectedSetOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: CommonExpenseNotCollectedSetCommand, traceId?: string, audit?: AuditContext) {
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: common expense not-collected set', {
                traceId,
                action: 'CommonExpenseNotCollectedSet',
                domain: ErrorDomain.BILLING,
                entityType: 'CommonExpenseSetting',
                entityId: command.workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {notCollected: true},
                input: command,
                result: {notCollected: true},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: common expense not-collected set failed', {
                traceId,
                action: 'CommonExpenseNotCollectedSet',
                domain: ErrorDomain.BILLING,
                entityType: 'CommonExpenseSetting',
                entityId: command.workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Common expense not-collected set failed', {
                traceId,
                action: 'CommonExpenseNotCollectedSet',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error
        }
    }
}
