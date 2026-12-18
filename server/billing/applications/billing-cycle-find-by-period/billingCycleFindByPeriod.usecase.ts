import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingCycleFindByPeriodOrchestrator
} from "@/server/billing/applications/billing-cycle-find-by-period/billingCycleFindByPeriod.orchestrator";
import {BillingCycleFindByPeriodCommand, IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class BillingCycleFindByPeriodUseCase {
    constructor(private readonly orchestrator: BillingCycleFindByPeriodOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: BillingCycleFindByPeriodCommand, traceId?: string, audit?: AuditContext): Promise<IResponseBillingCycle | null | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing cycle find by period failed', {
                traceId,
                action: 'BillingCycleFindByPeriod',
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
            logError(this.logger, 'Billing cycle find by period failed', {
                traceId,
                action: 'BillingCycleFindByPeriod',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
