import {
    WorkSpaceFindNameCommand,
    WorkSpaceFindNameOrchestrator,
} from "@/server/tenant/applications/workspace-find-name/workSpaceFindName.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// read สำเร็จ → debug ไม่ลง AuditLog, ล้มเหลว → AuditLog เสมอ (ชื่อหอพักไม่ใช่ PII แต่ไม่ log ผลอยู่ดี)
export class WorkSpaceFindNameUseCase {
    constructor(
        private readonly orchestrator: WorkSpaceFindNameOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: WorkSpaceFindNameCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: work space find name', {
                traceId,
                action: 'WorkSpaceFindName',
                domain: ErrorDomain.TENANT,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: work space find name failed', {
                traceId,
                action: 'WorkSpaceFindName',
                domain: ErrorDomain.TENANT,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Work space find name failed', {
                traceId,
                action: 'WorkSpaceFindName',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
