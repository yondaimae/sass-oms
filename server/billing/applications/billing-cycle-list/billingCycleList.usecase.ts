import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingCycleListOrchestrator
} from "@/server/billing/applications/billing-cycle-list/billingCycleList.orchestrator";
import {
    IResponseListBillingCycle,
    RequestListBillingCycleCommand
} from "@/server/billing/applications/dto/billingCycle.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class BillingCycleListUseCase {
    constructor(private readonly orchestrator: BillingCycleListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListBillingCycleCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListBillingCycle | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing cycle list failed', {
                traceId,
                action: 'BillingCycleList',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingCycle',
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
            logError(this.logger, 'Billing cycle list failed', {
                traceId,
                action: 'BillingCycleList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
