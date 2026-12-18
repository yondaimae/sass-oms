import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingConfigCreateOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigCreate.orchestrator";
import {BillingConfigCommand} from "@/server/billing/applications/dto/billingConfig.dto";

export class BillingConfigCreateUseCase {
    constructor(private readonly orchestrator: BillingConfigCreateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: BillingConfigCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: billing config create', {
                traceId,
                action: 'BillingConfigCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingConfig',
                entityId: result.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing config create failed', {
                traceId,
                action: 'BillingConfigCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingConfig',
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
            logError(this.logger, 'Billing config create failed', {
                traceId,
                action: 'BillingConfigCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
