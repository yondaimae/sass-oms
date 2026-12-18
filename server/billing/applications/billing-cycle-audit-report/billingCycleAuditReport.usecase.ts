import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingCycleAuditReportOrchestrator
} from "@/server/billing/applications/billing-cycle-audit-report/billingCycleAuditReport.orchestrator";
import {
    BillingCycleAuditReportCommand,
    IResponseBillingCycleAuditReport
} from "@/server/billing/applications/dto/billingCycleAuditReport.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class BillingCycleAuditReportUseCase {
    constructor(
        private readonly orchestrator: BillingCycleAuditReportOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: BillingCycleAuditReportCommand, traceId?: string, audit?: AuditContext): Promise<IResponseBillingCycleAuditReport | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing cycle audit report failed', {
                traceId,
                action: 'BillingCycleAuditReport',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingCycleEvent',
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
            logError(this.logger, 'Billing cycle audit report failed', {
                traceId,
                action: 'BillingCycleAuditReport',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
