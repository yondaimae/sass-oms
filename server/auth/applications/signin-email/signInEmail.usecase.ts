import {hashEmailForLog} from "@/server/share/libs/crypto/logHash";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {ResponseError} from "@/server/share/dto/share.dto";
import {SignInEmailOrchestrator} from "@/server/auth/applications/signin-email/signInEmail.orchestrator";
import {SignInEmailCommand} from "@/server/auth/applications/dto/signIn.dto";

export class SignInEmailUseCase {
    constructor(
        private readonly orchestrator: SignInEmailOrchestrator,
        private readonly logger: ILogger,
    ) {
    }

    public async handle(command: SignInEmailCommand, traceId?: string, audit?: AuditContext): Promise<void | ResponseError> {
        // ห้าม PII ใน log — ยังไม่มี id ของบัญชีจึงใช้ hash ของอีเมล (docs/fix/logger/pii-in-logs.md)
        const emailHash = hashEmailForLog(command.email);
        try {
            await this.orchestrator.execute(command, {ip: audit?.ip})
            logAuditSuccess(this.logger, 'Audit log: Sign in by email successful', {
                traceId,
                action: 'SIGN_IN_EMAL',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: emailHash,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {emailHash},
                input: {emailHash},
                result: {emailHash},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log:  Sign in by email failed', {
                traceId,
                action: 'SIGN_IN_EMAL',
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
            logError(this.logger, 'Sign in by email failed', {
                traceId,
                action: 'SignInEmailUseCase.handle',
                error,
                replay: {input: {emailHash}, domain: ErrorDomain.AUTH},
            });
            throw error
        }
    }


}
