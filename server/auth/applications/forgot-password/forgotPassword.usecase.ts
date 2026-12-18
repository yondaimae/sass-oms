import {hashEmailForLog} from "@/server/share/libs/crypto/logHash";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {ResponseError} from "@/server/share/dto/share.dto";
import {ForgotPasswordOrchestrator} from "@/server/auth/applications/forgot-password/forgotPassword.orchestrator";
import {ForgotPasswordCommand} from "@/server/auth/applications/dto/forgotPassword.dto";

export class ForgotPasswordUseCase {
    constructor(
        private readonly orchestrator: ForgotPasswordOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    public async handle(command: ForgotPasswordCommand, traceId?: string, audit?: AuditContext): Promise<void | ResponseError> {
        // ห้าม PII ใน log — ยังไม่มี id ของบัญชีจึงใช้ hash ของอีเมล (docs/fix/logger/pii-in-logs.md)
        const emailHash = hashEmailForLog(command.email);
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: forgot password request successful', {
                traceId,
                action: 'ForgotPassword',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: emailHash,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: {emailHash},
                result: {emailHash},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: forgot password request failed', {
                traceId,
                action: 'ForgotPassword',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: emailHash,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: {emailHash},
                result: {created: false},
                error,
            });
            logError(this.logger, 'Forgot password request failed', {
                traceId,
                action: 'ForgotPasswordUseCase.handle',
                error,
                replay: {input: {emailHash}, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
