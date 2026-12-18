import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingCycleMarkPaidOrchestrator
} from "@/server/billing/applications/billing-cycle-mark-paid/billingCycleMarkPaid.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class BillingCycleMarkPaidUseCase {
    constructor(private readonly orchestrator: BillingCycleMarkPaidOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command, workSpaceId, actorId);
            logAuditSuccess(this.logger, 'Audit log: billing cycle mark paid', {
                traceId,
                action: 'BillingCycleMarkPaid',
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
            logAuditFail(this.logger, 'Audit log: billing cycle mark paid failed', {
                traceId,
                action: 'BillingCycleMarkPaid',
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
            logError(this.logger, 'Billing cycle mark paid failed', {
                traceId,
                action: 'BillingCycleMarkPaid',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
