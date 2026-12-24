import {
    ProductionRangeReadCommand,
    ProductionRangeReadOrchestrator,
} from "@/server/order/applications/production-range-read/productionRangeRead.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// B8 — read สำเร็จ → debug ไม่ลง AuditLog, ล้มเหลว → AuditLog เสมอ · R6 log แค่คำสั่ง (workSpaceId/from/to) ไม่ log ผลลัพธ์
export class ProductionRangeReadUseCase {
    constructor(
        private readonly orchestrator: ProductionRangeReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: ProductionRangeReadCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: production range read', {
                traceId,
                action: 'ProductionRangeRead',
                domain: ErrorDomain.ORDER,
                entityType: 'Order',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: production range read failed', {
                traceId,
                action: 'ProductionRangeRead',
                domain: ErrorDomain.ORDER,
                entityType: 'Order',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Production range read failed', {
                traceId,
                action: 'ProductionRangeRead',
                error,
                replay: {input: command, domain: ErrorDomain.ORDER},
            });
            throw error;
        }
    }
}
