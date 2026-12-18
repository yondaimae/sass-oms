import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    MeterRecordCreateOrchestrator
} from "@/server/meter/applications/meter-record-create/meterRecordCreate.orchestrator";
import {MeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {IUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/unit-of-work.factory.interface";
import {ITransactionClient} from "@/server/share/libs/prisma";
import {meterCorrectionAudit} from "@/server/meter/applications/meter-chain/meterCorrectionAudit";

export class MeterRecordCreateUseCase {
    constructor(
        private readonly unitOfWorkFactory: IUnitOfWorkFactory,
        // แถวเดือนนี้ + แถวที่ปิด + แถวเดือนถัดไปที่เลื่อนเลขครั้งก่อน ต้องเป็น transaction เดียว ดู docs/fix/meter/meter-reading-correction.md
        private readonly orchestratorFactory: (tx: ITransactionClient) => MeterRecordCreateOrchestrator,
        private readonly logger: ILogger,
    ) {
    }

    async handle(commands: MeterRecordCommand[], workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext) {
        try {
            const corrections = await this.unitOfWorkFactory.create().runInTransaction(
                (tx) => this.orchestratorFactory(tx).execute(commands, workSpaceId, actorId),
            );
            // BR-56 — ค่าเก่า/ใหม่ของทุกแถวที่ถูกแทนที่ (รวมที่เลื่อนตาม) ไม่ใช่ before: null
            const {before, after} = meterCorrectionAudit(corrections);
            logAuditSuccess(this.logger, 'Audit log: meter record create', {
                traceId,
                action: 'MeterRecordCreate',
                domain: ErrorDomain.METER,
                entityType: 'MeterRecord',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before,
                after,
                input: commands,
                result: {count: commands.length, corrected: corrections.length},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: meter record create failed', {
                traceId,
                action: 'MeterRecordCreate',
                domain: ErrorDomain.METER,
                entityType: 'MeterRecord',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: commands,
                result: commands,
                error,
            });
            logError(this.logger, 'Meter record create failed', {
                traceId,
                action: 'MeterRecordCreate',
                error,
                replay: {input: commands, domain: ErrorDomain.METER},
            });
            throw error;
        }
    }
}
