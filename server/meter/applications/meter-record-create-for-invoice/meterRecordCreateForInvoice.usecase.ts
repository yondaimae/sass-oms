import {
    MeterRecordCreateForInvoiceCommand,
    MeterRecordCreateForInvoiceOrchestrator
} from "@/server/meter/applications/meter-record-create-for-invoice/meterRecordCreateForInvoice.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class MeterRecordCreateForInvoiceUseCase {
    constructor(private readonly orchestrator: MeterRecordCreateForInvoiceOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: MeterRecordCreateForInvoiceCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: meter record create for invoice', {
                traceId,
                action: 'MeterRecordCreateForInvoice',
                domain: ErrorDomain.METER,
                entityType: 'MeterRecord',
                entityId: result.sourceId,
                actorId: audit?.actorId ?? command.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: meter record create for invoice failed', {
                traceId,
                action: 'MeterRecordCreateForInvoice',
                domain: ErrorDomain.METER,
                entityType: 'MeterRecord',
                entityId: undefined,
                actorId: audit?.actorId ?? command.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Meter record create for invoice failed', {
                traceId,
                action: 'MeterRecordCreateForInvoice',
                error,
                replay: {input: command, domain: ErrorDomain.METER},
            });
            throw error;
        }
    }
}
