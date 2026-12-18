import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    IResponseListCommonExpense,
    RequestListCommonExpenseCommand
} from "@/server/billing/applications/dto/commonExpense.dto";
import {
    CommonExpenseListOrchestrator
} from "@/server/billing/applications/common-expense-list/commonExpenseList.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

export class CommonExpenseListUseCase {
    constructor(private readonly orchestrator: CommonExpenseListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListCommonExpenseCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListCommonExpense | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: common expense list failed', {
                traceId,
                action: 'CommonExpenseList',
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
            logError(this.logger, 'Common expense list failed', {
                traceId,
                action: 'CommonExpenseList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error
        }
    }
}
