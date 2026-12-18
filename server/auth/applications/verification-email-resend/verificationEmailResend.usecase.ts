import {hashEmailForLog} from "@/server/share/libs/crypto/logHash";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {ResponseError} from "@/server/share/dto/share.dto";
import {
    VerificationEmailResendCommand,
    VerificationEmailResendOrchestrator,
} from "@/server/auth/applications/verification-email-resend/verificationEmailResend.orchestrator";

export class VerificationEmailResendUseCase {
    constructor(
        private readonly orchestrator: VerificationEmailResendOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    public async handle(command: VerificationEmailResendCommand, traceId?: string, audit?: AuditContext): Promise<void | ResponseError> {
        // ห้าม PII ใน log — ยังไม่มี id ของบัญชีจึงใช้ hash ของอีเมล (docs/fix/logger/pii-in-logs.md)
        const emailHash = hashEmailForLog(command.email);
        try {
            await this.orchestrator.execute(command, {ip: audit?.ip});
            logAuditSuccess(this.logger, 'Audit log: verification email resend requested', {
                traceId,
                action: 'VerificationEmailResend',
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
            logAuditFail(this.logger, 'Audit log: verification email resend failed', {
                traceId,
                action: 'VerificationEmailResend',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: emailHash,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: {emailHash},
                result: {sent: false},
                error,
            });
            logError(this.logger, 'Verification email resend failed', {
                traceId,
                action: 'VerificationEmailResendUseCase.handle',
                error,
                replay: {input: {emailHash}, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
