import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingConfigReadOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigRead.orchestrator";
import {InvoiceOrientationType} from "@/server/billing/domain/entities/billingConfig.entity";

export class BillingConfigReadUseCase {
    constructor(private readonly orchestrator: BillingConfigReadOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: string, traceId?: string, audit?: AuditContext): Promise<{
        cutOffDay: number;
        invoiceOrientation: InvoiceOrientationType;
    }> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: billing config read', {
                traceId,
                action: 'BillingConfigRead',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingConfig',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing config read failed', {
                traceId,
                action: 'BillingConfigRead',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingConfig',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Billing config read failed', {
                traceId,
                action: 'BillingConfigRead',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
