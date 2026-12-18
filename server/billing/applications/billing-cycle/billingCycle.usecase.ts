import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {BillingCycleOrchestrator} from "@/server/billing/applications/billing-cycle/billingCycle.orchestrator";
import {
    IResponseBillingCyclePeriod,
    RequestListBillingCycleCommand
} from "@/server/billing/applications/dto/billingCycle.dto";

export class BillingCycleUseCase {
    constructor(
        private readonly orchestrator: BillingCycleOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: RequestListBillingCycleCommand, traceId?: string, audit?: AuditContext): Promise<IResponseBillingCyclePeriod> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing cycle period fetch failed', {
                traceId,
                action: 'BillingCyclePeriod',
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
            logError(this.logger, 'Billing cycle period fetch failed', {
                traceId,
                action: 'BillingCyclePeriod',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
