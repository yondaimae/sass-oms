import {
    InvoiceStaleDraftRecreateCommand,
    InvoiceStaleDraftRecreateOrchestrator,
} from "@/server/billing/applications/invoice-stale-draft-recreate/invoiceStaleDraftRecreate.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// mutation สำเร็จ → AuditLog, ล้มเหลว → AuditLog เสมอ — ประวัติของบิลที่แทนอยู่ใน BillingCycleEvent (INVOICE_CANCEL/REGENERATE, reason STALE_DRAFT)
export class InvoiceStaleDraftRecreateUseCase {
    constructor(
        private readonly orchestrator: InvoiceStaleDraftRecreateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: InvoiceStaleDraftRecreateCommand, actorId: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command, actorId);
            logAuditSuccess(this.logger, 'Audit log: invoice stale draft recreate', {
                traceId,
                action: 'InvoiceStaleDraftRecreate',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: invoice stale draft recreate failed', {
                traceId,
                action: 'InvoiceStaleDraftRecreate',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Invoice stale draft recreate failed', {
                traceId,
                action: 'InvoiceStaleDraftRecreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
