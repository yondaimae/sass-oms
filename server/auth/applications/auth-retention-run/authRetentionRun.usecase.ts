import {
    AuthRetentionRunOrchestrator,
    AuthRetentionRunResult,
} from "@/server/auth/applications/auth-retention-run/authRetentionRun.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface AuthRetentionRunCommand {
    now: Date;
}

// mutation (ลบข้อมูลชั่วคราวของ auth) → 1 แถว AuditLog ต่อรอบ — log แค่จำนวนที่ลบ ดู docs/feature/logger/b6-data-retention.md
export class AuthRetentionRunUseCase {
    constructor(
        private readonly orchestrator: AuthRetentionRunOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: AuthRetentionRunCommand, traceId?: string, audit?: AuditContext): Promise<AuthRetentionRunResult> {
        try {
            const result = await this.orchestrator.execute(command.now);
            logAuditSuccess(this.logger, 'Audit log: auth retention run', {
                traceId,
                action: 'AuthRetentionRun',
                domain: ErrorDomain.AUTH,
                entityType: 'AuthAttempt',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: auth retention run failed', {
                traceId,
                action: 'AuthRetentionRun',
                domain: ErrorDomain.AUTH,
                entityType: 'AuthAttempt',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                error,
            });
            logError(this.logger, 'Auth retention run failed', {
                traceId,
                action: 'AuthRetentionRun',
                error,
                replay: {input: {now: command.now.toISOString()}, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
