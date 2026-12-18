import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingCyclePublishOrchestrator
} from "@/server/billing/applications/billing-cycle-publish/billingCyclePublish.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class BillingCyclePublishUseCase {
    constructor(private readonly orchestrator: BillingCyclePublishOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command, workSpaceId, actorId);
            logAuditSuccess(this.logger, 'Audit log: billing cycle publish', {
                traceId,
                action: 'BillingCyclePublish',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingCycle',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing cycle publish failed', {
                traceId,
                action: 'BillingCyclePublish',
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
            logError(this.logger, 'Billing cycle publish failed', {
                traceId,
                action: 'BillingCyclePublish',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
