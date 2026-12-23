import {
    PackingListReadCommand,
    PackingListReadOrchestrator,
} from "@/server/order/applications/packing-list-read/packingListRead.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// B6 — read: สำเร็จ → debug ไม่ลง AuditLog · ล้มเหลว → AuditLog เสมอ · Rule H — log แค่คำสั่ง (workSpaceId) ไม่ log ผลลัพธ์ (ชื่อลูกค้า/หมายเหตุ)
export class PackingListReadUseCase {
    constructor(
        private readonly orchestrator: PackingListReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: PackingListReadCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: packing list read', {
                traceId,
                action: 'PackingListRead',
                domain: ErrorDomain.ORDER,
                entityType: 'Order',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: packing list read failed', {
                traceId,
                action: 'PackingListRead',
                domain: ErrorDomain.ORDER,
                entityType: 'Order',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Packing list read failed', {
                traceId,
                action: 'PackingListRead',
                error,
                replay: {input: command, domain: ErrorDomain.ORDER},
            });
            throw error;
        }
    }
}
