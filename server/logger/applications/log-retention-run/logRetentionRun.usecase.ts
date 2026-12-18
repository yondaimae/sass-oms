import {
    LogRetentionRunOrchestrator,
    LogRetentionRunResult,
} from "@/server/logger/applications/log-retention-run/logRetentionRun.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface LogRetentionRunCommand {
    now: Date;
}

// mutation (ลบ log เก่า) → 1 แถว AuditLog ต่อรอบ — log แค่จำนวนที่ลบ ดู docs/feature/logger/b6-data-retention.md
export class LogRetentionRunUseCase {
    constructor(
        private readonly orchestrator: LogRetentionRunOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: LogRetentionRunCommand, traceId?: string, audit?: AuditContext): Promise<LogRetentionRunResult> {
        try {
            const result = await this.orchestrator.execute(command.now);
            logAuditSuccess(this.logger, 'Audit log: log retention run', {
                traceId,
                action: 'LogRetentionRun',
                domain: ErrorDomain.LOGGER,
                entityType: 'AuditLog',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: log retention run failed', {
                traceId,
                action: 'LogRetentionRun',
                domain: ErrorDomain.LOGGER,
                entityType: 'AuditLog',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                error,
            });
            logError(this.logger, 'Log retention run failed', {
                traceId,
                action: 'LogRetentionRun',
                error,
                replay: {input: {now: command.now.toISOString()}, domain: ErrorDomain.LOGGER},
            });
            throw error;
        }
    }
}
