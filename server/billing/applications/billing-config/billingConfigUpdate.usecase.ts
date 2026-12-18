import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingConfigUpdateOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigUpdate.orchestrator";
import {BillingConfigCommand} from "@/server/billing/applications/dto/billingConfig.dto";

export class BillingConfigUpdateUseCase {
    constructor(private readonly orchestrator: BillingConfigUpdateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: BillingConfigCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: billing config update', {
                traceId,
                action: 'BillingConfigUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingConfig',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing config update failed', {
                traceId,
                action: 'BillingConfigUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingConfig',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Billing config update failed', {
                traceId,
                action: 'BillingConfigUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
