import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingCycleDetailOrchestrator
} from "@/server/billing/applications/billing-cycle-detail/billingCycleDetail.orchestrator";
import {DeleteIdCommand, ResponseError} from "@/server/share/dto/share.dto";
import {IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";

export class BillingCycleDetailUseCase {
    constructor(private readonly orchestrator: BillingCycleDetailOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, traceId?: string, audit?: AuditContext): Promise<IResponseBillingCycle | ResponseError> {
        try {
            return await this.orchestrator.execute(command, workSpaceId);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing cycle detail failed', {
                traceId,
                action: 'BillingCycleDetail',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingCycle',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Billing cycle detail failed', {
                traceId,
                action: 'BillingCycleDetail',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
