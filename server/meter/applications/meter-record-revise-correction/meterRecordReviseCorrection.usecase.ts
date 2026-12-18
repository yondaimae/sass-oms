import {
    MeterRecordReviseCorrectionCommand,
    MeterRecordReviseCorrectionOrchestrator
} from "@/server/meter/applications/meter-record-revise-correction/meterRecordReviseCorrection.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {meterCorrectionAudit} from "@/server/meter/applications/meter-chain/meterCorrectionAudit";

export class MeterRecordReviseCorrectionUseCase {
    constructor(private readonly orchestrator: MeterRecordReviseCorrectionOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: MeterRecordReviseCorrectionCommand, traceId?: string, audit?: AuditContext) {
        try {
            const {corrections, ...result} = await this.orchestrator.execute(command);
            // BR-56 — ค่าเก่า/ใหม่ของแถวที่แก้ + แถวเดือนถัดไปที่เลื่อนตาม ดู docs/fix/meter/meter-reading-correction.md Rule E
            const {before, after} = meterCorrectionAudit(corrections);
            logAuditSuccess(this.logger, 'Audit log: meter record revise correction', {
                traceId,
                action: 'MeterRecordReviseCorrection',
                domain: ErrorDomain.METER,
                entityType: 'MeterRecord',
                entityId: command.previousSourceId,
                actorId: audit?.actorId ?? command.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before,
                after,
                input: command,
                result,
            });
            // billing รับแค่ sourceId/amount (contract เดิม)
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: meter record revise correction failed', {
                traceId,
                action: 'MeterRecordReviseCorrection',
                domain: ErrorDomain.METER,
                entityType: 'MeterRecord',
                entityId: command.previousSourceId,
                actorId: audit?.actorId ?? command.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: {sourceId: command.previousSourceId},
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Meter record revise correction failed', {
                traceId,
                action: 'MeterRecordReviseCorrection',
                error,
                replay: {input: command, domain: ErrorDomain.METER},
            });
            throw error;
        }
    }
}
