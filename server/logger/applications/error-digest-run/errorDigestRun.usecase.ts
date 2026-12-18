import {
    ErrorDigestRunOrchestrator,
    ErrorDigestRunResult,
} from "@/server/logger/applications/error-digest-run/errorDigestRun.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface ErrorDigestRunCommand {
    now: Date;
}

// ส่งอีเมล (side effect) → 1 แถว AuditLog ต่อรอบ — log แค่จำนวน ดู docs/feature/logger/error-digest-email.md
export class ErrorDigestRunUseCase {
    constructor(
        private readonly orchestrator: ErrorDigestRunOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: ErrorDigestRunCommand, traceId?: string, audit?: AuditContext): Promise<ErrorDigestRunResult> {
        try {
            const result = await this.orchestrator.execute(command.now);
            logAuditSuccess(this.logger, 'Audit log: error digest run', {
                traceId,
                action: 'ErrorDigestRun',
                domain: ErrorDomain.LOGGER,
                entityType: 'ErrorLog',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: error digest run failed', {
                traceId,
                action: 'ErrorDigestRun',
                domain: ErrorDomain.LOGGER,
                entityType: 'ErrorLog',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {now: command.now.toISOString()},
                error,
            });
            logError(this.logger, 'Error digest run failed', {
                traceId,
                action: 'ErrorDigestRun',
                error,
                replay: {input: {now: command.now.toISOString()}, domain: ErrorDomain.LOGGER},
            });
            throw error;
        }
    }
}
