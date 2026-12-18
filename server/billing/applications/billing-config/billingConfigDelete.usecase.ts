import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingConfigDeleteOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigDelete.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class BillingConfigDeleteUseCase {
    constructor(private readonly orchestrator: BillingConfigDeleteOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command, workSpaceId);
            logAuditSuccess(this.logger, 'Audit log: billing config delete', {
                traceId,
                action: 'BillingConfigDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingConfig',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: {id: result.id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing config delete failed', {
                traceId,
                action: 'BillingConfigDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingConfig',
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
            logError(this.logger, 'Billing config delete failed', {
                traceId,
                action: 'BillingConfigDelete',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
