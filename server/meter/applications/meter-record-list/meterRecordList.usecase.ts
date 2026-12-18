import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {IResponseListMeterRecord, RequestListMeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";
import {MeterRecordListOrchestrator} from "@/server/meter/applications/meter-record-list/meterRecordList.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

export class MeterRecordListUseCase {
    constructor(private readonly orchestrator: MeterRecordListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListMeterRecordCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListMeterRecord | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: meter record list failed', {
                traceId,
                action: 'MeterRecordList',
                domain: ErrorDomain.BILLING,
                entityType: 'MeterRecord',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: undefined,
                error,
            });
            logError(this.logger, 'Meter record list failed', {
                traceId,
                action: 'MeterRecordList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
