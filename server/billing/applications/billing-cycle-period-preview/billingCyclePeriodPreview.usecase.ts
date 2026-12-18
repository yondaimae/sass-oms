import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingCyclePeriodPreviewOrchestrator
} from "@/server/billing/applications/billing-cycle-period-preview/billingCyclePeriodPreview.orchestrator";
import {
    BillingCyclePeriodPreviewCommand,
    IResponseBillingCyclePeriodPreview,
} from "@/server/billing/applications/dto/billingCycle.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class BillingCyclePeriodPreviewUseCase {
    constructor(private readonly orchestrator: BillingCyclePeriodPreviewOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: BillingCyclePeriodPreviewCommand, traceId?: string, audit?: AuditContext): Promise<IResponseBillingCyclePeriodPreview | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing cycle period preview failed', {
                traceId,
                action: 'BillingCyclePeriodPreview',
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
            logError(this.logger, 'Billing cycle period preview failed', {
                traceId,
                action: 'BillingCyclePeriodPreview',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
